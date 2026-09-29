/**
 * Wealth, Lifestyle, Possessions and Spending Cash (p217–219), and the
 * Faction or Freelance standing (p62, p219). Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/** Each Wealth statistic starts at 1 and can't go above 10 (p217). */
export const WEALTH_STAT_MIN = 1;
export const WEALTH_STAT_MAX = 10;

/** The three Wealth statistics a character splits their Wealth between (p217), in the record sheet's order (p502). */
export const WEALTH_STATS = Object.freeze(["lifestyle", "spendingCash", "possessions"]);

/**
 * Wealth: the class Wealth total plus the Charisma modifier, if positive (p217).
 * @param {number} classWealth
 * @param {number} chaMod
 * @returns {number}
 */
export function wealthScore(classWealth, chaMod) {
	return classWealth + Math.max(0, chaMod);
}

/**
 * Wealth points put into the three statistics above their starting 1 each.
 * The book's first example (p217) has a Wealth of 3 become 2/2/2.
 * @param {{lifestyle: number, possessions: number, spendingCash: number}} stats
 * @returns {number}
 */
export function wealthAllocated(stats) {
	return WEALTH_STATS.reduce((total, key) => total + (stats[key] - WEALTH_STAT_MIN), 0);
}

/**
 * Table 4.1 (p218), by Lifestyle 1–10: how many people the home houses, the
 * Caliber of personal vehicle, and the Appearance modifier. Lifestyles 5 and
 * 10 may instead take `alternatives` options from lower Lifestyles.
 */
export const LIFESTYLE = Object.freeze([
	{ housing: 2, vehicle: 1, appearance: -2 },
	{ housing: 4, vehicle: 1, appearance: -1 },
	{ housing: 6, vehicle: 1, appearance: 0 },
	{ housing: 8, vehicle: 2, appearance: 0 },
	{ housing: 10, vehicle: 2, appearance: 1, alternatives: 2 },
	{ housing: 15, vehicle: 3, appearance: 1 },
	{ housing: 25, vehicle: 3, appearance: 2 },
	{ housing: 50, vehicle: 4, appearance: 2 },
	{ housing: 75, vehicle: 4, appearance: 3 },
	{ housing: 100, vehicle: 4, appearance: 4, alternatives: 3 }
]);

/**
 * @param {number} lifestyle 1–10.
 * @returns {{housing: number, vehicle: number, appearance: number, alternatives?: number}}
 */
export function lifestyleBenefits(lifestyle) {
	return LIFESTYLE[clampStat(lifestyle) - 1];
}

/**
 * The personal vehicles a Lifestyle gives (Table 4.1, p218): one up to its
 * Caliber, or at Lifestyles 5 and 10 as many as the "any two" or "any three"
 * options from lower Lifestyles, none of which offers a higher Caliber.
 * @param {number} lifestyle 1–10.
 * @returns {{count: number, caliber: number}}
 */
export function personalVehicles(lifestyle) {
	const benefits = lifestyleBenefits(lifestyle);
	return { count: benefits.alternatives ?? 1, caliber: benefits.vehicle };
}

/**
 * Table 4.2 (p219), by Possessions 1–10: personal gear picks as
 * `{count, caliber}`, highest Caliber first.
 */
export const POSSESSIONS = Object.freeze([
	[[1, 2], [2, 1]],
	[[1, 2], [3, 1]],
	[[1, 3], [1, 2], [3, 1]],
	[[1, 3], [2, 2], [3, 1]],
	[[1, 3], [2, 2], [4, 1]],
	[[2, 3], [2, 2], [4, 1]],
	[[2, 3], [3, 2], [4, 1]],
	[[2, 3], [3, 2], [5, 1]],
	[[3, 3], [3, 2], [5, 1]],
	[[1, 4], [3, 3], [3, 2], [5, 1]]
].map((picks) => Object.freeze(picks.map(([count, caliber]) => Object.freeze({ count, caliber })))));

/**
 * @param {number} possessions 1–10.
 * @returns {{count: number, caliber: number}[]}
 */
export function possessionPicks(possessions) {
	return POSSESSIONS[clampStat(possessions) - 1];
}

/**
 * Cash at the start of each mission: $100 × Spending Cash × Spending Cash (p219).
 * @param {number} spendingCash
 * @returns {number} Dollars.
 */
export function missionCash(spendingCash) {
	return 100 * spendingCash * spendingCash;
}

/** Faction characters start with 2 Reputation, Freelancers with $100,000 Net Worth, at any level (p62, p219). */
export const STARTING_REPUTATION = 2;
export const STARTING_NET_WORTH = 100000;

/**
 * A Caliber as the book writes it, I to V.
 * @param {number} caliber
 * @returns {string}
 */
export function caliberNumeral(caliber) {
	return ["", "I", "II", "III", "IV", "V"][caliber] ?? String(caliber);
}

/**
 * Possessions written the way Table 4.2 does, e.g. "1/II, 3/I".
 * @param {{count: number, caliber: number}[]} picks
 * @returns {string}
 */
export function formatPossessions(picks) {
	return picks.map(({ count, caliber }) => `${count}/${caliberNumeral(caliber)}`).join(", ");
}

function clampStat(value) {
	return Math.min(WEALTH_STAT_MAX, Math.max(WEALTH_STAT_MIN, Math.trunc(value) || WEALTH_STAT_MIN));
}
