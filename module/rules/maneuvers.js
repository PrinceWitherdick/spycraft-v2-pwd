import { sizeSteps } from "./grapple.js";

/**
 * Combat maneuvers settled by opposed checks (p356–363): Bull Rush, Feint,
 * Taunt, Threaten, Tire and Trip. Each names the acting character's check
 * and the opponent's, and what winning, losing and a critical do. A
 * critical is the winner's critical success or the loser's critical
 * failure. Page numbers are PDF page indexes (printed page + 2).
 */

/**
 * @typedef {object} ManeuverEffect
 * @property {"actor"|"target"} to  Who it falls on.
 * @property {string} [status]       A status to give, for `rounds` if set (dice).
 * @property {string} [rounds]
 * @property {{formula: string, types: string[]}} [damage]
 * @property {string} [note]         A key under spycraft.maneuvers.notes, the line the card shows for it.
 * @property {{value: number, lasts: "nextRound"|"combat"}} [nextAttack] Whom it falls on gains +value with their next
 *   attack on the other side, until it's used or until the following round ends or the combat does (p359, p363).
 * @property {boolean} [push]         The target is pushed straight back (Bull Rush, p356; bullRushSquares).
 * @property {boolean} [stepBack]     The actor moves back 1 square (a lost Bull Rush, p356).
 * @property {"finalAttack"|"tripBack"} [followUp] A button the card offers whom it falls on: a final attack at
 *   `penalty`, or a free Trip back that can't prompt a third (p363).
 * @property {number} [penalty]
 */

/**
 * @typedef {object} Maneuver
 * @property {string} time            Half or full action.
 * @property {number} error           What it adds to the error range (Table 5.15).
 * @property {{skill: string, attribute: string, tags: string[]}} actor
 * @property {{skill: string, attribute: string, tags: string[]}} opponent
 * @property {boolean} [sized]        The bigger character gains +4 per Size category of difference.
 * @property {boolean} [adjacent]     The opponent must be adjacent.
 * @property {boolean} [oncePerRound] A target won against can't be targeted again this round.
 * @property {ManeuverEffect[]} win
 * @property {ManeuverEffect[]} [critWin]  On top of `win`, unless `critReplaces`.
 * @property {boolean} [critReplaces]
 * @property {ManeuverEffect[]} lose
 * @property {ManeuverEffect[]} [critLose] On top of `lose`, unless `critLoseReplaces`.
 * @property {boolean} [critLoseReplaces]
 * @property {number} page
 */

