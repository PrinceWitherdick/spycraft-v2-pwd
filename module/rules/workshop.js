/**
 * M84: fixing, building and taking things apart. Pure parts with no Foundry dependency; module/actions/workshop.js is
 * the Foundry side, and module/rules/check-card.js, module/actions/check.js, module/actions/repair.js and
 * module/actions/building.js read what's here. Page numbers are PDF pages (printed page + 2).
 * - Manual Adjustment (Wheelman, p52–53): a failed Mechanics check that may be retried succeeds after a whack, a half
 *   action, when its DC is no higher than the class levels + 20, at the lowest grade of success. It may follow an
 *   error, but not one activated as a critical failure. From Level 11 it covers Electronics checks, and from Level 19
 *   Security checks.
 * - Weapon Focus (p178): Build, Modify and Repair checks on weapons the proficiency covers are 10 easier, never under
 *   DC 5.
 * - Breakdown (Inventor, p78): a Disable check's time is read off Table 2.8 at the item's Complexity 10 lower.
 * - False Start (p202): a failed unopposed check with the chosen feat's skills that takes longer than 1 round may be
 *   stopped and begun again at Table 3.1's restart point, spending only half its money (rounded down).
 */

import { registerCardChange } from "./card-changes.js";
import { CHECK_UNIT_SECONDS } from "./check-time.js";
import { rescuedOutcome } from "./sure-success.js";
import { TIME_UNITS } from "./time.js";
import { VEHICLE_WEAPON_TYPES, WEAPON_CATEGORIES } from "./weapons.js";

/* -------------------------------------------- */
/*  Manual Adjustment (p52–53)                   */
/* -------------------------------------------- */

/** What the class levels are added to for the highest DC a whack beats (p53). */
export const WHACK_OVER = 20;

/** The skills a whack covers, and the class level each needs (p52–53). */
export const WHACK_SKILLS = Object.freeze({ mechanics: 2, electronics: 11, security: 19 });

/**
 * The ability a resolved rule comes from: its ref up to the rule's own id (module/rules/feat-rules.js sourceRules).
 * @param {{ref?: string}} rule
 * @returns {string}
 */
const sourceOf = (rule) => {
	const ref = String(rule.ref ?? "");
	return ref.includes("/") ? ref.slice(0, ref.lastIndexOf("/")) : ref;
};

/**
 * The class levels a whack adds 20 to on a check with a skill (p53), 0 when no rule with a use left covers the skill.
 * The levels of every class granting Manual Adjustment add up, each counted once however many skills its rules cover,
 * so a Level 11 Wheelman's Electronics whack also counts a cross-class copy that covers only Mechanics.
 * @param {object[]} rules The character's resolved rules (module/rules/feat-rules.js sourceRules).
 * @param {string} skill
 * @param {(rule: object) => number} [usesLeft] Uses left of a rule with `uses`.
 * @returns {number}
 */
export function whackLevels(rules, skill, usesLeft = () => Infinity) {
	const granted = (rules ?? []).filter((rule) => rule.kind === "effect" && rule.key === "manualAdjustment" && usesLeft(rule) > 0);
	if (!granted.some((rule) => [rule.when?.skill ?? []].flat().includes(skill))) return 0;
	const levels = new Map();
	for (const rule of granted) levels.set(sourceOf(rule), Math.max(levels.get(sourceOf(rule)) ?? 0, Number(rule.value) || 0));
	return [...levels.values()].reduce((sum, level) => sum + level, 0);
}

/**
 * Whether a card may still be whacked (p52–53): a skill check, not a save, an attack or a Knowledge check, that failed
 * against a DC no higher than its limit, may be retried, and hasn't been whacked yet. An error may be whacked, but not
 * once dice have been spent to activate it as a critical failure.
 * @param {object|null} state The card's state: `manualAdjustment` is the highest DC a whack beats.
 * @param {{success: boolean|null, criticalFailure?: boolean}|null} outcome Its outcome before any whack.
 * @returns {boolean}
 */
export function whackDue(state, outcome) {
	// A failure already carried out on the card (its Apply pressed) stays as it is.
	if (!state?.manualAdjustment || state.whacked || !state.retryable || state.apply?.applied) return false;
	if (state.attack || state.save || state.knowledge || state.initiative || state.dc == null) return false;
	if (!outcome || outcome.success !== false || outcome.criticalFailure || state.errorActivated || state.errorDice > 0) return false;
	return Number(state.dc) <= Number(state.manualAdjustment);
}

// Manual Adjustment's whack: the failure is reversed at the lowest grade, once (p52–53; M84). The roller's owner asks
// for it; the button (module/actions/workshop.js) spends the use and the half action.
registerCardChange({
	type: "whack",
	player: true,
	order: 10,
	allowed: (state, outcome, { ownsRoller }) => ownsRoller && whackDue(state, outcome),
	apply: (state, change, outcome) => (whackDue(state, outcome) ? { ...state, whacked: true } : null)
});

/**
 * A whacked check's outcome (p53): the lowest grade of success, its result counted as the DC, and no error left to
 * activate.
 * @template {{result: number}} Outcome
 * @param {Outcome} outcome
 * @param {number} dc
 * @returns {Outcome & {success: true, rescued: true, whacked: true, error: false}}
 */
export const whackedOutcome = (outcome, dc) => ({ ...rescuedOutcome(outcome, dc), error: false, whacked: true });

/* -------------------------------------------- */
/*  Weapon Focus (p178)                          */
/* -------------------------------------------- */

