/**
 * Starting and keeping conflicts (M161): who the new-conflict dialog puts on each side, the type's own setup it asks
 * for, a quick or quiet start, the Lead that follows the setup until the first reveal, ended conflicts kept out of the
 * tabs, and a slow conflict's next round on the game clock. Pure, with no Foundry globals.
 */
import { matchesSearch as rowMatches } from "./catalog.js";
import { sideOf } from "./conflicts.js";

/**
 * The few setup fields each type's dialog asks for, before the first round (p366, p371, p377, p382, p385, p389). The
 * rest stay in the GC's drawer.
 */
export const DIALOG_SETUP = Object.freeze({
	chase: Object.freeze(["room"]),
	brainwashing: Object.freeze(["approach"]),
	hacking: Object.freeze(["access", "security"]),
	infiltration: Object.freeze(["approach"]),
	interrogation: Object.freeze(["force", "risk", "repeat"]),
	manhunt: Object.freeze(["radius", "authority", "notoriety"]),
	seduction: Object.freeze([])
});

/**
 * What must hold before a type of conflict can start at all, for the dialog to say beside the type's setup. A manhunt
 * needs the Prey's whereabouts known within the last 24 hours (p384), and their location narrowed to a single
 * continent or less (p385), which is the widest starting search area there is (MANHUNT_RADIUS).
 */
export const START_CONDITIONS = Object.freeze({
	manhunt: Object.freeze({ key: "spycraft.conflict.starting.conditions.manhunt", data: Object.freeze({ hours: 24 }) })
});

/**
 * The hint the dialog shows for a type's conditions.
 * @param {string} type
 * @returns {{key: string, data: object}|null} None for a type with no conditions of its own.
 */
export const startCondition = (type) => START_CONDITIONS[type] ?? null;

/** The types the dialog offers to settle the quick way at once (p366, p373, p382, p384): a chase only when mismatched. */
export const QUICK_TYPES = Object.freeze(["chase", "hacking", "interrogation", "manhunt"]);

/** The types that may start quietly, the Prey not knowing yet (a manhunt, p384). */
export const QUIET_TYPES = Object.freeze(["manhunt"]);

/** A round this long or longer is slow: the window shows when the next one is due on the game clock (seconds). */
export const SLOW_ROUND = 3600;

/** Next round on a round this long or longer asks before it moves the game clock (seconds). */
export const CLOCK_ASK = 86400;

/** The roles a candidate can take in the dialog, in the order the list sorts them. */
const ROLE_ORDER = Object.freeze(["predator", "predator2", "predator3", "predator4", "prey", ""]);

/**
 * The type's dialog setup as given, each value read as its default's kind; anything else is left out.
 * @param {string} type
 * @param {Record<string, unknown>|undefined} given The dialog's fields for the type.
 * @param {Record<string, unknown>} defaults The type's starting setup.
 * @returns {Record<string, unknown>}
 */
export function dialogSetup(type, given, defaults) {
	const setup = {};
	for (const key of DIALOG_SETUP[type] ?? []) {
		if (!given || !(key in given)) continue;
		const value = given[key];
		const fallback = defaults?.[key];
		if (typeof fallback === "boolean") setup[key] = value === true || value === "true" || value === "on";
		else if (typeof fallback === "number") {
			const number = Math.trunc(Number(value));
			if (Number.isFinite(number)) setup[key] = number;
		} else if (value != null && value !== "") setup[key] = String(value);
	}
	return setup;
}

/**
 * The role a candidate starts at in the dialog (M161 item 1): as asked by whoever opened it; then, for a side it left
 * empty, the GC's targets as the Prey and their controlled tokens as the Predator.
 * @param {string} uuid
 * @param {{controlled?: Iterable<string>, targeted?: Iterable<string>, preset?: {a?: string[], b?: string[]}}} from
 * @returns {string} "predator", "prey" or "".
 */
export function startRole(uuid, { controlled = [], targeted = [], preset = {} } = {}) {
	if ((preset.a ?? []).includes(uuid)) return "predator";
	if ((preset.b ?? []).includes(uuid)) return "prey";
	if (!preset.b?.length && [...targeted].includes(uuid)) return "prey";
	if (!preset.a?.length && [...controlled].includes(uuid)) return "predator";
	return "";
}

/**
 * The dialog's candidates in order: those given a side first (Predator, the other hunters, then Prey), then those on
 * the scene, then by name.
 * @param {{name: string, role?: string, onScene?: boolean}[]} candidates
 * @returns {object[]} A new array.
 */
export function sortCandidates(candidates) {
	const rank = (role) => {
		const index = ROLE_ORDER.indexOf(role ?? "");
		return index < 0 ? ROLE_ORDER.length : index;
	};
	return [...candidates].sort((a, b) => rank(a.role) - rank(b.role) || Number(Boolean(b.onScene)) - Number(Boolean(a.onScene))
		|| String(a.name).localeCompare(String(b.name)));
}

/**
 * Whether a name matches the dialog's search: every word typed is in it, whatever the case (the catalog's search).
 * @param {string} name
 * @param {string} query
 * @returns {boolean}
 */
