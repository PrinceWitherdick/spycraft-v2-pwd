/**
 * Checks whose DC comes from what they're aimed at, and what they do once they settle (p139, p159–160, p167–168):
 * Detect Search, Forecast Weather, Hotwire, Installation and Animal Training; and what Canvass Area, Research and Detect
 * Search tell once they settle (M116). Pure: module/actions/check-dcs.js reads
 * the target and applies these.
 */

import { succeeded } from "./check-card.js";

/** Detect Search (p139): 15, +5 per square or character inspected beyond the first. */
export const detectSearchDc = (count) => 15 + 5 * Math.max(0, Math.trunc(count) - 1);

/** Forecast Weather (p168): DC 20; a critical failure costs every Survival check 2 error range for 24 hours. */
export const FORECAST = Object.freeze({ dc: 20, criticalError: 2, criticalHours: 24 });

/**
 * Hotwire (p159): against the vehicle's Complexity. An error damages the ignition: the next Hotwire on it is 10 harder
 * and takes a base minute. A critical failure bars the character from hotwiring that vehicle.
 */
export const HOTWIRE = Object.freeze({ damagedDc: 10, damagedMinutes: 1 });

/**
 * What a Hotwire check does (p159): a success starts the vehicle, faster on a threat or critical success, and leaves
 * its ignition sound again; an error damages the ignition, and a critical failure bars the character from it, either
 * setting off any alarm.
 * @param {string} tier
 * @returns {{started: boolean, damaged: boolean|null, barred: boolean, alarm: boolean}} `damaged` null leaves it as it was.
 */
export function hotwireOutcome(tier) {
	const started = succeeded(tier);
	return { started, damaged: started ? false : tier === "error" ? true : null, barred: tier === "criticalFailure", alarm: tier === "error" || tier === "criticalFailure" };
}

/**
 * What an Installation check does (p159–160): success installs the device; a critical success raises its Power
 * Rating by 1 (to 10); an error costs half again the money invested (rounded up); a critical failure leaves it broken,
 * its error range up by the GC's dice spent (to +4) until repaired.
 * @param {string} tier
 * @param {{invested?: number, errorDice?: number}} [input]
 * @returns {{installed: boolean, power: number, extraCost: number, fault: number}}
 */
export function installationOutcome(tier, { invested = 0, errorDice = 0 } = {}) {
	const installed = succeeded(tier);
	return {
		installed,
		power: tier === "criticalSuccess" ? 1 : 0,
		extraCost: tier === "error" ? Math.ceil(Math.max(0, invested) / 2) : 0,
		fault: tier === "criticalFailure" ? Math.min(4, Math.max(0, errorDice)) : 0
	};
}

/** The highest Power Rating an Installation's critical success can raise a device to (p160). */
export const MAX_POWER_RATING = 10;


/**
 * Training an animal (p167–168): a wild one is +2 error range and 4 weeks, a domesticated one 2 weeks; a critical
 * success halves the time (at least 1 week).
 * @param {{wild: boolean, tier?: string|null}} input
 * @returns {{error: number, weeks: number}}
 */
export function trainingTerms({ wild, tier = null }) {
	const weeks = wild ? 4 : 2;
	return { error: wild ? 2 : 0, weeks: tier === "criticalSuccess" ? Math.max(1, Math.floor(weeks / 2)) : weeks };
}

/** Canvass Area (p138): a statement more for each 5 the result beats the DC by. */
export const CANVASS_STEP = 5;

/** Research (p139–140): a critical success's clues, one a die spent on top of the first, 5 at most in all. */
export const RESEARCH_MOST_CLUES = 5;

/**
 * How many statements a Canvass Area check gains (p138–139; M116): 1 on a success, +1 for each 5 the result beats
 * the DC by; a critical success finds everything available (as safe as the topic allows); otherwise none.
 * @param {string|null} tier
 * @param {{result: number, dc: number|null}} input
 * @returns {{count: number, all?: true}|null} Null while unsettled.
 */
export function canvassStatements(tier, { result, dc }) {
	if (!tier) return null;
	if (tier === "criticalSuccess") return { count: 0, all: true };
	if (!succeeded(tier)) return { count: 0 };
	const over = Number.isFinite(Number(dc)) ? Math.max(0, Number(result) - Number(dc)) : 0;
	return { count: 1 + Math.floor(over / CANVASS_STEP) };
}

/**
 * How many clues a Research check gleans (p139–140; M116): 1 on a success; a critical success 1 more a die spent
 * activating it, 5 at most; an error or critical failure 1 inaccurate clue.
 * @param {string|null} tier
 * @param {{dice?: number}} [input] The dice spent activating a critical success.
 * @returns {{count: number, inaccurate?: number}|null} Null while unsettled.
 */
export function researchClues(tier, { dice = 0 } = {}) {
	if (!tier) return null;
	if (tier === "criticalSuccess") return { count: Math.min(RESEARCH_MOST_CLUES, 1 + Math.max(0, Math.trunc(Number(dice) || 0))) };
	if (succeeded(tier)) return { count: 1 };
	if (tier === "error" || tier === "criticalFailure") return { count: 0, inaccurate: 1 };
	return { count: 0 };
}

/** A day, in seconds of world time. */
const DAY = 86400;

/**
 * What a Detect Search check tells about one character (p139; M116): whether they were searched (only the latest
 * search counts), and on a critical success how long ago, to the hour within a day and to the day beyond. An error,
 * or the critical failure that adds to one, gives the wrong answer; a failure tells nothing.
 * @param {string|null} tier
 * @param {object} input
 * @param {number[]} input.searches The world times of earlier searches of the character.
 * @param {number} input.now The world time.
 * @returns {{searched: boolean, latest: number|null, since?: {unit: "hour"|"day", count: number}}|null} Null when the
 *   check tells nothing. `latest` is the real latest search, for the GC; `searched` is what the searcher learns.
 */
export function detectSearchAnswer(tier, { searches = [], now }) {
	if (!tier || tier === "failure") return null;
	const earlier = searches.filter((at) => Number.isFinite(at) && at <= now);
	const latest = earlier.length ? Math.max(...earlier) : null;
	const wasSearched = latest !== null;
	if (tier === "error" || tier === "criticalFailure") return { searched: !wasSearched, latest };
	if (tier !== "criticalSuccess" || !wasSearched) return { searched: wasSearched, latest };
	const elapsed = now - latest;
	const since = elapsed < DAY ? { unit: "hour", count: Math.floor(elapsed / 3600) } : { unit: "day", count: Math.floor(elapsed / DAY) };
	return { searched: true, latest, since };
}
