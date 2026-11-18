import { wholeNumber } from "./modifiers.js";
import { TIME_UNITS } from "./time.js";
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

/** The units a task's time limit is set in, in seconds (a round is 6). */
export const LIMIT_UNITS = Object.freeze(Object.fromEntries(["round", "minute", "hour", "day"].map((unit) => [unit, TIME_UNITS[unit]])));

/** Seconds a check's time takes, by Table 2.9's units; one that varies counts none, so the GC moves the clock. */
const CHECK_SECONDS = Object.freeze({ free: 0, half: TIME_UNITS.round / 2, full: TIME_UNITS.round, ...TIME_UNITS });

/**
 * How long a check takes, in seconds, from its card's time (module/rules/checks.js checkTime).
 * @param {{count: number|null, unit: string}|null|undefined} time
 * @returns {number}
 */
export function checkSeconds(time) {
	if (!time?.unit || !(time.count > 0)) return 0;
	return time.count * (CHECK_SECONDS[time.unit] ?? 0);
}

/**
 * @typedef {object} TaskResult
 * @property {"challenge"|"pressure"} kind
 * @property {boolean|null} success      Null while the check has no DC yet.
 * @property {boolean} [critical]
 * @property {boolean} [criticalFailure]
 * @property {number} [errorDice]        Dice spent activating a critical failure.
 * @property {number} [at]               The game clock (seconds) when it was rolled, for a timed task.
 * @property {number} [seconds=0]        How long the check takes (checkSeconds).
 * @property {number} [extra=0]          More Challenges a success completes (Behind Closed Doors' 1, p79).
 * @property {boolean} [persistent]      Taken as 10 through Persistent (p32).
 */

/**
 * @typedef {object} TaskProgress
 * @property {number} done          Challenges completed.
 * @property {number} need
 * @property {number} remaining     Challenges still to do: the need, less those done and those cut (The Notebook, p35).
 * @property {boolean} complete
 * @property {boolean} failed       Undone below 0: the task may not be tried again.
 * @property {boolean} immune       A critical success on a pressure check ended them.
 * @property {number} errorIncrease What the next Challenge's error range rises by.
 * @property {"pressure"|"challenge"|null} next What to roll next, or null once it's over.
 * @property {number} pending       Checks that still wait for a DC.
 * @property {number} challenges    Challenges rolled so far, pressure checks aside.
 * @property {number} persistentUsed Challenges taken as 10 through Persistent (p32).
 * @property {boolean} [late]       It failed because its time limit ran out first (p102).
 * @property {number} [busyUntil]   On a timed task, the game clock when the checks so far are done.
 * @property {number} [retries]     Failed tries at the Challenge under way, with a retry rise (p154, p157).
 */

/**
 * The Notebook's cut (p35; M107): a Complex Task's remaining Challenges drop by the holder's starting action dice, and
 * at 0 or fewer the task is complete.
 * @param {number} remaining Challenges left.
 * @param {number} dice The starting action dice.
 * @returns {{remaining: number, cut: number, complete: boolean}} `cut` is what the card records: the dice, all of them,
 *   since a cut past what's left still only completes the task.
 */
export function cutChallenges(remaining, dice) {
	const cut = wholeNumber(dice);
	const left = Math.max(0, wholeNumber(remaining) - cut);
	return { remaining: left, cut, complete: left <= 0 };
}

/**
 * Whether a character may still cut a task's Challenges with The Notebook (p35): before it's over, and only once a task
 * however many uses they have.
 * @param {{cuts?: {by: string}[]}} state The task card's.
 * @param {{complete?: boolean, failed?: boolean}} progress
 * @param {string} uuid The holder's.
 * @returns {boolean}
 */
export const notebookOpen = (state, progress, uuid) => Boolean(uuid) && !progress?.complete && !progress?.failed
	&& !(state?.cuts ?? []).some((entry) => entry?.by === uuid);

