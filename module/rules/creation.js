/**
 * Character-creation checks. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

import { pointBuyCost, POINT_BUY_BUDGET } from "./core-tables.js";

/**
 * @typedef {object} PointBuy
 * @property {number} spent       Points the bought scores cost.
 * @property {number} budget      Points available (36).
 * @property {number} remaining   May go negative when overspent.
 * @property {string[]} invalid   Attributes whose score can't be bought (below 8 or above 18).
 * @property {boolean} valid
 */

/**
 * Check the scores bought at creation against the point-buy table (Table 1.1,
 * p17). These are the scores before the Talent's adjustment and before any
 * Career Level increases. The small screen campaign quality spends only 32
 * (p410).
 * @param {Record<string, number>} scores
 * @param {number} [budget=36]
 * @returns {PointBuy}
 */
export function checkPointBuy(scores, budget = POINT_BUY_BUDGET) {
	let spent = 0;
	const invalid = [];
	for (const [key, score] of Object.entries(scores)) {
		const cost = pointBuyCost(score);
		if (cost === null) invalid.push(key);
		else spent += cost;
	}
	const remaining = budget - spent;
	return { spent, budget, remaining, invalid, valid: invalid.length === 0 && remaining >= 0 };
}
