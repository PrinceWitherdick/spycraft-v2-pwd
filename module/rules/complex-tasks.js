import { wholeNumber } from "./modifiers.js";
/**
 * Complex Tasks (p101–102): a long job broken into 2–10 Challenges, each one
 * skill check, done in order. A success completes 1 Challenge and a critical
 * success 2; a failure makes no progress and may raise the error range of the
 * ones after it; a critical failure undoes as many completed Challenges as
 * the dice spent on it, and below 0 the task fails for good. Under pressure,
 * each Challenge first needs a Resolve (Con) check against its DC: a critical
 * success ends the pressure checks for the task, a failure costs 1d6 stress,
 * and a critical failure adds 1 to the error range of every later Challenge.
 *
 * Progress is always worked out again from the task's cards in the order
 * they were rolled, so a die boosting one later still counts.
 */

/** How many Challenges a task usually has (p101); the GC may set more for "extremely involved" work. */
export const CHALLENGES = Object.freeze({ min: 2, max: 10, most: 20 });

/** What a failed pressure check costs (p102). */
export const PRESSURE_STRESS = "1d6";

/** What a critically failed pressure check adds to each later Challenge's error range (p102). */
export const PRESSURE_ERROR = 1;

/** How much a failed Challenge may raise the error range of the ones after it, at the GC's choice (p101). */
export const ERROR_RISES = Object.freeze([0, 1, 2]);

/**
 * @typedef {object} TaskResult
 * @property {"challenge"|"pressure"} kind
 * @property {boolean|null} success      Null while the check has no DC yet.
 * @property {boolean} [critical]
 * @property {boolean} [criticalFailure]
 * @property {number} [errorDice]        Dice spent activating a critical failure.
 */

/**
 * @typedef {object} TaskProgress
 * @property {number} done          Challenges completed.
 * @property {number} need
 * @property {boolean} complete
 * @property {boolean} failed       Undone below 0: the task may not be tried again.
 * @property {boolean} immune       A critical success on a pressure check ended them.
 * @property {number} errorIncrease What the next Challenge's error range rises by.
 * @property {"pressure"|"challenge"|null} next What to roll next, or null once it's over.
 * @property {number} pending       Checks that still wait for a DC.
 */

/**
 * Where a Complex Task stands after its checks so far.
 * @param {object} task
 * @param {number} task.need          Challenges it needs.
 * @param {boolean} [task.pressure=false]
 * @param {number} [task.errorRise=0] What each failed Challenge adds to the error range after it.
 * @param {TaskResult[]} results      In the order they were rolled.
 * @returns {TaskProgress}
 */
export function taskProgress({ need, pressure = false, errorRise = 0 }, results) {
	const total = Math.max(1, Math.trunc(need) || 1);
	const progress = { done: 0, need: total, complete: false, failed: false, immune: false, errorIncrease: 0, next: null, pending: 0 };
	let cleared = false;
	for (const result of results ?? []) {
		if (progress.complete || progress.failed) break;
		if (result.success == null) {
			progress.pending += 1;
			continue;
		}
		if (result.kind === "pressure") {
			if (!pressure || progress.immune) continue;
			if (result.success) cleared = true;
			if (result.critical) progress.immune = true;
			if (result.criticalFailure) progress.errorIncrease += PRESSURE_ERROR;
			continue;
		}
		progress.done += challengeDelta(result);
		if (!result.success) progress.errorIncrease += wholeNumber(errorRise);
		cleared = false;
		if (progress.done < 0) progress.failed = true;
		else if (progress.done >= total) progress.complete = true;
	}
	progress.done = Math.max(0, Math.min(total, progress.done));
	if (!progress.complete && !progress.failed) progress.next = pressure && !progress.immune && !cleared ? "pressure" : "challenge";
	return progress;
}

/**
 * What one Challenge does to the count (p101–102): +2 for a critical
 * success, +1 for a success, nothing for a failure, and minus the dice
 * spent activating a critical failure. A check without a DC does nothing yet.
 * @param {TaskResult} result
 * @returns {number}
 */
export function challengeDelta(result) {
	if (result?.success == null) return 0;
	if (result.critical && result.success) return 2;
	if (result.success) return 1;
	if (result.criticalFailure) return -Math.max(1, Math.trunc(result.errorDice ?? 1));
	return 0;
}

/**
 * A Subplot's Complex Task after one of its Challenges changes (p56–59): the
 * count moves by the difference the card makes, and the Subplot completes at
 * its last Challenge or fails below 0. Its Challenges come one a mission, so
 * the count lives on the Subplot, not in the chat log. The count stays
 * between 0 and the Challenges needed, so a card may move it less than its
 * delta; `applied` is what it really moved, which is what undoing the card
 * takes back.
 * @param {object} input
 * @param {number} input.progress  Challenges completed so far.
 * @param {number} input.need
 * @param {number} input.before    What this card moved the count by before (0 if new).
 * @param {number} input.after     What it counts for now (0 if deleted).
 * @returns {{progress: number, completed: boolean, failed: boolean, applied: number}}
 */
export function subplotChallenge({ progress, need, before = 0, after = 0 }) {
	const without = progress - before;
	const total = without + after;
	const clamped = Math.max(0, Math.min(need, total));
	return { progress: clamped, completed: total >= need, failed: total < 0, applied: clamped - without };
}

/**
 * What a pressure check's own result costs the character (p102): 1d6 stress
 * on any failure.
 * @param {TaskResult} result
 * @returns {string|null} The stress dice, or null.
 */
export function pressureStress(result) {
	return result?.kind === "pressure" && result.success === false ? PRESSURE_STRESS : null;
}
