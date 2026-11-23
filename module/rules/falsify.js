/**
 * Falsify's results that others check against (p131–132): a Disguise or Forgery result stands as the DC for anyone
 * seeing through it, with Tables 2.29–2.30's observer modifiers; and a Cover Up's margin spent on a Forensics
 * mystery's Challenges. Pure: module/actions/falsify.js keeps them and reads them back.
 */

import { DC_TABLES, readTable } from "./dc-tables.js";
import { succeeded } from "./check-card.js";
import { clamp } from "./modifiers.js";
import { TIME_UNITS } from "./time.js";

/**
 * The two kinds of façade (p131–132), each read from its own table in Chapter 2's DC tables, and the time an observer spends in one's presence before checking again: a
 * disguise after 1, 2, 4… hours, a forgery after 1, 2, 4… days.
 */
export const FACADES = Object.freeze({
	disguise: Object.freeze({ unit: "hour" }),
	forgery: Object.freeze({ unit: "day" })
});

/** The groups of Tables 2.29–2.30 that describe each observer, picked when they check; the rest describe the façade. */
export const OBSERVER_GROUPS = Object.freeze(["familiarity", "attitude"]);

/**
 * The checks that see through a façade (p112–113, p148, p158): Notice/Awareness or Search/Perception for either, and
 * for a forgery Authenticate (a document or item) or Examine Media (doctored media).
 */
export const SEE_THROUGH = Object.freeze({
	"notice.awareness": Object.freeze(["disguise", "forgery"]),
	"search.perception": Object.freeze(["disguise", "forgery"]),
	"analysis.authenticate": Object.freeze(["forgery"]),
	"analysis.examineMedia": Object.freeze(["forgery"])
});

/** What a forged thing is, from Table 2.30's first group: a cover identity sets a DC instead, so it's no façade. */
export function forgeryForm(row) {
	if (!row || row.startsWith("identity")) return null;
	return row.startsWith("media") ? "media" : "item";
}

/** A check that may see through a forged thing of a form: Authenticate only items, Examine Media only media. */
export function seesThroughForm(key, form) {
	if (key === "analysis.authenticate") return form === "item";
	if (key === "analysis.examineMedia") return form === "media";
	return Boolean(SEE_THROUGH[key]);
}

/**
 * What the façade's own picks do to each observer's check: Table 2.30's forger's knowledge, for one (p133). The
 * familiarity and attitude groups belong to each observer instead.
 * @param {"disguise"|"forgery"} kind
 * @param {{group: string, row: string, count?: number}[]} picks
 * @returns {{modifier: number, error: number}}
 */
export function facadeObserver(kind, picks) {
	return readTable(DC_TABLES[kind], picks.filter((pick) => !OBSERVER_GROUPS.includes(pick.group))).observer;
}

/**
 * What one observer's familiarity and attitude rows do to their check (Tables 2.29–2.30).
 * @param {"disguise"|"forgery"} kind
 * @param {{familiarity?: string, attitude?: string}} rows
 * @returns {{modifier: number, error: number}}
 */
export function observerRows(kind, { familiarity = "", attitude = "" } = {}) {
	const rows = { familiarity, attitude };
	return readTable(DC_TABLES[kind], OBSERVER_GROUPS.filter((group) => rows[group]).map((group) => ({ group, row: rows[group] }))).observer;
}

/**
 * What a Disguise or Forgery check's tier leaves on the checks to see through it (p132): a critical success widens
 * their error range by 2, a critical failure their threat range; after an error one opponent of the GC's choosing
 * sees through it at a moment the GC picks, with a half action surprise round.
 * @param {string} tier
 * @returns {{error: number, threat: number, exposed: boolean}}
 */
export const facadeEdge = (tier) => ({
	error: tier === "criticalSuccess" ? 2 : 0,
	threat: tier === "criticalFailure" ? 2 : 0,
	exposed: tier === "error"
});

/**
 * Whether an observer sees through a façade: their result against its, ties going to the higher bonus (p91).
 * @param {{result: number, bonus: number}} observer
 * @param {{result: number, bonus: number}} facade
 * @returns {boolean}
 */
