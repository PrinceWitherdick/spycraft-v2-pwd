import { confirm } from "./check.js";
import { MISSION_START_ORDER, registerMissionStart } from "./mission-steps.js";
import { ownedCopy } from "./pick-items.js";
import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { defaultPickCategory, isPickable } from "../rules/gear.js";
import {
	BUNDLE_VOTES,
	addTransmission,
	bundleCost,
	bundleEntryProblems,
	defaultHolders,
	normalizeBoard,
	normalizeEntry,
	pruneTransmissions,
	startTimer,
	unanimousAnswer
} from "../rules/intel-phase.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { askOrRun, serialQueue } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents, teamInPlay } from "./action-dice.js";
import { currentMission, inIntelPhase } from "./campaign.js";
import { wallClock } from "../wall-clock.js";

/**
 * The Intel Phase as the team plays it (p219–221): the GC offers the mission bundle and the players vote on it, the
 * GC confirms the team's answer and hands out what it holds, and each agent says when they're ready. The bundle lives
 * in the mission ledger, since the mission's XP reads it; the briefings sent and the Ready ticks live on the board
 * (SETTINGS.intelPhaseBoard), which only the GC writes. Players reach it through one query.
 */

/** The query players' votes and Ready ticks reach the GC by. */
const INTEL_PHASE_QUERY = `${SYSTEM_ID}.intelPhase`;

/** Changes to the board queued on this client: each reads it, then saves its copy, so they go one at a time. */
const boardWrites = serialQueue();

/** What gives bundle gear to agents or takes it back, one at a time: each reads what's out, then records what it did. */
const bundleGear = serialQueue();

/** @returns {import("../rules/intel-phase.js").Board} This mission's board. */
export const currentBoard = () => normalizeBoard(getSetting(SETTINGS.intelPhaseBoard), getSetting(SETTINGS.missionCount) ?? 1);

/** @returns {import("../rules/intel-phase.js").Bundle} The mission's bundle. */
export const currentBundle = () => currentMission().bundle;

/**
 * Change the board. GM only.
 * @param {(board: import("../rules/intel-phase.js").Board) => import("../rules/intel-phase.js").Board|void} change
 *   Changes the copy it's given, or returns a new one.
 */
export function changeBoard(change) {
	if (!game.user.isGM) return Promise.resolve();
	return boardWrites(async () => {
		const board = foundry.utils.deepClone(currentBoard());
		const next = change(board) ?? board;
		await setSetting(SETTINGS.intelPhaseBoard, next);
	});
}

/**
 * Change the bundle in the mission ledger, in turn with the ledger's other changes (changeMission). GM only.
 * @param {(bundle: import("../rules/intel-phase.js").Bundle) => void} change
 */
async function changeBundle(change) {
	if (!game.user.isGM) return;
	const { changeMission } = await import("./mission.js");
	await changeMission((ledger) => {
		change(ledger.bundle);
	});
}

/* -------------------------------------------- */
/*  The mission bundle (p219, p431)               */
/* -------------------------------------------- */

/**
 * A bundle entry for an item: any gear pick may go in a mission's bundle (p431). A kit's category is the GC's to name.
 * @param {Item} item
 * @returns {object|null} Null for what a pick doesn't buy.
 */
export function bundleEntryFor(item) {
	if (!item || !isPickable(item)) return null;
	return normalizeEntry({
		kind: "pick",
		uuid: item.uuid,
		name: item.name,
		img: item.img,
		type: item.type,
		caliber: item.system.caliber,
		category: defaultPickCategory(item.type, item.system.category)
	}, foundry.utils.randomID());
}

/**
 * Put an item in the bundle, or in place of a pick with nothing chosen yet. GM only. Warns for what a pick can't buy.
 * @param {Item} item
 * @param {string} [into] The entry it was dropped on: it fills a pick with no item chosen, and joins the bundle beside
 *   any other.
 * @returns {Promise<boolean>}
 */
export async function addBundleItem(item, into = "") {
	const entry = bundleEntryFor(item);
	if (!entry) {
		warn("spycraft.bundle.notPickable", { name: item?.name ?? "" });
		return false;
	}
	await changeBundle((bundle) => {
		const target = into ? bundle.items.find((row) => row.id === into && row.kind === "pick" && !row.uuid && !row.issued) : null;
		if (target) Object.assign(target, { ...entry, id: target.id, holder: target.holder });
		else bundle.items.push(entry);
	});
	return true;
}

