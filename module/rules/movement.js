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
 * @param {number} [input.standardReach=1] How many times the Speed a Standard Move reaches (Combat Mobility's 2 under
 *   Total Defense, p174).
 * @returns {{action: "none"|"step"|"standardMove"|"twoMoves"|"withdraw"|"run"|"over", halves: number, max: number}}
 *   `max` is the most a Run allows.
 */
export function movementAction({ feet, speed, step = 5, fullArmor = false, runScale = 1, withdrawing = false, standardReach = 1 }) {
	const max = Math.max(0, speed) * (fullArmor ? RUN_SPEEDS.full : RUN_SPEEDS.other) * Math.max(1, runScale);
	if (!(feet > 0)) return { action: "none", halves: 0, max };
	if (feet <= step) return { action: "step", halves: 0, max };
	if (withdrawing && feet <= 2 * speed) return { action: "withdraw", halves: 2, max };
	// A Standard Move under Total Defense may reach twice the Speed (Combat Mobility, p174).
	if (feet <= speed * Math.max(1, Number(standardReach) || 1)) return { action: "standardMove", halves: 1, max };
	if (feet <= 2 * speed) return { action: "twoMoves", halves: 2, max };
	if (feet <= max) return { action: "run", halves: 2, max };
	return { action: "over", halves: 2, max };
}

/**
 * How many times the Speed a Standard Move reaches (movementAction's `standardReach`): Combat Mobility's twice, under
 * Total Defense (p174).
 * @param {{totalDefenseMove?: number}|null|undefined} effects The character's feat effects.
 * @param {Iterable<string>} statuses
 * @returns {number}
 */
export function standardReachFor(effects, statuses) {
	const reach = Number(effects?.totalDefenseMove) || 0;
	return reach > 1 && new Set(statuses ?? []).has("totalDefense") ? reach : 1;
}

/**
 * The Speed Silent Rush adds in a terrain one of the character's Terrain feats covers (p46).
 * @param {{terrainSpeed?: number, terrainCovers?: string[]}|null|undefined} effects
 * @param {string} terrain Where the character moves; "" when unknown.
 * @returns {number}
 */
export const terrainSpeedBonus = (effects, terrain) => (terrain && effects?.terrainSpeed > 0 && (effects.terrainCovers ?? []).includes(terrain)
	? effects.terrainSpeed : 0);

/**
 * The Speed a move goes at when part of it is faster: Silent Rush's +10 ft. counts only while moving through a covered
 * terrain (p46). Each square entered uses its share of the Speed that holds there, so a move half through covered
 * terrain goes between the two. With no square entered, the plain Speed.
 * @param {number} speed The character's Speed.
 * @param {number[]} bonuses What each square the move enters adds to the Speed there (terrainSpeedBonus).
 * @returns {number}
 */
export function blendedSpeed(speed, bonuses) {
	if (!bonuses?.length) return speed;
	const speeds = bonuses.map((bonus) => speed + bonus);
	if (speeds.some((value) => value <= 0)) return Math.max(0, Math.min(...speeds));
	return Math.round((speeds.length / speeds.reduce((sum, value) => sum + 1 / value, 0)) * 1000) / 1000;
}

/** Statuses that keep an opponent from stopping a character beside them (p328); being hidden does too (p344). */
export const HARMLESS_STATUSES = Object.freeze(["bound", "flatFooted", "helpless", "invisible", "stunned", "unconscious", "dead"]);

/**
 * Whether a character has a status that keeps them from stopping anyone (HARMLESS_STATUSES), or is hidden.
 * @param {{statuses?: Set<string>}} actor
 * @param {object} [options]
 * @param {boolean} [options.hidden] Hidden from the one asking; by default, holding the hidden status at all.
 * @returns {boolean}
 */
export const harmless = (actor, { hidden = Boolean(actor?.statuses?.has("hidden")) } = {}) => hidden
	|| HARMLESS_STATUSES.some((status) => actor?.statuses?.has(status));

/**
 * Whether an opponent stops a character moving beside them (p328): not when a
 * status keeps them from it or they're hidden from the mover (harmless), nor
 * while they're in a grapple, since anyone may move through the squares
 * around one (p359).
 * @param {{statuses?: Set<string>}} actor
 * @param {object} [options]
 * @param {boolean} [options.grappling=false]
 * @param {boolean} [options.hidden] Hidden from the mover; as harmless by default.
 * @returns {boolean}
 */