export const matchesSearch = (name, query) => rowMatches(String(name ?? "").toLowerCase(), query);

/**
 * A chase out of a fight (M161 item 4): the combat's sides as the dialog's, the team and its friends as the Predator
 * and those hostile to it as the Prey. The GC swaps them as the story has it. Neutrals sit out.
 * @param {{uuid: string, disposition: number, players?: boolean}[]} combatants Disposition as a token's: 1 friendly,
 *   0 neutral, -1 hostile; `players` when a player owns it.
 * @returns {{a: string[], b: string[]}}
 */
export function combatSides(combatants) {
	const a = [];
	const b = [];
	for (const { uuid, disposition, players } of combatants ?? []) {
		if (!uuid || a.includes(uuid) || b.includes(uuid)) continue;
		if (players || disposition > 0) a.push(uuid);
		else if (disposition < 0) b.push(uuid);
	}
	return { a, b };
}

/**
 * Whether the Lead still follows the rules' suggestion as the setup changes (M161 item 2): from the dialog until the
 * first round is revealed, unless the GC set it by hand.
 * @param {object} conflict
 * @returns {boolean}
 */
export const leadFollows = (conflict) => conflict?.leadFollows === true && conflict.status === "active" && conflict.round === 1 && conflict.step === "choose";

/**
 * When a slow conflict's next round is due on the game clock (M161 item 5): its round's start plus its length, for a
 * round of an hour or more. Null when it isn't slow, isn't running, or runs alongside a combat.
 * @param {object} conflict
 * @returns {number|null} World seconds.
 */
export function nextRoundDue(conflict) {
	const seconds = Number(conflict?.duration);
	const started = Number(conflict?.roundStarted);
	if (conflict?.status !== "active" || conflict.combat || !Number.isFinite(started) || !Number.isFinite(seconds) || seconds < SLOW_ROUND) return null;
	return started + seconds;
}

/**
 * Whether Next round asks the GC before it moves the game clock (M161 item 5): the round is a day or more, and the
 * clock would move.
 * @param {object} conflict
 * @param {boolean} advancesTime The world's conflictAdvancesTime setting.
 * @returns {boolean}
 */
export const asksClock = (conflict, advancesTime) => Boolean(advancesTime) && !conflict?.combat && (Number(conflict?.duration) || 0) >= CLOCK_ASK;

/**
 * Whether a side is kept in the dark (M161 item 6): a quiet start's Prey, until the GC lifts it.
 * @param {object} conflict
 * @param {string} side
 * @returns {boolean}
 */
export const inTheDark = (conflict, side) => Boolean(conflict?.quiet) && conflict.status === "active" && side === sideOf(conflict, "prey");

/**
 * The window's tabs and its list of ended conflicts (M161 item 5): running conflicts and those whose ending still waits
 * on its winner are tabs; the rest are listed apart.
 * @param {object[]} conflicts In the window's order.
 * @param {(conflict: object) => boolean} unsettled
 * @returns {{tabs: object[], ended: object[]}}
 */
export function splitEnded(conflicts, unsettled) {
	const tabs = [];
	const ended = [];
	for (const conflict of conflicts) (conflict.status === "active" || unsettled(conflict) ? tabs : ended).push(conflict);
	return { tabs, ended };
}

/**
 * The ended conflicts New Mission clears (M161 item 5): those with no change still waiting for the GC.
 * @param {object[]} conflicts
 * @returns {string[]} Their ids.
 */
export const clearedOnNewMission = (conflicts) => (conflicts ?? [])
	.filter((conflict) => conflict?.status === "ended" && !(conflict.changes ?? []).some((change) => !change.status))
	.map((conflict) => conflict.id);

/**
 * The conflicts a delete takes (M161 item 5): a group's pairs together.
 * @param {object[]} conflicts Every conflict.
 * @param {object} conflict The one deleted.
 * @returns {string[]} Their ids.
 */
export function deletedWith(conflicts, conflict) {
	if (!conflict) return [];
	if (!conflict.group?.id) return [conflict.id];
	return (conflicts ?? []).filter((entry) => entry?.group?.id === conflict.group.id).map((entry) => entry.id);
}

/**
 * The dialog's memory (M161 item 7) with this start remembered: by type, the sides' labels and the dialog's setup.
 * @param {Record<string, object>|undefined} memory
 * @param {{type: string, labels?: {predator?: string, prey?: string}, setup?: object}} start
 * @returns {Record<string, object>} A new object.
 */
export function rememberStart(memory, { type, labels = {}, setup = {} }) {
	return {
		...(memory ?? {}),
		[type]: { labels: { predator: String(labels.predator ?? ""), prey: String(labels.prey ?? "") }, setup: { ...setup } }
	};
}

/**
 * What the dialog remembers of the last conflict of a type, or null.
 * @param {Record<string, object>|undefined} memory
 * @param {string} type
 * @returns {{labels: {predator: string, prey: string}, setup: object}|null}
 */
export const lastStart = (memory, type) => memory?.[type] ?? null;
