import { CATEGORY_LETTERS, MAX_CALIBER } from "../config.js";
import { TEAM_PICK_SIZE, bundleXpCost } from "./gear.js";
import { text } from "./intel-files.js";
import { normalizeShowing } from "./locator.js";
import { wholeNumber } from "./modifiers.js";

/**
 * The Intel Phase as a team plays it (p219–221, p430–431): the mission bundle the GC offers and the team accepts or
 * refuses, the briefings sent to the players, the agents' Ready ticks, and what still fits each agent's mission picks.
 * Pure: the Intel Phase window (module/apps/IntelPhaseApp.js) and its actions (module/actions/intel-phase.js) call it.
 */

/**
 * Where a mission bundle stands (p219): the GC builds it as a draft, offers it, and records the team's answer. The
 * players' votes only advise: the characters may refuse it, and the GC confirms what the team decided.
 */
const BUNDLE_STATUSES = Object.freeze(["draft", "offered", "accepted", "refused"]);

/** What a bundle entry is: any gear pick, or a Common Item (p431). */
const BUNDLE_KINDS = Object.freeze(["pick", "common"]);

/** The votes an agent may cast on an offered bundle. */
export const BUNDLE_VOTES = Object.freeze(["accept", "refuse"]);

/**
 * @typedef {object} BundleEntry One item in the mission bundle.
 * @property {string} id
 * @property {"pick"|"common"} kind
 * @property {string} uuid The item it hands out; empty for a pick the GC hasn't chosen yet, or a Common Item.
 * @property {string} name
 * @property {string} img
 * @property {string} type The item type.
 * @property {number} caliber A pick's Caliber, which sets its cost (p431).
 * @property {string} category Its gear category letter.
 * @property {string} holder The actor id of the agent who carries it for the team.
 * @property {{actor: string, item: string}|null} issued The item made for the holder, once handed out.
 */

/**
 * @typedef {object} Bundle
 * @property {BundleEntry[]} items
 * @property {"draft"|"offered"|"accepted"|"refused"} status
 * @property {Record<string, "accept"|"refuse">} votes By actor id.
 */

/**
 * One stored bundle entry with anything missing filled in.
 * @param {object} entry
 * @param {string} fallbackId
 * @returns {BundleEntry}
 */
export function normalizeEntry(entry, fallbackId) {
	const kind = BUNDLE_KINDS.includes(entry?.kind) ? entry.kind : "pick";
	const issued = entry?.issued && typeof entry.issued === "object" && entry.issued.actor ? { actor: String(entry.issued.actor), item: text(entry.issued.item) } : null;
	return {
		id: text(entry?.id) || fallbackId,
		kind,
		uuid: text(entry?.uuid),
		name: text(entry?.name),
		img: text(entry?.img),
		type: text(entry?.type),
		caliber: kind === "pick" ? wholeNumber(entry?.caliber, { min: 1, max: MAX_CALIBER }) : 0,
		category: CATEGORY_LETTERS.includes(entry?.category) ? entry.category : "",
		holder: text(entry?.holder),
		issued
	};
}

/**
 * A stored bundle.
 * @param {object} [stored]
 * @returns {Bundle}
 */
export function normalizeBundle(stored) {
	const value = stored && typeof stored === "object" ? stored : {};
	const items = (Array.isArray(value.items) ? value.items : []).map((entry, index) => normalizeEntry(entry, `entry-${index}`));
	const votes = Object.fromEntries(Object.entries(value.votes && typeof value.votes === "object" ? value.votes : {})
		.filter(([, vote]) => BUNDLE_VOTES.includes(vote)));
	return { items, status: BUNDLE_STATUSES.includes(value.status) ? value.status : "draft", votes };
}

/**
 * What the bundle costs the mission's base XP reward (p431): 10 × Caliber a pick, 1 a Common Item. Example (p220):
 * a Caliber I pick and three Caliber II picks cost 70.
 * @param {Bundle} bundle
 * @returns {{calibers: number[], commonItems: number, xp: number}}
 */
