/**
 * Area effects: blast (p345–347), deviation (p348), gas spread and dispersal
 * (p348), smoke inhalation and holding one's breath (p351), fire (p339–340),
 * acid's persistence (p335–336), the explosive saves (p338) and the special
 * ammunition that fills an area (p322–323). Everything is counted in 5-ft.
 * squares, with the grid's origin at the top left and y growing downward, as
 * on a Foundry scene. Pure functions with no Foundry dependency. Page numbers
 * are PDF page indexes (printed page + 2).
 */

import { COVER } from "./combat.js";
import { damageSaveDc } from "./damage.js";

/** One square is 5 ft. */
export const SQUARE_FEET = 5;

/* -------------------------------------------- */
/*  Blast                                        */
/* -------------------------------------------- */

/**
 * The feet a blast quality's parameter gives, e.g. "10 ft.", "2.5 ft.",
 * "400 ft., special" or "25 ft. radius"; null when it names none.
 * @param {string|null|undefined} param
 * @returns {number|null}
 */
export function blastFeet(param) {
	const match = String(param ?? "").replace(/,(?=\d{3})/g, "").match(/(\d+(?:\.\d+)?)\s*ft/i);
	return match ? Number(match[1]) : null;
}

/**
 * A blast's increment in squares (p303, p345): its quality's feet, rounded up
 * to whole squares, 1 square when it names none. Blockbuster triples it
 * (p408) and an explosive set off underwater doubles it (p351).
 * @param {string|null|undefined} param
 * @param {object} [options]
 * @param {number} [options.scale=1]      The campaign's multiplier.
 * @param {boolean} [options.underwater=false]
 * @returns {number}
 */
export function blastIncrement(param, { scale = 1, underwater = false } = {}) {
	const feet = blastFeet(param);
	const squares = Math.max(1, Math.ceil((feet ?? SQUARE_FEET) / SQUARE_FEET));
	return squares * Math.max(1, scale) * (underwater ? 2 : 1);
}

/**
 * A plain explosive blast with nothing else to it: a charge, trap or hazard going off where it lies.
 * @param {number} increment In squares.
 * @param {number} [feet] As printed; the increment's own by default.
 * @returns {object} An area as module/actions/area.js's attackArea builds one.
 */
export function blastArea(increment, feet = increment * SQUARE_FEET) {
	return { kind: "blast", increment, feet, deviates: false, category: "explosive", fire: false, smoke: false, contagion: null };
}

/**
 * Squares between two squares, the way the book's blast diagrams count them
 * (p346): each second diagonal step counts double (5/10/5 ft.).
 * @param {number} dx
 * @param {number} dy
 * @returns {number}
 */
export function squareDistance(dx, dy) {
	const a = Math.abs(dx);
	const b = Math.abs(dy);
	return Math.max(a, b) + Math.floor(Math.min(a, b) / 2);
}

/**
 * A blast's damage (or numerical effect) in a ring: full at Ground Zero, then
 * halved, rounded down, for each increment out; below 1 it has none (p345).
 * A blast may deal its full damage in more increments than Ground Zero, then
 * drop off as usual past them (Cyclone II's first and second, p80; M88).
 * @param {number} amount
 * @param {number} ring 0 for Ground Zero.
 * @param {number} [fullRings=1] How many increments, Ground Zero first, take the full amount.
 * @returns {number}
 */
export function blastDamage(amount, ring, fullRings = 1) {
	if (!(ring >= 0)) return 0;
	let value = Math.max(0, Math.trunc(amount));
	const halvings = ring - Math.max(1, Math.trunc(fullRings) || 1) + 1;
	for (let step = 0; step < halvings && value > 0; step++) value = Math.floor(value / 2);
	return value >= 1 ? value : 0;
}

/**
 * How many rings past Ground Zero a blast still does something in.
 * @param {number} amount
 * @param {number} [fullRings=1] As for blastDamage.
 * @returns {number} −1 when even Ground Zero takes nothing.
 */
export function blastRings(amount, fullRings = 1) {
	let ring = -1;
	while (blastDamage(amount, ring + 1, fullRings) > 0) ring++;
	return ring;
}

/**
 * Ground Zero for a circle: the square the blast lands in, or with a larger
 * increment the block of increment × increment squares nearest the point
 * (p345). Coordinates are in squares; a point may fall anywhere in one.
 * @param {{x: number, y: number}} point
 * @param {number} increment
 * @returns {{x: number, y: number, size: number}} The block's top-left square.
 */
export function groundZero(point, increment) {
	const size = Math.max(1, Math.trunc(increment));
	const corner = (value) => (size === 1 ? Math.floor(value) : Math.round(value - size / 2));
	return { x: corner(point.x), y: corner(point.y), size };
}

/**
 * The ring a square falls in around a circular blast: 0 inside Ground Zero,
 * then 1 more for each increment out (p345–346).
 * @param {{x: number, y: number}} square
 * @param {{x: number, y: number, size: number}} zero From groundZero.
 * @returns {number}
 */
export function circleRing(square, zero) {
	const gap = (value, start) => Math.max(start - value, 0, value - (start + zero.size - 1));
	const distance = squareDistance(gap(square.x, zero.x), gap(square.y, zero.y));
	return Math.ceil(distance / zero.size);
}

/**
 * Every square a circular blast reaches out to some ring, with the ring each
 * falls in: the stepped shape of the book's radius diagrams (p346), not a
 * true circle.
 * @param {{x: number, y: number, size: number}} zero From groundZero.
 * @param {number} rings The outermost ring; 0 for Ground Zero alone.
 * @returns {{x: number, y: number, ring: number}[]}
 */
export function blastSquares(zero, rings) {
	const reach = Math.max(0, Math.trunc(rings)) * zero.size;
	const squares = [];
	for (let y = zero.y - reach; y < zero.y + zero.size + reach; y++) {
		for (let x = zero.x - reach; x < zero.x + zero.size + reach; x++) {
			const ring = circleRing({ x, y }, zero);
			if (ring <= rings) squares.push({ x, y, ring });
		}
	}
	return squares;
}

