/**
 * Stances and tricks, second pass (M62): what ends a stance, the squares a push
 * or a shift goes to, and the dodge bonuses a hit or an action gives for 1 full
 * round. Pure: squares are {x, y} grid cells, and characters are one square.
 * Page numbers are PDF pages (printed + 2).
 */

import { freeNeighbours, squareKey } from "./grapple.js";

/** The statuses that end a stance (p178, p185). Prone Stance keeps going prone (p190). */
export const STANCE_ENDS = Object.freeze(["helpless", "prone", "sprawled"]);

/** Damage a push deals instead when the square behind is taken or walled off (p180, p185, p187, p190). */
export const PUSH_BLOCKED = Object.freeze({ formula: "1d4", types: ["subdual"] });

/** Where a shift may go: the square across the target, a square beside the mover, or one beside the target. */
export const SHIFT_KINDS = Object.freeze(["farSide", "step", "besideTarget"]);

/**
 * The statuses that end a stance: its own `endsOn`, or the book's.
 * @param {{endsOn?: string[]}|null} stance
 * @returns {string[]}
 */
export const stanceEnds = (stance) => stance?.endsOn ?? STANCE_ENDS;

/**
 * Whether an attack keeps a stance (p178, p185): a Melee Combat stance ends with any attack but a melee one, an Unarmed
 * Combat stance with any but an unarmed one. Dueling Mastery keeps an unarmed stance through a melee weapon's attack
 * (p180). A stance with no `attacks` is kept.
 * @param {{attacks?: "melee"|"unarmed"}|null} stance
 * @param {string} kind The attack's kind: "unarmed", "melee", "hurled", "firearm" or "explosive".
 * @param {{meleeInUnarmedStance?: boolean}} [effects] The attacker's feat effects.
 * @returns {boolean}
 */
export function stanceKept(stance, kind, effects = {}) {
	if (!stance?.attacks) return true;
	if (stance.attacks === kind) return true;
	return stance.attacks === "unarmed" && kind === "melee" && Boolean(effects.meleeInUnarmedStance);
}

/**
 * One step from `from` toward `to` on each axis: −1, 0 or 1.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {{x: number, y: number}}
 */
const direction = (from, to) => ({ x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) });

/**
 * The square a push sends its target to: 5 ft. on, straight away from the pusher (p180). Null when they share a square.
 * @param {{x: number, y: number}} pusher
 * @param {{x: number, y: number}} target
 * @returns {{x: number, y: number}|null}
 */
export function pushSquare(pusher, target) {
	const step = direction(pusher, target);
	if (!step.x && !step.y) return null;
	return { x: target.x + step.x, y: target.y + step.y };
}

/**
 * Where a push lands: the square behind the target, or blocked when it's taken or walled off, which deals 1d4
 * subdual instead (p180).
 * @param {{x: number, y: number}} pusher
 * @param {{x: number, y: number}} target
 * @param {Set<string>} blocked "x,y" of each square taken or behind a wall from the target's.
 * @returns {{square: {x: number, y: number}|null, blocked: boolean}}
 */
export function pushOutcome(pusher, target, blocked) {
	const square = pushSquare(pusher, target);
	return !square || blocked.has(squareKey(square)) ? { square: null, blocked: true } : { square, blocked: false };
}

/**
 * The squares a shift may end in (p180–181, p187, p189): the opposite side of the target (Sword Basics, Shifting
 * Stance), any square beside the mover (Circling Stance, Back Flip, Fend, Driving Stance's follow) or beside the
 * target (Circle). Taken squares are left out, and so is the target's.
 * @param {string} kind One of SHIFT_KINDS.
 * @param {object} input
 * @param {{x: number, y: number}} input.mover
 * @param {{x: number, y: number}|null} input.target
 * @param {Set<string>} input.blocked "x,y" of each square taken or walled off.
 * @returns {{x: number, y: number}[]}
 */
export function shiftSquares(kind, { mover, target, blocked }) {
	const taken = new Set([...blocked, squareKey(mover), ...(target ? [squareKey(target)] : [])]);
	if (kind === "farSide") {
		const square = target ? pushSquare(mover, target) : null;
		return square && !taken.has(squareKey(square)) ? [square] : [];
	}
	const around = kind === "besideTarget" ? target : mover;
	return around ? freeNeighbours(around, taken) : [];
}

/**
 * A dodge bonus that lasts 1 full round: until the character's count comes round again (p187, p189).
 * @typedef {object} DodgeEntry
 * @property {string} source  What gave it: an attack card's id, or a rule's ref.
 * @property {string} opponent Whose attacks it counts against, by actor uuid; "" for every attack.
 * @property {number} dodge
 * @property {boolean} [plain] A Defense bonus that isn't a dodge bonus, so it adds to the rest (Fake Out, p187).
 */

/**
 * The dodge bonus a character's round-long entries give against an attacker: added up, since dodge bonuses, unlike
 * every other named bonus, stack (p330; F-220). Each source holds one entry (withDodge), so one source never counts twice.
 * @param {DodgeEntry[]} entries
 * @param {string} [opponent] The attacker's uuid.
 * @returns {number}
 */
export function dodgeAgainst(entries, opponent = "") {
	return (entries ?? []).filter((entry) => !entry.plain && (!entry.opponent || entry.opponent === opponent))
		.reduce((sum, entry) => sum + Math.max(0, Number(entry.dodge) || 0), 0);
}

/**
 * The plain Defense bonuses a character's round-long entries give against an attacker, added up (Fake Out, p187).
 * @param {DodgeEntry[]} entries
 * @param {string} [opponent] The attacker's uuid.
 * @returns {number}
 */
export function plainDefenseAgainst(entries, opponent = "") {
	return (entries ?? []).filter((entry) => entry.plain && (!entry.opponent || entry.opponent === opponent))
		.reduce((sum, entry) => sum + entry.dodge, 0);
}

/**
 * The entries with one source's put in (or taken out, with null).
 * @param {DodgeEntry[]} entries
 * @param {string} source
 * @param {Omit<DodgeEntry, "source">|null} entry
 * @returns {DodgeEntry[]}
 */
export function withDodge(entries, source, entry) {
	const others = (entries ?? []).filter((item) => item.source !== source);
	return entry ? [...others, { source, opponent: entry.opponent ?? "", dodge: Math.trunc(entry.dodge), ...(entry.plain ? { plain: true } : {}) }] : others;
}

/**
 * The Initiative Count a stance gives as it's entered (Power Stance's Strength score, p180): its `enterInitiative`,
 * a formula such as "@score.str" that sourceRules works out.
 * @param {{enterInitiative?: number}|null} stance A stance rule from the actor's rules.
 * @returns {number}
 */
export const stanceInitiative = (stance) => Math.trunc(Number(stance?.enterInitiative) || 0);