export const seesThrough = (observer, facade) => observer.result > facade.result
	|| (observer.result === facade.result && observer.bonus > facade.bonus);

/**
 * @typedef {object} Watch One observer's record against a façade.
 * @property {number} checks  The checks they've made against it.
 * @property {boolean} seen   They saw through it.
 * @property {boolean} fooled A critical failure: they never check again (p132).
 * @property {string} [observer] The observer's UUID, which the action layer keeps beside the record.
 */

/**
 * An observer's record after a check against a façade. Given the world time and the façade's unit, one who bought it
 * is due to look again after recheckAfter's count of that unit (p132; M141).
 * @param {Watch|null} watch
 * @param {{tier: string, seen: boolean, now?: number|null, unit?: "hour"|"day"|null}} check
 * @returns {Watch & {dueAt?: number}}
 */
export function watchAfter(watch, { tier, seen, now = null, unit = null }) {
	const next = {
		checks: (watch?.checks ?? 0) + 1,
		seen: Boolean(watch?.seen) || seen,
		fooled: Boolean(watch?.fooled) || (tier === "criticalFailure" && !seen)
	};
	if (!next.seen && !next.fooled && Number.isFinite(now) && FACADE_UNIT_SECONDS[unit]) {
		next.dueAt = now + recheckAfter(next.checks) * FACADE_UNIT_SECONDS[unit];
	}
	return next;
}

/**
 * How long until an observer who bought a façade checks again (p132): 1, then 2, then 4… of its unit in its presence.
 * @param {number} checks The checks made so far, at least 1.
 * @returns {number}
 */
export const recheckAfter = (checks) => 2 ** Math.max(0, Math.trunc(checks) - 1);

/** A façade's recheck units in seconds of world time (p132). */
export const FACADE_UNIT_SECONDS = Object.freeze({ hour: TIME_UNITS.hour, day: TIME_UNITS.day });

/**
 * Whether an observer is due to look at a façade again (p132; M141): one who bought it, once the clock reaches the time
 * their record names, and not yet put to the GC. Whether they were in its presence all that time is the GC's call.
 * @param {(Watch & {dueAt?: number, prompted?: boolean})|null|undefined} watch
 * @param {number} now The world time.
 * @returns {boolean}
 */
export const recheckDue = (watch, now) => Boolean(watch && !watch.seen && !watch.fooled && !watch.prompted
	&& Number.isFinite(watch.dueAt) && now >= watch.dueAt);

/* -------------------------------------------- */
/*  Authenticate (p112)                          */
/* -------------------------------------------- */

/** The most questions an Authenticate critical success asks about an item's maker (p112). */
export const AUTHENTICATE_MOST_QUESTIONS = 5;

/**
 * What an Authenticate check tells its examiner (p112; M141). A success finds the item genuine or fake, as it is; a
 * failure can't tell. An error, and the critical failure that adds to one, finds the opposite of the truth, and the
 * examiner can't know (the critical failure's +3 error range is the "authenticate" lingering group's). A threat asks
 * one question about whoever made the item; a critical success one more for each action die spent on it, 5 at most.
 * @param {string|null} tier The check's tier, or "failure" for a forgery the result doesn't see through.
 * @param {{fake: boolean, dice?: number}} input Whether the item is a forgery, and the dice spent on a critical success.
 * @returns {{verdict: "genuine"|"fake"|null, wrong: boolean, questions: number}|null} The verdict the examiner
 *   believes (null: they can't tell), whether it's wrong, and the questions they may ask. Null while unsettled.
 */
export function authenticateResult(tier, { fake, dice = 0 }) {
	if (!tier) return null;
	const truth = fake ? "fake" : "genuine";
	if (tier === "error" || tier === "criticalFailure") return { verdict: fake ? "genuine" : "fake", wrong: true, questions: 0 };
	if (!succeeded(tier)) return { verdict: null, wrong: false, questions: 0 };
	const questions = tier === "criticalSuccess"
		? Math.min(AUTHENTICATE_MOST_QUESTIONS, 1 + Math.max(0, Math.trunc(Number(dice) || 0)))
		: tier === "threat" ? 1 : 0;
	return { verdict: truth, wrong: false, questions };
}

