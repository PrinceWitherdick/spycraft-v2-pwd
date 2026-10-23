import { SIZE_ORDER, sizeSteps } from "./grapple.js";

/**
 * The Disarm action (p358): an attack action of 1 half action and 1 shot,
 * with 2 more error range, against 1 opponent in Reach (unarmed or melee) or
 * CQB Range (otherwise). Both make an opposed Standard Attack check. Page
 * numbers are PDF page indexes (printed page + 2).
 */

/** The bonus for holding the weapon in both hands, and per Size category the weapon is bigger (p358). */
export const DISARM_BONUS = Object.freeze({ twoHands: 4, perSize: 4 });

/** How far a disarmed weapon flies when the winner sends it off: 1d4+1 squares (p358). */
export const DISARM_FLIGHT = "1d4 + 1";

/** An unarmed character's "weapon" counts as 2 Size categories smaller than they are (p358). */
export const UNARMED_SIZE_STEPS = -2;

/**
 * The Size a side's weapon counts as.
 * @param {{sizeCategory?: string}|null} weapon Null unarmed.
 * @param {string} holder The character's Size.
 * @returns {string}
 */
export function disarmSize(weapon, holder = "M") {
	if (weapon) return weapon.sizeCategory || holder;
	const index = Math.max(0, SIZE_ORDER.indexOf(holder || "M") + UNARMED_SIZE_STEPS);
	return SIZE_ORDER[index];
}

/**
 * Each side's bonus with the opposed check: +4 for a weapon held in both hands,
 * and +4 per Size category one weapon is bigger than the other, unless the acting
 * character uses a ranged weapon (p358).
 * @param {object} input
 * @param {{weapon: object|null, size: string, twoHands: boolean, ranged: boolean}} input.actor
 * @param {{weapon: object|null, size: string, twoHands: boolean}} input.opponent
 * @returns {{actor: {label: string, value: number}[], opponent: {label: string, value: number}[]}}
 */
export function disarmModifiers({ actor, opponent }) {
	const result = { actor: [], opponent: [] };
	if (actor.twoHands) result.actor.push({ label: "twoHands", value: DISARM_BONUS.twoHands });
	if (opponent.twoHands) result.opponent.push({ label: "twoHands", value: DISARM_BONUS.twoHands });
	if (!actor.ranged) {
		const steps = sizeSteps(disarmSize(opponent.weapon, opponent.size), disarmSize(actor.weapon, actor.size));
		if (steps > 0) result.actor.push({ label: "size", value: steps * DISARM_BONUS.perSize });
		if (steps < 0) result.opponent.push({ label: "size", value: -steps * DISARM_BONUS.perSize });
	}
	return result;
}

/**
 * Whether an opponent is close enough to disarm: in Reach for an unarmed or melee
 * attempt, in CQB Range otherwise (p358).
 * @param {object} input
 * @param {number|null} input.feet  Distance to the opponent; null when unknown.
 * @param {boolean} input.ranged    The acting character uses a ranged weapon.
 * @param {number} input.reach      Feet.
 * @param {number} input.cqb        CQB Range's far edge in feet.
 * @returns {boolean|null} Null when the distance is unknown.
 */
export function disarmInRange({ feet, ranged, reach, cqb }) {
	if (feet == null || !Number.isFinite(feet)) return null;
	return feet <= (ranged ? cqb : reach);
}

/**
 * @typedef {object} DisarmOutcome
 * @property {boolean} drop       The opponent drops the weapon.
 * @property {"adjacent"|"choose"|null} landing Where it lands: an adjacent square by the Deviation Diagram, or the
 *   winner's choice of adjacent square or 1d4+1 squares in a random direction.
 * @property {boolean} take       The acting character, or a teammate or ally adjacent to the opponent with a free hand, may take it.
 * @property {boolean} flatFooted The acting character becomes flat-footed.
 * @property {boolean} counter    The opponent may take 1 Disarm action against the acting character as a free action.
 * @property {boolean} finalAttack The opponent gains 1 final attack against the acting character.
 */

/**
 * What a Disarm's opposed check does (p358). A threat counts whether or not it
 * was activated; a critical is an activated threat, or the loser's activated error.
 * @param {object} input
 * @param {boolean} input.actorWon
 * @param {{threat?: boolean, critical?: boolean}} input.winner
 * @param {{error?: boolean, criticalFailure?: boolean}} input.loser
 * @param {boolean} [input.safe=false] Losing leaves the acting character neither flat-footed nor open to a Disarm
 *   back (Expert Disarm, p176).
 * @returns {DisarmOutcome}
 */
export function disarmOutcome({ actorWon, winner = {}, loser = {}, safe = false }) {
	const critical = Boolean(winner.critical || loser.criticalFailure);
	const edge = critical || Boolean(winner.threat || loser.error);
	return {
		drop: actorWon,
		landing: actorWon ? (edge ? "choose" : "adjacent") : null,
		take: actorWon && critical,
		flatFooted: !actorWon && !safe,
		counter: !actorWon && edge && !safe,
		finalAttack: !actorWon && critical
	};
}
