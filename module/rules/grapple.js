/**
 * Grapples (p359–360): who may grapple whom, the opposed Athletics (Str)
 * checks and their modifiers, what winning and losing do, and the grapple
 * benefits a winner picks from. Pure functions with no Foundry dependency.
 * Page numbers are PDF page indexes (printed page + 2).
 *
 * A grapple is a contest between two sides. The first check starts it (the
 * opponent becomes held); each later check, a full action for either side,
 * wins its winner 1 benefit, or 2 with a critical success or the loser's
 * critical failure.
 */

import { rankOpposed } from "./checks.js";
import { CONVERT_PENALTY, SIZE_MODIFIERS } from "./combat.js";

/**
 * The numbers of a grapple (p359–360): +4 per Size category to the bigger
 * side; an opponent at most 1 category bigger; −4 while going for or holding
 * a second opponent, at most 2 held; −2 while muting an opponent; the attack
 * penalty for converting damage (p347) with Injure and Use Weapon.
 */
export const GRAPPLE = Object.freeze({
	sizeBonus: 4,
	maxSizeAbove: 1,
	secondOpponent: -4,
	maxHeld: 2,
	mute: -2,
	convert: CONVERT_PENALTY,
	skill: "athletics",
	attribute: "str",
	tags: Object.freeze(["ACP", "GSP"])
});

/** Size letters from smallest to biggest (Table 5.13). */
export const SIZE_ORDER = Object.freeze(Object.keys(SIZE_MODIFIERS));

/**
 * How many Size categories `other` is above `own` (negative when below).
 * @param {string} own
 * @param {string} other
 * @returns {number}
 */
export function sizeSteps(own = "M", other = "M") {
	const index = (size) => {
		const found = SIZE_ORDER.indexOf(size);
		return found < 0 ? SIZE_ORDER.indexOf("M") : found;
	};
	return index(other) - index(own);
}

/**
 * Whether a character may grapple an opponent: up to 1 Size category bigger (p359).
 * @param {string} own
 * @param {string} target
 * @returns {boolean}
 */
export function canGrapple(own, target) {
	return sizeSteps(own, target) <= GRAPPLE.maxSizeAbove;
}

/**
 * How many characters may grapple one target (p359): 2 against a smaller
 * one, 4 against one their Size, 8 against one a category bigger.
 * @param {string} grappler
 * @param {string} target
 * @returns {number}
 */
export function maxGrapplers(grappler, target) {
	const steps = sizeSteps(grappler, target);
	if (steps < 0) return 2;
	if (steps === 0) return 4;
	return steps === 1 ? 8 : 0;
}

/**
 * The modifiers on one side's opposed Athletics check (p359–360).
 * @param {object} input
 * @param {string} [input.size="M"]         This side's Size.
 * @param {string} [input.opponentSize="M"]
 * @param {boolean} [input.second=false]     Going for, or holding, a second opponent.
 * @param {boolean} [input.muting=false]     This side is muting its opponent.
 * @param {boolean} [input.convert=false]    Converting Injure or Use Weapon damage (p347).
 * @returns {{label: string, value: number}[]} Only those that apply.
 */
export function grappleModifiers({ size = "M", opponentSize = "M", second = false, muting = false, convert = false }) {
	return [
		{ label: "size", value: Math.max(0, -sizeSteps(size, opponentSize)) * GRAPPLE.sizeBonus },
		{ label: "grappleSecond", value: second ? GRAPPLE.secondOpponent : 0 },
		{ label: "grappleMute", value: muting ? GRAPPLE.mute : 0 },
		{ label: "convert", value: convert ? GRAPPLE.convert : 0 }
	].filter((entry) => entry.value);
}

/**
 * @typedef {object} ContestSide
 * @property {string} id
 * @property {number} result
 * @property {number} bonus
 * @property {number} [rollOff]    A d20 to break a tie the bonuses leave (p93).
 * @property {boolean} [critical]  The side activated a threat: a critical success.
 * @property {boolean} [criticalFailure] The side's error was activated.
 */

/**
 * Who wins a two-sided opposed check (p93): the higher result, then the
 * higher bonus, then a d20 roll-off.
 * @param {ContestSide[]} sides
 * @returns {{winner: ContestSide|null, loser: ContestSide|null, needsRollOff: boolean, critical: boolean}}
 *   `critical` when the winner scored a critical success or the loser a critical failure.
 */
