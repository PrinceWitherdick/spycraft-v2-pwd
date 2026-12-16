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
	// Joint Lock's penalty on a held opponent's checks to escape the one who locked them (p190; M110).
	jointLock: -4,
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
 * How many characters may grapple one target together (p359): the fewest
 * any one of them allows, so a smaller grappler among them sets the limit.
 * @param {string[]} sizes The grapplers' Sizes.
 * @param {string} target
 * @returns {number}
 */
export function grapplerLimit(sizes, target) {
	return sizes.length ? Math.min(...sizes.map((size) => maxGrapplers(size, target))) : 0;
}

/**
 * Whether two combatants act on the same Initiative Count this round (p359): the
 * same count, or one Joint Action (p360).
 * @param {{id: string, initiative: number|null, jointLeader?: string, jointRound?: number|null}} a
 * @param {{id: string, initiative: number|null, jointLeader?: string, jointRound?: number|null}} b
 * @param {number} round
 * @returns {boolean}
 */
export function sameCount(a, b, round) {
	const leader = (combatant) => (combatant.jointLeader && combatant.jointRound === round ? combatant.jointLeader : combatant.id);
	if (leader(a) === leader(b)) return true;
	return a.initiative != null && a.initiative === b.initiative;
}

/**
 * Why a character may not join others grappling one target, if they may not
 * (p359): the target must be at most 1 Size category bigger and adjacent; to
 * start a grapple together they must act on the same Initiative Count; no one
 * in a hold of several holds a second target; and the target's Size caps how
 * many may grapple it.
 * @param {object} input
 * @param {boolean} input.canGrapple   The joiner's Size allows it (canGrapple).
 * @param {boolean} input.adjacent     The target is within the joiner's reach.
 * @param {boolean} [input.sameCount=true] They act on the leader's Initiative Count, when starting one together.
 * @param {number} [input.holding=0]   Others the joiner holds already.
 * @param {number} input.count         Those grappling the target already.
 * @param {number} input.limit         grapplerLimit with the joiner counted.
 * @returns {"tooBig"|"notAdjacent"|"notSameCount"|"holdingOne"|"full"|null}
 */
export function joinBlock({ canGrapple: allowed, adjacent, sameCount: together = true, holding = 0, count, limit }) {
	if (!allowed) return "tooBig";
	if (!adjacent) return "notAdjacent";
	if (!together) return "notSameCount";
	if (holding > 0) return "holdingOne";
	return count + 1 > limit ? "full" : null;
}

/**
 * The modifiers on one side's opposed Athletics check (p359–360).
 * @param {object} input
 * @param {string} [input.size="M"]         This side's Size.
 * @param {string} [input.opponentSize="M"]
 * @param {boolean} [input.second=false]     Going for, or holding, a second opponent.
 * @param {boolean} [input.muting=false]     This side is muting its opponent.
 * @param {boolean} [input.convert=false]    Converting Injure or Use Weapon damage (p347).
 * @param {boolean} [input.jointLocked=false] The opponent holds this side in a Joint Lock, so its checks to escape them
 *   take −4 (Submission Moves, p190; M110).
 * @returns {{label: string, value: number}[]} Only those that apply.
 */