/**
 * The outline around a set of squares that touch edge to edge, as polygon
 * points [x0, y0, x1, y1, …] at the squares' corners, clockwise with y down
 * and no point midway along a straight side. Only the first outline found is
 * kept, which for a blast is its only one.
 * @param {{x: number, y: number}[]} squares
 * @returns {number[]}
 */
export function squaresOutline(squares) {
	const filled = new Set(squares.map(({ x, y }) => `${x},${y}`));
	const next = new Map();
	const edge = (ax, ay, bx, by) => next.set(`${ax},${ay}`, [bx, by]);
	// Each side with no square past it is part of the outline, running clockwise round its own square.
	for (const { x, y } of squares) {
		if (!filled.has(`${x},${y - 1}`)) edge(x, y, x + 1, y);
		if (!filled.has(`${x + 1},${y}`)) edge(x + 1, y, x + 1, y + 1);
		if (!filled.has(`${x},${y + 1}`)) edge(x + 1, y + 1, x, y + 1);
		if (!filled.has(`${x - 1},${y}`)) edge(x, y + 1, x, y);
	}
	const [start] = next.keys();
	if (start === undefined) return [];
	const corners = [];
	let at = start.split(",").map(Number);
	do {
		corners.push(at);
		at = next.get(`${at[0]},${at[1]}`);
	} while (at && `${at[0]},${at[1]}` !== start && corners.length <= next.size);
	// Keep only the corners where the outline turns.
	return corners.filter((point, index) => {
		const before = corners.at(index - 1);
		const after = corners[(index + 1) % corners.length];
		return (point[0] - before[0]) * (after[1] - point[1]) !== (point[1] - before[1]) * (after[0] - point[0]);
	}).flat();
}

/**
 * The ring a square falls in along a 90-degree cone, or null outside it
 * (p345–346). The cone opens from its origin square toward `direction`
 * (degrees, 0 to the right, 90 down). A directional mine's own square is
 * Ground Zero; a weapon's cone (`fromEdge`) starts in front of the weapon,
 * so its first increment of squares is Ground Zero and the shooter isn't in it.
 * @param {{x: number, y: number}} square
 * @param {object} cone
 * @param {{x: number, y: number}} cone.origin
 * @param {number} cone.direction
 * @param {number} cone.increment
 * @param {boolean} [cone.fromEdge=false]
 * @returns {number|null}
 */
export function coneRing(square, { origin, direction, increment, fromEdge = false }) {
	const dx = square.x - origin.x;
	const dy = square.y - origin.y;
	const size = Math.max(1, Math.trunc(increment));
	if (!dx && !dy) return fromEdge ? null : 0;
	const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
	const off = Math.abs(((angle - direction + 540) % 360) - 180);
	if (off > 45 + 1e-6) return null;
	const distance = squareDistance(dx, dy);
	return fromEdge ? Math.ceil(distance / size) - 1 : Math.ceil((distance + 1) / size) - 1;
}

/**
 * Every square a 90-degree cone reaches out to some ring, with the ring each falls in (p345–347, the "Standard Cone
 * Area" diagram on p347): the squares coneRing puts in rings 0 to `rings`, so a cone drawn from them and the damage
 * read from coneRing cover the same squares.
 * @param {object} cone As coneRing takes it, with `rings`, the outermost ring.
 * @param {{x: number, y: number}} cone.origin
 * @param {number} cone.direction
 * @param {number} cone.increment
 * @param {number} cone.rings
 * @param {boolean} [cone.fromEdge=false]
 * @returns {{x: number, y: number, ring: number}[]}
 */
export function coneSquares({ origin, direction, increment, rings, fromEdge = false }) {
	const last = Math.max(0, Math.trunc(rings));
	const reach = (last + 2) * Math.max(1, Math.trunc(increment));
	const cone = { origin, direction, increment, fromEdge };
	const squares = [];
	for (let y = origin.y - reach; y <= origin.y + reach; y++) {
		for (let x = origin.x - reach; x <= origin.x + reach; x++) {
			const ring = coneRing({ x, y }, cone);
			if (ring !== null && ring >= 0 && ring <= last) squares.push({ x, y, ring });
		}
	}
	return squares;
}

/**
 * How far a cone reaches from its origin, in squares, to the far edge of its last ring (p345–346): a weapon's cone
 * (`fromEdge`) starts in front of the weapon, so its last ring ends (rings + 1) increments out; a mine's own square is
 * Ground Zero, so its last ring ends a square short of that. At least one square.
 * @param {{increment: number, rings: number, fromEdge?: boolean}} cone
 * @returns {number}
 */
export function coneReach({ increment, rings, fromEdge = false }) {
	const size = Math.max(1, Math.trunc(increment));
	const out = (Math.max(0, Math.trunc(rings)) + 1) * size;
	return Math.max(1, fromEdge ? out : out - 1);
}

/**
 * Whether a point lies inside a 90-degree cone facing out from another (a Brace's area, p356): within 45 degrees either
 * side of the facing (degrees, 0 to the right, 90 down, as coneRing). The cone's own origin is inside it.
 * @param {{x: number, y: number}} from Where the cone opens from.
 * @param {number} facing
 * @param {{x: number, y: number}} to
 * @returns {boolean}
 */
export function inCone(from, facing, to) {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (!dx && !dy) return true;
	const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
	return Math.abs(((angle - facing + 540) % 360) - 180) <= 45 + 1e-6;
}

/**
 * A contained blast's extra damage: 2d6 for each increment the space cut off (p345).
 * @param {number} interrupted
 * @returns {string} A dice formula, or "" for none.
 */
export function containedDice(interrupted) {
	const count = Math.max(0, Math.trunc(interrupted));
	return count ? `${count * 2}d6` : "";
}

/**
 * A blast smothered by a character's body (p345): the character takes the
 * dice's maximum, and the blast's rolled damage spreads with their Con
 * score less.
 * @param {object} input
 * @param {number} input.maximum The formula's highest result.
 * @param {number} input.rolled  The blast's damage as rolled.
 * @param {number} input.con     The smothering character's Con score.
 * @returns {{smothering: number, spreads: number}}
 */