/**
 * Where a Complex Task stands after its checks so far.
 *
 * A task with a time limit is complete only if its last Challenge is done
 * before the limit runs out (p102). Each check starts when it was rolled, or
 * once the one before it is done if that's later, and takes its own time; a
 * check that would end after the limit, or the clock passing it with the task
 * unfinished, fails the task.
 * @param {object} task
 * @param {number} task.need          Challenges it needs.
 * @param {boolean} [task.pressure=false]
 * @param {number} [task.errorRise=0] What each failed Challenge adds to the error range after it.
 * @param {number} [task.retryRise=0] What each failed try adds to the error range until a Challenge is done: a Genetics,
 *   Pharmacology or Super-Science retry's 2 (p154, p157). Unlike `errorRise`, a success clears it.
 * @param {number|null} [task.deadline] The game clock (seconds) its time runs out at; none without a limit.
 * @param {{count: number}[]} [task.cuts] Challenges cut from what's left (The Notebook, p35; M107): the task needs that
 *   many fewer, and with none left it's complete.
 * @param {TaskResult[]} results      In the order they were rolled.
 * @param {object} [options]
 * @param {number|null} [options.now] The game clock now, which may pass the deadline with no check rolled.
 * @returns {TaskProgress}
 */
export function taskProgress({ need, pressure = false, errorRise = 0, retryRise = 0, deadline = null, cuts = [] }, results, { now = null } = {}) {
	const total = Math.max(1, Math.trunc(need) || 1);
	const cut = (cuts ?? []).reduce((sum, entry) => sum + wholeNumber(entry?.count), 0);
	// What the Challenges done must reach: the need, less what's been cut.
	const required = total - cut;
	const progress = { done: 0, need: total, complete: false, failed: false, immune: false, errorIncrease: 0, next: null, pending: 0, challenges: 0, persistentUsed: 0, ...(cut ? { cut } : {}) };
	if (required <= 0) progress.complete = true;
	const timed = Number.isFinite(deadline);
	let clock = -Infinity;
	let cleared = false;
	// Failed tries since the last Challenge done, for the retry rise.
	let retries = 0;
	for (const result of results ?? []) {
		if (progress.complete || progress.failed) break;
		if (result.kind !== "pressure") {
			progress.challenges += 1;
			if (result.persistent) progress.persistentUsed += 1;
		}
		if (timed) {
			clock = Math.max(clock, Number.isFinite(result.at) ? result.at : clock) + Math.max(0, result.seconds ?? 0);
			if (clock > deadline) {
				progress.failed = true;
				progress.late = true;
				break;
			}
		}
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
		retries = result.success ? 0 : retries + 1;
		cleared = false;
		if (progress.done < 0) progress.failed = true;
		else if (progress.done >= required) progress.complete = true;
	}
	progress.done = Math.max(0, Math.min(total, progress.done));
	progress.remaining = progress.complete ? 0 : Math.max(0, required - progress.done);
	if (retries && wholeNumber(retryRise)) {
		progress.errorIncrease += retries * wholeNumber(retryRise);
		progress.retries = retries;
	}
	// Checks rolled in time but still waiting for a DC may yet finish it (a critical success counts 2), so the clock
	// passing the limit fails it only once they couldn't.
	const couldFinish = progress.done + 2 * progress.pending >= required;
	if (timed && !progress.complete && !progress.failed && !couldFinish && Number.isFinite(now) && now > deadline) {
		progress.failed = true;
		progress.late = true;
	}
	if (timed && Number.isFinite(clock)) progress.busyUntil = clock;
	if (!progress.complete && !progress.failed) progress.next = pressure && !progress.immune && !cleared ? "pressure" : "challenge";
	return progress;
}

/**
 * What one Challenge does to the count (p101–102): +2 for a critical
 * success, +1 for a success, nothing for a failure, and minus the dice
 * spent activating a critical failure. A check without a DC does nothing yet.
 * Behind Closed Doors' success completes 1 more (p79).
 * @param {TaskResult} result
 * @returns {number}
 */
export function challengeDelta(result) {
	if (result?.success == null) return 0;
	const extra = Math.max(0, Math.trunc(Number(result.extra) || 0));
	if (result.critical && result.success) return 2 + extra;
	if (result.success) return 1 + extra;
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