/** @type {Record<string, Maneuver>} */
export const MANEUVERS = Object.freeze({
	bullRush: {
		time: "full", error: 0, page: 356, sized: true,
		actor: { skill: "athletics", attribute: "str", tags: ["ACP"] },
		opponent: { skill: "athletics", attribute: "str", tags: ["ACP"] },
		// Pushed first, then sprawled where the push ends (p356). A critical win pushes further (bullRushSquares, p357).
		win: [{ to: "target", note: "bullRushPush", push: true }, { to: "target", status: "sprawled" }],
		lose: [{ to: "actor", note: "bullRushBack", stepBack: true }, { to: "actor", status: "sprawled" }],
		// The opponent's critical success, or the actor's critical failure, sends the actor reeling too (p357).
		critLose: [{ to: "actor", status: "reeling" }]
	},
	feint: {
		time: "half", error: 1, page: 359, adjacent: true, oncePerRound: true,
		actor: { skill: "sleightOfHand", attribute: "dex", tags: ["VIS", "HDO"] },
		opponent: { skill: "notice", attribute: "wis", tags: ["VIS"] },
		win: [{ to: "target", status: "flatFooted" }],
		critWin: [{ to: "actor", note: "nextAttackBonus", nextAttack: { value: 2, lasts: "nextRound" } }],
		lose: [{ to: "actor", status: "flatFooted" }],
		critLose: [{ to: "target", note: "nextAttackAgainst", nextAttack: { value: 2, lasts: "nextRound" } }]
	},
	taunt: {
		time: "half", error: 0, page: 363,
		actor: { skill: "manipulate", attribute: "cha", tags: ["HEA", "LNG"] },
		opponent: { skill: "senseMotive", attribute: "wis", tags: ["HEA", "LNG"] },
		// The loser must attack the taunter with their next available action (the `taunted` status, M142).
		win: [{ to: "target", note: "mustAttack", taunted: true }],
		critWin: [{ to: "target", status: "enraged", rounds: "2d4" }],
		lose: [{ to: "target", note: "tauntPlusOne", nextAttack: { value: 1, lasts: "combat" } }],
		critLose: [{ to: "target", note: "tauntPlusTwo", nextAttack: { value: 2, lasts: "combat" } }],
		critLoseReplaces: true
	},
	threaten: {
		time: "half", error: 0, page: 363,
		actor: { skill: "intimidate", attribute: "wis", tags: ["HEA", "LNG"] },
		opponent: { skill: "resolve", attribute: "wis", tags: ["HEA", "LNG"] },
		win: [{ to: "target", damage: { formula: "1d4 + 1", types: ["stress"] } }],
		critWin: [{ to: "target", status: "frightened", rounds: "2d4" }],
		// An opponent who wins gains +1 with their next attack on the threatener, +2 on a critical (p363), as Taunt's do.
		lose: [{ to: "target", note: "tauntPlusOne", nextAttack: { value: 1, lasts: "combat" } }],
		critLose: [{ to: "target", note: "tauntPlusTwo", nextAttack: { value: 2, lasts: "combat" } }],
		critLoseReplaces: true
	},
	tire: {
		time: "half", error: 1, page: 363, adjacent: true,
		actor: { skill: "resolve", attribute: "con", tags: ["ACP"] },
		opponent: { skill: "resolve", attribute: "con", tags: ["ACP"] },
		win: [{ to: "target", damage: { formula: "1d4 + 1", types: ["subdual"] } }],
		critWin: [{ to: "target", damage: { formula: "2d4 + 2", types: ["subdual"] } }],
		critReplaces: true,
		lose: [{ to: "actor", status: "flatFooted" }],
		critLose: [{ to: "actor", damage: { formula: "1d4 + 1", types: ["subdual"] } }]
	},
	trip: {
		time: "half", error: 1, page: 363, adjacent: true, sized: true,
		actor: { skill: "acrobatics", attribute: "dex", tags: ["ACP"] },
		opponent: { skill: "acrobatics", attribute: "dex", tags: ["ACP"] },
		win: [{ to: "target", status: "sprawled" }],
		critWin: [{ to: "actor", note: "tripFinalAttack", followUp: "finalAttack", penalty: -4 }],
		lose: [{ to: "actor", status: "flatFooted" }],
		critLose: [{ to: "target", note: "tripBack", followUp: "tripBack" }]
	}
});

/** The maneuvers, in the order the window offers them. */
export const MANEUVER_KEYS = Object.freeze(Object.keys(MANEUVERS));

/** The bonus per Size category the bigger character gains with a sized maneuver (p356, p363). */
export const SIZE_STEP = 4;

/**
 * What a maneuver's result does: the effects for the outcome, a critical's
 * added to them or in their place.
 * @param {string} key
 * @param {{actorWon: boolean, critical: boolean}} outcome
 * @returns {ManeuverEffect[]}
 */
export function maneuverEffects(key, { actorWon, critical }) {
	const maneuver = MANEUVERS[key];
	if (!maneuver) return [];
	if (actorWon) {
		if (!critical) return maneuver.win;
		return maneuver.critReplaces ? maneuver.critWin ?? maneuver.win : [...maneuver.win, ...(maneuver.critWin ?? [])];
	}
	if (!critical) return maneuver.lose;
	return maneuver.critLoseReplaces ? maneuver.critLose ?? maneuver.lose : [...maneuver.lose, ...(maneuver.critLose ?? [])];
}

/**
 * Conditions that drop a taunter, so the taunted character no longer has to attack them (p363; M142).
 */
export const TAUNTER_DROPS = Object.freeze(["unconscious", "dying", "dead", "destroyed"]);

/**
 * What a taunted character's action breaks, if anything (p363): they must attack the taunter with their next
 * available action, so an attack on anyone else, or another kind of action, is out unless they physically can't (the
 * GC's call).
 * @param {object} input
 * @param {boolean} input.attack The action is an attack.
 * @param {boolean} [input.atTaunter=false] It's aimed at the taunter.
 * @returns {"tauntedTarget"|"tauntedAction"|null}
 */
export function tauntProblem({ attack, atTaunter = false }) {
	if (!attack) return "tauntedAction";
	return atTaunter ? null : "tauntedTarget";
}

/**
 * The Size modifiers a sized maneuver gives each side: +4 per category to the
 * bigger (p356, p363).
 * @param {string} actorSize The actor's Size letter.
 * @param {string} targetSize
 * @returns {{actor: number, target: number}}
 */
