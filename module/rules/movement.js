/**
 * Movement in combat (p327–328, p361–363): what a round's movement costs in
 * actions, how far a Run reaches, and where moving next to an opponent makes a
 * character stop. Page numbers are PDF page indexes (printed page + 2).
 */

/** How many times Speed a Run covers: 3 in full armor, 4 otherwise (p361). */
export const RUN_SPEEDS = Object.freeze({ full: 3, other: 4 });

/**
 * The movement action a round's movement so far amounts to, and the half
 * actions it costs (p327–328, p361–363):
 * - one square, as the bonus 5-ft. step, costs nothing;
 * - up to Speed is a Standard Move, a half action;
 * - up to twice Speed is two Standard Moves, or a Withdraw, a full action;
 * - more is a Run, a full action that leaves the runner flat-footed, up to 3 × Speed in full armor or 4 × otherwise.
 * @param {object} input
 * @param {number} input.feet       Feet moved this round in all.
 * @param {number} input.speed      Speed in feet.
 * @param {number} [input.step=5]   One square.
 * @param {boolean} [input.fullArmor=false]
 * @param {number} [input.runScale=1] A feat's change to how far a Run reaches.
 * @param {boolean} [input.withdrawing=false] The character took a Withdraw this round, which covers 2 × Speed.
 * @returns {{action: "none"|"step"|"standardMove"|"twoMoves"|"withdraw"|"run"|"over", halves: number, max: number}}
 *   `max` is the most a Run allows.
 */
export function movementAction({ feet, speed, step = 5, fullArmor = false, runScale = 1, withdrawing = false }) {
	const max = Math.max(0, speed) * (fullArmor ? RUN_SPEEDS.full : RUN_SPEEDS.other) * Math.max(1, runScale);
	if (!(feet > 0)) return { action: "none", halves: 0, max };
	if (feet <= step) return { action: "step", halves: 0, max };
	if (withdrawing && feet <= 2 * speed) return { action: "withdraw", halves: 2, max };
	if (feet <= speed) return { action: "standardMove", halves: 1, max };
	if (feet <= 2 * speed) return { action: "twoMoves", halves: 2, max };
	if (feet <= max) return { action: "run", halves: 2, max };
	return { action: "over", halves: 2, max };
}

/** Statuses that keep an opponent from stopping a character beside them (p328). */
export const HARMLESS_STATUSES = Object.freeze(["bound", "flatFooted", "helpless", "hidden", "invisible", "stunned", "unconscious", "dead"]);

/**
 * Whether a character has a status that keeps them from stopping anyone (HARMLESS_STATUSES).
 * @param {{statuses?: Set<string>}} actor
 * @returns {boolean}
 */
export const harmless = (actor) => HARMLESS_STATUSES.some((status) => actor?.statuses?.has(status));

/**
 * Whether two squares touch, edges or corners (p328), on a square grid of
 * whole-square coordinates.
 * @param {{x: number, y: number}} a
 * @param {{x: number, y: number}} b
 * @returns {boolean}
 */
export const touching = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;

/**
 * The squares a move passes through, in order, from its waypoints: each leg
 * walked a square at a time along the straightest line, so a single long drag
 * still passes every square between its ends.
 * @param {{x: number, y: number}[]} waypoints Whole-square coordinates, the starting one first.
 * @returns {{x: number, y: number}[]}
 */
export function walkedSquares(waypoints) {
	const path = waypoints?.length ? [{ x: waypoints[0].x, y: waypoints[0].y }] : [];
	for (const to of (waypoints ?? []).slice(1)) {
		const from = path.at(-1);
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const steps = Math.max(Math.abs(dx), Math.abs(dy));
		for (let step = 1; step <= steps; step++) path.push({ x: from.x + Math.round((dx * step) / steps), y: from.y + Math.round((dy * step) / steps) });
	}
	return path;
}

/**
 * Where a move must stop: the first square of the path, after the one it
 * starts from, that touches an opponent able to act (p328). A character
 * already beside one may take only the bonus 5-ft. step or a Withdraw.
 * @param {object} input
 * @param {{x: number, y: number}[]} input.path      Squares in order, the starting one first.
 * @param {{x: number, y: number}[]} input.opponents The squares of opponents able to act.
 * @param {boolean} [input.withdrawing=false]
 * @returns {{stop: number|null, pinned: boolean}} `stop` is the index of the square to stop in, or null to go on;
 *   `pinned` when the character starts beside an opponent and moves more than a step without a Withdraw.
 */
export function adjacencyStop({ path, opponents, withdrawing = false }) {
	if (!path?.length || !opponents?.length || withdrawing) return { stop: null, pinned: false };
	const beside = (square) => opponents.some((opponent) => touching(square, opponent) || (opponent.x === square.x && opponent.y === square.y));
	const pinned = beside(path[0]) && path.length > 2;
	for (let index = 1; index < path.length - 1; index++) {
		if (beside(path[index])) return { stop: index, pinned };
	}
	return { stop: null, pinned };
}
