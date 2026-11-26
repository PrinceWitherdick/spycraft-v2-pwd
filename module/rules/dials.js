/**
 * The fight's dials (M156): world settings that turn some of the system's automation down, each to enforce, warn or
 * off. The book leaves these calls to the GC: the round's budget of actions (p325), movement (p327–328), who may act
 * (p342–344), flat-footed at the start (p325) and how much the chat log is told. Pure: the settings are read by
 * module/actions/dials.js and passed in.
 */
import { spendAction } from "./initiative.js";

/** A dial's levels, strictest first. */
export const DIAL_LEVELS = Object.freeze(["enforce", "warn", "off"]);

/** Who sees a note for each Aim, Brace, Press and the like: everyone, the GC only, or nobody. */
export const NOTE_LEVELS = Object.freeze(["all", "gm", "none"]);

/**
 * A dial's level, or the fallback for a value it can't take.
 * @param {unknown} value
 * @param {"enforce"|"warn"|"off"} [fallback="enforce"]
 * @returns {"enforce"|"warn"|"off"}
 */
export const dialLevel = (value, fallback = "enforce") => (DIAL_LEVELS.includes(value) ? value : fallback);

/**
 * What a dial does with a problem: refuse it, warn of it, or let it pass.
 * @param {"enforce"|"warn"|"off"} level
 * @param {boolean} problem Whether there's anything to refuse.
 * @returns {"refuse"|"warn"|"pass"}
 */
export function dialVerdict(level, problem) {
	if (!problem) return "pass";
	const known = dialLevel(level);
	return known === "enforce" ? "refuse" : known === "warn" ? "warn" : "pass";
}

/**
 * Whether taking an action of this time would go past the round's budget (p325, Table 5.15), for the budget dial's
 * enforce level. A free action never does: its count in a surprise round is warned of as it's taken, not refused.
 * @param {object} input As spendAction's.
 * @param {number} input.spent
 * @param {number} [input.actions]
 * @param {"free"|"half"|"full"|"round"} input.time
 * @param {{halves: number, oneAction: boolean, surpriseActions?: number}} input.budget
 * @returns {boolean}
 */
export function budgetRefuses({ spent, actions = 0, time, budget }) {
	if (!time || time === "free") return false;
	return spendAction({ spent, actions, time, budget }).over;
}

/**
 * The level of the can't-act refusal (p342–344) for this actor and user: the dial covers the GC acting for a character
 * no player owns; anyone else is always refused.
 * @param {object} input
 * @param {boolean} input.gm The user is a GC.
 * @param {boolean} input.playerOwned A player owns the character.
 * @param {unknown} input.setting The dial's value.
 * @returns {"enforce"|"warn"|"off"}
 */
export const cantActLevel = ({ gm, playerOwned, setting }) => (gm && !playerOwned ? dialLevel(setting) : "enforce");

/**
 * How an action's chat note goes out at a level of the notes dial.
 * @param {unknown} level
 * @returns {{post: boolean, mode: "gm"|null}} `mode` null keeps the note's own mode.
 */
export function noteMode(level) {
	if (level === "none") return { post: false, mode: null };
	if (level === "gm") return { post: true, mode: "gm" };
	return { post: true, mode: null };
}

/**
 * Whether a move is free of the round's movement limits and doesn't count against them: off the character's own turn
 * in a started fight, with the "off-turn moves are free" tick on.
 * @param {object} input
 * @param {boolean} input.free The tick.
 * @param {boolean} input.started The fight has started.
 * @param {boolean} input.ownTurn It's the character's turn.
 * @returns {boolean}
 */
export const offTurnFree = ({ free, started, ownTurn }) => Boolean(free && started && !ownTurn);

/**
 * What a fight's start does about flat-footed (p325) at a level of its dial: enforce makes everyone flat-footed, warn
 * leaves them as they are and tells the GC who would be, off does neither.
 * @param {unknown} level
 * @returns {{apply: boolean, tell: boolean}}
 */
export function flatFootedPlan(level) {
	const known = dialLevel(level);
	return { apply: known === "enforce", tell: known === "warn" };
}