export function sizeModifiers(actorSize, targetSize) {
	const difference = sizeSteps(targetSize, actorSize);
	return { actor: Math.max(0, difference) * SIZE_STEP, target: Math.max(0, -difference) * SIZE_STEP };
}

/**
 * Whether a character may be the target of a sized maneuver: no more than 1
 * Size category bigger (p356, p363).
 * @param {string} actorSize
 * @param {string} targetSize
 * @returns {boolean}
 */
export const sizeAllows = (actorSize, targetSize) => sizeSteps(actorSize, targetSize) <= 1;

/* -------------------------------------------- */
/*  Bull Rush's push (p356)                     */
/* -------------------------------------------- */

/** Points of difference between the results that push a Bull Rush's target 1 more square (p356). */
export const BULL_RUSH_STEP = 4;

/** Points of difference per extra square a critical Bull Rush pushes (p357). */
export const BULL_RUSH_CRITICAL_STEP = 2;

/**
 * How many squares a won Bull Rush pushes its target: 1, 1 more per 4 points the result beat theirs by, and 1 more per
 * Size category the actor is bigger (p356). With the actor's critical success or the opponent's critical failure, 2,
 * and 1 more per 2 points (p357).
 * @param {number} margin The actor's result less the target's.
 * @param {number} bigger Size categories the actor is bigger than the target (0 or less for none).
 * @param {boolean} [critical=false]
 * @returns {number}
 */
export function bullRushSquares(margin, bigger = 0, critical = false) {
	const beaten = Math.max(0, Math.trunc(Number(margin) || 0));
	const base = critical ? 2 + Math.floor(beaten / BULL_RUSH_CRITICAL_STEP) : 1 + Math.floor(beaten / BULL_RUSH_STEP);
	return base + Math.max(0, Math.trunc(Number(bigger) || 0));
}

/**
 * The skill a mounted character or a driver makes a Bull Rush with (p356): the one their mount's or vehicle's Maneuver
 * check takes (module/rules/vehicles.js maneuverCheck), with no Armor Check Penalty. The Size modifier still counts.
 * @param {{skill: string, check: string}|null} maneuver The Maneuver check, or null on foot.
 * @param {(skill: string, check: string) => {attributes?: string[]}|null} findCheck Table 2.9's row lookup.
 * @returns {{skill: string, attribute: string, tags: string[]}|null}
 */
export function bullRushSwap(maneuver, findCheck) {
	if (!maneuver) return null;
	const row = findCheck(maneuver.skill, maneuver.check);
	return { skill: maneuver.skill, attribute: row?.attributes?.[0] ?? "dex", tags: [] };
}

/**
 * Where a character in a Bull Rush's path is sprawled when they fail to stand their ground (p356): a random square
 * beside them by the Deviation Diagram, a taken square rolled again. The diagram's 1 points along the push.
 * @param {{x: number, y: number}} at The obstructing character's square.
 * @param {number[]} rolls d8s, in order; the first that lands on a free square counts.
 * @param {object} input
 * @param {(roll: number) => {dx: number, dy: number}} input.stepFor The step a d8 points to (areas.js deviationStep).
 * @param {Set<string>} input.blocked "x,y" of squares taken or walled off, the push's path included.
 * @returns {{x: number, y: number}|null} Null when every roll lands on a taken square.
 */
export function obstructionSquare(at, rolls, { stepFor, blocked }) {
	for (const roll of rolls ?? []) {
		const { dx, dy } = stepFor(roll);
		const square = { x: at.x + dx, y: at.y + dy };
		if (!blocked.has(`${square.x},${square.y}`)) return square;
	}
	return null;
}

/* -------------------------------------------- */
/*  Tricks made with a maneuver (p186–191)      */
/* -------------------------------------------- */

/**
 * @typedef {object} ManeuverTrick A trick rule whose `actions` name a maneuver (module/rules/feat-rules.js).
 * @property {string} key
 * @property {string} text
 * @property {string[]} actions
 * @property {number} [modifier] Added to the acting side's check (Torpedo's +2, p189).
 * @property {object} [win] What a win adds: `damage` {from: "unarmed", times, types}, `flashBang` (as much flash and
 *   bang damage again, Double Hurl), `save` {key, dc, condition, rounds} against the damage, `self` statuses the actor
 *   takes (Body Slam's sprawled), `stress` a formula of @bab and @targetBab (One Warning), and `defense` against the
 *   target for 1 full round (Fake Out).
 * @property {{lose?: string[], critLose?: string[]}} [spare] Effects a loss leaves out, by status, note or follow-up key
 *   (Sweep, p187).
 * @property {"combat"} [oncePerOpponent] Once per opponent a combat (One Warning, p189).
 * @property {boolean} [unhurt] A Threaten made with it may target an opponent the character hasn't hurt (One Warning,
 *   p189; module/rules/standing.js reachesUnhurt).
 */