/** What Weapon Focus takes off the DC, and the lowest it goes (p178). */
export const WEAPON_FOCUS_DC = Object.freeze({ cut: 10, min: 5 });

/**
 * The proficiency a weapon's category falls under (Table 4.77, p301), or null for one the table doesn't list. A vehicle
 * weapon's type decides it instead (p299–300): a bomb is Indirect Fire, a missile or torpedo Guided.
 * @param {{type?: string, system?: {category?: string, subCategory?: string}}|null} item
 * @returns {string|null}
 */
export function weaponProficiency(item) {
	if (item?.type !== "weapon") return null;
	const category = item.system?.category;
	const vehicle = category === "vehicle" ? VEHICLE_WEAPON_TYPES[item.system?.subCategory] : null;
	return (vehicle ?? WEAPON_CATEGORIES[category])?.proficiency ?? null;
}

/**
 * A Build, Modify or Repair check's DC on a weapon (p178): 10 lower, at least 5, when Weapon Focus covers its
 * proficiency. A DC already under 5 stays as it is.
 * @param {number|null} dc
 * @param {string|null} proficiency The weapon's, from weaponProficiency.
 * @param {string[]} [focused=[]] The proficiencies the character's Weapon Focus feats cover.
 * @returns {{dc: number|null, focused: boolean}}
 */
export function focusedWorkDc(dc, proficiency, focused = []) {
	if (dc == null || !Number.isFinite(Number(dc)) || !proficiency || !(focused ?? []).includes(proficiency)) return { dc, focused: false };
	const value = Number(dc);
	return { dc: Math.min(value, Math.max(WEAPON_FOCUS_DC.min, value - WEAPON_FOCUS_DC.cut)), focused: true };
}

/* -------------------------------------------- */
/*  Breakdown (p78)                              */
/* -------------------------------------------- */

/**
 * The Complexity DC a check's time is read at on Table 2.8 (p104): the item's, moved by a rule such as Breakdown's
 * −10 (p78), and never below 0. Table 2.8 reads anything under 15 at its first row.
 * @param {number|null} dc The item's Complexity DC.
 * @param {number} [shift=0]
 * @returns {number|null}
 */
export function timeComplexity(dc, shift = 0) {
	if (dc == null || !Number.isFinite(Number(dc))) return null;
	return Math.max(0, Number(dc) + (Number(shift) || 0));
}

/* -------------------------------------------- */
/*  False Start (p202)                           */
/* -------------------------------------------- */

/**
 * Table 3.1: False Start Timing (p202). Each row is the longest standard time it covers, in seconds, and the restart
 * point: the next round, minute, 10 minutes, hour, day, week or month.
 */
export const FALSE_START_TIMING = Object.freeze([
	Object.freeze({ upTo: TIME_UNITS.minute, restart: "round" }),
	Object.freeze({ upTo: 10 * TIME_UNITS.minute, restart: "minute" }),
	Object.freeze({ upTo: TIME_UNITS.hour, restart: "tenMinutes" }),
	Object.freeze({ upTo: TIME_UNITS.day, restart: "hour" }),
	Object.freeze({ upTo: TIME_UNITS.week, restart: "day" }),
	Object.freeze({ upTo: TIME_UNITS.month, restart: "week" }),
	Object.freeze({ upTo: TIME_UNITS.year, restart: "month" })
]);

/** Seconds in each unit a check's time may be told in. */
const UNIT_SECONDS = Object.freeze({ ...CHECK_UNIT_SECONDS, round: TIME_UNITS.round, week: TIME_UNITS.week, year: TIME_UNITS.year });

/**
 * A check's time in seconds, or null when it isn't known: none listed, one that varies, or a unit not counted.
 * @param {{count?: number|null, unit?: string}|null} time As module/rules/checks.js checkTime gives it.
 * @returns {number|null}
 */
export function timeSeconds(time) {
	if (time?.count == null || !(time.unit in UNIT_SECONDS)) return null;
	return Number(time.count) * UNIT_SECONDS[time.unit];
}

/**
 * Where a failed check may begin again under False Start (Table 3.1, p202): only one taking longer than 1 round, and
 * no longer than a year. Null otherwise.
 * @param {{count?: number|null, unit?: string}|null} time
 * @returns {"round"|"minute"|"tenMinutes"|"hour"|"day"|"week"|"month"|null}
 */
export function falseStartPoint(time) {
	const seconds = timeSeconds(time);
	if (seconds == null || seconds <= TIME_UNITS.round) return null;
	return FALSE_START_TIMING.find((row) => seconds <= row.upTo)?.restart ?? null;
}

/**
 * What an aborted check spends of its money or materials (p202): half, rounded down.
 * @param {number} cost
 * @returns {number}
 */
export const falseStartCost = (cost) => Math.floor(Math.max(0, Number(cost) || 0) / 2);

/**
 * Whether a card's check may be stopped and begun again under False Start (p202): one the rule covers, unopposed
 * (against a DC, not marked opposed, outside a contest, a Dramatic Conflict or a Complex Task), failed, and taking
 * longer than 1 round.
 * @param {object|null} state The card's state; `falseStart` is set when the roller's False Start covers the skill.
 * @param {{success: boolean|null}|null} outcome
 * @returns {boolean}
 */
export function falseStartDue(state, outcome) {
	if (!state?.falseStart || state.attack || state.save || state.knowledge || state.initiative) return false;
	if (state.opposed || state.contest || state.conflict || state.complexTask || state.dc == null) return false;
	return outcome?.success === false && falseStartPoint(state.time) !== null;
}
