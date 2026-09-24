/**
 * Buying skill ranks, focuses and the numbers a skill shows on the sheet
 * (Chapter 2). Pure functions with no Foundry dependency. Page numbers are
 * PDF page indexes (printed page + 2).
 */

/**
 * Skill points per rank (p89): 1 in a class skill, 2 cross-class. A skill is
 * a class skill if any class the character has a level in lists it (p30), or
 * an origin makes it one.
 * @param {boolean} classSkill
 * @returns {number}
 */
export function rankCost(classSkill) {
	return classSkill ? 1 : 2;
}

/** The highest a result cap may be raised by an origin (Table 1.2, p21). */
export const ORIGIN_RESULT_CAP_LIMIT = 60;

/**
 * Skills whose checks take the Lifestyle Appearance modifier (p218).
 */
export const APPEARANCE_SKILLS = Object.freeze(["cultures", "impress", "networking", "profession"]);

/** Every skill's threat range starts at 20 (p98). */
export const BASE_THREAT = 20;

/** Every skill's error range starts at 1 (p98); being untrained widens it by 2 (p94). */
export const BASE_ERROR = 1;
export const UNTRAINED_ERROR = 2;

/**
 * Focuses a focus skill earns on its own: 1 at Career Level 1 and 1 for
 * every 4 ranks bought (p100).
 * @param {number} ranks
 * @param {number} careerLevel
 * @returns {number}
 */
export function focusesEarned(ranks, careerLevel) {
	return (careerLevel >= 1 ? 1 : 0) + Math.floor(ranks / 4);
}

/**
 * Focuses the character may spread across focus skills as they like: the Int
 * modifier at Career Level 1, if positive (p100).
 * @param {number} intModAtFirstLevel
 * @param {number} careerLevel
 * @returns {number}
 */
export function freeFocuses(intModAtFirstLevel, careerLevel) {
	return careerLevel >= 1 ? Math.max(0, intModAtFirstLevel) : 0;
}
