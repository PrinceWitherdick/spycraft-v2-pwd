import { t } from "../../i18n.js";
import { SIDES, otherSide } from "../../rules/conflicts.js";
import { cantGoOn, dropFromSide, sideDrivers, sideVehicles } from "../../rules/chase-fleet.js";
import { spycraftDialog } from "../../dialogs.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { aboardOf } from "../vehicles.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { conflictAction, postConflictCard, save, sideName } from "./run.js";
import { markEnded, postEnding } from "./endings.js";
import { refreshSide } from "./setup.js";
import { allConflicts } from "./reading.js";
import { HANDLERS } from "./handlers.js";

// ---------- A chase's vehicles and runners, out of it or changed (M158) ----------

/**
 * Take participants out of a chase (p367, p369): from each side that holds them, with a vehicle's driver and whoever
 * the caller names aboard it. A side left with no one ends the chase: the other side wins, or no one when both are
 * out. Changes the conflict in place; the caller saves it, and posts the ending.
 * @param {object} conflict
 * @param {string[]} uuids
 * @returns {{out: {side: string, removed: string[]}[], ending: {winner: string, reason: string}|null}}
 */
export function takeOutOfChase(conflict, uuids) {
	const out = [];
	const empty = [];
	for (const key of SIDES) {
		const result = dropFromSide(conflict.sides[key], uuids);
		if (!result.removed.length) continue;
		conflict.sides[key] = result.side;
		// A new leader brings its own Ratings (p366).
		refreshSide(conflict, key);
		out.push({ side: key, removed: result.removed });
		if (result.empty) empty.push(key);
	}
	const ending = empty.length && conflict.status === "active"
		? { winner: empty.length === SIDES.length ? "none" : otherSide(empty[0]), reason: "spycraft.conflict.fleet.sideOut" }
		: null;
	return { out, ending };
}

/**
 * Take participants out of every other active chase that holds them (p366–367): a chain's hunter is in two pairs.
 * For a caller inside the conflict queue, which saves `conflict` itself; the others are saved here, and their cards
 * and endings posted.
 * @param {object} conflict The one the caller has changed.
 * @param {string[]} uuids
 */
export async function takeOutElsewhere(conflict, uuids) {
	const others = Object.values(allConflicts()).filter((entry) => entry.id !== conflict.id && entry.type === "chase" && entry.status === "active");
	const changed = [];
	for (const other of others) {
		const result = takeOutOfChase(other, uuids);
		if (!result.out.length) continue;
		if (result.ending) markEnded(other, result.ending.winner);
		changed.push({ other, result });
	}
	if (!changed.length) return;
	await save(...changed.map(({ other }) => other));
	for (const { other, result } of changed) await postTakenOut(other, result);
}

/**
 * Post what taking participants out did, and the ending it brought.
 * @param {object} conflict
 * @param {ReturnType<typeof takeOutOfChase>} result
 * @param {string} [reason] Why, as a line.
 */
export async function postTakenOut(conflict, { out, ending }, reason = "") {
	if (!out.length) return;
	const lines = [
		...(reason ? [{ text: reason }] : []),
		...out.map(({ side, removed }) => ({
			text: t("spycraft.conflict.fleet.out", { names: removed.map(actorOf).filter(Boolean).map((actor) => actor.name).join(", "), side: sideName(conflict, side) }),
			tone: "bad"
		}))
	];
	await postConflictCard(conflict, { title: t("spycraft.conflict.fleet.outTitle"), lines });
	if (ending) await postEnding(conflict, ending);
}

/**
 * Take a crashed vehicle or runner out of every active chase they're in (p367), through the active GM. A vehicle
 * takes its driver and those aboard with it. Not from inside the conflict queue, which would wait on itself.
 * @param {Actor} actor
 * @param {string} [reason]
 */
export async function leaveChases(actor, reason = "") {
	if (!actor?.uuid) return;
	for (const conflict of chasesHolding(actor.uuid)) await conflictAction("outOfChase", { id: conflict.id, uuid: actor.uuid, reason });
}

/**
 * The active chases a vehicle or character is on a side of.
 * @param {string} uuid
 * @returns {object[]}
 */
function chasesHolding(uuid) {
	return Object.values(getSetting(SETTINGS.conflicts) ?? {}).filter((conflict) => conflict.type === "chase" && conflict.status === "active"
		&& SIDES.some((key) => standsFor(conflict.sides[key]).has(uuid)));
}

/**
 * Who a side's own Ratings and checks are read from: its vehicles, their drivers, its roller and helpers.
 * @param {object} side
 * @returns {Set<string>}
 */
const standsFor = (side) => new Set([...sideVehicles(side), ...sideDrivers(side), side?.roller, ...(side?.helpers ?? []), ...(side?.actors ?? [])].filter(Boolean));

/**
 * The participants on foot of a chase side, who can be stopped where they are (p367).
 * @param {object} side
 * @returns {string[]}
 */
const runnersOf = (side) => (sideVehicles(side).length ? [] : [side.roller, ...(side.helpers ?? [])].filter(Boolean));

