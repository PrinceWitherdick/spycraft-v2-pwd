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
 * @property {string} [note]         A key under spycraft.maneuvers.notes, for what the GC and players carry out.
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
		win: [{ to: "target", status: "sprawled" }, { to: "target", note: "bullRushPush" }],
		lose: [{ to: "actor", status: "sprawled" }, { to: "actor", note: "bullRushBack" }]
	},
	feint: {
		time: "half", error: 1, page: 359, adjacent: true, oncePerRound: true,
		actor: { skill: "sleightOfHand", attribute: "dex", tags: ["VIS", "HDO"] },
		opponent: { skill: "notice", attribute: "wis", tags: ["VIS"] },
		win: [{ to: "target", status: "flatFooted" }],
		critWin: [{ to: "actor", note: "nextAttackBonus" }],
		lose: [{ to: "actor", status: "flatFooted" }],
		critLose: [{ to: "target", note: "nextAttackAgainst" }]
	},
	taunt: {
		time: "half", error: 0, page: 363,
		actor: { skill: "manipulate", attribute: "cha", tags: ["HEA", "LNG"] },
		opponent: { skill: "senseMotive", attribute: "wis", tags: ["HEA", "LNG"] },
		win: [{ to: "target", note: "mustAttack" }],
		critWin: [{ to: "target", status: "enraged", rounds: "2d4" }],
		lose: [{ to: "target", note: "tauntPlusOne" }],
		critLose: [{ to: "target", note: "tauntPlusTwo" }],
		critLoseReplaces: true
	},
	threaten: {
		time: "half", error: 0, page: 363,
		actor: { skill: "intimidate", attribute: "wis", tags: ["HEA", "LNG"] },
		opponent: { skill: "resolve", attribute: "wis", tags: ["HEA", "LNG"] },
		win: [{ to: "target", damage: { formula: "1d4 + 1", types: ["stress"] } }],
		critWin: [{ to: "target", status: "frightened", rounds: "2d4" }],
		// An opponent who wins gains +1 with their next attack on the threatener, +2 on a critical (p363), as Taunt's do.
		lose: [{ to: "target", note: "tauntPlusOne" }],
		critLose: [{ to: "target", note: "tauntPlusTwo" }],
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
		critWin: [{ to: "actor", note: "tripFinalAttack" }],
		lose: [{ to: "actor", status: "flatFooted" }],
		critLose: [{ to: "target", note: "tripBack" }]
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