export function bundleCost(bundle) {
	const calibers = bundle.items.filter((entry) => entry.kind === "pick").map((entry) => entry.caliber);
	const commonItems = bundle.items.filter((entry) => entry.kind === "common").length;
	return { calibers, commonItems, xp: bundleXpCost(calibers, commonItems) };
}

/**
 * The bundle as the mission's XP reads it (module/rules/mission.js missionXp): only an accepted bundle costs the team
 * (p219). `projected` also counts a draft or an offer, for the ledger to show what it would cost.
 * @param {Bundle} bundle
 * @param {object} [options]
 * @param {boolean} [options.projected=false]
 * @returns {{calibers: number[], commonItems: number}}
 */
export function bundleXpInput(bundle, { projected = false } = {}) {
	const counted = bundle.status === "accepted" || (projected && bundle.status !== "refused");
	if (!counted) return { calibers: [], commonItems: 0 };
	const { calibers, commonItems } = bundleCost(bundle);
	return { calibers, commonItems };
}

/**
 * What's wrong with a bundle entry, as i18n keys under spycraft.bundle.problems: a pick with no item chosen can't be
 * handed out, and nor can one without an agent to carry it. A pick above the mission's Caliber is allowed (the GC may
 * add any gear pick, p431), but noted.
 * @param {BundleEntry} entry
 * @param {number} missionCaliber
 * @param {(id: string) => boolean} [holderExists] Whether the agent named still exists: one since deleted carries nothing.
 * @returns {string[]}
 */
export function bundleEntryProblems(entry, missionCaliber, holderExists = () => true) {
	const problems = [];
	if (entry.kind === "pick" && !entry.uuid) problems.push("unchosen");
	if (entry.kind === "pick" && entry.caliber > missionCaliber) problems.push("aboveCaliber");
	if (!entry.holder || !holderExists(entry.holder)) problems.push("noHolder");
	return problems;
}

/**
 * The team's votes on an offered bundle: who accepts, who refuses, and who hasn't said. The GC's
 * call decides; a refusal by anyone is shown, since the book has the characters refuse as one (p219).
 * @param {Record<string, string>} votes By actor id.
 * @param {string[]} agentIds The agents asked.
 * @returns {{accept: string[], refuse: string[], waiting: string[]}}
 */
export function voteTally(votes, agentIds) {
	const accept = agentIds.filter((id) => votes[id] === "accept");
	const refuse = agentIds.filter((id) => votes[id] === "refuse");
	const waiting = agentIds.filter((id) => !BUNDLE_VOTES.includes(votes[id]));
	return { accept, refuse, waiting };
}

/**
 * The team's answer to an offered bundle, once every agent has voted and they agree: the characters accept or refuse
 * it as one (p219). A split, or anyone still to vote, is no answer yet; the GC may decide for the team at any time.
 * @param {Record<string, string>} votes By actor id.
 * @param {string[]} agentIds The agents asked.
 * @returns {"accepted"|"refused"|null}
 */
export function unanimousAnswer(votes, agentIds) {
	if (!agentIds.length) return null;
	const { accept, refuse } = voteTally(votes, agentIds);
	if (accept.length === agentIds.length) return "accepted";
	if (refuse.length === agentIds.length) return "refused";
	return null;
}

/**
 * Who might carry each bundle entry that no one carries yet. The bundle's gear is the team's, one of each (p431), so
 * someone has to hold it: a pick goes to an agent whose classes give picks in its category, as the one who uses such
 * gear, and among those (or among everyone, for a Common Item or a category no one has) to whoever carries least so
 * far. The GC may change any of it.
 * @param {BundleEntry[]} items
 * @param {{id: string, picks: Record<string, number>}[]} agents The team, each with their class picks by category letter.
 * @returns {Record<string, string>} Actor ids by entry id, for the entries given a holder.
 */
export function defaultHolders(items, agents) {
	if (!agents.length) return {};
	const known = new Set(agents.map((agent) => agent.id));
	const load = new Map(agents.map((agent) => [agent.id, 0]));
	for (const entry of items) if (known.has(entry.holder)) load.set(entry.holder, load.get(entry.holder) + 1);
	const holders = {};
	for (const entry of items) {
		if (entry.issued || known.has(entry.holder)) continue;
		const users = entry.kind === "pick" && entry.category ? agents.filter((agent) => (agent.picks?.[entry.category] ?? 0) > 0) : [];
		const pool = users.length ? users : agents;
		const holder = pool.reduce((least, agent) => (load.get(agent.id) < load.get(least.id) ? agent : least));
		holders[entry.id] = holder.id;
		load.set(holder.id, load.get(holder.id) + 1);
	}
	return holders;
}