export function smothered({ maximum, rolled, con }) {
	return { smothering: Math.max(0, maximum), spreads: Math.max(0, rolled - Math.max(0, con)) };
}

/* -------------------------------------------- */
/*  Saves against explosions                     */
/* -------------------------------------------- */

/** The bonus to both explosive saves for moving in the character's last Initiative Count (p338). */
export const MOVE_BONUS = Object.freeze({ none: 0, half: 4, full: 8 });

/** A character who fails the explosive Fortitude save is stunned for a quarter of the margin, rounded up (p338). */
export const BLAST_STUN_DIVISOR = 4;

/**
 * Which of MOVE_BONUS a round's movement action is (p338, p361–363): one or
 * two Standard Moves are half action moves, a Run or a Withdraw a full action
 * move, and the bonus 5-ft. step is neither.
 * @param {string} action A movementAction action (module/rules/movement.js).
 * @returns {"none"|"half"|"full"}
 */
export function moveKind(action) {
	if (action === "standardMove" || action === "twoMoves") return "half";
	if (action === "run" || action === "withdraw" || action === "over") return "full";
	return "none";
}

/**
 * The round's movement as a feat's `roundMove` condition reads it (Mobile Defense, Mobile Offense, p177): moveKind's
 * "half" for Standard Moves or "full" for a Run, but "withdraw" for a Withdraw, which is neither a Standard Move nor a
 * Run (p363; F-141).
 * @param {object} record The combatant's round.
 * @param {string} [record.moveKind="none"] As moveKind names it.
 * @param {boolean} [record.withdrawing=false] The round's movement action is a Withdraw.
 * @returns {"none"|"half"|"full"|"withdraw"}
 */
export function roundMoveFact({ moveKind: kind = "none", withdrawing = false } = {}) {
	return withdrawing && kind !== "none" ? "withdraw" : kind;
}

/**
 * How a character moved in their most recent Initiative Count, for the
 * explosive saves (p338): this round's movement once their count has come or
 * they've moved, else last round's. Whether that move was toward the blast is
 * the GC's call; this starts it off as ending nearer the blast than it began.
 * @param {object} input
 * @param {{kind?: string, from?: {x: number, y: number}|null, to?: {x: number, y: number}|null}} input.round
 *   This round's movement so far: its kind, where it began and where it ended.
 * @param {{kind?: string, from?: {x: number, y: number}|null, to?: {x: number, y: number}|null}|null} [input.last]
 *   Last round's.
 * @param {boolean} [input.counted=false] Their count has come this round.
 * @param {{x: number, y: number}|null} [input.origin] Where the blast went off.
 * @param {{x: number, y: number}|null} [input.at] Where the character stands now, for a move that didn't keep its end.
 * @returns {{moved: "none"|"half"|"full", toward: boolean}}
 */
export function blastMovement({ round, last = null, counted = false, origin = null, at = null }) {
	const thisRound = MOVE_BONUS[round?.kind] !== undefined && round.kind !== "none";
	const recent = counted || thisRound ? round : last;
	const moved = MOVE_BONUS[recent?.kind] !== undefined ? recent.kind : "none";
	const from = recent?.from;
	// Where that move ended, not where they've stepped since: a 5-ft. step this round doesn't turn last round's move.
	const to = recent?.to ?? at;
	const reach = (point) => Math.hypot(point.x - origin.x, point.y - origin.y);
	const toward = moved !== "none" && Boolean(origin && to && from) && reach(to) < reach(from);
	return { moved, toward };
}

/**
 * The two saves each character in an explosion makes (p338): Reflex to halve
 * the damage and move out a ring, Fortitude against being stunned, both
 * against the damage in their square. Moving last turn helps both, unless
 * toward the blast. Cover beyond the character adds to the Reflex save
 * (p347); one who can't move away and has less than ½ cover fails it.
 * @param {object} input
 * @param {number} input.damage    The explosive damage in the character's square.
 * @param {number} [input.cover=0] Quarters of cover between the character and the blast.
 * @param {"none"|"half"|"full"} [input.moved="none"]
 * @param {boolean} [input.toward=false] Moved toward the blast.
 * @param {boolean} [input.trapped=false] Can't move into the next ring.
 * @param {number} [input.dcBonus=0] Anything that makes the Reflex save harder (an airburst's +5, p317).
 * @returns {{reflex: {dc: number, bonus: number, autoFail: boolean}, fortitude: {dc: number, bonus: number}}}
 */
export function explosiveSaves({ damage, cover = 0, moved = "none", toward = false, trapped = false, dcBonus = 0 }) {
	const move = toward ? 0 : MOVE_BONUS[moved] ?? 0;
	const quarters = Math.max(0, Math.min(4, Math.trunc(cover)));
	return {
		reflex: { dc: Math.max(0, damage) + dcBonus, bonus: move + (COVER[quarters]?.reflex ?? 0), autoFail: trapped && quarters < 2 },
		fortitude: { dc: Math.max(0, damage), bonus: move }
	};
}

/**
 * Rounds a failed explosive Fortitude save stuns for (p338).
 * @param {number} margin How far the save fell short.
 * @returns {number}
 */
export function blastStunRounds(margin) {
	return margin > 0 ? Math.ceil(margin / BLAST_STUN_DIVISOR) : 0;
}

/* -------------------------------------------- */
/*  Deviation                                    */
/* -------------------------------------------- */

/** Table 5.11: the deviation die by range increments to the target (p348). */
export const DEVIATION_DICE = Object.freeze([
	Object.freeze({ upTo: 2, die: "1d2" }),
	Object.freeze({ upTo: 4, die: "1d4" }),
	Object.freeze({ upTo: 6, die: "1d6" }),
	Object.freeze({ upTo: 8, die: "1d8" }),
	Object.freeze({ upTo: 10, die: "1d10" })
]);