/**
 * Add a pick with no item chosen yet (it counts at its Caliber), or a Common Item by name. GM only.
 * @param {"pick"|"common"} kind
 * @param {object} [data] A pick's caliber and category, a Common Item's name.
 */
export function addBundleEntry(kind, data = {}) {
	return changeBundle((bundle) => {
		bundle.items.push(normalizeEntry({ kind, name: String(data.name ?? ""), caliber: data.caliber, category: data.category }, foundry.utils.randomID()));
	});
}

/**
 * Change an entry's holder, Caliber, category or name. GM only. Once handed out, only its holder's record stays.
 * @param {string} id
 * @param {object} changes
 */
export function updateBundleEntry(id, changes) {
	return changeBundle((bundle) => {
		const entry = bundle.items.find((row) => row.id === id);
		if (!entry || entry.issued) return;
		for (const key of ["holder", "category", "name"]) if (key in changes) entry[key] = String(changes[key] ?? "");
		if ("caliber" in changes && !entry.uuid) entry.caliber = Number(changes.caliber) || entry.caliber;
	});
}

/**
 * Take an entry out of the bundle, and back from whoever holds it. GM only.
 * @param {string} id
 */
export function removeBundleEntry(id) {
	return bundleGear(async () => {
		const entry = currentBundle().items.find((row) => row.id === id);
		await takeBack(entry?.issued ? [entry] : [], (bundle) => {
			bundle.items = bundle.items.filter((row) => row.id !== id);
		});
	});
}

/**
 * The team as defaultHolders reads it: each agent at the table (teamInPlay) with their class picks by category, so
 * nothing is handed to an absent player's agent unless the GC chooses them.
 * @returns {{id: string, picks: Record<string, number>}[]}
 */
const teamPicks = () => teamInPlay().map((actor) => ({
	id: actor.id,
	picks: Object.fromEntries((actor.system.loadout?.picks?.categories ?? []).map((entry) => [entry.key, entry.class]))
}));

/**
 * Give each entry no one carries yet someone to carry it (module/rules/intel-phase.js defaultHolders). The GC may
 * change any of them. GM only.
 * @param {import("../rules/intel-phase.js").Bundle} bundle Changed in place.
 */
function fillHolders(bundle) {
	const holders = defaultHolders(bundle.items, teamPicks());
	for (const entry of bundle.items) if (holders[entry.id]) entry.holder = holders[entry.id];
}

/** Give every bundle entry no one carries yet someone to carry it. GM only. */
export const assignHolders = () => changeBundle(fillHolders);

/**
 * Offer the bundle to the team: their windows open, and the votes start afresh. Each entry is given someone to carry
 * it, so an accepted bundle can be handed out at once. GM only.
 */
export function offerBundle() {
	if (!currentBundle().items.length) {
		warn("spycraft.bundle.empty");
		return Promise.resolve();
	}
	return changeBundle((bundle) => {
		fillHolders(bundle);
		bundle.status = "offered";
		bundle.votes = {};
	});
}

/**
 * Take the bundle back to a draft. An accepted one's gear comes back from its holders too: a draft costs the mission
 * nothing (p431), so the team can't keep what it hands out. GM only.
 */
export function withdrawBundle() {
	if (!game.user.isGM) return Promise.resolve();
	return bundleGear(() => {
		const bundle = currentBundle();
		return takeBack(bundle.status === "accepted" ? handedOut(bundle) : [], toDraft);
	});
}

/**
 * Take back everything the bundle has handed out, before the ledger that records it is cleared. GM only.
 * @returns {Promise<void>}
 */
export function reclaimBundle() {
	if (!game.user.isGM) return Promise.resolve();
	return bundleGear(async () => {
		const out = handedOut(currentBundle());
		if (out.length) await takeBack(out);
	});
}

/**
 * Record the team's answer (p219), and tell the table. Accepted, the bundle costs the mission's base XP (p431), and
 * the GC hands it out; refused, it costs nothing. GM only.
 * @param {"accepted"|"refused"} status
 */
export async function decideBundle(status) {
	if (!game.user.isGM || !["accepted", "refused"].includes(status)) return;
	await bundleGear(() => decideNow(status));
}

/**
 * The work of decideBundle, for a task already on the bundle's queue: queued again from inside one, it would wait on
 * itself.
 * @param {"accepted"|"refused"} status
 */
