/**
 * Running straight (p361), and the turns Combat Mobility allows a Run (p174). A round's movement that comes to a Run
 * must keep to a straight line, across however many drags it was made in; Combat Mobility's holder may turn up to
 * their Dexterity modifier times (at least once), none of the turns sharper than 90°. Directions are worked out on a
 * square grid, from the squares a move's waypoints stand in. Page numbers are PDF page indexes (printed page + 2).
 */

/** Greatest common divisor of two whole numbers, at least 1. */
const gcd = (a, b) => {
	let [x, y] = [Math.abs(a), Math.abs(b)];
	while (y) [x, y] = [y, x % y];
	return x || 1;
};

/**
 * The direction from one square to another, as the smallest whole-square step along it: east is {x: 1, y: 0}, a
 * diagonal {x: 1, y: 1}, two squares across and one down {x: 2, y: 1}. Null when the squares are the same.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {{x: number, y: number}|null}
 */
export function legDirection(from, to) {
	const dx = Math.round(to.x - from.x);
	const dy = Math.round(to.y - from.y);
	if (!dx && !dy) return null;
	const divisor = gcd(dx, dy);
	return { x: dx / divisor, y: dy / divisor };
}

/** Whether two directions are the same. */
const sameDirection = (a, b) => a.x === b.x && a.y === b.y;

/**
 * A round's path so far, carried on with a move's squares: the direction it last went in, how many times it has
 * changed direction, and whether any change was sharper than 90° (a dot product below 0: 135° or turning back).
 * @param {{x: number, y: number}[]} squares The move's waypoints as whole squares, its start first.
 * @param {object} [before] The round's path before this move.
 * @param {{x: number, y: number}|null} [before.heading=null] The direction the round's movement last went in.
 * @param {number} [before.turns=0]
 * @param {boolean} [before.sharp=false]
 * @returns {{heading: {x: number, y: number}|null, turns: number, sharp: boolean}}
 */
export function runPath(squares, { heading = null, turns = 0, sharp = false } = {}) {
	let current = heading ? { x: heading.x, y: heading.y } : null;
	let count = Math.max(0, Number(turns) || 0);
	let tooSharp = Boolean(sharp);
	for (let index = 1; index < (squares?.length ?? 0); index++) {
		const direction = legDirection(squares[index - 1], squares[index]);
		if (!direction) continue;
		if (current && !sameDirection(current, direction)) {
			count += 1;
			if (current.x * direction.x + current.y * direction.y < 0) tooSharp = true;
		}
		current = direction;
	}
	return { heading: current, turns: count, sharp: tooSharp };
}

/**
 * How many turns a character's Run may make (p174): Combat Mobility's `runTurns` effect, its holder's Dexterity
 * modifier with a minimum of 1; none without it.
 * @param {{runTurns?: number}|null|undefined} effects The character's feat effects.
 * @returns {number}
 */
export const runTurnsAllowed = (effects) => (effects?.runTurns ? Math.max(1, Math.floor(Number(effects.runTurns) || 0)) : 0);

/**
 * Why a round's movement can't be a Run as it went (p174, p361): it changed direction without Combat Mobility
 * ("runStraight"), or with it, made more turns than it allows ("runTurns") or one sharper than 90° ("runSharp").
 * @param {{turns: number, sharp: boolean}} path The round's path (runPath).
 * @param {number} allowed The turns the character's Run may make (runTurnsAllowed).
 * @returns {"runStraight"|"runTurns"|"runSharp"|null} A key under spycraft.combat.cantMove, or null.
 */
export function runProblem({ turns = 0, sharp = false } = {}, allowed = 0) {
	if (!(turns > 0)) return null;
	if (!(allowed > 0)) return "runStraight";
	if (sharp) return "runSharp";
	return turns > allowed ? "runTurns" : null;
}

/**
 * How many Acrobatics/Balance checks crossing a precarious surface takes (p108): one at up to half the Speed (rounded
 * down), two faster. Equilibrium Basics' holder needs only one at any pace (p196).
 * @param {object} input
 * @param {number} input.feet The round's movement in feet.
 * @param {number} input.speed The character's Speed.
 * @param {boolean} [input.once=false] Equilibrium Basics' `balanceOnce` effect.
 * @returns {1|2}
 */
export function balanceChecks({ feet, speed, once = false }) {
	if (once) return 1;
	return feet > Math.floor(Math.max(0, speed) / 2) ? 2 : 1;
}