/** Weapon categories whose misses deviate (p299–300, p307, p315–317). */
export const DEVIATING_CATEGORIES = Object.freeze(["flamethrower", "grenadeLauncher", "missileLauncher", "mortar", "rocketLauncher"]);

/** Vehicle weapon types whose misses deviate (p299–300, p313). */
export const DEVIATING_VEHICLE_WEAPONS = Object.freeze([
	"artillery", "bomb", "cannon", "flamethrower", "grenadeLauncher", "missileLauncher", "torpedo"
]);

/** Mortars and rocket launchers deviate twice as far (p317). */
export const DOUBLE_DEVIATION = Object.freeze(["mortar", "rocketLauncher"]);

/**
 * Whether a weapon's misses deviate. Launchers, mortars, flamethrowers and
 * the heavier vehicle weapons say so (p299–300, p315–317); hurled weapons that
 * fill an area do too, since a critical miss with one "goes wild" by its
 * deviation (Table 5.4, p332), and caltrops say so outright (p307).
 * @param {object} weapon
 * @param {string} weapon.category
 * @param {string} [weapon.subCategory=""]
 * @param {boolean} [weapon.blast=false] The attack fills an area: a blast, a cloud, a square of caltrops.
 * @returns {boolean}
 */
export function deviates({ category, subCategory = "", blast = false }) {
	if (DEVIATING_CATEGORIES.includes(category)) return true;
	if (category === "vehicle") return DEVIATING_VEHICLE_WEAPONS.includes(subCategory);
	if (category === "hurled" || category === "exoticHurled") return blast;
	return false;
}

/**
 * The deviation die for a miss (p348): by range increments to the target,
 * doubled for mortars and rocket launchers (p317).
 * @param {number} increments The range increment the target was in.
 * @param {string} [category=""]
 * @returns {string} A dice formula.
 */
export function deviationDie(increments, category = "") {
	const row = DEVIATION_DICE.find((entry) => Math.max(1, increments) <= entry.upTo) ?? DEVIATION_DICE.at(-1);
	return DOUBLE_DEVIATION.includes(category) ? `(${row.die}) * 2` : row.die;
}

/**
 * The square step the deviation diagram's d8 points to (p348): 1 carries on
 * past the target in the direction of the attack, and the numbers go round
 * clockwise, so 5 falls back toward the attacker.
 * @param {number} roll 1–8.
 * @param {number} attackAngle The attack's direction in degrees (0 right, 90 down).
 * @returns {{dx: number, dy: number}}
 */
export function deviationStep(roll, attackAngle) {
	const angle = ((attackAngle + (Math.trunc(roll) - 1) * 45) * Math.PI) / 180;
	const dx = Math.round(Math.cos(angle));
	const dy = Math.round(Math.sin(angle));
	return { dx: dx || 0, dy: dy || 0 };
}

/**
 * Where a deviating shot lands (p348): that many squares from the square
 * aimed at, in the direction rolled.
 * @param {{x: number, y: number}} target The square aimed at.
 * @param {object} input
 * @param {number} input.attackAngle
 * @param {number} input.distance Squares.
 * @param {number} input.direction The d8.
 * @returns {{x: number, y: number}}
 */
export function deviate(target, { attackAngle, distance, direction }) {
	const step = deviationStep(direction, attackAngle);
	const squares = Math.max(0, Math.trunc(distance));
	return { x: target.x + step.dx * squares, y: target.y + step.dy * squares };
}

/** The Damage save an obstacle needs for a shot to ricochet off it (p348). */
export const RICOCHET_SAVE = 10;

/**
 * A ricochet's remaining distance: half, rounded down (p348).
 * @param {number} remaining
 * @returns {number}
 */
export function ricochetDistance(remaining) {
	return Math.floor(Math.max(0, remaining) / 2);
}

/* -------------------------------------------- */
/*  Gas and smoke                                */
/* -------------------------------------------- */

/** Rounds after release at which a gas cloud reaches its 1st to 5th increments (p348). */
export const GAS_SCHEDULE = Object.freeze([0, 1, 3, 6, 10]);

/**
 * Suffocation (p351): what failing a held breath's save does, and what the next round brings if the character
 * still can't breathe. A player or special character drops to 0 vitality and then to 0 wounds, dying; anyone
 * else falls unconscious and then starts dying.
 * @param {object} input
 * @param {boolean} input.special A player or special character.
 * @param {"failed"|"stillAirless"} input.stage
 * @returns {{vitality?: number, wounds?: number, status: string|null}}
 */
export function suffocation({ special, stage }) {
	if (stage === "failed") return special ? { vitality: 0, status: null } : { status: "unconscious" };
	return special ? { wounds: 0, status: "dying" } : { status: "dying" };
}

/** Rounds in a minute (6-second rounds). */
export const ROUNDS_PER_MINUTE = 10;

/** Wind (p348): the furthest increment a cloud reaches, and how many times as fast it dissipates. */
export const WIND = Object.freeze({
	none: Object.freeze({ max: 5, rate: 1 }),
	light: Object.freeze({ max: 4, rate: 2 }),
	moderate: Object.freeze({ max: 3, rate: 3 }),
	strong: Object.freeze({ max: 1, rate: Infinity })
});

/** The minutes a gas cloud lingers once it's done spreading (p348). */
export const GAS_LINGER = "2d4";

/**
 * A gas cloud's increments some rounds after its release (p348): it spreads to
 * each increment on schedule as far as the wind allows, lingers for its
 * minutes (the wind shortening them), then loses an increment a minute from
 * the outside in, faster in wind. A strong wind clears it at once.
 * @param {object} input
 * @param {number} input.round   Rounds since release; 0 on the round it's released.
 * @param {string} [input.wind="none"]
 * @param {number} input.linger  Minutes rolled for it to linger.
 * @returns {{increments: number, phase: "spreading"|"lingering"|"dissipating"|"gone"}}
 */