/* -------------------------------------------- */
/*  The board: briefings sent and agents ready    */
/* -------------------------------------------- */

/** How many briefings sent the board keeps, newest last. */
export const MAX_TRANSMISSIONS = 10;

/**
 * @typedef {object} Transmission A briefing sent to the players (module/actions/briefing.js).
 * @property {string} id
 * @property {string} page The briefing page's uuid: each client reads its text itself.
 * @property {string} title
 * @property {string} style The style it plays in (module/rules/briefing.js BRIEFING_STYLES).
 * @property {string[]} to User ids; empty for everyone.
 * @property {string} reader The user id of whoever reads it aloud, if anyone.
 * @property {number} at When it was sent (ms).
 * @property {string} by The user id of the GC who sent it.
 * @property {boolean} quiet It doesn't open by itself in the sender's browser (a macro's, such as the test macro's); it
 *   still does for the players it was sent to.
 */

/**
 * @typedef {object} PlanningTimer The team's planning countdown (p425).
 * @property {number} endsAt When it runs out (ms, by the server's clock).
 * @property {number} minutes How long it was set for.
 */

/**
 * @typedef {object} Board
 * @property {number} mission The mission count it belongs to.
 * @property {Transmission[]} transmissions
 * @property {Record<string, boolean>} ready By actor id.
 * @property {PlanningTimer|null} timer The planning countdown, while one runs or has just run out.
 * @property {string|null} located The id of the GC's last showing of where the mission is
 *   (module/actions/locator.js). Until then the players' window keeps the place to itself.
 */

/**
 * The stored board for this mission: a board from an earlier mission reads as empty, so New Mission needs no write
 * to clear it.
 * @param {object} [stored]
 * @param {number} mission The mission count now.
 * @returns {Board}
 */
export function normalizeBoard(stored, mission) {
	const value = stored && typeof stored === "object" ? stored : {};
	if (Number(value.mission) !== mission) return { mission, transmissions: [], ready: {}, timer: null, located: null };
	const transmissions = (Array.isArray(value.transmissions) ? value.transmissions : [])
		.filter((record) => record && typeof record === "object" && record.id && record.page)
		.map((record) => ({
			id: String(record.id),
			page: String(record.page),
			title: text(record.title),
			style: text(record.style),
			to: Array.isArray(record.to) ? record.to.map(String) : [],
			reader: text(record.reader),
			at: Number(record.at) || 0,
			by: text(record.by),
			quiet: record.quiet === true
		}));
	const ready = Object.fromEntries(Object.entries(value.ready && typeof value.ready === "object" ? value.ready : {}).filter(([, on]) => on === true));
	return { mission, transmissions, ready, timer: normalizeTimer(value.timer), located: normalizeShowing(value.located) };
}

/* -------------------------------------------- */
/*  Sum Up: an extra Intel Phase                  */
/* -------------------------------------------- */

/**
 * @typedef {object} SumUp The Field Analyst's extra Intel Phase (p73), while it lasts.
 * @property {string} by The analyst's actor id.
 * @property {number} held How many mission picks' worth of gear they held as it began.
 */

/**
 * How many pieces of gear an agent holds from their own mission picks: what a Sum Up may exchange (p73).
 * @param {string[]} sources Each of the agent's items' pick source.
 * @returns {number}
 */
export const missionPicksHeld = (sources) => sources.filter((source) => source === "mission").length;

/**
 * The room an agent has for a mission pick during a Sum Up (p73): the analyst may exchange the gear they chose this
 * mission, replacing what they have and gaining nothing new, so they have room only for what they've put back since it
 * began; no one else picks at all. With no Sum Up under way it's the room they have anyway.
 * @param {object} input
 * @param {SumUp|null} input.sumUp
 * @param {string} input.actorId
 * @param {number} input.heldNow The mission picks' worth of gear the agent holds now (missionPicksHeld).
 * @param {number} input.room The picks left in the category by the usual count (pickRoom).
 * @returns {number}
 */