async function decideNow(status) {
	const before = currentBundle();
	await takeBack(status === "refused" ? handedOut(before) : [], (bundle) => {
		bundle.status = status;
	});
	const { xp } = bundleCost(before);
	await postNote(null, t(`spycraft.bundle.decided.${status}`, { count: before.items.length, xp }));
}

/**
 * Settle an offered bundle once the whole team has voted the same way (p219): accepted, it's recorded and handed out
 * at once; refused, it's recorded. A split vote, or anyone at the table still to vote, leaves it to the GC. Run after each vote, in
 * turn with whatever else moves the bundle's gear, so two votes arriving together settle it once: the second finds it
 * no longer offered. GM only.
 * @returns {Promise<"accepted"|"refused"|null>} The team's answer, if they gave one.
 */
function settleBundle() {
	if (!game.user.isGM) return Promise.resolve(null);
	return bundleGear(async () => {
		const bundle = currentBundle();
		if (bundle.status !== "offered") return null;
		const answer = unanimousAnswer(bundle.votes, teamInPlay().map((actor) => actor.id));
		if (!answer) return null;
		await decideNow(answer);
		if (answer === "accepted") await handOutBundle();
		return answer;
	});
}

/**
 * A player's vote on the offered bundle, for an agent they own.
 * @param {Actor} actor
 * @param {"accept"|"refuse"|""} vote Empty takes it back.
 */
export function castVote(actor, vote) {
	return intelPhaseAction("vote", { actor: actor.id, vote });
}

/**
 * An agent's Ready tick: their picks are made.
 * @param {Actor} actor
 * @param {boolean} on
 */
export function setReady(actor, on) {
	return intelPhaseAction("ready", { actor: actor.id, on: Boolean(on) });
}

/**
 * Hand out the accepted bundle (p431): each pick made as an item for the agent the GC chose to carry it, its pick
 * source "bundle" so the mission's end takes it back (module/actions/gear.js returnMissionGear), and each Common Item
 * listed on its holder. What's already out stays. In turn, so a second press finds the first's entries recorded. GM only.
 * @returns {Promise<number>} Entries handed out.
 */
export async function issueBundle() {
	if (!game.user.isGM) return 0;
	return bundleGear(handOutBundle);
}

/**
 * The work of issueBundle. Each holder's share stands alone: one that fails leaves the others recorded, so pressing
 * again makes only what's still waiting.
 * @returns {Promise<number>}
 */
async function handOutBundle() {
	const bundle = currentBundle();
	if (bundle.status !== "accepted") {
		warn("spycraft.bundle.notAccepted");
		return 0;
	}
	const caliber = getSetting(SETTINGS.missionCaliber);
	const waiting = bundle.items.filter((entry) => !entry.issued);
	const ready = waiting.filter((entry) => !bundleEntryProblems(entry, caliber, (id) => game.actors.has(id)).some((problem) => problem !== "aboveCaliber"));
	const found = await Promise.all(ready.map((entry) => (entry.kind === "common" ? null : fromUuid(entry.uuid))));
	const sources = new Map(ready.map((entry, index) => [entry.id, found[index]]));
	// An entry whose holder or item has since been deleted waits with the rest, and is counted among them.
	const going = ready.filter((entry) => entry.kind === "common" || sources.get(entry.id));
	if (going.length < waiting.length) warn("spycraft.bundle.cantIssue", { count: waiting.length - going.length });
	const holders = Map.groupBy(going, (entry) => game.actors.get(entry.holder));
	const issued = new Map();
	const results = await Promise.allSettled([...holders].map(async ([actor, entries]) => {
		const commons = entries.filter((entry) => entry.kind === "common").map((entry) => ({ entry, name: entry.name || t("spycraft.bundle.commonItem") }));
		const picks = entries.filter((entry) => entry.kind !== "common").map((entry) => {
			const source = sources.get(entry.id);
			// Its id is chosen here, so it's matched to its entry even if a hook keeps another item from being made.
			const data = { ...ownedCopy(source, { source: "bundle", category: source.type === "kit" ? entry.category : "" }), _id: foundry.utils.randomID() };
			return { entry, data };
		});
		if (commons.length) {
			await actor.update({ "system.gear.bundleItems": [...actor.system.gear.bundleItems, ...commons.map(({ name }) => name)] });
			for (const { entry, name } of commons) issued.set(entry.id, { actor: actor.id, item: name });
		}
		if (!picks.length) return;
		const made = new Set((await actor.createEmbeddedDocuments("Item", picks.map(({ data }) => data), { keepId: true })).map((item) => item.id));
		for (const { entry, data } of picks) if (made.has(data._id)) issued.set(entry.id, { actor: actor.id, item: data._id });
	}));
	const failed = results.filter((result) => result.status === "rejected");
	for (const { reason } of failed) console.error(`${SYSTEM_ID} | Couldn't hand out bundle gear`, reason);
	if (failed.length) warn("spycraft.bundle.issueFailed");
	if (issued.size) {
		await changeBundle((next) => {
			for (const entry of next.items) if (issued.has(entry.id)) entry.issued = issued.get(entry.id);
		});
		await postNote(null, t("spycraft.bundle.issuedNote", {
			lines: going.filter((entry) => issued.has(entry.id))
				.map((entry) => `${entry.name || t("spycraft.bundle.commonItem")} → ${game.actors.get(entry.holder)?.name ?? ""}`)
				.join("; ")
		}));
	}
	return issued.size;
}

