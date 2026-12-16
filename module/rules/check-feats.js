/**
 * How feats and class abilities change the way a skill check rolls (M44): a
 * check rolled twice, the lowest boosting die counted higher, and Complex Tasks
 * that need fewer Challenges. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

import { MODIFIER_TYPES } from "./modifiers.js";
import { SUCCEED_OVER } from "./sure-success.js";

/**
 * The natural roll kept of two, when a check is rolled twice and the roller keeps the result they prefer (Eye for
 * Detail, Go Native, Filed in Triplicate, p73–77): the higher, since every outcome only gets better with it.
 * @param {number} first
 * @param {number} second
 * @returns {{natural: number, other: number, keptSecond: boolean}}
 */
export function keptNatural(first, second) {
	const keptSecond = second > first;
	return { natural: keptSecond ? second : first, other: keptSecond ? first : second, keptSecond };
}

/**
 * What the lowest of a boost's action dice gains by counting as a value instead (Calculating's Intelligence modifier,
 * p80): 0 when it already shows at least that. An exploding die is one die with all its rolls (p63), so a result that
 * exploded runs on into the next.
 * @param {{result: number, exploded?: boolean, active?: boolean, discarded?: boolean}[]} results The dice term's results.
 * @param {number} value
 * @returns {number}
 */
export function calculatedGain(results, value) {
	const dice = [];
	let running = null;
	for (const entry of results ?? []) {
		if (entry.active === false || entry.discarded) continue;
		running = (running ?? 0) + (Number(entry.result) || 0);
		if (!entry.exploded) {
			dice.push(running);
			running = null;
		}
	}
	if (running !== null) dice.push(running);
	if (!dice.length) return 0;
	return Math.max(0, Math.trunc(Number(value) || 0) - Math.min(...dice));
}

/**
 * The Challenges a Complex Task needs once the character's rules have their say (Forensic Genius' −2, All the Right
 * Answers' Wisdom modifier, p73, p211): never fewer than 1.
 * @param {number} need The Challenges before the rules.
 * @param {number} shift What the rules add (`taskChallenges`).
 * @returns {number}
 */
export function taskChallengesWith(need, shift) {
	return Math.max(1, need + Math.trunc(Number(shift) || 0));
}

/** The action dice activating a check's error costs unless a rule moves it (p91). */
const ERROR_COST = 1;

/**
 * What a check's rules put on its card besides how its boosts roll (module/actions/check.js ruleCardFields): a
 * success that completes 1 more Challenge or wins 1 more Advantage (Behind Closed Doors, p79); an error that may fail
 * even a success (All or Nothing, p191) and a cap each boost lifts (Well-Rounded, p203); a synergy maximum past +5
 * (Always Get Your Man, p208); the result it succeeds up to anyway, the class levels + 20 (All Over the World and its
 * kin, p33), against a DC only for "Put Your Backs Into It!" (p74); the natural roll it counts a lower one as (Practice
 * Makes Perfect, p202); and what activating an error costs, 1 die more or fewer with a dependable, unreliable or
 * forgiving vehicle's Maneuver checks, never below 0.
 * @param {object} effects The check's rule effects.
 * @returns {{challengeBonus?: number, moreAdvantages?: number, anyError?: true, boostCap?: number, synergyMax?: number,
 *   autoSucceed?: number, autoSucceedDc?: number, naturalFloor?: number, errorCost?: number}}
 */
export function ruleCardNumbers(effects) {
	const { autoSucceed, autoSucceedDc, naturalFloor, errorCost, errorCostCut, synergyMax, anyError, boostCap, challengeBonus, moreAdvantages } = effects ?? {};
	// Simply Irresistible: opponents pay 1 die less to activate the error, never below 1 (p207; F-097).
	const cut = Math.max(0, Number(errorCostCut) || 0);
	const cost = errorCost || cut ? Math.max(cut ? 1 : 0, ERROR_COST + (Number(errorCost) || 0) - cut) : null;
	return {
		...(challengeBonus > 0 ? { challengeBonus } : {}),
		...(moreAdvantages > 0 ? { moreAdvantages } : {}),
		...(anyError ? { anyError: true } : {}),
		...(boostCap > 0 ? { boostCap } : {}),
		...(synergyMax > MODIFIER_TYPES.synergy.max ? { synergyMax } : {}),
		...(autoSucceed ? { autoSucceed: autoSucceed + SUCCEED_OVER } : {}),
		...(autoSucceedDc ? { autoSucceedDc: autoSucceedDc + SUCCEED_OVER } : {}),
		...(naturalFloor ? { naturalFloor } : {}),
		...(cost !== null ? { errorCost: cost } : {})
	};
}
