/**
 * Sleep deprivation, starvation and thirst (p351): a character goes so long
 * without sleep, food or fluids, then makes a Fortitude save at the start of
 * each further day, harder each time. Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { TIME_UNITS } from "./time.js";

/** The three needs. */
export const NEEDS = Object.freeze(["sleep", "food", "water"]);

/**
 * Each need's numbers (p351):
 * - `grace`: whole days without it before the first save comes due;
 * - `dc`: the first save's DC, +1 for each save before it;
 * - sleep: 4 hours' sleep resets the count; failing knocks the character out for 1d4+4 hours;
 * - food and water: failing deals 1d6 lethal damage, +1d4 for each day gone without, and fatigues.
 */
export const NEED_RULES = Object.freeze({
	sleep: { grace: 1, dc: 15, sleepHours: 4, out: "1d4+4" },
	food: { grace: 3, dc: 10 },
	water: { grace: 1, dc: 10 }
});

/**
 * A day's food and fluids for an active character (p351):
 * - food: 1,500 calories for a woman, 2,000 for a man, or 1 MRE for either;
 * - fluids: 1 quart, or 2 when exposed to any heat over 90°F.
 */
export const DAILY_NEEDS = Object.freeze({
	calories: Object.freeze({ female: 1500, male: 2000 }),
	mres: 1,
	quarts: 1,
	hotQuarts: 2,
	hotOver: 90
});

/**
 * The quarts of fluids a character needs in a day (p351): 1, or 2 when exposed to any heat over 90°F.
 * @param {number|null} [degrees] The heat they're exposed to, in °F; none when not in any.
 * @returns {number}
 */
export const fluidQuarts = (degrees) => (Number(degrees) > DAILY_NEEDS.hotOver ? DAILY_NEEDS.hotQuarts : DAILY_NEEDS.quarts);

/**
 * A need as stored: when it was last met (world time, seconds; null until the
 * clock starts tracking it) and the saves made since.
 * @typedef {{since: number|null, saves: number}} NeedState
 */

/**
 * Whole days since a need was last met.
 * @param {NeedState} state
 * @param {number} now
 * @returns {number}
 */
export const daysWithout = (state, now) => (state?.since == null ? 0 : Math.floor(Math.max(0, now - state.since) / TIME_UNITS.day));

/**
 * The Fortitude saves a need has due by now (p351), each with its DC and, for
 * food and water, the days gone without when it's made:
 * - sleep: after 24 hours awake, one at the start of each 24-hour period without 4 hours' sleep, DC 15 + 1 per previous save;
 * - food: from the start of the 4th day without, one a day, DC 10 + 1 per previous save;
 * - water: from the start of each day without, one a day, DC 10 + 1 per previous save.
 * @param {"sleep"|"food"|"water"} need
 * @param {NeedState} state
 * @param {number} now
 * @returns {{dc: number, days: number, at: number}[]}
 */
export function savesDue(need, state, now) {
	const rule = NEED_RULES[need];
	if (!rule || state?.since == null) return [];
	const days = daysWithout(state, now);
	const owed = Math.max(0, days - rule.grace + 1);
	const due = [];
	for (let made = state.saves ?? 0; made < owed; made++) {
		const day = rule.grace + made;
		due.push({ dc: rule.dc + made, days: day, at: state.since + day * TIME_UNITS.day });
	}
	return due;
}

/**
 * Whether going without sleep has fatigued a character (p351): awake 24 hours, when the first save comes due.
 * @param {NeedState} state
 * @param {number} now
 * @returns {boolean}
 */
export const sleepFatigued = (state, now) => state?.since != null && now - state.since >= TIME_UNITS.day;

/**
 * A failed starvation or thirst save's damage (p351): 1d6 lethal, +1d4 for each day gone without.
 * @param {number} days
 * @returns {string} A roll formula.
 */
export const hungerDamage = (days) => (days > 0 ? `1d6 + ${days}d4` : "1d6");

/**
 * Whether sleep resets the count (p351): at least 4 hours of it.
 * @param {number} seconds
 * @returns {boolean}
 */
export const restfulSleep = (seconds) => seconds >= NEED_RULES.sleep.sleepHours * TIME_UNITS.hour;

/**
 * A need met at a moment: the count starts over.
 * @param {number} now
 * @returns {NeedState}
 */
export const needMet = (now) => ({ since: now, saves: 0 });

/**
 * Whether a character may shed the fatigue starving or thirst gave them
 * (p351): not until they've eaten (or drunk) a day's worth.
 * @param {Partial<Record<"food"|"water", {fatigued?: boolean}>>} needs
 * @returns {boolean}
 */
export const mayShedFatigue = (needs) => !needs?.food?.fatigued && !needs?.water?.fatigued;
