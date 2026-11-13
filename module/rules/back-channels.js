/**
 * M91: back channels. Pure parts; module/actions/back-channels.js is the Foundry side.
 *
 * - Sources (Sleuth, p47): a Request check made through informants, outside Faction channels. It spends the Reserve
 *   pick but no action dice, adds the class level in place of the career level, and ignores the organization's Tools
 *   and Sites. Sources I asks for a dossier, Sources II for skill training too (even outside the Intel Phase), and
 *   Sources III for legal immunity too. Its uses are the starting action dice a session.
 * - Skill training may only be gained in the Intel Phase (p284; module/rules/resources.js pickAllowedNow), save
 *   through Sources II.
 * - Total Control (p211): in the Intel Phase, one member of the team raises the mission's Caliber by 1, and discards 2
 *   action dice at the start of every session until the mission ends.
 *
 * Page numbers are PDF page indexes (printed page + 2).
 */
import { gearKindOf } from "./gear-kinds.js";

/** What each stage of Sources may ask for (p47): a dossier, then skill training, then legal immunity. */
const SOURCES_STAGES = Object.freeze([
	Object.freeze(["dossier"]),
	Object.freeze(["dossier", "skillTraining"]),
	Object.freeze(["dossier", "skillTraining", "immunity"])
]);

/** Every kind Sources may ask for, in its stages' order. */
export const SOURCES_KINDS = SOURCES_STAGES.at(-1);

/** The gear category each one's pick comes from: a dossier and legal immunity are Tradecraft, skill training a Resource (p236, p282). */
export const SOURCES_CATEGORIES = Object.freeze({ dossier: "T", skillTraining: "R", immunity: "T" });

/** Consulting the sources takes 1 hour, in person or by phone (p47). */
export const SOURCES_HOURS = 1;

/**
 * The kinds a stage of Sources may ask for (p47): Sources I to III, at least I and at most III.
 * @param {number} stage The ability's numeral.
 * @returns {readonly string[]}
 */
export function sourcesKinds(stage) {
	const index = Math.max(1, Math.min(SOURCES_STAGES.length, Math.trunc(Number(stage) || 1))) - 1;
	return SOURCES_STAGES[index];
}

/**
 * What a gear pick is as Sources reads it: a dossier by its name, skill training or legal immunity by its kind
 * (module/rules/gear-kinds.js), or null for anything else.
 * @param {{name?: string, gearKind?: string}} item
 * @returns {"dossier"|"skillTraining"|"immunity"|null}
 */
export function sourcesKindOf({ name = "", gearKind = "" } = {}) {
	if (gearKind === "none") return null;
	const { resourceKind } = gearKindOf(gearKind ?? "", name);
	if (resourceKind === "skillTraining" || resourceKind === "immunity") return resourceKind;
	return /^\s*dossier\b/i.test(String(name ?? "")) ? "dossier" : null;
}

/**
 * The Request check bonus through Sources (p47): the class level is added in place of the career level.
 * @param {{request: number, careerLevel: number, classLevel: number}} input The agent's Request bonus (career level +
 *   Cha modifier, p221) and levels.
 * @returns {number}
 */
export function sourcesBonus({ request, careerLevel, classLevel }) {
	return (Number(request) || 0) - (Number(careerLevel) || 0) + Math.max(0, Number(classLevel) || 0);
}

/* -------------------------------------------- */
/*  Total Control                                */
/* -------------------------------------------- */

/** Total Control's rise and its price (p211): the Caliber goes up 1, and 2 action dice go each session. */
export const TOTAL_CONTROL = Object.freeze({ rise: 1, discard: 2 });

/**
 * Whether the team may still take Total Control's rise this mission (p211): only in the Intel Phase, once a mission,
 * and while the Caliber has room to rise.
 * @param {{intelPhase: boolean, taken: boolean, caliber: number, maxCaliber: number}} input `taken`: a member of the
 *   team took it this mission already.
 * @returns {"intelOnly"|"taken"|"maxCaliber"|null} Why not, or null when it may.
 */
export function totalControlRefusal({ intelPhase, taken, caliber, maxCaliber }) {
	if (!intelPhase) return "intelOnly";
	if (taken) return "taken";
	if ((Number(caliber) || 0) + TOTAL_CONTROL.rise > maxCaliber) return "maxCaliber";
	return null;
}

/** The flag on the team member who pays for Total Control's rise: {mission}. */
export const PLEDGE_FLAG = "totalControl";


/**
 * What Total Control's discard takes from a pool (p211): 2 dice, each 2 d6 in a pool past a d12 (Fortune Favors the
 * Bold, p191).
 * @param {number} [perGain=1] The pool's `actionDice.perGain`.
 * @returns {number}
 */
export const discardCount = (perGain = 1) => TOTAL_CONTROL.discard * (Number(perGain) || 1);

/**
 * An agent's action dice after Total Control's discard (p211): 2 dice fewer, never under 0.
 * @param {number} dice
 * @param {number} [perGain=1] The pool's `actionDice.perGain`.
 * @returns {number}
 */
export const afterDiscard = (dice, perGain = 1) => Math.max(0, (Number(dice) || 0) - discardCount(perGain));