export function sumUpRoom({ sumUp, actorId, heldNow, room }) {
	if (!sumUp) return room;
	if (sumUp.by !== actorId) return 0;
	return Math.max(0, Math.min(room, sumUp.held - heldNow));
}

/* -------------------------------------------- */
/*  The planning countdown                        */
/* -------------------------------------------- */

/** How long the team gets to plan and pick gear after the briefing, in minutes: the book suggests no more than 10 (p425). */
export const PLANNING_MINUTES = 10;

/** The longest countdown the GC may set, in minutes. */
export const MAX_PLANNING_MINUTES = 120;

/**
 * A stored countdown, or null for none.
 * @param {object} [stored]
 * @returns {PlanningTimer|null}
 */
export function normalizeTimer(stored) {
	const endsAt = Number(stored?.endsAt);
	if (!stored || typeof stored !== "object" || !Number.isFinite(endsAt) || endsAt <= 0) return null;
	return { endsAt, minutes: wholeNumber(stored.minutes, { min: 1, max: MAX_PLANNING_MINUTES }) };
}

/** Stamps from before 2020 were made on core's session clock (F-068), so they name no real time. */
export const WALL_CLOCK_FROM = Date.UTC(2020, 0, 1);

/**
 * Whether a stamp is a time of day (module/wall-clock.js) rather than one of the minutes-into-a-session numbers stored
 * before F-068, which can't be drawn as a date.
 * @param {number|null|undefined} at ms.
 * @returns {boolean}
 */
export const isWallStamp = (at) => Number(at) >= WALL_CLOCK_FROM;

/**
 * A countdown started now.
 * @param {number} minutes
 * @param {number} now ms.
 * @returns {PlanningTimer}
 */
export function startTimer(minutes, now) {
	const length = wholeNumber(minutes || PLANNING_MINUTES, { min: 1, max: MAX_PLANNING_MINUTES });
	return { endsAt: now + length * 60_000, minutes: length };
}

/**
 * What a countdown shows now. It warns and no more: when it runs out nothing ends, and the GC ends the phase.
 * @param {PlanningTimer|null} timer
 * @param {number} now ms.
 * @returns {{ms: number, text: string, over: boolean, urgent: boolean}|null} The time left, as "MM:SS"; `urgent`
 *   in its last minute. Null with no countdown.
 */
export function timerLeft(timer, now) {
	if (!timer) return null;
	const ms = Math.max(0, timer.endsAt - now);
	const seconds = Math.ceil(ms / 1000);
	const text = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
	return { ms, text, over: ms <= 0, urgent: ms > 0 && ms <= 60_000 };
}

/* -------------------------------------------- */
/*  An agent's steps through the phase            */
/* -------------------------------------------- */

/**
 * Where an agent stands with each step, from what their sheet already derives. The steps come in the book's order
 * (p219–221): answer the mission bundle, choose gear picks, choose Common Items, check carrying capacity, then record
 * Reserve picks and Reserve Items. Ready is ours: the agent's player saying they're done. A step's state is still to
 * do, done, done but worth a look, or not theirs to do.
 * @param {object} input
 * @param {string} input.bundle The bundle's status, one of BUNDLE_STATUSES.
 * @param {boolean} [input.bundleEmpty=false] Whether the bundle holds nothing.
 * @param {boolean} [input.voted=false] Whether this agent has voted on an offered bundle.
 * @param {{allowed: number, spent: number}} input.picks Mission picks in all, and those spent, held in Reserve, given
 *   to the team pick or traded (module/rules/gear.js missionPicks' total).
 * @param {boolean} [input.picksOver=false] Whether more are spent than allowed, in all or in a category.
 * @param {{allowed: number, taken: number}} input.commons This mission's Common Items, and those chosen.
 * @param {string} [input.load="light"] The load carried, one of module/rules/gear.js LOADS.
 * @param {{limit: number, held: number, items: number}} input.reserve The Reserve's limit (the Wisdom modifier, p221),
 *   what's held in it, and how many of those are Reserve Common Items.
 * @param {boolean} [input.ready=false]
 * @returns {{key: string, state: "todo"|"done"|"warn"|"skip", left?: number, over?: number, lost?: number}[]}
 *   `left`: still to choose. `over`: past the limit. `lost`, on the Ready step: picks and Common Items neither
 *   chosen nor held in Reserve, which are lost when the phase ends (p221). The step still only waits: most of the
 *   phase is spent with something unchosen, so it's said when the agent goes to tick Ready, not flagged throughout.
 */
