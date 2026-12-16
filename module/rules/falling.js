/**
 * Falling (p108–109, p338): the damage a fall deals by distance and surface,
 * the Acrobatics/Falling check that cuts it, the stress a long fall brings,
 * being sprawled after landing badly, and diving into water. Pure functions
 * with no Foundry dependency. Page numbers are PDF page indexes (printed
 * page + 2).
 */

import { succeeded } from "./check-card.js";

/**
 * The numbers (p108, p338): 1d6 per 10 ft. to at most 20d6, armor-piercing 1
 * per 10 ft.; a Falling check against DC 20; 2 stress per die of lethal
 * falling damage from 30 ft. or more; a soft landing counts the fall 10 ft.
 * shorter; a dive into water is DC 15 + 5 per 25 ft. and needs 10 ft. of depth
 * per 30 ft. dived.
 */
export const FALL = Object.freeze({
	feetPerDie: 10, maxDice: 20, die: "d6", checkDc: 20, stressFrom: 30, stressPerDie: 2, soft: 10,
	dive: { dc: 15, per: 5, step: 25, depthPer: 10, depthStep: 30 },
	apPer: 10
});

/** The surfaces a fall can end on: solid ground deals lethal damage, water subdual (p338). */
export const SURFACES = Object.freeze(["solid", "water"]);

/**
 * The distance a fall counts, after a soft landing takes 10 ft. off (p338).
 * @param {number} feet
 * @param {boolean} [soft=false]
 * @returns {number}
 */
export const fallFeet = (feet, soft = false) => Math.max(0, Math.trunc(feet) - (soft ? FALL.soft : 0));

/**
 * How many dice a fall deals: 1d6 per 10 ft., at most 20 (p338).
 * @param {number} feet The distance counted (fallFeet).
 * @returns {number}
 */
export const fallDice = (feet) => Math.min(FALL.maxDice, Math.floor(Math.max(0, feet) / FALL.feetPerDie));

/**
 * Falling damage's armor-piercing: 1 per 10 ft. (p338).
 * @param {number} feet The distance counted.
 * @returns {number}
 */
export const fallAp = (feet) => Math.floor(Math.max(0, feet) / FALL.apPer);

/**
 * A dive into water (p338): its DC, and the depth it needs to be safe.
 * @param {number} feet
 * @returns {{dc: number, depth: number}}
 */
export function dive(feet) {
	const distance = Math.max(0, Math.trunc(feet));
	return {
		dc: FALL.dive.dc + FALL.dive.per * Math.floor(distance / FALL.dive.step),
		depth: Math.ceil((distance * FALL.dive.depthPer) / FALL.dive.depthStep)
	};
}

/**
 * Dice cut by so many points each, never below 1 a die (Fall Guy's 2, Spider Mastery's 1, p83, p198).
 * @param {number[]} dice Each die's roll.
 * @param {number} cut
 * @returns {number[]}
 */
export const cutDice = (dice, cut) => (cut > 0 ? dice.map((value) => Math.max(1, value - cut)) : [...dice]);

/**
 * Damage whose dice are known, cut by points a die, never below 1 a die (Fall Guy, p83; F-239): what the dice lose comes
 * off the total, whatever else was added to it.
 * @param {number} total
 * @param {number[]} dice Each die's roll.
 * @param {number} cut
 * @returns {number}
 */
export const cutRolled = (total, dice, cut) => {
	const sum = (values) => values.reduce((all, value) => all + value, 0);
	return total - sum(dice) + sum(cutDice(dice, cut));
};

/**
 * Damage of so many dice cut by points a die, never below 1 a die, when only the total is known: a hit's total less
 * the cut on each die, at least the dice (as Bail Out! does, p193).
 * @param {number} total
 * @param {number} dice
 * @param {number} cut
 * @returns {number}
 */
export const cutTotal = (total, dice, cut) =>
	(cut > 0 && dice > 0 ? Math.max(Math.min(total, dice), total - cut * dice) : total);

/**
 * How many dice a damage formula rolls: "2d6 + 1d4" rolls 3.
 * @param {string} formula
 * @returns {number}
 */
export const formulaDice = (formula) => [...String(formula ?? "").matchAll(/(\d*)d\d+/g)].reduce((sum, match) => sum + (Number(match[1]) || 1), 0);

