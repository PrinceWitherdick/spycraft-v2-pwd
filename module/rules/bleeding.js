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