export function gasState({ round, wind = "none", linger }) {
	const { max, rate } = WIND[wind] ?? WIND.none;
	if (!Number.isFinite(rate)) return round < 1 ? { increments: 1, phase: "spreading" } : { increments: 0, phase: "gone" };
	const reached = GAS_SCHEDULE.filter((start) => round >= start).length;
	const full = GAS_SCHEDULE[max - 1];
	if (reached < max) return { increments: reached, phase: "spreading" };
	const lingerRounds = Math.ceil((Math.max(0, linger) * ROUNDS_PER_MINUTE) / rate);
	const since = round - full;
	if (since <= lingerRounds) return { increments: max, phase: round === full ? "spreading" : "lingering" };
	const lost = Math.ceil((since - lingerRounds) / (ROUNDS_PER_MINUTE / rate));
	const increments = Math.max(0, max - lost);
	return { increments, phase: increments ? "dissipating" : "gone" };
}

/** Table 5.14's fog and smoke (p353): Vision checks' penalty and targets' Defense bonus. */
export const SMOKE_DENSITY = Object.freeze({
	light: Object.freeze({ vision: -1, defense: 1, visual: -10 }),
	moderate: Object.freeze({ vision: -2, defense: 2, visual: -20 }),
	dense: Object.freeze({ vision: -4, defense: 4, visual: -40 })
});

/** Smoke inhalation (p351): Fortitude at DC 15 + 1 per earlier save, or 1d4 lethal and no action that round. */
export const SMOKE_INHALATION = Object.freeze({ dc: 15, damage: "1d4" });

/**
 * The Fortitude DC against smoke inhalation (p351).
 * @param {number} previous Saves already made against it.
 * @returns {number}
 */
export function smokeDc(previous) {
	return SMOKE_INHALATION.dc + Math.max(0, Math.trunc(previous));
}

/**
 * Holding one's breath (p351): 2 × Con rounds free, then a Fortitude save at
 * DC 10 + 1 per earlier save each round. A diving animal holds it for
 * 15 × Con minutes instead (p449), 10 rounds to the minute.
 * @param {object} input
 * @param {number} input.rounds   Rounds held so far, this one included.
 * @param {number} input.con
 * @param {number} input.previous Saves made so far.
 * @param {number} [input.minutes=0] A diver's minutes of held breath; 0 for none.
 * @param {number} [input.extra=0] Rounds more before the saves start (Aquatic Training's Athletics ranks, p208).
 * @returns {number|null} The save's DC, or null while no save is needed.
 */
export function breathSaveDc({ rounds, con, previous, minutes = 0, extra = 0 }) {
	const free = (minutes > 0 ? minutes * ROUNDS_PER_MINUTE : 2 * Math.max(0, con)) + Math.max(0, Number(extra) || 0);
	return rounds > free ? 10 + Math.max(0, Math.trunc(previous)) : null;
}

/* -------------------------------------------- */
/*  Fire                                         */
/* -------------------------------------------- */

/** Fire (p339): 10 or more damage in a square sets characters in it alight; a fire never passes 100. */
export const FIRE = Object.freeze({ ignites: 10, max: 100, burnDown: 5, spreadEvery: 5, grow: "1d6" });

/** Putting out a fire (p339): water per gallon, a blanket, an extinguisher each round. */
export const FIRE_DOUSING = Object.freeze({ water: "1d6", blanket: "1d4", extinguisher: "2d6" });

/** 25 or more acid or fire from one source calls for a Fortitude save (DC 15) against 1 permanent Cha (p336, p339). */
export const SCARRING = Object.freeze({ threshold: 25, dc: 15, attribute: "cha", loss: 1 });

/**
 * Table 5.7 (p339): fire's armor-piercing by temperature, each band's hottest °F and its AP. The table's coolest band
 * starts at 250°F; anything cooler that still burns is read as that band.
 */
export const FIRE_AP_BANDS = Object.freeze([
	Object.freeze({ upTo: 500, ap: 4 }),
	Object.freeze({ upTo: 750, ap: 8 }),
	Object.freeze({ upTo: 1000, ap: 12 }),
	Object.freeze({ upTo: 1500, ap: 16 }),
	Object.freeze({ upTo: 3000, ap: 20 }),
	Object.freeze({ upTo: 6000, ap: 24 }),
	Object.freeze({ upTo: Infinity, ap: 28 })
]);

/** The AP a fire burns at when no temperature is given: burning gasoline's (Table 5.7, p339). */
export const FIRE_AP_DEFAULT = 12;

/**
 * A fire's armor-piercing at a temperature (Table 5.7, p339).
 * @param {number} degrees °F.
 * @returns {number}
 */
export function fireAp(degrees) {
	const value = Number(degrees);
	if (!Number.isFinite(value)) return FIRE_AP_DEFAULT;
	return FIRE_AP_BANDS.find((band) => value <= band.upTo).ap;
}

/** The APs Table 5.7 lists, for a picker. */
export const FIRE_AP_VALUES = Object.freeze(FIRE_AP_BANDS.map((band) => band.ap));

/**
 * A fire's AP as picked or stored: one of Table 5.7's (p339), else burning gasoline's.
 * @param {unknown} value
 * @returns {number}
 */
export const fireApOf = (value) => (FIRE_AP_VALUES.includes(Number(value)) ? Number(value) : FIRE_AP_DEFAULT);

/**
 * Vacuum (p342): 5d6 lethal a round (the GC may set 1d6–4d6 for very low pressure); a Fortitude save at DC 15 in the
 * first round only halves it (rounded down); and each time 25 points of uninterrupted vacuum damage from one source
 * build up, a Fortitude save (DC 15) against 1 permanent point of Wisdom.
 */
export const VACUUM = Object.freeze({ dice: "5d6", lowPressure: Object.freeze(["1d6", "2d6", "3d6", "4d6"]), dc: 15, injury: Object.freeze({ threshold: 25, dc: 15, attribute: "wis", loss: 1 }) });

/**
 * The vacuum damage dice the GC may pick (p342): full vacuum's 5d6, or 1d6–4d6 of very low pressure.
 * @param {string} dice
 * @returns {string} One of them; full vacuum for anything else.
 */
export const vacuumDice = (dice) => (VACUUM.lowPressure.includes(dice) ? dice : VACUUM.dice);