/**
 * Take handed-out entries back from their holders, with one update and one removal for each holder.
 * @param {import("../rules/intel-phase.js").BundleEntry[]} entries
 */
async function reclaimEntries(entries) {
	const holders = Map.groupBy(entries.filter((entry) => game.actors.has(entry.issued?.actor ?? "")), (entry) => game.actors.get(entry.issued.actor));
	const { removeGear } = await import("./gear.js");
	await Promise.all([...holders].map(async ([actor, held]) => {
		const commons = held.filter((entry) => entry.kind === "common");
		if (commons.length) {
			const names = [...actor.system.gear.bundleItems];
			for (const entry of commons) {
				const index = names.indexOf(entry.issued.item);
				if (index >= 0) names.splice(index, 1);
			}
			await actor.update({ "system.gear.bundleItems": names });
		}
		const items = held.filter((entry) => entry.kind !== "common").map((entry) => actor.items.get(entry.issued.item)).filter(Boolean);
		if (items.length) await removeGear(actor, items);
	}));
}

/**
 * Take entries back from their holders and record them as back, then make any other change to the bundle in the same
 * write. For a task already on the bundle's queue.
 * @param {import("../rules/intel-phase.js").BundleEntry[]} entries Handed-out entries; none just makes the change.
 * @param {(bundle: import("../rules/intel-phase.js").Bundle) => void} [change]
 */
async function takeBack(entries, change) {
	if (entries.length) await reclaimEntries(entries);
	const back = new Set(entries.map((entry) => entry.id));
	await changeBundle((bundle) => {
		for (const entry of bundle.items) if (back.has(entry.id)) entry.issued = null;
		change?.(bundle);
	});
}

/**
 * @param {import("../rules/intel-phase.js").Bundle} bundle
 * @returns {import("../rules/intel-phase.js").BundleEntry[]} The entries handed out.
 */
const handedOut = (bundle) => bundle.items.filter((row) => row.issued);

/** Back to a draft, the votes started again. */
function toDraft(bundle) {
	bundle.status = "draft";
	bundle.votes = {};
}

/**
 * Take a handed-out entry back, to give it to someone else. GM only.
 * @param {string} id
 */
export async function reclaimBundleEntry(id) {
	if (!game.user.isGM) return;
	await bundleGear(async () => {
		const entry = currentBundle().items.find((row) => row.id === id);
		if (entry?.issued) await takeBack([entry]);
	});
}

/**
 * A new mission's bundle (New Mission, module/actions/gear.js): whatever the last mission's team answered, it goes back
 * to a draft to be offered afresh (p219), so it costs nothing until this team accepts it. The votes start again. What
 * the last mission's end didn't take back comes back now, as in withdrawBundle: a draft costs the mission nothing
 * (p431), so the team can't keep what it handed out. GM only.
 */
export function startMissionBundle() {
	if (!game.user.isGM) return Promise.resolve();
	return bundleGear(() => takeBack(handedOut(currentBundle()), toDraft));
}

/**
 * End the Intel Phase (p219): the picks are made, and gear comes by Request check from here. Asks first when some
 * agents aren't ready. GM only.
 * @returns {Promise<boolean>} Whether it ended.
 */