export function intelSteps({ bundle, bundleEmpty = false, voted = false, picks, picksOver = false, commons, load = "light", reserve, ready = false }) {
	const picksLeft = Math.max(0, picks.allowed - picks.spent);
	// Reserve Common Items are this mission's Common Items held back, so they count as dealt with.
	const commonsDone = commons.taken + reserve.items;
	const commonsLeft = Math.max(0, commons.allowed - commonsDone);
	const lost = picksLeft + commonsLeft;
	const room = Math.max(0, reserve.limit - reserve.held);
	const step = (key, state, extra = {}) => ({ key, state, ...extra });
	return [
		// Nothing to answer until the GC offers one; once the team has answered, it's behind them.
		bundle === "offered" ? step("bundle", voted ? "done" : "todo") : step("bundle", bundle === "draft" || bundleEmpty ? "skip" : "done"),
		picks.allowed <= 0 && picks.spent <= 0 ? step("picks", "skip")
			: picksOver ? step("picks", "warn", { over: Math.max(1, picks.spent - picks.allowed) })
				: step("picks", picksLeft ? "todo" : "done", { left: picksLeft }),
		commons.taken > commons.allowed ? step("commons", "warn", { over: commons.taken - commons.allowed })
			: step("commons", commonsLeft ? "todo" : "done", { left: commonsLeft }),
		step("load", load === "light" ? "done" : "warn"),
		// With no Wisdom bonus nothing can be held back (p221). Otherwise what's unchosen may go in the Reserve while it has room.
		reserve.held > reserve.limit ? step("reserve", "warn", { over: reserve.held - reserve.limit })
			: reserve.limit <= 0 ? step("reserve", "skip")
				: step("reserve", lost && room ? "todo" : "done", { left: Math.min(lost, room) }),
		ready ? step("ready", "done") : step("ready", "todo", { lost })
	];
}

/**
 * The board with a briefing added, the oldest dropped past MAX_TRANSMISSIONS.
 * @param {Board} board
 * @param {Transmission} record
 * @returns {Board}
 */
export function addTransmission(board, record) {
	return { ...board, transmissions: [...board.transmissions, record].slice(-MAX_TRANSMISSIONS) };
}

/**
 * The board without the briefings whose pages no longer exist.
 * @param {Board} board
 * @param {Iterable<string>} liveUuids The uuids of the briefing pages there are.
 * @returns {Board} The same object when nothing went.
 */
export function pruneTransmissions(board, liveUuids) {
	const live = new Set(liveUuids);
	const kept = board.transmissions.filter(({ page }) => live.has(page));
	return kept.length === board.transmissions.length ? board : { ...board, transmissions: kept };
}

/**
 * Whether a briefing was sent to a user: everyone's, or theirs by name. The GC sees every one, to read along.
 * @param {Transmission} record
 * @param {string} userId
 * @param {boolean} isGM
 * @returns {boolean}
 */
export const sentTo = (record, userId, isGM) => isGM || !record.to.length || record.to.includes(userId);

/**
 * The briefings a user may play, newest first.
 * @param {Board} board
 * @param {string} userId
 * @param {boolean} isGM
 * @returns {Transmission[]}
 */
export const transmissionsFor = (board, userId, isGM) => board.transmissions.filter((record) => sentTo(record, userId, isGM)).reverse();

/** How long after it's sent a briefing still opens for someone who logs in late (ms). */
export const LATE_JOIN_WINDOW = 30 * 60_000;

