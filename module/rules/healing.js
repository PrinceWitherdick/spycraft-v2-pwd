/**
 * Natural healing over time (p335, p341–342). A special character regains 1
 * vitality point per Career Level per hour of rest and 1 wound point per day
 * of rest. Stress and subdual wear off outside combat at the rate Tables 5.8
 * and 5.9 give for where they stand. A Medicine/Treatment check doubles the
 * natural healing rate for the day (p143), the fast healing quality doubles
 * every kind (p449), and indulging an Interest for an hour or more doubles
 * stress's (p55). Standard characters lose their damage at the end of each
 * scene instead. Pure functions with no Foundry dependency; page numbers are
 * PDF page indexes (printed page + 2).
 */

import { SHAKEN } from "./conditions.js";
import { TIME_UNITS } from "./time.js";
import { STRESS_THRESHOLDS, SUBDUAL_THRESHOLDS, thresholdsExceeded } from "./damage.js";
import { INTEREST_STRESS_RATE } from "./interests.js";
import { wholeNumber } from "./modifiers.js";

/** Seconds in each of the tables' healing intervals. */
export const HEALING_SECONDS = Object.freeze({ ...TIME_UNITS, tenMinutes: 10 * TIME_UNITS.minute });

/** An hour and a day, in seconds. */
const HOUR = HEALING_SECONDS.hour;
const DAY = HEALING_SECONDS.day;

/** Treatment, fast healing and an Interest each double a rate (p143, p449, p55). */
export const DOUBLED = 2;

/**
 * The stress conditions that wear off as stress does, in Table 5.8's order: shaken I–IV. Drained, the fifth row's,
 * lingers whatever the stress until a mission's end (p341–343, module/actions/drain.js).
 */
export const STRESS_CONDITIONS = Object.freeze([...SHAKEN]);

/**
 * The Table 5.8 row a character's shaken condition stands at: shaken I–IV
 * are rows 0–3; -1 with none.
 * @param {Iterable<string>} statuses
 * @returns {number}
 */
export function stressConditionRow(statuses) {
	const held = new Set(statuses);
	return STRESS_CONDITIONS.findLastIndex((id) => held.has(id));
}

/**
 * The row of Table 5.8 or 5.9 a track wears off at: a stress condition's own
 * row, or else the highest threshold its total exceeds. Below the first
 * threshold it wears off at the first row's rate.
 * @param {number} level Thresholds exceeded (thresholdsExceeded).
 * @param {number} [held=-1] A stress condition's row (stressConditionRow).
 * @returns {number}
 */
export function wearOffRow(level, held = -1) {
	return Math.max(0, held >= 0 ? held : level - 1);
}

/**
 * Stress or subdual wearing off over some time outside combat (p341–342).
 * The rate follows the total down: each point comes off at the rate of the
 * row it stands at then. As stress drops below a threshold, the condition
 * that threshold brought goes (a shaken numeral is held to the thresholds
 * still exceeded).
 * @param {object} input
 * @param {number} input.total
 * @param {number} input.score   Wisdom for stress, Constitution for subdual.
 * @param {number} input.seconds How long it has to wear off.
 * @param {"stress"|"subdual"} input.track
 * @param {number} [input.held=-1] The stress condition's row (stressConditionRow).
 * @param {number} [input.rate=1] Multiplies the rate (fast healing, an Interest).
 * @returns {{total: number, healed: number, held: number}} The new total, the points gone, and the stress condition's row left.
 */
export function wearOff({ total, score, seconds, track, held = -1, rate = 1 }) {
	const rows = track === "stress" ? STRESS_THRESHOLDS : SUBDUAL_THRESHOLDS;
	let left = wholeNumber(total);
	let time = Math.max(0, seconds);
	let condition = track === "stress" ? held : -1;
	while (left > 0) {
		const row = wearOffRow(thresholdsExceeded(left, score), condition);
		const per = HEALING_SECONDS[rows[row].healing] / Math.max(1, rate);
		if (time < per) break;
		time -= per;
		left -= 1;
		// Shaken's numeral (row + 1) needs as many thresholds still exceeded.
		if (condition >= 0) condition = Math.min(condition, thresholdsExceeded(left, score) - 1);
	}
	return { total: left, healed: wholeNumber(total) - left, held: Math.max(-1, condition) };
}

/**
 * The stress statuses a character should hold once stress wears off to a new
 * row (wearOff's `held`): none, or a shaken numeral.
 * @param {number} held
 * @returns {string[]}
 */
export function stressStatuses(held) {
	return held >= 0 ? [STRESS_CONDITIONS[held]] : [];
}

