/**
 * Bleeding (p342): at the end of each round a bleeding character takes 1
 * subdual damage, or 1d4 lethal instead if they took an attack or movement
 * action that round. A bonus 5-ft. step isn't a move action (p328), so a
 * round's movement of one square or less doesn't count. Pure functions with
 * no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/** What bleeding costs at the end of a round, still or after attacking or moving (p342). */
export const BLEED = Object.freeze({
	still: Object.freeze({ formula: "1", type: "subdual" }),
	exerted: Object.freeze({ formula: "1d4", type: "lethal" })
});

/** The bonus 5-ft. step, in squares: moving this far or less in a round is no move action (p328). */
export const BONUS_STEP = 1;

/**
 * Statuses whose gaining or losing is a movement action that leaves the token
 * where it stands: Crouch and Drop Prone, and Stand Up from crouched, prone or
 * sprawled (p358, p362).
 */
export const MOVEMENT_STATUSES = Object.freeze({ gained: Object.freeze(["crouched", "prone"]), lost: Object.freeze(["crouched", "prone", "sprawled"]) });

/**
 * The squares a combatant counts as having moved after a movement action
 * that doesn't move the token: past the bonus step, whatever they'd moved.
 * @param {number} moved Squares moved this round so far.
 * @returns {number}
 */
export function afterMovementAction(moved) {
	return Math.max(moved, BONUS_STEP + 1);
}

/**
 * Whether a character attacked or took a move action this round.
 * @param {{attacked?: boolean, moved?: number}} activity `moved` in squares.
 * @returns {boolean}
 */
export function exerted({ attacked = false, moved = 0 } = {}) {
	return Boolean(attacked) || moved > BONUS_STEP;
}

/**
 * The damage bleeding deals as a round ends (p342).
 * @param {{attacked?: boolean, moved?: number}} activity
 * @returns {{formula: string, type: string}}
 */
export function bleedDamage(activity) {
	return exerted(activity) ? BLEED.exerted : BLEED.still;
}

/**
 * Squares a token moved: the grid's count, or on a gridless scene the
 * distance in whole squares, rounded up.
 * @param {object} movement
 * @param {number} [movement.spaces]
 * @param {number} [movement.distance]
 * @param {number} [movement.gridDistance] One square's distance.
 * @returns {number}
 */
export function squaresMoved({ spaces, distance = 0, gridDistance = 5 } = {}) {
	if (Number.isFinite(spaces) && spaces > 0) return Math.trunc(spaces);
	if (!(distance > 0)) return 0;
	return Math.ceil(distance / (gridDistance > 0 ? gridDistance : 5));
}

/**
 * Whether a move takes a character's movement this round past twice their
 * Speed, which only a Run allows (p361): two Standard Moves cover 2 × Speed.
 * @param {object} move
 * @param {number} move.travelled Feet already moved this round, before this move.
 * @param {number} move.feet This move's feet.
 * @param {number} move.speed The character's Speed in feet.
 * @returns {boolean}
 */
export function ranThisMove({ travelled = 0, feet = 0, speed = 0 } = {}) {
	return speed > 0 && travelled + feet > speed * 2;
}
