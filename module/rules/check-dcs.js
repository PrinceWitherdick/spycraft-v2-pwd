/**
 * Checks whose DC comes from what they're aimed at, and what they do once they settle (p139, p159–160, p167–168):
 * Detect Search, Forecast Weather, Hotwire, Installation and Animal Training. Pure: module/actions/check-dcs.js reads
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