export function grappleModifiers({ size = "M", opponentSize = "M", second = false, muting = false, convert = false, jointLocked = false }) {
	return [
		{ label: "size", value: Math.max(0, -sizeSteps(size, opponentSize)) * GRAPPLE.sizeBonus },
		{ label: "grappleSecond", value: second ? GRAPPLE.secondOpponent : 0 },
		{ label: "grappleMute", value: muting ? GRAPPLE.mute : 0 },
		{ label: "jointLock", value: jointLocked ? GRAPPLE.jointLock : 0 },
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
 * @property {boolean} [ruined]    A helper's critical failure ruined the side's check (p93).
 */

/**
 * Who wins a two-sided opposed check (p93): the higher result, then the
 * higher bonus, then a d20 roll-off. A side a helper's critical failure ruined
 * loses to one that wasn't.
 * @param {ContestSide[]} sides
 * @returns {{winner: ContestSide|null, loser: ContestSide|null, needsRollOff: boolean, critical: boolean}}
 *   `critical` when the winner scored a critical success or the loser a critical failure.
 */
export function contestWinner(sides) {
	const ruined = sides.filter((side) => side.ruined);
	if (sides.length === 2 && ruined.length === 1) {
		const winner = sides.find((side) => !side.ruined);
		return { winner, loser: ruined[0], needsRollOff: false, critical: Boolean(winner.critical) };
	}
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
 * @returns {{grappler: string[], target: string[], holds: boolean, benefits: number, stepsIn: boolean, pushedBack: boolean}}
 *   The statuses each side gains; `stepsIn` when the grappler stays in the target's square.
 */
export function startOutcome({ grapplerWon, critical }) {
	if (grapplerWon) return { grappler: ["vulnerable"], target: ["held"], holds: true, benefits: critical ? 1 : 0, stepsIn: true, pushedBack: false };
	return { grappler: [critical ? "sprawled" : "flatFooted"], target: [], holds: false, benefits: 0, stepsIn: false, pushedBack: true };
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

/** Item types Manipulate Opponent's Gear never acts on: weapons (Disarm's), what they fire, and vehicles (p359). */
const UNMANIPULATED = Object.freeze(["weapon", "ammunition", "vehicle"]);

/**
 * @typedef {object} ManipulatedGear  A piece of the loser's gear as Manipulate Opponent's Gear reads it.
 * @property {string} type            The item type.
 * @property {boolean} [carried=true] On the character, not left somewhere.
 * @property {boolean} [concealed]    Concealed, covered or stashed: armor hidden under clothing, a miniature that isn't
 *   out, an upgrade installed in something else.
 * @property {"time"|"uses"|null} [battery] A timed item is switched on and off; one with uses is used.
 * @property {boolean} [on]           A timed item switched on.
 * @property {boolean} [computer]
 * @property {boolean} [poweredDown]  A computer powered down (p376).
 * @property {boolean} [worn]         Armor being worn.
 * @property {boolean} [unbuckled]    Worn armor already unbuckled.
 */

/**
 * What Manipulate Opponent's Gear may do with a piece of the loser's gear (p359): ready, activate, deactivate or
 * otherwise use 1 piece of non-weapon gear that isn't concealed, covered or stashed. Non-weapon gear has no ready
 * state of its own here, so it acts on what's out and in reach: a timed item is switched on or off, a computer
 * powered up or down, an item with uses used, and worn armor unbuckled; "other" is any other use, for the GC to judge.
 * @param {ManipulatedGear} entry
 * @returns {string[]} Some of switchOn, switchOff, powerUp, powerDown, use, unbuckle, then "other"; [] when it can't
 *   be picked.
 */
export function gearManipulations(entry) {
	if (!entry || UNMANIPULATED.includes(entry.type) || entry.carried === false || entry.concealed) return [];
	const actions = [];
	if (entry.battery === "time") actions.push(entry.on ? "switchOff" : "switchOn");
	if (entry.computer) actions.push(entry.poweredDown ? "powerUp" : "powerDown");
	if (entry.battery === "uses") actions.push("use");
	if (entry.type === "armor" && entry.worn && !entry.unbuckled) actions.push("unbuckle");
	return [...actions, "other"];
}

/**
 * Unbuckled armor's DR (p359): ½ standard, rounded down, until its wearer spends a half action outside a grapple
 * to adjust it.
 * @template {number|{melee: number, ranged: number}} T
 * @param {T} dr A number, or melee and ranged DR.
 * @returns {T}
 */
export function unbuckledDr(dr) {
	const half = (value) => Math.floor(Math.max(0, Number(value) || 0) / 2);
	if (dr && typeof dr === "object") return { ...dr, melee: half(dr.melee), ranged: half(dr.ranged) };
	return half(dr);
}

/**
 * @typedef {object} GrappleStanding
 * @property {boolean} selfHeld
 * @property {boolean} selfPinned
 * @property {boolean} opponentHeld   Held or pinned.
 * @property {boolean} opponentPinned
 * @property {boolean} holding        The winner holds the loser.
 * @property {boolean} [allHeld]      Every opponent in the grapple is held or pinned; the loser's standing when not given.
 * @property {boolean} [threat]       The winner's check scored a threat (Tighten the Noose, p181; M90).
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
		allHeld: standing.allHeld ?? (standing.opponentHeld || standing.opponentPinned),
		// Tighten the Noose (p181; M90): the winner's check scored a threat, against an opponent they hold.
		threatHolding: Boolean(standing.holding && standing.threat)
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
 * @property {boolean} [escapes]    The winner breaks every hold on them and moves off (Escape Hold).
 * @property {boolean} [moves]      The winner moves, bringing those held along (Move).
 * @property {boolean} [throws]     The loser lands in an empty adjacent square (Throw).
 * @property {boolean} [second]     The winner goes for a second opponent (Grapple Second Opponent).
 */

/**
 * What a benefit does (p359–360). What happens on the map (Escape Hold, Move,
 * Throw, Grapple Second Opponent) is flagged for the caller; gear used is
 * reported for the table.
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
			return { ...effect, self: { add: [], remove: ["held", "pinned"] }, releases: true, escapes: true };
		case "grappleSecond":
			return { ...effect, second: true };
		case "move":
			return { ...effect, moves: true };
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
			return { ...effect, opponent: { add: ["sprawled"], remove: ["held", "pinned"] }, damage: "unarmed", extra: Math.max(1, strMod), releases: true, throws: true };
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
 * @property {string[]} garroting Those this character's readied garrote keeps mute while held (Garrote Basics, p180; M90).
 * @property {string[]} jointLockedBy Those holding this character in a Joint Lock, whose escape checks against them take
 *   −4 (Submission Moves, p190; M110).
 * @property {{target: string, round: number|null, streak: number}|null} sleeper This character's last Sleeper Hold: on
 *   whom, in which combat round, and how many rounds in a row came before it (p187; M110; module/rules/holds.js).
 */

/** The actor flag a character's grapple record is kept in (module/actions/grapple.js). */
export const GRAPPLE_RECORD_FLAG = "grapple";

/**
 * The opponents a free-action grapple trick may be used on now (Sleeper Hold, Breathtaking Hold, Back Breaker; p187,
 * p190, p191; F-175): those the character holds whose standing meets the trick's `needs`, with no grapple check won.
 * @param {string|undefined} needs The trick's need (benefitNeedsMet's keys).
 * @param {{uuid: string, held: boolean, pinned: boolean}[]} held The opponents the character holds, and how.
 * @param {{held?: boolean, pinned?: boolean}} [self] The character's own standing.
 * @returns {string[]} Their uuids.
 */
export function freeTrickOpponents(needs, held, self = {}) {
	return (held ?? []).filter((opponent) => !needs || benefitNeedsMet({
		selfHeld: Boolean(self.held), selfPinned: Boolean(self.pinned), opponentHeld: Boolean(opponent.held), opponentPinned: Boolean(opponent.pinned),
		holding: true, allHeld: Boolean(opponent.held || opponent.pinned)
	})[needs]).map((opponent) => opponent.uuid);
}

/** A character in no grapple. */
export const NO_GRAPPLE = Object.freeze({ holding: [], heldBy: [], muting: null, garroting: [], jointLockedBy: [], sleeper: null });

/**
 * Normalize a stored grapple record.
 * @param {Partial<GrappleRecord>|null|undefined} record
 * @returns {GrappleRecord}
 */
export function grappleRecord(record) {
	return {
		holding: [...new Set(record?.holding ?? [])],
		heldBy: [...new Set(record?.heldBy ?? [])],
		muting: record?.muting ?? null,
		garroting: [...new Set(record?.garroting ?? [])],
		jointLockedBy: [...new Set(record?.jointLockedBy ?? [])],
		sleeper: record?.sleeper?.target
			? { target: record.sleeper.target, round: record.sleeper.round ?? null, streak: Math.max(0, Math.trunc(Number(record.sleeper.streak) || 0)) }
			: null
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
 * it was. Muting ends with it, and a garrote's, a Joint Lock and a run of Sleeper Holds (p187, p190; M110).
 * @param {GrappleRecord} a
 * @param {GrappleRecord} b
 * @param {{a: string, b: string}} ids
 * @returns {{a: GrappleRecord, b: GrappleRecord}}
 */
export function releaseHold(a, b, ids) {
	const free = (record, other) => ({
		holding: record.holding.filter((id) => id !== other),
		heldBy: record.heldBy.filter((id) => id !== other),
		muting: record.muting === other ? null : record.muting,
		garroting: (record.garroting ?? []).filter((id) => id !== other),
		jointLockedBy: (record.jointLockedBy ?? []).filter((id) => id !== other),
		sleeper: record.sleeper?.target === other ? null : record.sleeper ?? null
	});
	return { a: free(a, ids.b), b: free(b, ids.a) };
}

/**
 * A record with everyone it names who's gone let go of (M149): a deleted token's character, whose hold would otherwise
 * keep the other held for good.
 * @param {GrappleRecord} record
 * @param {(id: string) => boolean} gone
 * @returns {GrappleRecord}
 */
export function withoutGone(record, gone) {
	const named = new Set([...record.holding, ...record.heldBy, ...(record.garroting ?? []), ...(record.jointLockedBy ?? []),
		record.muting, record.sleeper?.target].filter(Boolean));
	let kept = record;
	for (const id of named) if (gone(id)) kept = releaseHold(kept, grappleRecord(null), { a: "", b: id }).a;
	return kept;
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

/**
 * Everyone in one grapple with a character: all linked to them by holds,
 * however many steps away.
 * @param {string} start
 * @param {(id: string) => GrappleRecord} recordOf
 * @returns {Set<string>} With `start` in it.
 */
export function grappleGroup(start, recordOf) {
	const group = new Set([start]);
	const queue = [start];
	while (queue.length) {
		const record = recordOf(queue.shift());
		for (const id of [...record.holding, ...record.heldBy]) {
			if (group.has(id)) continue;
			group.add(id);
			queue.push(id);
		}
	}
	return group;
}

/**
 * Whether anyone in a grapple is still held.
 * @param {Iterable<string>} ids
 * @param {(id: string) => GrappleRecord} recordOf
 * @returns {boolean}
 */
export function anyoneHeld(ids, recordOf) {
	return [...ids].some((id) => recordOf(id).heldBy.length > 0);
}

/**
 * How far the Move benefit takes its winner and those they hold (p359): a
 * Standard Move when every opponent in the grapple is pinned, else a bonus
 * 5-ft. step when every one is held.
 * @param {{allHeld: boolean, allPinned: boolean}} standing
 * @returns {"standardMove"|"step"|null}
 */
export function moveReach({ allHeld, allPinned }) {
	if (allPinned) return "standardMove";
	return allHeld ? "step" : null;
}

/** The squares around one, those straight across first. */
export const NEIGHBOURS = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]);

/** @param {{x: number, y: number}} square @returns {string} */
export const squareKey = ({ x, y }) => `${x},${y}`;

/**
 * The squares around one that nothing blocks.
 * @param {{x: number, y: number}} square Whole-square coordinates.
 * @param {Set<string>} blocked squareKey of each square taken or walled off.
 * @returns {{x: number, y: number}[]}
 */
export function freeNeighbours(square, blocked) {
	return NEIGHBOURS.map(([dx, dy]) => ({ x: square.x + dx, y: square.y + dy })).filter((next) => !blocked.has(squareKey(next)));
}

/**
 * The squares a held character may be flung into (Fling, p191): unoccupied ones up to so many feet from the grapple's
 * square, with no wall in the straight way there, the nearest first (at the same distance, those straight across
 * before the diagonals).
 * @param {{x: number, y: number}} from The grapple's square.
 * @param {number} feet How far the throw may go.
 * @param {object} input
 * @param {number} input.step Feet a square is across (the grid's distance).
 * @param {Set<string>} input.blocked squareKey of each square someone else fills.
 * @param {(to: {x: number, y: number}) => number} input.feetTo Feet from the grapple's square, as the grid measures it.
 * @param {(a: {x: number, y: number}, b: {x: number, y: number}) => boolean} [input.walled] Whether a wall stops the way.
 * @returns {{x: number, y: number}[]}
 */
export function flingSquares(from, feet, { step, blocked, feetTo, walled = () => false }) {
	const reach = Math.floor((Number(feet) || 0) / (Number(step) || 5));
	const found = [];
	for (let dy = -reach; dy <= reach; dy++) {
		for (let dx = -reach; dx <= reach; dx++) {
			if (!dx && !dy) continue;
			const to = { x: from.x + dx, y: from.y + dy };
			if (blocked.has(squareKey(to))) continue;
			const distance = feetTo(to);
			if (!(distance > 0) || distance > feet || walled(from, to)) continue;
			found.push({ to, distance, straight: dx === 0 || dy === 0 ? 0 : 1 });
		}
	}
	return found.sort((a, b) => a.distance - b.distance || a.straight - b.straight).map((entry) => entry.to);
}

/**
 * Where those leaving a grapple's square go once no one is held (p359): each
 * to a free adjacent square, in Initiative order. Anyone left when the squares
 * run out waits in the grapple's square for one to free up.
 * @param {object} input
 * @param {{id: string, initiative: number|null}[]} input.leaving
 * @param {{x: number, y: number}} input.from The grapple's square.
 * @param {Set<string>} input.blocked squareKey of each square taken or walled off.
 * @returns {{exits: {id: string, square: {x: number, y: number}}[], waiting: string[]}}
 */
export function exitSquares({ leaving, from, blocked }) {
	const taken = new Set(blocked);
	const exits = [];
	const waiting = [];
	const order = [...leaving].sort((a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity));
	for (const entry of order) {
		const [square] = freeNeighbours(from, taken);
		if (!square) {
			waiting.push(entry.id);
			continue;
		}
		taken.add(squareKey(square));
		exits.push({ id: entry.id, square });
	}
	return { exits, waiting };
}

/**
 * Head Butt (p187; F-160): unarmed damage dealt to an opponent the character holds or pins may bring flash damage of
 * twice the same amount, on top of it, as the damage card offers. The amount is the damage rolled, before DR.
 * @param {object} card The damage card's state.
 * @param {boolean} [card.touch] An unarmed attack's damage (module/actions/attack/damage-roll.js).
 * @param {boolean} [card.unarmed] A grapple benefit's unarmed damage (Injure, p360).
 * @param {{total: number}[]} [card.hits]
 * @param {string|null} [card.target]
 * @param {object} input
 * @param {number} input.times The attacker's Head Butt multiple (featEffects.headButt); 0 without it.
 * @param {string[]} input.holding Whom the attacker holds or pins (grappleRecord's `holding`).
 * @returns {number} The flash damage it would deal; 0 when it's not open.
 */
export function headButtFlash(card, { times, holding }) {
	if (!(times > 0) || !(card?.touch || card?.unarmed) || !card.target || !(holding ?? []).includes(card.target)) return 0;
	return times * (card.hits ?? []).reduce((sum, hit) => sum + Math.max(0, Number(hit.total) || 0), 0);
}
