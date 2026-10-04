/**
 * Suppressive Fire's square (p363): how long it stays covered, who moving
 * through it draws a final attack, and whether a move passed through it.
 * Pure functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 */

import { dispositionSide } from "./combat.js";

/**
 * @typedef {object} SuppressedSquare
 * @property {{i: number, j: number}} square The grid offset fired into.
 * @property {string|null} combat     The combat it was laid down in, if one had started.
 * @property {number} round           That combat's round.
 * @property {string|null} combatant  The shooter's combatant.
 * @property {string[]} triggered     Tokens that have already drawn a final attack.
 */

/**
 * Whether a suppressed square is still covered (p363): for 1 full round,
 * which runs until the shooter's Initiative Count comes round again. Outside
 * a combat it lasts until the note is deleted.
 * @param {SuppressedSquare} zone
 * @param {object|null} now The combat now, if any.
 * @param {string} now.id
 * @param {number} now.round
 * @param {number} now.turn         The index of the turn being taken.
 * @param {number} now.shooterTurn  The index of the shooter's turn this round; −1 if not in it.
 * @returns {boolean}
 */
export function zoneActive(zone, now) {
	if (!zone.combat) return true;
	if (!now || now.id !== zone.combat) return false;
	if (now.round === zone.round) return true;
	if (now.round !== zone.round + 1) return false;
	// The next round, until the shooter's turn starts.
	return now.shooterTurn < 0 || now.turn < now.shooterTurn;
}

/**
 * The grid offsets a token of some size covers with its top-left space at an offset.
 * @param {{i: number, j: number}} at
 * @param {{width?: number, height?: number}} [size] In grid spaces.
 * @returns {{i: number, j: number}[]}
 */
export function footprint(at, { width = 1, height = 1 } = {}) {
	const spaces = [];
	for (let di = 0; di < Math.max(1, Math.ceil(height)); di++) {
		for (let dj = 0; dj < Math.max(1, Math.ceil(width)); dj++) spaces.push({ i: at.i + di, j: at.j + dj });
	}
	return spaces;
}

/**
 * Whether a move entered or crossed a square (p363): any space the token
 * covered along its path after it set off. `steps` are the offsets of the
 * token's top-left space along the path, the start first.
 * @param {{i: number, j: number}[]} steps
 * @param {{width?: number, height?: number}} size
 * @param {{i: number, j: number}} square
 * @returns {boolean}
 */
export function movesThrough(steps, size, square) {
	return steps.slice(1).some((step) => footprint(step, size).some((space) => space.i === square.i && space.j === square.j));
}

/**
 * Whether a token is one of the shooter's opponents: it's on another side
 * (friendly, neutral, or hostile, secret tokens among them).
 * @param {number} shooter The shooter token's disposition.
 * @param {number} mover
 * @returns {boolean}
 */
export function isOpponent(shooter, mover) {
	return dispositionSide(shooter) !== dispositionSide(mover);
}

/**
 * Whether a token moving through the square draws a final attack now: an
 * opponent of the shooter, not the shooter, and once per token each round of
 * fire.
 * @param {SuppressedSquare} zone
 * @param {{id: string, disposition: number}} mover
 * @param {{id: string, disposition: number}} shooter
 * @returns {boolean}
 */
export function drawsFire(zone, mover, shooter) {
	return mover.id !== shooter.id && isOpponent(shooter.disposition, mover.disposition) && !zone.triggered.includes(mover.id);
}