/* -------------------------------------------- */
/*  Cover Up (p131)                              */
/* -------------------------------------------- */

/**
 * Cover Up's effects on a Forensics mystery (p131), each a step: 1 more Challenge (at most +2, and 10 in all), +5 DC
 * (at most +20) or +1 error range (at most +4). An error's sloppy effects undo a step each, to 1 Challenge, DC 10 and
 * error range 1.
 */
export const COVER_UP = Object.freeze({
	margin: 5,
	challenges: Object.freeze({ step: 1, max: 2, most: 10, least: 1 }),
	dc: Object.freeze({ step: 5, max: 20, least: 10 }),
	error: Object.freeze({ step: 1, max: 4, least: 1 }),
	sloppiest: 4
});

/** The three effects, in the book's order. */
export const COVER_UP_EFFECTS = Object.freeze(["challenges", "dc", "error"]);

/**
 * How many effects a Cover Up check applies (p131): one for every 5 by which the result beats the DC, at least two on a
 * threat and all three on a critical success. An error lets the GC apply one sloppy effect, and a critical failure one
 * more for each action die spent on it, up to 4.
 * @param {string} tier
 * @param {{result: number, dc: number, errorDice?: number}} input
 * @returns {{tampering: number, sloppy: number}}
 */
export function coverUpEffects(tier, { result, dc, errorDice = 0 }) {
	if (tier === "error") return { tampering: 0, sloppy: 1 };
	if (tier === "criticalFailure") return { tampering: 0, sloppy: Math.min(COVER_UP.sloppiest, 1 + Math.max(0, Math.trunc(errorDice))) };
	if (!succeeded(tier)) return { tampering: 0, sloppy: 0 };
	const steps = Math.floor(Math.max(0, result - dc) / COVER_UP.margin);
	const least = tier === "criticalSuccess" ? COVER_UP_EFFECTS.length : tier === "threat" ? 2 : 0;
	return { tampering: Math.max(steps, least), sloppy: 0 };
}

/**
 * @typedef {object} CoveredTask A Forensics task's numbers, with what cover-ups have changed so far.
 * @property {number} need      Its Challenges.
 * @property {number|null} dc
 * @property {number} baseError The error range its Challenges roll with before any cover-up.
 * @property {{challenges: number, dc: number, error: number}} coverUp Cover-ups' total changes.
 */

/**
 * A Forensics task after a cover-up's steps (p131), each effect within its limits: a positive count tampers, a negative
 * one is the sloppy kind.
 * @param {CoveredTask} task
 * @param {{challenges?: number, dc?: number, error?: number}} steps
 * @returns {CoveredTask}
 */
export function coverTask(task, steps) {
	const total = { challenges: 0, dc: 0, error: 0, ...(task.coverUp ?? {}) };
	// Challenges: at most +2 from cover-ups, 10 in the mystery, and never below 1.
	const base = task.need - total.challenges;
	const challenges = clamp(total.challenges + Math.trunc(steps.challenges ?? 0) * COVER_UP.challenges.step, {
		min: Math.min(total.challenges, COVER_UP.challenges.least - base),
		max: Math.max(total.challenges, Math.min(COVER_UP.challenges.max, COVER_UP.challenges.most - base))
	});
	const baseDc = task.dc == null ? null : task.dc - total.dc;
	const dc = baseDc == null ? total.dc : clamp(
		total.dc + Math.trunc(steps.dc ?? 0) * COVER_UP.dc.step,
		{ min: Math.min(total.dc, COVER_UP.dc.least - baseDc), max: Math.max(total.dc, COVER_UP.dc.max) }
	);
	const error = clamp(
		total.error + Math.trunc(steps.error ?? 0) * COVER_UP.error.step,
		{ min: Math.min(total.error, COVER_UP.error.least - task.baseError), max: Math.max(total.error, COVER_UP.error.max) }
	);
	return {
		need: base + challenges,
		dc: baseDc == null ? null : baseDc + dc,
		baseError: task.baseError,
		coverUp: { challenges, dc, error }
	};
}
