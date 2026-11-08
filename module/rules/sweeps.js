import { dispositionSide } from "./combat.js";
import { sizeModifiers } from "./maneuvers.js";

/**
 * One action against everyone around you (M88): Quake Strike's Trip of every adjacent opponent (Brawler, p68), Fan
 * Service's Feint or Diversion of every opponent in range (p205), the Raptor's cyclone attack (p80) and the
 * Virtuoso's lecture (Bamboozle, p87). Pure functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

/** A sweep's time: Quake Strike's and Fan Service's are full actions (p68, p205). */
export const SWEEP_TIME = "full";

/**
 * Whether a sweep's roller ends up sprawled (Quake Strike, p68): their own check is a critical failure, or this
 * opponent's resisting check is a critical success. Each contest asks for its own opponent.
 * @param {{criticalFailure?: boolean}|null|undefined} ours The acting side's check.
 * @param {{critical?: boolean}|null|undefined} theirs The opponent's.
 * @returns {boolean}
 */
export const sweepSprawls = (ours, theirs) => Boolean(ours?.criticalFailure || theirs?.critical);

/**
 * The Size modifier a sized maneuver gives a sweep's opponent (p356, p363). The acting side rolls once against all of
 * them, so what the bigger character gains goes on the opponent's side of each contest: the opponent's own +4 per
 * category, or −4 per category the actor is bigger. Only the difference decides who wins.
 * @param {string} actorSize The actor's Size letter.
 * @param {string} targetSize
 * @returns {number}
 */
export function sweepSizeModifier(actorSize, targetSize) {
	const { actor, target } = sizeModifiers(actorSize, targetSize);
	return target - actor;
}

/**
 * Whether a sweep may be made at all (p205): only against more than one opponent, since with one it's the ordinary
 * maneuver, and Fan Service's player must target all of them or only 1.
 * @param {number} count Opponents in range.
 * @returns {boolean}
 */
export const sweepWorthAsking = (count) => Math.trunc(count) > 1;

/* -------------------------------------------- */
/*  Cyclone (Raptor, p80)                        */
/* -------------------------------------------- */

/** The statuses that bar a cyclone attack (p80): bound or held. Pinned brings held. */
export const CYCLONE_BARRED = Object.freeze(["bound", "held"]);

/** The weapon kinds a cyclone attack may be made with: a secret weapon is a melee or hurled weapon (p80). */
export const CYCLONE_KINDS = Object.freeze(["melee", "hurled"]);

/**
 * What a cyclone attack is at its stage (p80): centered on the Raptor's square with a 1-square blast increment. From
 * Cyclone II it gains takedown and deals the weapon's maximum damage in its first and second increments (Ground Zero
 * and the ring around it), dropping off as usual past them.
 * @param {number} stage 1 for Cyclone I, 2 for Cyclone II.
 * @returns {{increment: number, fullRings: number, maximize: boolean, qualities: string[]}|null} Null below Cyclone I.
 */
export function cycloneAttack(stage) {
	const at = Math.trunc(stage) || 0;
	if (at < 1) return null;
	const second = at >= 2;
	return { increment: 1, fullRings: second ? 2 : 1, maximize: second, qualities: second ? ["TKD"] : [] };
}

/**
 * Whether a cyclone attack spares a token (p80): the Raptor's own, and teammates', those on the Raptor's side.
 * Neutral bystanders and opponents are caught.
 * @param {number|null|undefined} disposition The token's.
 * @param {number|null|undefined} own The Raptor's token's.
 * @returns {boolean}
 */
export function cycloneSpares(disposition, own) {
	const side = dispositionSide(own);
	return side !== 0 && dispositionSide(disposition) === side;
}

/* -------------------------------------------- */
/*  Bamboozle's lecture (Virtuoso, p87)          */
/* -------------------------------------------- */

/** The save a lecture's listeners make (p87). */
export const LECTURE_SAVE = "will";

/** The condition a listener who fails it gains (p87). */
export const LECTURE_CONDITION = "fixated";

/**
 * A lecture's numbers (p87): the Will save's DC is the Virtuoso's Profession bonus, and a listener who fails is
 * fixated for rounds equal to their Intelligence modifier. Without an Intelligence bonus it fixates no one.
 * @param {{professionBonus: number, intMod: number}} input
 * @returns {{dc: number, rounds: number}}
 */
export function lectureOf({ professionBonus, intMod }) {
	return { dc: Math.max(0, Math.trunc(professionBonus) || 0), rounds: Math.max(0, Math.trunc(intMod) || 0) };
}