export async function endIntelPhase() {
	if (!game.user.isGM || !inIntelPhase()) return false;
	const { ready } = currentBoard();
	const waiting = teamInPlay().filter((actor) => !ready[actor.id]);
	if (waiting.length) {
		const names = waiting.map((actor) => actor.name).join(", ");
		if (!await confirm(t("spycraft.intelPhase.end"), t("spycraft.intelPhase.endConfirm", { names }))) return false;
	}
	const { setIntelPhase } = await import("./mission.js");
	await setIntelPhase(false);
	// The planning countdown has nothing left to count.
	await stopPlanningTimer();
	// The table is told: from here a pick not made is lost, and gear comes by Request check (p221).
	await postNote(null, t("spycraft.intelPhase.endedNote"));
	return true;
}

/**
 * Start the team's planning countdown (p425), from now, for everyone to watch. It only warns when it runs out: the GC
 * ends the phase. GM only.
 * @param {number} [minutes] How long; the book's 10 by default.
 */
export function startPlanningTimer(minutes) {
	return changeBoard((board) => {
		board.timer = startTimer(minutes, wallClock());
	});
}

/** Stop the planning countdown. GM only. */
export function stopPlanningTimer() {
	if (!currentBoard().timer) return Promise.resolve();
	return changeBoard((board) => {
		board.timer = null;
	});
}

/**
 * Mark an objective as told to the team, or not (module/rules/mission.js briefedObjectives): the Intel Phase window
 * shows the players the ones that are. GM only.
 * @param {string} id The objective's id in the ledger.
 * @param {boolean} on
 */
export async function setObjectiveBriefed(id, on) {
	if (!game.user.isGM) return;
	const { changeMission } = await import("./mission.js");
	await changeMission((ledger) => {
		const objective = ledger.objectives.find((entry) => entry.id === id);
		if (objective) objective.briefed = Boolean(on);
	});
}

/**
 * Add a briefing sent to the board. GM only (module/actions/briefing.js transmitBriefing).
 * @param {import("../rules/intel-phase.js").Transmission} record
 */
export const recordTransmission = (record) => changeBoard((board) => addTransmission(board, record));

/**
 * Take briefings that have been deleted off the board. Nothing's saved when none had been sent. GM only.
 * @param {() => string[]} liveUuids The uuids of the briefing pages there are, read when the board's turn comes.
 */
export function pruneBoard(liveUuids) {
	if (!game.user.isGM) return Promise.resolve();
	return boardWrites(async () => {
		const board = currentBoard();
		const next = pruneTransmissions(board, liveUuids());
		if (next !== board) await setSetting(SETTINGS.intelPhaseBoard, next);
	});
}

/* -------------------------------------------- */
/*  The players' query                            */
/* -------------------------------------------- */

/** What a player may ask of the GC, each checked for an agent the asker owns. */
const HANDLERS = {
	/** A vote on the offered bundle, for as long as it's offered: the GC may offer one after the phase has ended. */
	async vote(actor, data) {
		if (currentBundle().status !== "offered") return { warning: "spycraft.bundle.notOffered" };
		const vote = BUNDLE_VOTES.includes(data.vote) ? data.vote : "";
		await changeBundle((bundle) => {
			if (bundle.status !== "offered") return;
			if (vote) bundle.votes[actor.id] = vote;
			else delete bundle.votes[actor.id];
		});
		// The last vote of a team that agrees settles it. The vote stands whatever becomes of that.
		await settleBundle().catch((error) => console.error(error));
		return { done: true };
	},
	/**
	 * The team pick (p221), made or moved here so that two players can't both take it: the first to ask has it, and a
	 * later one is told it's gone. The player's client has already checked it fits.
	 */
	async teamPick(actor, { uuid, itemId, category = "" }) {
		const existing = itemId ? actor.items.get(itemId) ?? null : null;
		const document = existing ? null : await fromUuid(uuid ?? "");
		if (!existing && document?.documentName !== "Item") return { done: false };
		if (teamPickTaken(actor, existing)) {
			await postNote(actor, t("spycraft.intelPhase.teamPickTaken", { name: actor.name, item: (existing ?? document).name }));
			return { done: false };
		}
		const pick = { source: "team", ...(category ? { category: String(category) } : {}) };
		if (existing) await existing.update({ "system.pick.source": pick.source, ...(pick.category ? { "system.pick.category": pick.category } : {}) });
		else await actor.createEmbeddedDocuments("Item", [ownedCopy(document, { source: "team", category: pick.category ?? "" })]);
		return { done: true };
	},
	/** An agent's Ready tick, while the Intel Phase lasts. */
	async ready(actor, data) {
		if (!inIntelPhase()) return { warning: "spycraft.intelPhase.over" };
		await changeBoard((board) => {
			if (data.on) board.ready[actor.id] = true;
			else delete board.ready[actor.id];
		});
		return { done: true };
	}
};