export const stopsAdjacent = (actor, { grappling = false, hidden } = {}) => !harmless(actor, hidden === undefined ? {} : { hidden }) && !grappling;

/**
 * Whether two squares touch, edges or corners (p328), on a square grid of
 * whole-square coordinates.
 * @param {{x: number, y: number}} a
 * @param {{x: number, y: number}} b
 * @returns {boolean}
 */
export const touching = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;

/**
 * Whether two squares touch or are the same square: beside each other, or sharing it.
 * @param {{x: number, y: number}} a
 * @param {{x: number, y: number}} b
 * @returns {boolean}
 */
export const nearSquare = (a, b) => touching(a, b) || (a.x === b.x && a.y === b.y);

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
 * @param {boolean} [input.moveAway=false] A Standard Move a feat lets leave the opponents beside its start (Combat
 *   Mobility, p174): those don't hold or stop it, though others still stop it as it comes beside them.
 * @returns {{stop: number|null, pinned: boolean}} `stop` is the index of the square to stop in, or null to go on;
 *   `pinned` when the character starts beside an opponent and moves more than a step without a Withdraw.
 */
export function adjacencyStop({ path, opponents, withdrawing = false, moveAway = false }) {
	if (!path?.length || !opponents?.length || withdrawing) return { stop: null, pinned: false };
	if (moveAway) {
		const others = opponents.filter((opponent) => !nearSquare(path[0], opponent));
		return others.length ? adjacencyStop({ path, opponents: others }) : { stop: null, pinned: false };
	}
	const beside = (square) => opponents.some((opponent) => nearSquare(square, opponent));
	const pinned = beside(path[0]) && path.length > 2;
	for (let index = 1; index < path.length - 1; index++) {
		if (beside(path[index])) return { stop: index, pinned };
	}
	return { stop: null, pinned };
}

/**
 * Whether a character stands between two opponents (p363): two of the squares beside theirs that face each other
 * across it, each holding an opponent.
 * @param {{x: number, y: number}|undefined} square
 * @param {{x: number, y: number}[]} opponents The squares of opponents able to act.
 * @returns {boolean}
 */
export function betweenOpponents(square, opponents) {
	if (!square) return false;
	const offsets = (opponents ?? []).filter((opponent) => touching(square, opponent)).map((opponent) => `${opponent.x - square.x},${opponent.y - square.y}`);
	const held = new Set(offsets);
	return offsets.some((offset) => {
		const [dx, dy] = offset.split(",").map(Number);
		return held.has(`${-dx},${-dy}`);
	});
}

/**
 * Whether a Withdraw's movement starts as the book has it (p363): its first 5 ft. may not leave the character beside
 * an opponent, or its first 10 ft. when they start between two. A move that ends sooner is judged where it ends.
 * @param {{x: number, y: number}[]} path The squares the move walks through, the starting one first.
 * @param {{x: number, y: number}[]} opponents The squares of opponents able to act.
 * @param {boolean} [between=false] The character starts between two opponents (betweenOpponents).
 * @returns {boolean}
 */
export function withdrawStartClear(path, opponents, between = false) {
	if (!path?.length || path.length < 2 || !opponents?.length) return true;
	const square = path[Math.min(between ? 2 : 1, path.length - 1)];
	return !opponents.some((opponent) => nearSquare(square, opponent));
}

/**
 * Table 5.3: Special Surface Speeds (p327). `cost` is the Speed each 5 ft.
 * across the surface uses, null where the character must climb instead.
 * `effect` names what else the surface calls for: a Reflex save against razor
 * wire, an Acrobatics/Balance check, an Athletics/Climb check, an
 * Acrobatics/Tumble check through a small window, or a climb up a ladder or
 * stairs that counts as diagonal movement. A closed window is a surface of
 * its own (`windowSmallClosed`, `windowLargeClosed`): going through deals 1d2
 * lethal unless a Tumble check succeeds (surfaceRoll).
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
	windowLarge: Object.freeze({ cost: 5 }),
	windowSmallClosed: Object.freeze({ cost: 10, effect: "tumbleClosed" }),
	windowLargeClosed: Object.freeze({ cost: 5, effect: "windowClosed" })
});

/** The feet Table 5.3 counts its costs in. */
const SURFACE_FOOT = 5;

