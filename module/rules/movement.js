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
 * Whether an opponent stops a character moving beside them (p328): not when a
 * status keeps them from it (harmless), nor while they're in a grapple, since
 * anyone may move through the squares around one (p359).
 * @param {{statuses?: Set<string>}} actor
 * @param {object} [options]
 * @param {boolean} [options.grappling=false]
 * @returns {boolean}
 */
export const stopsAdjacent = (actor, { grappling = false } = {}) => !harmless(actor) && !grappling;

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

/**
 * Table 5.3: Special Surface Speeds (p327). `cost` is the Speed each 5 ft.
 * across the surface uses, null where the character must climb instead.
 * `effect` names what else the surface calls for: a Reflex save against razor
 * wire, an Acrobatics/Balance check, an Athletics/Climb check, an
 * Acrobatics/Tumble check through a small window, or a climb up a ladder or
 * stairs that counts as diagonal movement.
 */
export const SURFACES = Object.freeze({
	wire: Object.freeze({ cost: 15, effect: "wire" }),
	cluttered: Object.freeze({ cost: 10 }),
	ice: Object.freeze({ cost: 5, effect: "balance" }),
	ladder: Object.freeze({ cost: 5, effect: "diagonal" }),
	mudKnee: Object.freeze({ cost: 15 }),
	mudWaist: Object.freeze({ cost: 30 }),
	snowShallow: Object.freeze({ cost: 5 }),
	snowDeep: Object.freeze({ cost: 10 }),
	stairs: Object.freeze({ cost: 5, effect: "diagonal" }),
	stepLow: Object.freeze({ cost: 5 }),
	stepMid: Object.freeze({ cost: 10 }),
	stepHigh: Object.freeze({ cost: null, effect: "climb" }),
	waterKnee: Object.freeze({ cost: 5, effect: "balance" }),
	waterWaist: Object.freeze({ cost: 10 }),
	windowSmall: Object.freeze({ cost: 10, effect: "tumble" }),
	windowLarge: Object.freeze({ cost: 5 })
});

/** The feet Table 5.3 counts its costs in. */
const SURFACE_FOOT = 5;

/**
 * What the special surfaces a move enters cost it (Table 5.3, p327): the
 * Speed used past the distance walked, whether that slowed it (Table 5.2's
 * −2, p326), and what else they call for. Each square entered costs its
 * surface's Speed for every 5 ft. of it; a surface a character must climb
 * adds nothing here, the climb being the GC's. What a surface calls for
 * comes as a character steps onto it, not with each square they go on across
 * it, so a climb taken a square at a time is named once.
 * @param {(string|null)[]} entered The surface of each square the move enters, in order; null for plain ground.
 * @param {object} [options]
 * @param {number} [options.step=5] One square, in feet.
 * @param {string|null} [options.from=null] The surface of the square the move starts in.
 * @returns {{extra: number, slowed: boolean, effects: string[]}} `effects` lists each surface stepped onto with an
 *   effect once.
 */
export function surfaceCost(entered, { step = SURFACE_FOOT, from = null } = {}) {
	let extra = 0;
	const effects = [];
	let previous = from;
	for (const key of entered ?? []) {
		const surface = SURFACES[key];
		const onto = key !== previous;
		previous = key;
		if (!surface) continue;
		if (surface.cost) extra += Math.max(0, (surface.cost / SURFACE_FOOT - 1) * step);
		if (surface.effect && onto && !effects.includes(key)) effects.push(key);
	}
	return { extra, slowed: extra > 0, effects };
}

/**
 * How many movement actions a round's movement takes (p327–328, p361–363):
 * one Standard Move, two, or the one full action of a Run or Withdraw.
 * @param {string} action A movementAction action.
 * @returns {number}
 */
export function movementActions(action) {
	if (action === "standardMove" || action === "run" || action === "withdraw" || action === "over") return 1;
	return action === "twoMoves" ? 2 : 0;
}

/**
 * How many of Table 5.2's −2 for moving slowed by terrain a round's movement
 * has earned (p326–327): one for each move a surface slowed, as each modifier
 * may come more than once a round, but no more than the movement actions it
 * took, as one action dragged across the map in pieces is still one move.
 * @param {number} slowedMoves Token moves this round that a surface slowed.
 * @param {string} action The round's movementAction action.
 * @returns {number}
 */
export function terrainPenalties(slowedMoves, action) {
	return Math.max(0, Math.min(slowedMoves, movementActions(action)));
}