/** What a maneuver trick's `win` may hold. */
export const TRICK_WIN_KEYS = Object.freeze(["damage", "flashBang", "save", "self", "stress", "defense"]);

/**
 * The tricks a character's rules offer with a maneuver.
 * @param {object[]} rules
 * @param {string} key A key of MANEUVERS.
 * @returns {ManeuverTrick[]}
 */
export const maneuverTricks = (rules, key) => (rules ?? []).filter((rule) => rule.kind === "trick" && (rule.actions ?? []).includes(key));

/**
 * A result's effects without those a trick spares the actor (Sweep: a lost Trip leaves the actor standing, and a
 * critical loss gives no Trip back, p187).
 * @param {ManeuverEffect[]} effects maneuverEffects().
 * @param {ManeuverTrick|null} trick
 * @param {{actorWon: boolean, critical: boolean}} outcome
 * @returns {ManeuverEffect[]}
 */
export function sparedEffects(effects, trick, { actorWon, critical }) {
	const spared = actorWon ? [] : (critical ? trick?.spare?.critLose : trick?.spare?.lose) ?? [];
	if (!spared.length) return effects;
	return effects.filter((effect) => ![effect.status, effect.note, effect.followUp].some((key) => key && spared.includes(key)));
}

/* -------------------------------------------- */
/*  Next-attack bonuses (p359, p363)            */
/* -------------------------------------------- */

/**
 * @typedef {object} NextAttack A bonus a combatant holds with their next attack on one opponent.
 * @property {string} source   What gave it (the contest card), so it isn't given twice.
 * @property {string} opponent The opponent's actor uuid.
 * @property {number} value
 * @property {number|null} until The last round it lasts, or null for the rest of the combat.
 * @property {string} [label]
 */

/**
 * The last round a bonus that lasts so long is good for, from the round it's gained in: the following round's end, or
 * the combat's (null).
 * @param {"nextRound"|"combat"} lasts
 * @param {number} round
 * @returns {number|null}
 */
export const nextAttackUntil = (lasts, round) => (lasts === "nextRound" ? Math.trunc(Number(round) || 0) + 1 : null);

/** @param {NextAttack} entry @param {number} round */
const inForce = (entry, round) => entry.until === null || entry.until === undefined || entry.until >= round;

/**
 * The bonuses still in force against an opponent.
 * @param {NextAttack[]} entries
 * @param {string} opponent
 * @param {number} round The combat's round now.
 * @returns {NextAttack[]}
 */
export const nextAttacksAgainst = (entries, opponent, round) => (entries ?? [])
	.filter((entry) => entry.opponent === opponent && inForce(entry, round));

/**
 * The bonuses left once an attack on the opponent has used theirs, without those run out.
 * @param {NextAttack[]} entries
 * @param {string} opponent
 * @param {number} round
 * @returns {NextAttack[]}
 */
export const nextAttacksAfter = (entries, opponent, round) => (entries ?? [])
	.filter((entry) => entry.opponent !== opponent && inForce(entry, round));

/**
 * The entries with one source's put in, in place of any it gave before.
 * @param {NextAttack[]} entries
 * @param {NextAttack} entry
 * @returns {NextAttack[]}
 */
export const withNextAttack = (entries, entry) => [...(entries ?? []).filter((item) => item.source !== entry.source), entry];

/**
 * A Bull Rush's full action takes in the move to the opponent, up to the character's Speed (p356; M150): a Standard
 * Move made before it this round is given back, and one after it, up to Speed, costs nothing more. The round's other
 * movement is charged as usual.
 * @param {{spent: number, movedHalves: number}} record The combatant's data, after the Bull Rush's full action.
 * @returns {{spent: number, movedHalves: number}}
 */
export function bullRushCharge({ spent, movedHalves = 0 }) {
	const taken = Math.min(movedHalves, 1);
	return { spent: Math.max(0, spent - taken), movedHalves: Math.max(1, movedHalves) };
}