/**
 * What a surface's effect has the mover roll (Table 5.3, p327): razor wire's Reflex save at DC 15 against 1d6 lethal;
 * a small window's free Tumble check at DC 15, whose success gets through for only 5 ft. of Speed; and a closed
 * window's 1d2 lethal, which the same Tumble check avoids. Ice and knee-deep water call for an Acrobatics/Balance
 * check, and a step of more than 5 ft. an Athletics/Climb check, at the DC their own tables give (p106, p113; M142):
 * the mover opens the check from the note. A ladder or stairs is diagonal movement (surfaceCost).
 * @param {string} key A SURFACES key.
 * @returns {{kind: "save", save: string, dc: number, harm: Record<string, string>}
 *   |{kind: "tumble", dc: number, refund: number, harm: Record<string, string>|null}
 *   |{kind: "check", skill: string, check: string}|null} `refund`: feet of Speed the success gives back.
 */
export function surfaceRoll(key) {
	switch (SURFACES[key]?.effect) {
		case "wire": return { kind: "save", save: "reflex", dc: SURFACE_DC, harm: { lethal: "1d6" } };
		case "tumble": return { kind: "tumble", dc: SURFACE_DC, refund: SURFACE_FOOT, harm: null };
		case "tumbleClosed": return { kind: "tumble", dc: SURFACE_DC, refund: SURFACE_FOOT, harm: { lethal: "1d2" } };
		case "windowClosed": return { kind: "tumble", dc: SURFACE_DC, refund: 0, harm: { lethal: "1d2" } };
		case "balance": return { kind: "check", skill: "acrobatics", check: "balance" };
		case "climb": return { kind: "check", skill: "athletics", check: "climb" };
		default: return null;
	}
}

/** Table 5.3's save and checks are DC 15 (p327). */
const SURFACE_DC = 15;

/**
 * The feet left of a Tumble's movement this round (p111): what the tumbling flag holds, while it's the round it was
 * made in.
 * @param {{feet?: number, round?: number, combat?: string}|null|undefined} tumbling
 * @param {{combat: string, round: number}} now
 * @returns {number}
 */
export function tumbleLeft(tumbling, { combat, round }) {
	if (!tumbling || tumbling.combat !== combat || tumbling.round !== round) return 0;
	return Math.max(0, Number(tumbling.feet) || 0);
}

/**
 * What the special surfaces a move enters cost it (Table 5.3, p327): the
 * Speed used past the distance walked, whether that slowed it (Table 5.2's
 * −2, p326), and what else they call for. Each square entered costs its
 * surface's Speed for every 5 ft. of it; a surface a character must climb
 * adds nothing here, the climb being the GC's. What a surface calls for
 * comes as a character steps onto it, not with each square they go on across
 * it, so a climb taken a square at a time is named once. A diagonal step
 * costs its 5/10 rule share of the surface (p327): every other diagonal step
 * of a move counts as two squares, across a surface too.
 * @param {(string|null)[]} entered The surface of each square the move enters, in order; null for plain ground.
 * @param {object} [options]
 * @param {number} [options.step=5] One square, in feet.
 * @param {string|null} [options.from=null] The surface of the square the move starts in.
 * @param {boolean[]} [options.diagonal=[]] Whether each step into those squares is a diagonal one.
 * A ladder or stairs climbed as part of a move is diagonal movement (Table 5.3, p327; M142): a step onto one counts in
 * the 5/10 rule's tally, and as an even-numbered diagonal it costs a square more than the map's distance gave it.
 * The map can't tell going up from coming down, so every step onto one counts.
 * @returns {{extra: number, slowed: boolean, effects: string[], surfaces: string[]}} `effects` lists each surface
 *   stepped onto with an effect once, and `surfaces` every special surface the move entered, once each.
 */