Object.assign(HANDLERS, {
	/**
	 * A vehicle or runner is out of a chase (p367): after a crash, from the client that played it out, or the GC's
	 * answer to "out of the chase?". A player's client may only take out what its user owns.
	 */
	outOfChase: {
		async run(conflict, { uuid, reason = "" }, user) {
			if (conflict.type !== "chase" || conflict.status !== "active") return null;
			const actor = actorOf(uuid);
			if (!actor) return null;
			if (!user.isGM && !actor.testUserPermission(user, "OWNER")) return { warning: "spycraft.conflict.notYourSide" };
			const uuids = actor.type === "vehicle" ? [actor.uuid, ...aboardOf(actor).map((entry) => entry.uuid)] : [actor.uuid];
			const result = takeOutOfChase(conflict, uuids);
			if (!result.out.length) return null;
			if (result.ending) markEnded(conflict, result.ending.winner);
			await save(conflict);
			await postTakenOut(conflict, result, String(reason ?? ""));
			return null;
		}
	},

	/** Read a conflict's sides afresh from their documents (refreshSide), when one of them changes (M158). */
	refreshSides: {
		gm: true,
		async run(conflict) {
			if (conflict.status !== "active") return null;
			const changed = SIDES.map((key) => refreshSide(conflict, key)).some(Boolean);
			if (changed) await save(conflict);
			return null;
		}
	},

	/** Let go of a Rating the GC typed, back to what the side's documents say (M158). */
	useDocument: {
		gm: true,
		async run(conflict, { path }) {
			const match = /^sides\.([ab])\.(stats\.(\w+)|computer)$/.exec(String(path ?? ""));
			if (!match) return null;
			const side = conflict.sides[match[1]];
			const stat = match[3] ?? "computer";
			side.typed = { ...(side.typed ?? {}) };
			delete side.typed[stat];
			refreshSide(conflict, match[1]);
			await save(conflict);
			return null;
		}
	}
});

/** The conflicts whose sides wait to be read again, so a burst of updates reads them once. */
const pendingRefresh = new Map();

/** What this client has already asked the GC about, as "conflict|participant|why". */
const asked = new Set();

/**
 * Read a conflict's sides again soon.
 * @param {string} id
 */
function refreshSoon(id) {
	clearTimeout(pendingRefresh.get(id));
	pendingRefresh.set(id, setTimeout(() => {
		pendingRefresh.delete(id);
		conflictAction("refreshSides", { id }).catch((error) => console.error(error));
	}, 150));
}

/**
 * Ask the GC whether a chase participant who can't go on is out of the chase (p367, p292–293).
 * @param {object} conflict
 * @param {Actor} actor
 * @param {"immobilized"|"runner"} why
 */
async function askOut(conflict, actor, why) {
	const key = `${conflict.id}|${actor.uuid}|${why}`;
	if (asked.has(key)) return;
	asked.add(key);
	const words = { name: foundry.utils.escapeHTML(actor.name), conflict: foundry.utils.escapeHTML(conflict.name) };
	const yes = await spycraftDialog.confirm({
		window: { title: t("spycraft.conflict.fleet.askTitle"), icon: "fa-solid fa-flag-checkered" },
		content: `<p>${t(`spycraft.conflict.fleet.ask.${why}`, words)}</p>`
	});
	if (yes) await conflictAction("outOfChase", { id: conflict.id, uuid: actor.uuid, reason: t(`spycraft.conflict.fleet.why.${why}`, { name: actor.name }) });
}

/**
 * On the active GM's client, when an actor or what it holds changes: the conflicts it takes part in read their sides
 * again, and a chase participant who can't go on is asked about. A destroyed vehicle in a chase is moving, so it
 * crashes, and its crash takes it out (module/actions/vehicles.js).
 * @param {Actor|null|undefined} actor
 */
function onActorChanged(actor) {
	if (!actor?.uuid || game.users.activeGM !== game.user) return;
	for (const conflict of Object.values(getSetting(SETTINGS.conflicts) ?? {})) {
		if (conflict.status !== "active") continue;
		if (!SIDES.some((key) => standsFor(conflict.sides[key]).has(actor.uuid))) continue;
		refreshSoon(conflict.id);
		if (conflict.type !== "chase") continue;
		const vehicle = actor.type === "vehicle" && SIDES.some((key) => sideVehicles(conflict.sides[key]).includes(actor.uuid));
		const runner = !vehicle && SIDES.some((key) => runnersOf(conflict.sides[key]).includes(actor.uuid));
		if (!vehicle && !runner) continue;
		const why = cantGoOn({
			vehicle, state: actor.system?.state, immobilized: Boolean(actor.system?.immobilized),
			statuses: actor.system?.conditionEffects?.active ?? [...(actor.statuses ?? [])]
		});
		if (why === "immobilized" || why === "runner") askOut(conflict, actor, why).catch((error) => console.error(error));
	}
}

/** Called during init. */
export function registerFleet() {
	Hooks.on("updateActor", (actor) => onActorChanged(actor));
	for (const hook of ["createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
		Hooks.on(hook, (document) => onActorChanged(document.parent?.documentName === "Actor" ? document.parent : document.parent?.parent));
	}
}