/**
 * Whether uninterrupted vacuum damage has just passed another 25 points (p342): one save each time it does.
 * @param {number} before Total suffered before.
 * @param {number} after  Total suffered now.
 * @returns {number} The saves called for.
 */
export function vacuumInjuries(before, after) {
	const every = VACUUM.injury.threshold;
	return Math.max(0, Math.floor(Math.max(0, after) / every) - Math.floor(Math.max(0, before) / every));
}

/**
 * Whether fire damage in a square sets the characters in it alight, unless
 * they make a Reflex save against it (p339).
 * @param {number} damage
 * @returns {boolean}
 */
export function fireIgnites(damage) {
	return damage >= FIRE.ignites;
}

/**
 * Acid on carried items (p335): on a threat or critical, the attacker may spend up to 3 action dice to have the acid hit
 * as many items the target carries. Each saves against the acid's damage at the start of every round until it's washed
 * off (M142).
 */
export const ACID_ITEMS = Object.freeze({ most: 3 });

/**
 * How many items an acid hit takes for the dice spent (p335): one a die, at most 3.
 * @param {number} dice
 * @returns {number}
 */
export const acidItemCount = (dice) => Math.max(0, Math.min(ACID_ITEMS.most, Math.trunc(Number(dice) || 0)));

/** A character this many feet or more above a fire is immune to it (p339; M142). */
export const ABOVE_FIRE = 10;

/**
 * Whether a character stands high enough above a fire to be immune to it (p339): 10 ft. or more over where it burns.
 * @param {number|null|undefined} tokenElevation The character's elevation, in feet.
 * @param {number|null|undefined} fireElevation Where the fire burns, in feet; at the ground (0) when unknown.
 * @returns {boolean}
 */
export function aboveFire(tokenElevation, fireElevation) {
	const own = Number.isFinite(tokenElevation) ? tokenElevation : 0;
	const fire = Number.isFinite(fireElevation) ? fireElevation : 0;
	return own - fire >= ABOVE_FIRE;
}

/**
 * The fire's Damage save at the end of a round (p339), against its own
 * damage with the lowest Damage save bonus next to its edge: succeeding by 5
 * or more halves it; failing spreads it 1 square, and 1 more per 5 it failed
 * by, and it grows (by 1d6, rolled by the caller, at most 100).
 * @param {object} input
 * @param {number} input.damage
 * @param {number} input.result The Damage save's result.
 * @returns {{dc: number, damage: number, spread: number, grows: boolean, burnsDown: boolean}} `burnsDown`: it succeeded by enough to halve.
 */
export function fireRoundEnd({ damage, result }) {
	const dc = damageSaveDc(damage);
	if (result - dc >= FIRE.burnDown) return { dc, damage: Math.floor(damage / 2), spread: 0, grows: false, burnsDown: true };
	if (result >= dc) return { dc, damage, spread: 0, grows: false, burnsDown: false };
	return { dc, damage, spread: 1 + Math.floor((dc - result) / FIRE.spreadEvery), grows: true, burnsDown: false };
}

/**
 * A fire that spreads grows by the roll, to at most 100 (p339).
 * @param {number} damage
 * @param {number} roll
 * @returns {number}
 */
export function fireGrows(damage, roll) {
	return Math.min(FIRE.max, damage + Math.max(0, roll));
}

/**
 * Where a fire spreads (p339): for each square, a d8 on the deviation diagram
 * picks a direction (1 up, going round clockwise), and the fire takes the
 * first unburnt square that way from its furthest edge in that direction.
 * @param {{x: number, y: number}[]} squares Burning now.
 * @param {number[]} rolls One d8 per square of spread.
 * @returns {{x: number, y: number}[]} The squares it spreads to.
 */
export function spreadFire(squares, rolls) {
	const burning = new Set(squares.map(({ x, y }) => `${x},${y}`));
	const added = [];
	for (const roll of rolls) {
		const step = deviationStep(roll, -90);
		const reach = (square) => square.x * step.dx + square.y * step.dy;
		const all = [...burning].map((key) => {
			const [x, y] = key.split(",").map(Number);
			return { x, y };
		});
		if (!all.length) break;
		const edge = all.reduce((best, square) => (reach(square) > reach(best) ? square : best));
		let next = { x: edge.x + step.dx, y: edge.y + step.dy };
		while (burning.has(`${next.x},${next.y}`)) next = { x: next.x + step.dx, y: next.y + step.dy };
		burning.add(`${next.x},${next.y}`);
		added.push(next);
	}
	return added;
}

/**
 * A burning character or fire after water, a blanket or an extinguisher: the
 * roll comes off for good (p339).
 * @param {number} damage
 * @param {number} roll
 * @returns {number}
 */
export function douse(damage, roll) {
	return Math.max(0, damage - Math.max(0, roll));
}

/**
 * Halving that persistent harm allows: each half action rolling on the ground
 * against a fire, each full action washing off acid, and acid at the end of
 * each round (p336, p339). Rounded down.
 * @param {number} damage
 * @returns {number}
 */
export function halve(damage) {
	return Math.floor(Math.max(0, damage) / 2);
}

/**
 * The fire a burning character in a burning square suffers: the higher of
 * the two (p339).
 * @param {number} own   What they burn with.
 * @param {number} square The square's fire.
 * @returns {number}
 */
export function burningDamage(own, square) {
	return Math.max(own ?? 0, square ?? 0);
}

/**
 * Whether harm from one source has just passed the scarring threshold (p336, p339).
 * @param {number} before Total suffered before.
 * @param {number} after  Total suffered now.
 * @returns {boolean}
 */
export function scars(before, after) {
	return before < SCARRING.threshold && after >= SCARRING.threshold;
}

/* -------------------------------------------- */
/*  Special ammunition                           */
/* -------------------------------------------- */

/** Cluster ammunition (p322): a fragmentation grenade per square (4d10 explosive, 10-ft. increment, p254). */
export const CLUSTER = Object.freeze({ damage: "4d10", types: Object.freeze(["explosive"]), increment: 2, leap: 8 });

