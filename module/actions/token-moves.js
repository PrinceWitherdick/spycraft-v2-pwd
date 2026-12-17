import { NEIGHBOURS, squareKey } from "../rules/grapple.js";
import { tokenSquares } from "./area.js";
import { moveWalled } from "./map-reading.js";

/**
 * Moves the system makes for characters: a drunk's stagger (p343), and a
 * grapple's steps, escapes, moves and throws (p359–360). They aren't the
 * character moving, so they're never charged as their movement nor stopped
 * as a player's move would be (module/actions/exertion.js characterMoved), nor
 * vetoed by the occupancy rules a player's own drag is held to (map-reading.js
 * onPreMoveToken), having picked their squares by their own rules. Mostly on the
 * GM's client; a trick's or reaction's move, on the player's (style-moves.js,
 * stance-moves.js).
 */

/** The update option that marks a move the system made. */
export const FORCED_MOVE = "spycraftForced";

/**
 * Whether a token update is a move the system made.
 * @param {object} [operation] The update's options.
 * @returns {boolean}
 */
export const forcedMove = (operation) => Boolean(operation?.[FORCED_MOVE]);

/**
 * The square a token stands in: its top-left one.
 * @param {TokenDocument} token
 * @returns {{x: number, y: number}}
 */
export function squareOf(token) {
	const size = token.parent.grid.size;
	return { x: Math.round(token.x / size), y: Math.round(token.y / size) };
}

/**
 * The centre of a square, in pixels.
 * @param {Scene} scene
 * @param {{x: number, y: number}} square
 * @returns {{x: number, y: number}}
 */
export const squareCenter = (scene, { x, y }) => ({ x: (x + 0.5) * scene.grid.size, y: (y + 0.5) * scene.grid.size });

/**
 * The squares tokens on a scene cover, but those given.
 * @param {Scene} scene
 * @param {object} [options]
 * @param {TokenDocument[]} [options.except]
 * @returns {Set<string>} squareKey of each.
 */
export function takenSquares(scene, { except = [] } = {}) {
	const skip = new Set(except.map((token) => token.id));
	return new Set(scene.tokens.filter((token) => !skip.has(token.id) && token.actor).flatMap((token) => tokenSquares(token)).map(squareKey));
}

/**
 * The squares around one that can't be stepped into: taken by a token, or
 * across a wall that stops movement.
 * @param {Scene} scene
 * @param {{x: number, y: number}} square
 * @param {object} [options]
 * @param {TokenDocument[]} [options.except] Tokens that don't count, such as those moving.
 * @returns {Set<string>}
 */
export function blockedAround(scene, square, { except = [] } = {}) {
	const blocked = takenSquares(scene, { except });
	const from = squareCenter(scene, square);
	for (const [dx, dy] of NEIGHBOURS) {
		const next = { x: square.x + dx, y: square.y + dy };
		if (moveWalled(scene, from, squareCenter(scene, next))) blocked.add(squareKey(next));
	}
	return blocked;
}

/**
 * Feet between two squares, as the grid measures a move.
 * @param {Scene} scene
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {number}
 */
export function feetBetween(scene, from, to) {
	return Math.round(scene.grid.measurePath([squareCenter(scene, from), squareCenter(scene, to)]).distance);
}

/**
 * Put tokens in squares, all in one update, as a move the system makes.
 * @param {Scene} scene
 * @param {{token: TokenDocument, square: {x: number, y: number}}[]} moves Each token's new top-left square.
 * @param {string} reason Why, kept in the update's options.
 * @returns {Promise<boolean>} Whether every token stands in its square now: false when the move was refused (a
 *   hook vetoed it), so the caller goes no further.
 */
export async function placeTokens(scene, moves, reason) {
	const size = scene.grid.size;
	// By the document's source, which takes the new square at once: on Foundry 14 the document's own x and y follow the
	// token as it slides there, and still read the old square when the update returns (F-121).
	const there = ({ token, square }) => token._source.x === square.x * size && token._source.y === square.y * size;
	const updates = moves.filter((move) => move.token.parent === scene && !there(move))
		.map(({ token, square }) => ({ _id: token.id, x: square.x * size, y: square.y * size }));
	if (updates.length) await scene.updateEmbeddedDocuments("Token", updates, { [FORCED_MOVE]: reason });
	return moves.every((move) => move.token.parent === scene && there(move));
}