/**
 * Run a player's request on the GC's client, for an agent they own.
 * @param {{action: string, actor: string}} data
 * @param {{user: User}} context
 * @returns {Promise<{done?: boolean, warning?: string}>}
 */
async function answerIntelPhase(data, { user }) {
	// Only the handlers named above: not what every object inherits.
	const handler = Object.hasOwn(HANDLERS, data?.action ?? "") ? HANDLERS[data.action] : null;
	const actor = game.actors.get(data?.actor ?? "");
	if (!handler || actor?.type !== "agent") return { warning: "spycraft.intelPhase.refused" };
	if (!actor.testUserPermission(user, "OWNER")) return { warning: "spycraft.intelPhase.notYours" };
	return handler(actor, data);
}

/**
 * Ask the GC to run a request, or run it here for the GC.
 * @param {string} action
 * @param {object} data
 * @returns {Promise<unknown>}
 */
async function intelPhaseAction(action, data) {
	const answer = await askOrRun(INTEL_PHASE_QUERY, answerIntelPhase, { ...data, action });
	if (answer?.warning) warn(answer.warning);
	return answer;
}

/* -------------------------------------------- */
/*  The team pick (p221)                          */
/* -------------------------------------------- */

/**
 * Whether the team has its team pick already, other than `item`.
 * @param {Actor} actor The agent taking it, who may not be one of the players' agents yet.
 * @param {Item|null} item
 * @returns {boolean}
 */
const teamPickTaken = (actor, item) => [...new Set([...playerAgents(), actor])]
	.some((agent) => agent.items.some((other) => other !== item && other.system.pick?.source === "team"));

/**
 * Take the team pick for an agent the user owns, on the GC's client (HANDLERS.teamPick).
 * @param {Actor} actor
 * @param {{uuid?: string, itemId?: string, category?: string}} data The entry's document, or an item the agent holds.
 * @returns {Promise<boolean>} Whether it was taken.
 */
export async function takeTeamPick(actor, data) {
	return Boolean((await intelPhaseAction("teamPick", { ...data, actor: actor.id }))?.done);
}

/**
 * Keep the team to one team pick when a player makes one some other way than the picker, such as by a sheet's source
 * list: the GC's client sees the items arrive one after another, the first stands, and a later one goes back. The
 * picker asks the GC first (takeTeamPick), so its picks arrive made by the GC. What the GC hands out is left alone.
 * @param {Item} item An item just made, or moved to another pick.
 * @param {string} userId Who did it.
 * @param {boolean} moved Whether it was held already, as a mission pick.
 */
async function settleTeamPick(item, userId, moved) {
	if (game.user !== game.users.activeGM || game.users.get(userId)?.isGM) return;
	const actor = item.parent;
	if (actor?.type !== "agent" || item.system.pick?.source !== "team") return;
	if (!teamPickTaken(actor, item)) return;
	const name = item.name;
	if (moved) await item.update({ "system.pick.source": "mission" });
	else {
		const { removeGear } = await import("./gear.js");
		await removeGear(actor, [item]);
	}
	await postNote(actor, t("spycraft.intelPhase.teamPickTaken", { name: actor.name, item: name }));
}

/** Called during init. */
export function registerIntelPhase() {
	CONFIG.queries[INTEL_PHASE_QUERY] = answerIntelPhase;
	// New Mission offers the bundle afresh (p219), and the Intel Phase board starts empty.
	registerMissionStart(() => startMissionBundle(), { order: MISSION_START_ORDER.bundle });
	const settle = (item, userId, moved) => settleTeamPick(item, userId, moved).catch((error) => console.error(error));
	Hooks.on("createItem", (item, _options, userId) => settle(item, userId, false));
	Hooks.on("updateItem", (item, changes, _options, userId) => {
		if (foundry.utils.hasProperty(changes, "system.pick.source")) settle(item, userId, true);
	});
}