/**
 * Whether a character who made the Reflex save against a cluster bomblet
 * leaps into another hit square anyway, with no second save (p322).
 * @param {number} roll The GC's d20.
 * @returns {boolean}
 */
export function clusterLeap(roll) {
	return roll <= CLUSTER.leap;
}

/**
 * Shot's splash (p323): everyone else in the target's square takes half the
 * target's damage, rounded down.
 * @param {number} amount
 * @returns {number}
 */
export function splashDamage(amount) {
	return Math.floor(Math.max(0, amount) / 2);
}

/** Armor-piercing incendiary (p322): on a critical hit, 1 more action die makes the damage fire. */
export const INCENDIARY = Object.freeze({ dice: 1, types: Object.freeze(["fire"]) });

/**
 * What kind of area an attack leaves, from its ammunition and damage (p322–323,
 * p306–307): a cone for beehive, a bomblet field for cluster, light for
 * illumination, gas for tear gas and chemical rounds, smoke, fire where fire
 * damage has a blast, or an ordinary blast.
 * @param {object} input
 * @param {string} [input.ammo="standard"] The loaded round's kind (module/rules/ammo.js).
 * @param {string[]} [input.types=[]]    The attack's damage types.
 * @param {boolean} [input.blast=false]  Whether it has a blast increment.
 * @param {string} [input.name=""]       The weapon's name, for hurled smoke and tear gas grenades.
 * @param {boolean} [input.smokeQuality=false] A "Smoke (n ft. radius)" quality.
 * @param {boolean} [input.squareOnly=false] The attack is made at a square, never a character: caltrops (the
 *   squareOnly effect, p307).
 * @param {boolean} [input.cone=false]   The attack spreads as a cone from the attacker: a gadget's cone blast (p281).
 * @returns {{kind: string, smoke: boolean, contagion: string|null, fire: boolean}|null} Null for no area.
 */
export function areaKind({ ammo = "standard", types = [], blast = false, name = "", smokeQuality = false, squareOnly = false, cone = false }) {
	const fire = types.includes("fire");
	if (ammo === "beehive" || cone) return { kind: "cone", smoke: false, contagion: null, fire: false };
	if (ammo === "cluster") return { kind: "cluster", smoke: false, contagion: null, fire: false };
	if (ammo === "illumination") return { kind: "light", smoke: false, contagion: null, fire: false };
	if (ammo === "gas") return { kind: "gas", smoke: false, contagion: "blisterAgent", blinding: true, fire: false };
	if (ammo === "chemical") return { kind: "gas", smoke: false, contagion: "any", fire: false };
	if (ammo === "smoke" || smokeQuality || /\bsmoke\b/i.test(name)) return { kind: "gas", smoke: true, contagion: null, fire: false };
	if (/tear gas/i.test(name)) return { kind: "gas", smoke: false, contagion: "blisterAgent", fire: false };
	// Caltrops cover the square they land in (p307).
	if (squareOnly) return { kind: "caltrops", smoke: false, contagion: null, fire: false };
	if (!blast) return null;
	// White phosphorus also works like smoke of its size (p323, p307).
	const smoke = ammo === "whitePhosphorus" || /white phosphorus/i.test(name);
	return { kind: "blast", smoke, contagion: null, fire };
}

/* -------------------------------------------- */
/*  Hot casings and doused squares (M146)        */
/* -------------------------------------------- */

/**
 * A smoke or white phosphorus grenade's casing (p306–307): for 1 full round after the grenade goes off it deals 1d6
 * fire damage to anything touching it. White phosphorus' burns "while releasing its contents", which isn't timed; it
 * takes the smoke grenade's round.
 */
export const HOT_CASING = Object.freeze({ dice: "1d6", rounds: 1, types: ["fire"] });

/**
 * What a grenade's own `hotCasing` effect says of its casing, or null for a grenade with none.
 * @param {{dice?: string, rounds?: number}|null|undefined} effect
 * @returns {{dice: string, rounds: number}|null}
 */
export function hotCasing(effect) {
	if (!effect || typeof effect !== "object") return null;
	const rounds = Math.trunc(Number(effect.rounds));
	return { dice: typeof effect.dice === "string" && effect.dice ? effect.dice : HOT_CASING.dice, rounds: rounds > 0 ? rounds : HOT_CASING.rounds };
}

/** A round's seconds on the game clock. */
const ROUND_SECONDS = 60 / ROUNDS_PER_MINUTE;

/**
 * Whether a casing is still hot (p306–307): through the round it went off in and the full rounds after it. In a
 * started fight that's counted in its rounds; outside one, on the game clock, a round being 6 seconds.
 * @param {{combat: string|null, round: number|null, time: number, rounds?: number}} thrown When it went off.
 * @param {{combat: string|null, round: number|null, time: number}} now
 * @returns {boolean}
 */
export function casingHot(thrown, now) {
	const rounds = Math.max(1, Math.trunc(Number(thrown.rounds)) || HOT_CASING.rounds);
	if (thrown.combat && now.combat === thrown.combat && Number.isFinite(thrown.round) && Number.isFinite(now.round)) {
		return now.round - thrown.round <= rounds;
	}
	const since = (Number(now.time) || 0) - (Number(thrown.time) || 0);
	return since >= 0 && since <= (rounds + 1) * ROUND_SECONDS;
}

/** The Region shapes the system draws (module/actions/area.js regionData, blastShape). */
const REGION_SHAPES = Object.freeze({
	circle: ["x", "y", "radius"],
	cone: ["x", "y", "radius", "angle", "rotation"],
	rectangle: ["x", "y", "width", "height", "rotation"],
	polygon: []
});

/** The most points a drawn polygon may have, and the longest name. */
const REGION_LIMITS = Object.freeze({ points: 4000, name: 120 });

/**
 * A Region a player's client asks the GC's to create, cut down to what the system itself draws (M149): a name,
 * colour, shapes and the system's own flags, and nothing else (no behaviours, no ownership, no other module's flags).
 * Null when nothing usable is left.
 * @param {object} data As regionData gives it.
 * @param {object} options
 * @param {string} options.flagKey The system's flag scope.
 * @param {number[]} options.visibilities The Region visibility values allowed.
 * @returns {object|null}
 */