/**
 * Vitality and wounds regained resting (p335): 1 vitality point per Career
 * Level each hour, 1 wound point each day, the first day's multiplied by a
 * Treatment check (×2, ×3 on a threat, ×5 on a critical success, none after
 * an error, p145), and everything doubled by fast healing (p449). Whole hours
 * and days only.
 * @param {object} input
 * @param {number} input.seconds
 * @param {number} input.careerLevel
 * @param {number} [input.treatment=1] The first day's rate from Treatment: DOUBLED after a successful check, or the
 *   rate a Treatment check gave.
 * @param {number} [input.rate=1] Fast healing's ×2.
 * @returns {{vitality: number, wounds: number}}
 */
export function restHealing({ seconds, careerLevel, treatment = 1, rate = 1 }) {
	const time = Math.max(0, seconds);
	// Treatment changes the healing rate for the current day only.
	const today = Math.max(0, treatment);
	const effective = time + (today - 1) * Math.min(time, DAY);
	const hours = Math.floor(effective / HOUR);
	const days = Math.floor(effective / DAY);
	return {
		vitality: hours * Math.max(1, careerLevel) * Math.max(1, rate),
		wounds: days * Math.max(1, rate)
	};
}

/**
 * Stress after some is recovered, never below what can't wear off yet (Harassment's, p140).
 * @param {number} stress
 * @param {number} amount
 * @param {number} [floor=0]
 * @returns {number}
 */
export const stressAfter = (stress, amount, floor = 0) => Math.max(0, Math.min(stress, floor), stress - amount);

/**
 * What a stretch of time does to a special character (p335, p341–342): the
 * vitality and wounds they regain if they rested, and the stress and subdual
 * that wear off.
 * @param {object} input
 * @param {number} input.seconds
 * @param {boolean} input.resting   Light activity only (no combat) the whole time.
 * @param {number} input.careerLevel
 * @param {{vitality: {value: number, max: number}, wounds: {value: number, max: number}}} input.health
 * @param {number} input.stress
 * @param {number} input.subdual
 * @param {number} input.wis
 * @param {number} input.con
 * @param {number} [input.held=-1] The stress condition's row.
 * @param {number} [input.treatment=1] The first day's rate from Treatment (restHealing).
 * @param {number} [input.stressFloor=0] Stress that can't wear off yet: Harassment's, for 3 days (p140).
 * @param {boolean} [input.fastHealing=false]
 * @param {boolean} [input.interest=false] Indulging an Interest (an hour or more).
 * @param {number} [input.unslept=0] Subdual from pushing the body that only an hour's sleep heals (p116–119).
 * @param {boolean} [input.slept=false] Whether the time held an hour or more of sleep.
 * @param {number} [input.healingRate=1] The character's own rate multiplier (Quick Healer's 2, p177).
 * @returns {{vitality: number, wounds: number, stress: number, subdual: number, held: number,
 *   healed: {vitality: number, wounds: number, stress: number, subdual: number}}}
 */
export function passTime({
	seconds, resting, careerLevel, health, stress, subdual, wis, con, held = -1, treatment = 1, fastHealing = false, interest = false,
	unslept = 0, slept = false, stressFloor = 0, healingRate = 1
}) {
	// Quick Healer halves every healing time, as a doubled rate (p177).
	const rate = (fastHealing ? DOUBLED : 1) * Math.max(1, healingRate);
	const regained = resting ? restHealing({ seconds, careerLevel, treatment, rate }) : { vitality: 0, wounds: 0 };
	const vitality = Math.min(health.vitality.max, health.vitality.value + regained.vitality);
	const wounds = Math.min(health.wounds.max, health.wounds.value + regained.wounds);
	const stressRate = rate * (interest && seconds >= HOUR ? INTEREST_STRESS_RATE : 1);
	const calmer = wearOff({ total: stress, score: wis, seconds, track: "stress", held, rate: stressRate });
	const calmed = stressAfter(stress, stress - calmer.total, stressFloor);
	// Without an hour's sleep, the subdual a Speed Push, Power Lifting or Forced March cost stays (p116–119).
	const kept = slept && seconds >= HOUR ? 0 : Math.min(Math.max(0, unslept), subdual);
	const rested = wearOff({ total: subdual - kept, score: con, seconds, track: "subdual", rate });
	return {
		vitality: Math.max(health.vitality.value, vitality),
		wounds: Math.max(health.wounds.value, wounds),
		stress: calmed,
		subdual: rested.total + kept,
		held: calmer.held,
		healed: {
			vitality: Math.max(0, vitality - health.vitality.value),
			wounds: Math.max(0, wounds - health.wounds.value),
			stress: Math.max(0, calmer.healed - (calmed - calmer.total)),
			subdual: rested.healed
		}
	};
}