/**
 * The damage a fall deals after the Falling check (p108–109). Success takes a
 * quarter of the result off (half on a threat), never below 1 a die; a
 * critical success takes the whole result off, never below 1 for the fall. A
 * critical failure adds 1 to every die. Anything else takes the full fall.
 * @param {number[]} dice Each die's roll.
 * @param {string|null} tier The Falling check's (resultTier), or null with no check.
 * @param {number} [result=0] The check's result.
 * @returns {{total: number, reduced: number}}
 */
export function fallDamage(dice, tier, result = 0) {
	const count = dice.length;
	const rolled = dice.reduce((sum, value) => sum + value, 0) + (tier === "criticalFailure" ? count : 0);
	if (!count) return { total: 0, reduced: 0 };
	if (!succeeded(tier)) return { total: rolled, reduced: 0 };
	const cut = tier === "criticalSuccess" ? result : tier === "threat" ? Math.floor(result / 2) : Math.floor(result / 4);
	const floor = tier === "criticalSuccess" ? 1 : count;
	const total = Math.max(Math.min(floor, rolled), rolled - Math.max(0, cut));
	return { total, reduced: rolled - total };
}

/**
 * The stress a long fall brings (p338): 2 per die of lethal falling damage
 * from 30 ft. or more.
 * @param {object} input
 * @param {number} input.feet  The distance counted.
 * @param {number} input.dice
 * @param {boolean} input.lethal False for a fall into water, whose damage is subdual.
 * @returns {number}
 */
export const fallStress = ({ feet, dice, lethal }) => (lethal && feet >= FALL.stressFrom ? FALL.stressPerDie * dice : 0);

/**
 * Whether the faller ends sprawled: anyone without a successful Falling
 * check (p108).
 * @param {string|null} tier
 * @returns {boolean}
 */
export const fallSprawls = (tier) => !succeeded(tier);

/**
 * The Fortitude saves against a fall's critical injury after an error with
 * the Falling check are at −2 (p109), which the hit carries as +2 to their DC.
 * @param {string|null} tier
 * @returns {number}
 */
export const fallSaveDcBonus = (tier) => (tier === "error" ? 2 : 0);

/**
 * How long a fall takes (p109): up to 150 ft. it begins and ends at the same
 * Initiative Count; to 600 ft. it takes a round, and a round more for each 400
 * ft. past that.
 * @param {number} feet
 * @returns {number} Rounds; 0 for an instant fall.
 */
export function fallRounds(feet) {
	if (feet <= 150) return 0;
	if (feet <= 600) return 1;
	return 1 + Math.ceil((feet - 600) / 400);
}

/**
 * Catching yourself in a fall (p115–116): a Climb check failed by 5 or more falls, and a free Climb check at the
 * surface's DC + 10 may catch the faller, short of the ground, for 1d6 subdual that DR doesn't reduce. A surface of DC
 * 30 or more has no ledges to catch.
 */
export const FALL_CATCH = Object.freeze({ failBy: 5, dcAdd: 10, impossibleAt: 30, damage: "1d6" });

/**
 * The DC to catch yourself after a Climb check, or null when the check didn't drop the climber or nothing can be
 * caught (p115–116).
 * @param {number|null} dc The Climb check's DC.
 * @param {number|null} result Its result.
 * @param {{upTo?: number}} [options] `upTo`: the highest surface DC the climber may catch themselves along, past the
 *   usual (Spider Mastery's 40, p198).
 * @returns {{dc: number|null, fell: boolean}}
 */
export function fallCatch(dc, result, { upTo = 0 } = {}) {
	if (dc == null || result == null || dc - result < FALL_CATCH.failBy) return { dc: null, fell: false };
	const catchable = dc < FALL_CATCH.impossibleAt || dc <= upTo;
	return { dc: catchable ? dc + FALL_CATCH.dcAdd : null, fell: true };
}

/**
 * A fall's distance as a faller counts it (Equilibrium Basics' 20 ft. shorter, p196), never below 0.
 * @param {number} feet
 * @param {number} [shorter=0]
 * @returns {number}
 */
export const fallFor = (feet, shorter = 0) => Math.max(0, feet - Math.max(0, Number(shorter) || 0));
