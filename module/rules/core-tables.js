/**
 * Core lookups every other rule leans on. Pure functions with no Foundry
 * dependency, so tests/rules/core-tables.test.js can hold them to the book.
 * Page numbers are PDF page indexes (printed page + 2).
 */

/** Career Levels run 0 to 20; Level 0 is an optional pre-class start (p29). */
export const MAX_LEVEL = 20;

/**
 * Attribute modifier (Table 1.1, p17): the usual d20 progression, so 10–11 is
 * +0 and every two points either side moves it by one.
 * @param {number} score
 * @returns {number}
 */
export function attributeModifier(score) {
	return Math.floor((score - 10) / 2);
}

/**
 * Point-buy cost to raise an attribute from 8 at creation (Table 1.1, p17).
 * Characters spend 36 points; scores above 18 can't be bought.
 */
export const POINT_BUY_COST = Object.freeze({ 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 6, 14: 8, 15: 11, 16: 14, 17: 18, 18: 22 });

/** Points each character spends on attributes at creation (p17). */
export const POINT_BUY_BUDGET = 36;

/**
 * @param {number} score
 * @returns {number|null} The cost, or null for a score that can't be bought.
 */
export function pointBuyCost(score) {
	return POINT_BUY_COST[score] ?? null;
}

/** XP needed for each Career Level, indexed by level (Table 1.3, p29). */
export const XP_BY_LEVEL = Object.freeze([
	0, 1000, 3000, 6000, 12000, 20000, 35000, 55000, 80000, 110000, 150000,
	195000, 250000, 310000, 380000, 460000, 550000, 650000, 760000, 875000, 1000000
]);

/**
 * A character's starting action dice each session (Table 1.3, p29).
 * @param {number} level Career Level, 0–20.
 * @returns {{count: number, die: number}} e.g. {count: 3, die: 4} for 3d4.
 */
export function actionDice(level) {
	if (level <= 0) return { count: 2, die: 4 };
	if (level <= 5) return { count: 3, die: 4 };
	if (level <= 10) return { count: 4, die: 6 };
	if (level <= 15) return { count: 5, die: 8 };
	return { count: 6, die: 10 };
}

/**
 * Most ranks a character may hold in any skill (Table 1.3, p29). Level 0
 * characters have no skill points to spend.
 * @param {number} level Career Level.
 * @returns {number}
 */
export function maxSkillRank(level) {
	return level <= 0 ? 0 : level + 3;
}

/** Levels that grant a bonus feat (Table 1.3, p29). */
export const BONUS_FEAT_LEVELS = Object.freeze([1, 3, 6, 9, 12, 15, 18]);

/** Levels that grant an attribute point (Table 1.3, p29). */
export const ATTRIBUTE_INCREASE_LEVELS = Object.freeze([4, 8, 12, 16, 20]);

/** Levels that grant a bonus weapon proficiency; Level 1's come from the base class (Table 1.3, p29). */
export const BONUS_PROFICIENCY_LEVELS = Object.freeze([3, 5, 7, 9, 11, 13, 15, 17, 19]);

/** Levels that grant a bonus Interest (Table 1.3, p29). */
export const BONUS_INTEREST_LEVELS = Object.freeze([2, 6, 10, 14, 18]);

/**
 * How many Subplots a character may have active at once (Table 1.3, p29).
 * @param {number} level Career Level.
 * @returns {number}
 */
export function subplotLimit(level) {
	if (level <= 0) return 0;
	if (level <= 6) return 1;
	if (level <= 12) return 2;
	if (level <= 18) return 3;
	return 4;
}

/**
 * The highest a skill check's result can go before a threat lifts the cap
 * (Table 2.4, p93). Gear and origins can raise it further.
 * @param {number} ranks Ranks in the skill.
 * @returns {number}
 */
export function resultCap(ranks) {
	if (ranks <= 0) return 15;
	if (ranks <= 3) return 20;
	if (ranks <= 6) return 30;
	if (ranks <= 9) return 40;
	if (ranks <= 12) return 50;
	return 60;
}

/**
 * DC of a Request check for gear of a given Caliber (p221).
 * @param {number} caliber Mission Caliber, 1–5.
 * @returns {number}
 */
export function requestDc(caliber) {
	return 10 * caliber;
}

/**
 * An error range top after a cut, which never takes it below 1 (a cakewalk pick's, p408; a threat's against the same
 * target, p121–171). One already below 1 stays where it was.
 * @param {number} error Before the cut.
 * @param {number} cut
 * @returns {number}
 */
export const narrowedError = (error, cut) => Math.max(Math.min(error, 1), error - cut);

/** A skill or attack result of this or more is a Triumph (p99, p332). */
export const TRIUMPH_RESULT = 75;

/**
 * Table 7.1: Chance of Success (p399): the GC's odds of a roll meeting a DC (or a Defense), from the DC less the
 * roller's bonus. A difference of 1 or less always succeeds, 21 or more never does, and each point between costs
 * 5%. It counts neither threats nor errors.
 * @param {number} dc
 * @param {number} bonus
 * @returns {number} A percentage, 0 to 100.
 */
export function chanceOfSuccess(dc, bonus) {
	const difference = Math.trunc(dc) - Math.trunc(bonus);
	if (difference <= 1) return 100;
	if (difference >= 21) return 0;
	return 105 - 5 * difference;
}