export function contestWinner(sides) {
	const places = rankOpposed(sides, { breakTies: true });
	if (places.length < 2 || places[0].length > 1) {
		return { winner: null, loser: null, needsRollOff: sides.length > 1 && places[0]?.length > 1, critical: false };
	}
	const winner = places[0][0];
	const loser = places[1][0];
	return { winner, loser, needsRollOff: false, critical: Boolean(winner.critical || loser.criticalFailure) };
}

/**
 * What starting a grapple does (p359). The grappler steps into the target's
 * square; winning holds the target and leaves the grappler vulnerable while
 * they hold them, and a critical adds a free benefit. Losing pushes the
 * grappler back flat-footed, or sprawled on a critical.
 * @param {{grapplerWon: boolean, critical: boolean}} input
 * @returns {{grappler: string[], target: string[], holds: boolean, benefits: number, pushedBack: boolean}}
 *   The statuses each side gains.
 */
export function startOutcome({ grapplerWon, critical }) {
	if (grapplerWon) return { grappler: ["vulnerable"], target: ["held"], holds: true, benefits: critical ? 1 : 0, pushedBack: false };
	return { grappler: [critical ? "sprawled" : "flatFooted"], target: [], holds: false, benefits: 0, pushedBack: true };
}

/**
 * Benefits a later grapple check's winner gains (p359): 1, or 2 with a
 * critical success or the loser's critical failure.
 * @param {boolean} critical
 * @returns {number}
 */
export function benefitCount(critical) {
	return critical ? 2 : 1;
}

/**
 * The grapple benefits (p359–360). `needs` says when one may be picked:
 * - `selfPinned`, `selfHeld`: the winner is pinned or held;
 * - `opponentHeld`: the loser is held or pinned; `opponentPinned`: pinned;
 * - `holdingHeld`: the winner holds the loser and the loser isn't pinned;
 * - `holding`: the winner holds the loser;
 * - `allHeld`: every opponent in the grapple is held or pinned.
 */
export const GRAPPLE_BENEFITS = Object.freeze({
	breakPin: { needs: "selfPinned" },
	disarm: { needs: "opponentHeld" },
	drawWeapon: { needs: null },
	escapeHold: { needs: "selfHeld" },
	injure: { needs: "opponentHeld" },
	grappleSecond: { needs: "holdingHeld" },
	manipulateGear: { needs: null },
	move: { needs: "allHeld" },
	mute: { needs: null },
	pin: { needs: "holdingHeld" },
	sprawl: { needs: "opponentHeld" },
	throw: { needs: "holding" },
	useWeapon: { needs: "opponentPinned" }
});

/**
 * @typedef {object} GrappleStanding
 * @property {boolean} selfHeld
 * @property {boolean} selfPinned
 * @property {boolean} opponentHeld   Held or pinned.
 * @property {boolean} opponentPinned
 * @property {boolean} holding        The winner holds the loser.
 * @property {boolean} [allHeld]      Every opponent in the grapple is held or pinned; the loser's standing when not given.
 */

/**
 * The benefits a winner may pick, in the book's order.
 * @param {GrappleStanding} standing
 * @returns {string[]}
 */
export function availableBenefits(standing) {
	const met = benefitNeedsMet(standing);
	return Object.entries(GRAPPLE_BENEFITS).filter(([, { needs }]) => !needs || met[needs]).map(([key]) => key);
}

/**
 * Which of GRAPPLE_BENEFITS' `needs` a winner's standing meets; feats' grapple
 * tricks name the same needs (module/rules/feat-rules.js).
 * @param {GrappleStanding} standing
 * @returns {Record<string, boolean>}
 */
export function benefitNeedsMet(standing) {
	return {
		selfPinned: standing.selfPinned,
		selfHeld: standing.selfHeld || standing.selfPinned,
		opponentHeld: standing.opponentHeld || standing.opponentPinned,
		opponentPinned: standing.opponentPinned,
		holdingHeld: standing.holding && !standing.opponentPinned,
		holding: standing.holding,
		allHeld: standing.allHeld ?? (standing.opponentHeld || standing.opponentPinned)
	};
}

/**
 * @typedef {object} BenefitEffect
 * @property {{add: string[], remove: string[]}} self      Statuses for the winner.
 * @property {{add: string[], remove: string[]}} opponent  Statuses for the loser.
 * @property {"none"|"flat"|"unarmed"|"weapon"|"opponentWeapon"} damage What deals the damage, if any:
 *   dice of its own (`flat`), the winner's unarmed damage, the weapon they grapple with, or the loser's weapon.
 * @property {string} [flat]        The dice when `damage` is "flat".
 * @property {number} [strength]    A modifier added to those dice.
 * @property {number} [extra]       Damage added on top of the unarmed damage.
 * @property {string[]} [types]     Damage types it's fixed to.
 * @property {boolean} [releases]   The hold between the two ends.
 * @property {boolean} [mutes]      The winner is muting the loser.
 */