export function safeRegionData(data, { flagKey, visibilities }) {
	const flags = data?.flags?.[flagKey];
	if (!flags || typeof flags !== "object") return null;
	const number = (value) => (Number.isFinite(value) ? value : null);
	const shapes = (Array.isArray(data.shapes) ? data.shapes : []).flatMap((shape) => {
		const keys = REGION_SHAPES[shape?.type];
		if (!keys) return [];
		const clean = { type: shape.type };
		for (const key of keys) {
			const value = number(shape[key]);
			if (value === null && key !== "rotation") return [];
			if (value !== null) clean[key] = value;
		}
		if (shape.type === "cone" && ["round", "flat", "semicircle"].includes(shape.curvature)) clean.curvature = shape.curvature;
		if (shape.type === "polygon") {
			const points = Array.isArray(shape.points) ? shape.points : [];
			if (points.length < 6 || points.length > REGION_LIMITS.points || points.length % 2 || !points.every(Number.isFinite)) return [];
			clean.points = [...points];
			if (Number.isFinite(shape.origin?.x) && Number.isFinite(shape.origin?.y)) clean.origin = { x: shape.origin.x, y: shape.origin.y };
		}
		return [clean];
	});
	if (!shapes.length) return null;
	return {
		name: String(data.name ?? "").slice(0, REGION_LIMITS.name),
		...(/^#[0-9a-f]{6}$/iu.test(data.color ?? "") ? { color: data.color } : {}),
		shapes,
		// v14-shaped like the rest: the GM's client that creates it adapts it to its core (module/foundry-compat.js regionData).
		displayMeasurements: Boolean(data.displayMeasurements), // eslint-disable-line no-restricted-syntax
		...(visibilities.includes(data.visibility) ? { visibility: data.visibility } : {}),
		flags: { [flagKey]: JSON.parse(JSON.stringify(flags)) }
	};
}

/** The most a hazard placed for a player may span (M149): squares of fire, gas increments, a light's radius, rounds. */
const HAZARD_LIMITS = Object.freeze({ squares: 400, increment: 40, feet: 1000, rounds: 600, damage: 200, name: 120 });

/**
 * A hazard a player's client asks the GC's to start (module/actions/hazards.js), cut down to the fields each kind
 * takes and held to sense (M149). The scene is the caller's to resolve. Null when the kind is unknown or a field
 * it needs is unusable.
 * @param {"gas"|"fire"|"light"} kind
 * @param {object} args
 * @returns {object|null}
 */
export function safeHazardArgs(kind, args) {
	if (!args || typeof args !== "object") return null;
	const point = (value) => (Number.isFinite(value?.x) && Number.isFinite(value?.y) ? { x: value.x, y: value.y } : null);
	const whole = (value, max) => (Number.isFinite(value) ? Math.max(0, Math.min(max, Math.trunc(value))) : null);
	const name = String(args.name ?? "").slice(0, HAZARD_LIMITS.name);
	if (kind === "gas") {
		const at = point(args.point);
		const increment = whole(args.increment, HAZARD_LIMITS.increment);
		if (!at || !increment) return null;
		const contagion = typeof args.contagion === "string" && /^[\w-]{1,64}$/u.test(args.contagion) ? args.contagion : null;
		return { name, point: at, increment, smoke: Boolean(args.smoke), contagion, aimed: point(args.aimed) };
	}
	if (kind === "fire") {
		const squares = (Array.isArray(args.squares) ? args.squares : []).slice(0, HAZARD_LIMITS.squares).map(point);
		if (!squares.length || squares.some((square) => !square)) return null;
		// As LASTING_FIRES (module/rules/weapon-quirks.js) names them.
		const lasting = ["thermite", "phosphorus"].includes(args.lasting) ? args.lasting : "";
		return { name, squares, damage: whole(args.damage, HAZARD_LIMITS.damage) ?? 0, lasting };
	}
	if (kind === "light") {
		const burn = typeof args.burn === "string" && /^[\dd+\- ]{0,24}$/u.test(args.burn) ? args.burn : "";
		return { name, point: point(args.point), feet: whole(args.feet, HAZARD_LIMITS.feet), burn, rounds: whole(args.rounds, HAZARD_LIMITS.rounds) ?? 0 };
	}
	return null;
}

/**
 * Where a character who made their Reflex save against a blast moves to: the nearest square of the next increment out
 * (p338; M150), or past the area's edge when there's none. Squares are a token's top-left one; a token several squares
 * wide stands in the nearest of the rings it covers. Null when nowhere within reach is free.
 * @param {object} input
 * @param {{x: number, y: number}} input.from The token's top-left square.
 * @param {number} [input.size=1] Squares across.
 * @param {number} input.ring The ring it stands in now.
 * @param {(square: {x: number, y: number}) => number|null} input.ringOf A square's ring; null outside the area.
 * @param {(square: {x: number, y: number}) => boolean} [input.blocked] Squares it can't stand in.
 * @param {number} [input.reach=12] How far to look, in squares.
 * @returns {{x: number, y: number}|null}
 */
export function stepOutOfRing({ from, size = 1, ring, ringOf, blocked = () => false, reach = 12 }) {
	let best = null;
	for (let dy = -reach; dy <= reach; dy++) {
		for (let dx = -reach; dx <= reach; dx++) {
			const corner = { x: from.x + dx, y: from.y + dy };
			const covered = [];
			for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) covered.push({ x: corner.x + i, y: corner.y + j });
			const rings = covered.map((square) => ringOf(square) ?? Infinity);
			if (Math.min(...rings) <= ring || covered.some(blocked)) continue;
			// The grid's own count first; of equals, the straighter step.
			const distance = squareDistance(dx, dy);
			const straight = dx * dx + dy * dy;
			if (!best || distance < best.distance || (distance === best.distance && straight < best.straight)) best = { square: corner, distance, straight };
		}
	}
	return best?.square ?? null;
}
