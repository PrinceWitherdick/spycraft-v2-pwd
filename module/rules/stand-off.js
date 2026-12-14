/**
 * Stand offs (p361–362): the Reflex save that turns an attack into one, the
 * Resolve (Wis) contest each round, the stress it deals, cracking, and when
 * it ends. Pure functions with no Foundry dependency. Page numbers are PDF
 * page indexes (printed page + 2).
 */

import { teamRollers } from "./checks.js";
import { CQB_RANGE } from "./combat.js";
import { thresholdsExceeded } from "./damage.js";

/**
 * A stand off's numbers (p361–362): 1 action die and −5 Initiative for the
 * Reflex save against 10 + the attacker's base attack bonus; each round's
 * losers take 1d6 + the winner's Wis modifier in stress, at least 1; joining
 * one is a half action from within CQB Range.
 */
export const STAND_OFF = Object.freeze({
	dice: 1,
	baseDc: 10,
	stress: "1d6",
	minStress: 1,
	skill: "resolve",
	attribute: "wis",
	tags: Object.freeze(["VIS"])
});

/**
 * The Reflex save DC to force a stand off (p361).
 * @param {number} attackerBab The attacker's base attack bonus (an NPC's Attack bonus).
 * @returns {number}
 */
export function standOffDc(attackerBab) {
	return STAND_OFF.baseDc + (attackerBab ?? 0);
}

/**
 * Whether a target may answer an attack with a stand off (p361): a special
 * character, with an action die to spend, attacked from within melee or CQB
 * Range, before the attack check. It's a free action (p363), so one who can take no actions (unconscious, stunned,
 * dazed: p340, p344) can't (F-034).
 * @param {object} input
 * @param {boolean} input.special   The target is a special character.
 * @param {number} input.dice       Action dice the target may spend.
 * @param {number|null} input.distance Feet between them; null when unknown.
 * @param {number} [input.cqb=30]   CQB Range's far edge.
 * @param {boolean} [input.unable=false] The target can take no actions.
 * @returns {boolean}
 */
export function canStandOff({ special, dice, distance, cqb = CQB_RANGE, unable = false }) {
	if (!special || unable || !(dice >= STAND_OFF.dice)) return false;
	return distance == null || distance <= cqb;
}

/**
 * The stress a round's loser takes (p362): the 1d6 roll + the winner's Wis
 * modifier, at least 1.
 * @param {number} roll
 * @param {number} winnerWisMod
 * @returns {number}
 */
export function standOffStress(roll, winnerWisMod) {
	return Math.max(STAND_OFF.minStress, roll + (winnerWisMod ?? 0));
}

/**
 * Whether stress cracks a participant (p362): it takes their stress past one
 * or more of their stress thresholds (multiples of Wis, p341).
 * @param {number} before
 * @param {number} after
 * @param {number} wis The Wisdom score.
 * @returns {boolean}
 */
export function cracks(before, after, wis) {
	return thresholdsExceeded(after, wis) > thresholdsExceeded(before, wis);
}

/**
 * The member who rolls for a side (p362): a group of 2 or more makes a team
 * check with the highest bonus among them.
 * @param {{id: string, bonus: number}[]} members Those still in the stand off.
 * @returns {{id: string, bonus: number}|null}
 */
export function sideRoller(members) {
	return teamRollers(members, "best")[0] ?? null;
}

/**
 * What choosing to be attacked does to a cracked participant (p362): the
 * strike hits and drops a special character to −1 wounds, or kills a
 * standard one.
 * @param {"special"|"standard"} kind
 * @returns {{wounds: number|null, status: "dying"|"dead"}}
 */
export function beAttacked(kind) {
	return kind === "special" ? { wounds: -1, status: "dying" } : { wounds: null, status: "dead" };
}

/**
 * Whether a stand off is over (p362): once one side has no one left in it,
 * everyone else having surrendered or given in.
 * @param {{members: {out?: boolean}[]}[]} sides
 * @returns {boolean}
 */
export function standOffOver(sides) {
	return sides.filter((side) => side.members.some((member) => !member.out)).length <= 1;
}