/**
 * The briefing to show someone who logged in after it was sent: the newest sent to them that they haven't seen, if
 * it's recent. Older ones stay in the window's list.
 * @param {Board} board
 * @param {string} userId
 * @param {boolean} isGM
 * @param {string[]} seen Transmission ids already played here.
 * @param {number} now
 * @param {number} [window=LATE_JOIN_WINDOW]
 * @returns {Transmission|null}
 */
export function missedTransmission(board, userId, isGM, seen, now, window = LATE_JOIN_WINDOW) {
	const newest = transmissionsFor(board, userId, isGM)[0];
	if (!newest || seen.includes(newest.id) || now - newest.at > window) return null;
	return newest;
}

/* -------------------------------------------- */
/*  What still fits an agent's mission picks      */
/* -------------------------------------------- */

/**
 * The mission picks an agent has left for a category (p220–221): its class picks not yet spent, plus the Charisma
 * bonus picks left when the category is one Charisma may draw on, and never more than the picks left in all, which a
 * Charisma penalty or a gear restriction lowers from whichever categories the player likes (p220, p439; F-056).
 * @param {{categories: {key: string, class: number, spent: number}[], charisma: {bonus: number, used: number, categories: readonly string[]}, total?: {allowed: number, spent: number}}} picks
 *   module/rules/gear.js missionPicks' output.
 * @param {string} category A category letter.
 * @returns {{class: number, charisma: number, total: number}}
 */
export function pickRoom(picks, category) {
	const entry = picks.categories.find((row) => row.key === category);
	const own = entry ? Math.max(0, entry.class - entry.spent) : 0;
	const charisma = picks.charisma.categories.includes(category) ? Math.max(0, picks.charisma.bonus - picks.charisma.used) : 0;
	const left = picks.total ? Math.max(0, picks.total.allowed - picks.total.spent) : Infinity;
	return { class: own, charisma, total: Math.min(own + charisma, left) };
}

/**
 * Whether an item may be taken as a mission pick or the team pick now, and if not, why (an i18n key under
 * spycraft.intelPhase.fit). Picks are made in the Intel Phase (p219); one needs a pick left in its category (p220),
 * and mission gear can't be above the mission's Caliber, or 1 above for the team pick, nor above the Faction's Tools
 * (p221, p396).
 * @param {object} input
 * @param {number} input.caliber The item's Caliber.
 * @param {number} input.room The picks left that it could use.
 * @param {number} input.caliberLimit The highest Caliber it may have.
 * @param {number} [input.toolLimit=5] The Faction's Tools in its category.
 * @param {boolean} [input.inPhase=true]
 * @returns {{fits: boolean, reason: string}}
 */
export function missionPickFit({ caliber, room, caliberLimit, toolLimit = 5, inPhase = true }) {
	if (!inPhase) return { fits: false, reason: "phaseOver" };
	if (room <= 0) return { fits: false, reason: "noRoom" };
	if (caliber > caliberLimit) return { fits: false, reason: "aboveCaliber" };
	if (caliber > toolLimit) return { fits: false, reason: "aboveTools" };
	return { fits: true, reason: "" };
}

/**
 * The team pick (p221): three agents each give up a pick from any category for one item, at the mission's Caliber + 1,
 * from any of the categories they gave. It may be taken once a mission. For each category given or holding a team item:
 * who gave it, whether three agents have given a pick between them, who holds a team item of it, and whether the team
 * pick may still be taken from it.
 * @param {{id: string, teamPick: string, teamItems: {category: string}[]}[]} agents Each agent's id, the category
 *   their pick went to, and the team items they hold.
 * @returns {{category: string, contributors: string[], complete: boolean, holders: string[], open: boolean}[]}
 */
export function teamPickPool(agents) {
	const complete = agents.filter((agent) => agent.teamPick).length >= TEAM_PICK_SIZE;
	const taken = agents.some((agent) => agent.teamItems.length);
	return CATEGORY_LETTERS.map((category) => {
		const contributors = agents.filter((agent) => agent.teamPick === category).map((agent) => agent.id);
		const holders = agents.filter((agent) => agent.teamItems.some((item) => item.category === category)).map((agent) => agent.id);
		return { category, contributors, complete, holders, open: complete && !taken && contributors.length > 0 };
	}).filter((row) => row.contributors.length || row.holders.length);
}