/**
 * What a benefit does (p359–360). Those the system can't carry out (a
 * dropped weapon, gear used, a move) are reported for the table.
 * @param {string} key A key of GRAPPLE_BENEFITS.
 * @param {object} [input]
 * @param {number} [input.strMod=0] The winner's Strength modifier.
 * @returns {BenefitEffect}
 */
export function benefitEffect(key, { strMod = 0 } = {}) {
	const none = { add: [], remove: [] };
	const effect = { self: none, opponent: none, damage: "none" };
	switch (key) {
		case "breakPin":
			return { ...effect, self: { add: [], remove: ["pinned"] } };
		case "escapeHold":
			return { ...effect, self: { add: [], remove: ["held", "pinned"] }, releases: true };
		case "injure":
			return { ...effect, damage: "weapon" };
		case "mute":
			return { ...effect, opponent: { add: ["mute"], remove: [] }, mutes: true };
		case "pin":
			return { ...effect, opponent: { add: ["pinned"], remove: [] } };
		case "sprawl":
			// 1d4 subdual + the Strength modifier; the winner goes prone too.
			return { ...effect, self: { add: ["prone"], remove: [] }, opponent: { add: ["sprawled"], remove: [] }, damage: "flat", flat: "1d4", strength: strMod, types: ["subdual"] };
		case "throw":
			// Standard unarmed damage plus the Strength bonus again, at least +1.
			return { ...effect, opponent: { add: ["sprawled"], remove: ["held", "pinned"] }, damage: "unarmed", extra: Math.max(1, strMod), releases: true };
		case "useWeapon":
			return { ...effect, damage: "opponentWeapon" };
		default:
			return effect;
	}
}

/**
 * The formula for a flat part of damage with a modifier: "1d4 + 2", "1d4 - 1".
 * @param {string} dice
 * @param {number} modifier
 * @returns {string}
 */
export function withModifier(dice, modifier) {
	if (!modifier) return dice;
	return `${dice} ${modifier < 0 ? "-" : "+"} ${Math.abs(modifier)}`;
}

/**
 * @typedef {object} GrappleRecord
 * @property {string[]} holding  Those this character holds.
 * @property {string[]} heldBy   Those holding this character.
 * @property {string|null} muting Whom this character is muting.
 */

/** A character in no grapple. */
export const NO_GRAPPLE = Object.freeze({ holding: [], heldBy: [], muting: null });

/**
 * Normalize a stored grapple record.
 * @param {Partial<GrappleRecord>|null|undefined} record
 * @returns {GrappleRecord}
 */
export function grappleRecord(record) {
	return {
		holding: [...new Set(record?.holding ?? [])],
		heldBy: [...new Set(record?.heldBy ?? [])],
		muting: record?.muting ?? null
	};
}

/**
 * The records after one character takes hold of another.
 * @param {GrappleRecord} holder
 * @param {GrappleRecord} held
 * @param {{holder: string, held: string}} ids
 * @returns {{holder: GrappleRecord, held: GrappleRecord}}
 */
export function takeHold(holder, held, ids) {
	return {
		holder: { ...holder, holding: [...new Set([...holder.holding, ids.held])] },
		held: { ...held, heldBy: [...new Set([...held.heldBy, ids.holder])] }
	};
}

/**
 * The records after a hold between two characters ends, whichever way round
 * it was. Muting ends with it.
 * @param {GrappleRecord} a
 * @param {GrappleRecord} b
 * @param {{a: string, b: string}} ids
 * @returns {{a: GrappleRecord, b: GrappleRecord}}
 */
export function releaseHold(a, b, ids) {
	const free = (record, other) => ({
		holding: record.holding.filter((id) => id !== other),
		heldBy: record.heldBy.filter((id) => id !== other),
		muting: record.muting === other ? null : record.muting
	});
	return { a: free(a, ids.b), b: free(b, ids.a) };
}

/**
 * Whether a record is in any grapple.
 * @param {GrappleRecord} record
 * @returns {boolean}
 */
export function inGrapple(record) {
	return record.holding.length > 0 || record.heldBy.length > 0;
}

/**
 * Whether two characters are grappling each other.
 * @param {GrappleRecord} record
 * @param {string} other
 * @returns {boolean}
 */
export function grapplingWith(record, other) {
	return record.holding.includes(other) || record.heldBy.includes(other);
}
