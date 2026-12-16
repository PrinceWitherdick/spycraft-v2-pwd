/**
 * Style moves, third pass (M69): the moves some tricks make before their attack, what a stance does to the round's
 * movement, DR against opponents close by, flanking by career level, and an opponent coming near. Pure: squares are
 * {x, y} grid cells, and characters are one square. Page numbers are PDF pages (printed + 2).
 */

import { squareKey } from "./grapple.js";
import { adjacencyStop, nearSquare, walkedSquares } from "./movement.js";

/**
 * A trick's move before its attack (the trick rule's `moveFirst`): up to `feet`, or the character's Speed with
 * `speed`; at least `toward` feet of it toward the target (Spear Charge and Driving Punch's 10 ft., p181, p187); and
 * with `through`, passing freely by and through opponents' squares (Leap, Shadow Walk, p189).
 * @typedef {object} MoveFirst
 * @property {number} [feet]
 * @property {boolean} [speed]
 * @property {number} [toward]
 * @property {boolean} [through]
 */

/** Why a move before an attack can't go where it was asked: each a key under spycraft.styleMoves.leadIn. */
export const LEAD_IN_PROBLEMS = Object.freeze(["tooFar", "taken", "walled", "mustStop", "toward"]);

/**
 * How far a trick's move before its attack may go.
 * @param {MoveFirst} moveFirst
 * @param {number} speed The character's Speed in feet.
 * @returns {number}
 */
export const leadInFeet = (moveFirst, speed) => Math.max(0, moveFirst?.speed ? Number(speed) || 0 : Number(moveFirst?.feet) || 0);

/**
 * Whether a trick that moves before its attack may be picked in the attack dialog with no move made: one whose move the
 * book makes optional ("you may move": Roll, Leap, Shadow Walk, p189–190), not one that must move toward its target
 * first (Driving Punch, Spear Charge, p181, p187), which is made from its own button that checks the move (F-178).
 * @param {{moveFirst?: MoveFirst}} trick
 * @returns {boolean}
 */
export const trickWithoutMove = (trick) => !(Number(trick?.moveFirst?.toward) > 0);

/**
 * Whether a trick's move before its attack may end in a square (p181, p187, p189). The move goes the straightest way
 * there, a square at a time. It may not end in a taken square, cross a wall, or go past an opponent beside whom the
 * character would have to stop (p328), unless it passes freely (`through`). With `toward`, it must bring the character
 * that many feet nearer the target. Moving nowhere is always allowed, and is no move at all.
 * @param {MoveFirst} moveFirst
 * @param {object} input
 * @param {{x: number, y: number}} input.from
 * @param {{x: number, y: number}} input.to
 * @param {number} input.feet       Feet between the two, as the grid measures them.
 * @param {number} input.allowed    leadInFeet().
 * @param {Set<string>} input.taken  squareKey of each square another token fills.
 * @param {(a: {x: number, y: number}, b: {x: number, y: number}) => boolean} input.walled Whether a wall stops a step.
 * @param {{x: number, y: number}[]} input.opponents The squares of opponents able to stop the character.
 * @param {{before: number, after: number}|null} [input.target] Feet to the target from each square.
 * @returns {string|null} One of LEAD_IN_PROBLEMS, or null.
 */
export function leadInProblem(moveFirst, { from, to, feet, allowed, taken, walled, opponents, target = null }) {
	if (from.x === to.x && from.y === to.y) return null;
	if (feet > allowed) return "tooFar";
	if (taken.has(squareKey(to))) return "taken";
	const path = walkedSquares([from, to]);
	for (let index = 1; index < path.length; index++) if (walled(path[index - 1], path[index])) return "walled";
	if (!moveFirst?.through) {
		const { stop, pinned } = adjacencyStop({ path, opponents });
		if (pinned || stop !== null) return "mustStop";
	}
	const toward = Number(moveFirst?.toward) || 0;
	if (toward && (!target || target.before - target.after < toward)) return "toward";
	return null;
}

/**
 * The DR a character's feats give against one attacker, by where the two stand (p186, p189): `sharedSquareDr` against
 * an opponent in the character's own square (Closed Stance's 2), `adjacentDr` against one beside them or in it (Sticky
 * Fingers' 5 under Total Defense). DR of one kind doesn't add to another's, so the better counts.
 * @param {{sharedSquareDr?: number, adjacentDr?: number}} effects The character's feat effects.
 * @param {{shared: boolean, adjacent: boolean}} where Whether the attacker shares the character's square, or is beside it.
 * @returns {number}
 */
export function closeDr(effects, { shared, adjacent }) {
	const fromShared = shared ? Number(effects?.sharedSquareDr) || 0 : 0;
	const fromAdjacent = shared || adjacent ? Number(effects?.adjacentDr) || 0 : 0;
	return Math.max(0, fromShared, fromAdjacent);
}

/**
 * Whether an attacker's career level is too low to flank a character in Whirling Stance (p181): lower than theirs.
 * @param {boolean} guarded The character's `levelFlankGuard` effect.
 * @param {number} ownLevel The character's career level (an NPC's Threat Level).
 * @param {number} attackerLevel
 * @returns {boolean}
 */
export const flankBarredByLevel = (guarded, ownLevel, attackerLevel) => Boolean(guarded) && (Number(attackerLevel) || 0) < (Number(ownLevel) || 0);

/**
 * The bonus 5-ft. steps a character may take in a round: 1, and a stance's `steps` in place of it (Coiled Stance's 2,
 * p187). Moving no further than all of them costs no action.
 * @param {{steps?: number}|null} stance
 * @returns {number}
 */
export const bonusSteps = (stance) => Math.max(1, Math.trunc(Number(stance?.steps) || 1));

/**
 * Why a stance stops a round's movement (p180, p181, p189, p190, p191): past its `speedMax`, or as a Run it rules out
 * (`noRun`: Guard Stance, Open Stance).
 * @param {{speedMax?: number, noRun?: boolean}|null} stance
 * @param {object} input
 * @param {number} input.feet   The round's movement in all, this move's included.
 * @param {string} input.action movementAction()'s action for it.
 * @returns {"stance"|"stanceRun"|null} A key under spycraft.combat.cantMove.
 */
export function stanceMoveBlock(stance, { feet, action }) {
	if (!stance) return null;
	if (stance.speedMax !== undefined && feet > Number(stance.speedMax)) return "stance";
	if (stance.noRun && (action === "run" || action === "over")) return "stanceRun";
	return null;
}

/**
 * Whether a move brought a character beside another who wasn't beside them before it (Striking Stance, p181): the
 * square it ended in touches or shares the holder's, and the one it began in didn't.
 * @param {{x: number, y: number}} before Where the mover began.
 * @param {{x: number, y: number}} after Where it ended.
 * @param {{x: number, y: number}} holder
 * @returns {boolean}
 */
export function cameNear(before, after, holder) {
	return nearSquare(after, holder) && !nearSquare(before, holder);
}

/**
 * Whether a check is one a stance rules out (Guard Stance's Acrobatics/Tumble, p190): its `bars`, by "skill.check"
 * key or a whole skill.
 * @param {{bars?: string[]}|null} stance
 * @param {string} skill
 * @param {string} [check] The check's key within the skill, such as "tumble".
 * @returns {boolean}
 */
export function stanceBarsCheck(stance, skill, check = "") {
	const bars = stance?.bars ?? [];
	return bars.includes(skill) || (Boolean(check) && bars.includes(`${skill}.${check}`));
}
