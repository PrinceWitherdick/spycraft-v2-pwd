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

/* -------------------------------------------- */
/*  Critical injuries healing (Table 5.5, p334)  */
/* -------------------------------------------- */

/** A full month of downtime heals 1 increment of each critical injury (Table 5.5, p334). */
export const INJURY_MONTH = TIME_UNITS.month;

/**
 * The increments a stretch of downtime heals critical injuries by (Table 5.5, p334): 1 for each full month.
 * @param {number} seconds
 * @returns {number}
 */
export const downtimeIncrements = (seconds) => Math.max(0, Math.floor((Number(seconds) || 0) / INJURY_MONTH));

/**
 * Critical injuries healing naturally (Table 5.5, p334): each heals 1 increment before every mission starts and 1 for
 * each full month of downtime, and heals once its increments reach 0. An injury that heals with the scene (bleeding,
 * 0 increments) is left to the scene's end.
 * @param {{key: string, missions: number}[]} injuries
 * @param {number} increments
 * @returns {{injuries: object[], healed: number[], changed: boolean}} Every injury with its increments left (the
 *   healed ones at 0), the indexes of those that heal now, and whether any changed.
 */
export function healInjuries(injuries, increments) {
	const steps = Math.max(0, Math.trunc(Number(increments) || 0));
	const healed = [];
	let changed = false;
	const next = (injuries ?? []).map((injury, index) => {
		const left = Math.max(0, Math.trunc(Number(injury.missions) || 0));
		if (!steps || left <= 0) return { ...injury };
		changed = true;
		const missions = Math.max(0, left - steps);
		if (missions <= 0) healed.push(index);
		return { ...injury, missions };
	});
	return { injuries: next, healed, changed };
}

/* -------------------------------------------- */
/*  What rest ends (p343–344)                    */
/* -------------------------------------------- */

/**
 * The conditions rest or sleep ends (p343–344): fatigued after 8 hours of inactive rest, exhausted after 1 full hour of
 * sleep, drunk after 4, and unconscious after 2d4 full hours (`knockout`, rolled for a knockout with no time of its own).
 * Exhausted clears outright (Q10).
 */
export const REST_RECOVERY = Object.freeze({
	fatigued: Object.freeze({ seconds: 8 * HOUR, by: "rest" }),
	exhausted: Object.freeze({ seconds: HOUR, by: "sleep" }),
	drunk: Object.freeze({ seconds: 4 * HOUR, by: "sleep" }),
	unconscious: Object.freeze({ knockout: "2d4", unit: HOUR })
});

/** An effect's duration units, in seconds each: a combat turn counts as a whole round. */
const EFFECT_UNITS = Object.freeze({
	seconds: 1, turns: HEALING_SECONDS.round, rounds: HEALING_SECONDS.round, minutes: HEALING_SECONDS.minute,
	hours: HEALING_SECONDS.hour, days: HEALING_SECONDS.day, weeks: HEALING_SECONDS.week, months: HEALING_SECONDS.month,
	years: HEALING_SECONDS.year
});

/**
 * An effect's duration in seconds, as an unconscious one's time to run (p344), or null when it has none, or none in a
 * unit known here (the knockout's 2d4 hours are rolled then).
 * @param {number} value
 * @param {string} [units="seconds"]
 * @returns {number|null}
 */
export function effectSeconds(value, units = "seconds") {
	const count = Number(value);
	const each = EFFECT_UNITS[units || "seconds"];
	return Number.isFinite(count) && count > 0 && each ? count * each : null;
}

/**
 * Which conditions a rest ends (p343–344): fatigued after 8 hours resting (light activity only), exhausted after an
 * hour's sleep, drunk after 4 hours' sleep, and unconscious once the time out has passed. A condition its cause still
 * holds (`locks`: fatigue from 0 vitality or lost wounds, starvation, thirst, cold or heat, p333, p336, p340, p351; an
 * unconscious character at 0 wounds or below) stays.
 * @param {object} input
 * @param {number} input.seconds   How long the rest lasted.
 * @param {number} [input.sleptSeconds=0] How much of it was sleep.
 * @param {boolean} [input.resting=false] Light activity only, the whole time.
 * @param {Iterable<string>} input.statuses The character's own statuses.
 * @param {Iterable<string>} [input.locks] The conditions a cause still holds.
 * @param {number|null} [input.knockoutLeft=null] Seconds an unconscious character has still to sleep off.
 * @returns {{lift: string[], knockoutLeft: number|null}} The conditions it ends, and what's left of the knockout.
 */
export function restRecovery({ seconds, sleptSeconds = 0, resting = false, statuses, locks = [], knockoutLeft = null }) {
	const held = new Set(statuses ?? []);
	const locked = new Set(locks ?? []);
	const time = Math.max(0, Number(seconds) || 0);
	const slept = Math.min(time, Math.max(0, Number(sleptSeconds) || 0));
	const lift = [];
	for (const id of ["fatigued", "exhausted", "drunk"]) {
		const rule = REST_RECOVERY[id];
		const spent = rule.by === "sleep" ? slept : resting ? time : 0;
		if (held.has(id) && !locked.has(id) && spent >= rule.seconds) lift.push(id);
	}
	let left = knockoutLeft;
	if (held.has("unconscious") && !locked.has("unconscious") && Number.isFinite(knockoutLeft)) {
		left = Math.max(0, knockoutLeft - time);
		if (left <= 0) lift.push("unconscious");
	}
	return { lift, knockoutLeft: Number.isFinite(left) ? left : null };
}

/**
 * The conditions a character's state still holds in place through a rest (p333, p336, p340, p351): fatigue while
 * vitality is gone or wounds are down, or while going without food, water or sleep, or the cold or heat, still does;
 * unconscious while wounds are at 0 or below.
 * @param {object} input
 * @param {string[]} input.health healthConditions() for the character after the rest's healing.
 * @param {boolean} [input.needs=false] Going without food, water or sleep still fatigues them.
 * @param {boolean} [input.exposed=false] They're still in the cold or heat.
 * @param {boolean} [input.sleepKnockout=false] Sleep deprivation's knockout, which its own clock ends.
 * @returns {string[]}
 */
export function recoveryLocks({ health = [], needs = false, exposed = false, sleepKnockout = false }) {
	const locks = [];
	if (health.includes("fatigued") || needs || exposed) locks.push("fatigued");
	if (["unconscious", "dying", "dead", "destroyed"].some((id) => health.includes(id)) || sleepKnockout) locks.push("unconscious");
	return locks;
}