export function surfaceCost(entered, { step = SURFACE_FOOT, from = null, diagonal = [] } = {}) {
	let extra = 0;
	let climbed = 0;
	let diagonals = 0;
	const effects = [];
	const surfaces = [];
	let previous = from;
	for (const [index, key] of (entered ?? []).entries()) {
		const surface = SURFACES[key];
		const asDiagonal = Boolean(diagonal[index]) || surface?.effect === "diagonal";
		const squares = asDiagonal ? (++diagonals % 2 === 0 ? 2 : 1) : 1;
		const onto = key !== previous;
		previous = key;
		if (!surface) continue;
		if (!surfaces.includes(key)) surfaces.push(key);
		if (surface.cost) extra += Math.max(0, (surface.cost / SURFACE_FOOT - 1) * step * squares);
		// A straight step up a ladder or stairs the map counted as one square, which the 5/10 rule may make two.
		if (surface.effect === "diagonal" && !diagonal[index] && squares === 2) climbed += step;
		if (surface.effect && onto && !effects.includes(key)) effects.push(key);
	}
	// Only a surface's own cost slows the move (Table 5.2's −2, p326); the 5/10 rule's square doesn't.
	return { extra: extra + climbed, slowed: extra > 0, effects, surfaces };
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

/** Flight (p449): at most 45° of turn per 15 ft. of forward flight, and 1 subdual a round of anything but straight, level flight. */
export const FLIGHT = Object.freeze({ turn: 45, per: 15, subdual: 1 });

/** Turns smaller than this, in degrees, are rounding, not a turn. */
const NO_TURN = 1;

/**
 * The turn between two headings, in degrees from 0 to 180.
 * @param {number} from
 * @param {number} to
 * @returns {number}
 */
const turnBetween = (from, to) => {
	const turn = Math.abs(to - from) % 360;
	return turn > 180 ? 360 - turn : turn;
};

/**
 * The legs of a flight with a heading: each from one waypoint to the next across the ground, in feet.
 * @param {{x: number, y: number}[]} points In feet.
 * @returns {{heading: number, feet: number, at: number}[]} `at` is the waypoint the leg ends at.
 */
function flightLegs(points) {
	const legs = [];
	for (let index = 1; index < (points?.length ?? 0); index++) {
		const dx = points[index].x - points[index - 1].x;
		const dy = points[index].y - points[index - 1].y;
		const feet = Math.hypot(dx, dy);
		if (feet) legs.push({ heading: (Math.atan2(dy, dx) * 180) / Math.PI, feet, at: index });
	}
	return legs;
}

/**
 * Whether a flight was straight and level (p449): no change of elevation, and no turn from one leg to the next.
 * Anything else costs the flier 1 subdual for the round.
 * @param {{x: number, y: number, elevation?: number}[]} points The move's waypoints, the start first, in feet.
 * @returns {{level: boolean, straight: boolean}}
 */
export function flightManeuver(points) {
	const level = (points ?? []).every((point) => (point.elevation ?? 0) === (points[0].elevation ?? 0));
	const legs = flightLegs(points);
	const straight = legs.every((leg, index) => index === 0 || turnBetween(legs[index - 1].heading, leg.heading) < NO_TURN);
	return { level, straight };
}

/**
 * The turns of a flight on a Flight Mechanism (p281): each past 45° takes an Acrobatics/Tumble check (DC 25), and none
 * may pass 90°. It has no 15-ft. step, as the flight quality does.
 * @param {{x: number, y: number}[]} points The move's waypoints, the start first, in feet.
 * @param {{sharpTurn: number, maxTurn: number}} limits module/rules/gadgets.js GADGET_FLIGHT.
 * @returns {{sharp: number, tooSharp: boolean}} How many turns need the check, and whether one passed the most allowed.
 */
export function gadgetFlightTurns(points, { sharpTurn, maxTurn }) {
	const legs = flightLegs(points);
	let sharp = 0;
	let tooSharp = false;
	for (let index = 1; index < legs.length; index++) {
		const turn = turnBetween(legs[index - 1].heading, legs[index].heading);
		if (turn > maxTurn + 1e-6) tooSharp = true;
		else if (turn > sharpTurn + 1e-6) sharp++;
	}
	return { sharp, tooSharp };
}

/**
 * Whether a flight turns no sharper than 45° per 15 ft. of forward flight (p449): each turn needs 15 ft. flown
 * straight since the last for every 45° of it.
 * @param {{x: number, y: number}[]} points The move's waypoints, the start first, in feet.
 * @returns {{ok: boolean, at: number|null}} `at` is the waypoint of the first turn too sharp.
 */
export function flightTurns(points) {
	const legs = flightLegs(points);
	let flown = 0;
	for (const [index, leg] of legs.entries()) {
		const turn = index ? turnBetween(legs[index - 1].heading, leg.heading) : 0;
		if (turn >= NO_TURN) {
			if (flown + 1e-6 < FLIGHT.per * Math.ceil(turn / FLIGHT.turn - 1e-6)) return { ok: false, at: legs[index - 1].at };
			flown = 0;
		}
		flown += leg.feet;
	}
	return { ok: true, at: null };
}
