/**
 * The state a check's chat card keeps, and the changes it allows (p63–64,
 * p98). Pure functions with no Foundry dependency: the card stores this state
 * in a message flag, and every client works out the same buttons from it.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { resolveCheck } from "./checks.js";
import { FLUID_EVENTS } from "./initiative.js";
import { stackModifiers } from "./modifiers.js";

/**
 * @typedef {object} CardState
 * @property {number} natural
 * @property {number} bonus
 * @property {number|null} cap
 * @property {number} threat         Lowest natural roll that threatens.
 * @property {number} error          Highest natural roll that errs.
 * @property {number|null} dc
 * @property {0|10|20} take
 * @property {string} mode           "active", "secret" or "passive".
 * @property {boolean} boostable
 * @property {number} threatCost     Dice to activate the threat.
 * @property {number[]} boosts       Each boost's total, in order.
 * @property {number} threatDice     Dice spent activating the threat; 0 if not.
 * @property {number} errorDice      Dice spent activating the error; 0 if not.
 * @property {string} [errorBy]      Who activated the error.
 * @property {object[]} [modifiers]  The stacked modifiers behind `bonus`.
 * @property {number} [perDie=1]     Dice rolled per die spent on a boost: 2 when an ability doubles them.
 * @property {{synergy: number, unnamed: number, ruined: boolean}} [cooperative] What helpers add (p93).
 * @property {{message: string, role: string}} [group] The group check this roll belongs to.
 * @property {boolean} [noCriticals]  Saves and Initiative checks, which can't threaten or err (p325, p349).
 * @property {boolean} [noCritical]   The roller's threats can't be activated: a standard NPC without the treacherous quality (p331).
 * @property {number} [errorCost=1]   Dice the opponent must spend to activate an error (p303–304).
 * @property {number|null} [errorLimit] Most dice that may go into the error in all: 2 under comedy of errors (p408).
 * @property {boolean} [threatActivated] A threat activated for no dice (a laser, p340).
 * @property {boolean} [errorActivated]  An error activated for no dice (an unreliable weapon, p304).
 * @property {object} [attack]        An attack's weapon, target and damage (module/actions/attack.js).
 * @property {object} [save]          A saving throw's save, reason and what failing it does (module/actions/damage.js).
 * @property {object} [initiative]    An Initiative check's combat and combatant.
 */

/**
 * The parts of a card with no threat, error or critical result that action
 * dice may still boost: saves and Initiative checks (p325, p349).
 */
export const PLAIN_CHECK = Object.freeze({
	cap: null,
	threat: 21,
	error: 0,
	take: 0,
	mode: "active",
	boostable: true,
	noCriticals: true,
	threatCost: 1
});

/**
 * The modifiers with a cooperative check's helpers added: their synergy
 * doesn't stack with the leader's own, and each critical adds an unnamed +1
 * (p93).
 * @param {CardState} state
 * @returns {{bonus: number, modifiers: import("./modifiers.js").StackedModifier[]}}
 */
export function cardModifiers(state) {
	const help = state.cooperative;
	if (!help) return { bonus: state.bonus, modifiers: state.modifiers };
	const { total, modifiers } = stackModifiers([
		...state.modifiers,
		{ label: "helpers", type: "synergy", value: help.synergy },
		{ label: "helperCriticals", value: help.unnamed }
	]);
	return { bonus: total, modifiers };
}

/**
 * How many more dice may go into a card's error (comedy of errors, p408).
 * @param {CardState} state
 * @returns {number} Infinity with no limit.
 */
export const errorDiceLeft = (state) => (state.errorLimit == null ? Infinity : Math.max(0, state.errorLimit - state.errorDice));

/**
 * A card's outcome and what may happen next.
 * @param {CardState} state
 */
export function cardOutcome(state) {
	const boost = state.boosts.reduce((sum, value) => sum + value, 0);
	const { bonus } = cardModifiers(state);
	const resolved = resolveCheck({ ...state, bonus, boost });
	// Saves and Initiative checks never threaten or err (p325, p349).
	const outcome = state.noCriticals ? { ...resolved, threat: false, error: false, triumph: false } : resolved;
	// A Triumph with an attack counts as a 1-die critical hit, and more dice may follow (p333).
	const freeDice = state.attack && outcome.triumph ? 1 : 0;
	const critical = state.threatDice > 0 || Boolean(state.threatActivated) || freeDice > 0;
	const criticalFailure = state.errorDice > 0 || Boolean(state.errorActivated);
	return {
		...outcome,
		bonus,
		// The result before any helpers joined in, which sets their DC (p93).
		baseResult: state.cooperative ? resolveCheck({ ...state, boost }).result : outcome.result,
		ruined: Boolean(state.cooperative?.ruined),
		boost,
		critical,
		criticalDice: state.threatDice + freeDice,
		criticalFailure,
		// Boosting stops once an error has been activated (p64).
		canBoost: state.boostable && !criticalFailure,
		// The roller turns a threat into a critical with 1 die or more (p64, p98), and may add more after. A
		// standard NPC's threats stay threats unless it's treacherous (p331).
		canActivateThreat: (outcome.threat || freeDice > 0) && !criticalFailure && !state.noCritical,
		// The opponent decides on an error before the roller boosts (p64), and may add more after, up to any limit.
		canActivateError: criticalFailure ? errorDiceLeft(state) > 0 : outcome.error && !critical && !state.boosts.length && errorDiceLeft(state) >= (state.errorCost ?? 1)
	};
}

/**
 * The fluid Initiative a card has earned its roller (Table 5.2, p326): an
 * attack's own costs (Kick, a Called Shot, an untrained weapon…), +10 for a
 * Triumph and −2 per die the opponent spent on a critical miss; a failed
 * save's −2, or −5 against stress or explosive damage. Each is worked out
 * again whenever the card changes, since a boost can turn a failure around.
 * @param {CardState} state
 * @returns {{event: string, value: number}[]}
 */
export function cardFluid(state) {
	if (!state) return [];
	const outcome = cardOutcome(state);
	if (state.save) {
		if (outcome.success !== false) return [];
		const against = state.save.against;
		const event = against === "stress" ? "failedStressSave" : against === "explosive" ? "failedExplosiveSave" : "failedSave";
		return [{ event, value: FLUID_EVENTS[event].value }];
	}
	if (!state.attack) return [];
	const entries = [...(state.attack.fluid ?? [])];
	if (outcome.triumph) entries.push({ event: "triumph", value: FLUID_EVENTS.triumph.value });
	if (state.errorDice > 0) entries.push({ event: "criticalMiss", value: FLUID_EVENTS.criticalMiss.value * state.errorDice });
	return entries;
}

/**
 * Changes a player may ask the GM to record on a card they don't own, such as one the GM rolled for
 * their agent; setting the DC and applying a failed save are the GM's own business.
 */
export const PLAYER_CHANGES = Object.freeze(["boost", "threat", "error", "damage"]);

/**
 * The buttons a user may press on a card (p63–64): the roller boosts and
 * activates threats; the GC, or another player spending their own agent's
 * dice, activates errors; the GC sets the DC.
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @param {object} user
 * @param {boolean} user.isGM
 * @param {boolean} user.ownsRoller   Whether the user owns the rolling agent.
 * @param {boolean} user.hasOpponent  Whether the user has an agent of their own, other than the roller, to spend dice from.
 * @param {boolean} user.seesCard     False for a blind roll's "???", which still lets the roller boost (p91).
 * @param {CardState} [state]           For attacks and saves: rolling damage after a hit, and applying a
 *   failed save's result, which is the GM's to do.
 * @returns {("boost"|"threat"|"error"|"dc"|"damage"|"resolve")[]}
 */
export function allowedActions(outcome, { isGM, ownsRoller, hasOpponent, seesCard }, state = null) {
	const actions = [];
	if (outcome.canBoost && ownsRoller) actions.push("boost");
	if (!seesCard) return actions;
	if (outcome.canActivateThreat && ownsRoller) actions.push("threat");
	if (outcome.canActivateError && (isGM || (hasOpponent && !ownsRoller))) actions.push("error");
	if (state?.attack && outcome.success === true && !state.attack.damageMessage && ownsRoller) actions.push("damage");
	if (state?.save?.consequence && outcome.success === false && !state.save.applied && isGM) actions.push("resolve");
	if (isGM && !state?.initiative) actions.push("dc");
	return actions;
}

/**
 * @typedef {{type: "boost", total: number}
 *   | {type: "threat", dice: number}
 *   | {type: "error", dice: number, by?: string}
 *   | {type: "dc", dc: number|null}
 *   | {type: "damage", message: string}
 *   | {type: "resolve"}
 *   | {type: "cooperative", cooperative: {synergy: number, unnamed: number, ruined: boolean}}} CardChange
 */

/**
 * Apply a change to a card, if the card still allows it.
 * @param {CardState} state
 * @param {CardChange} change
 * @returns {CardState|null} Null if the change isn't allowed.
 */
export function changeCard(state, change) {
	if (!state) return null;
	const outcome = cardOutcome(state);
	switch (change.type) {
		case "boost":
			if (!outcome.canBoost || !Number.isFinite(change.total)) return null;
			return { ...state, boosts: [...state.boosts, change.total] };
		case "threat": {
			if (!outcome.canActivateThreat || !Number.isInteger(change.dice)) return null;
			// The first activation costs the full price, which may be nothing; more dice can follow for a bigger effect.
			if (outcome.critical ? change.dice <= 0 : change.dice < state.threatCost || change.dice < 0) return null;
			return { ...state, threatDice: state.threatDice + change.dice, threatActivated: true };
		}
		case "error": {
			if (!outcome.canActivateError || !Number.isInteger(change.dice) || change.dice > errorDiceLeft(state)) return null;
			if (outcome.criticalFailure) return change.dice > 0 ? { ...state, errorDice: state.errorDice + change.dice } : null;
			if (change.dice < (state.errorCost ?? 1) || change.dice < 0) return null;
			return { ...state, errorDice: change.dice, errorActivated: true, errorBy: change.by ?? "" };
		}
		case "dc":
			if (change.dc !== null && !Number.isInteger(change.dc)) return null;
			return { ...state, dc: change.dc };
		case "damage":
			if (!state.attack || outcome.success !== true || state.attack.damageMessage || !change.message) return null;
			return { ...state, attack: { ...state.attack, damageMessage: change.message } };
		case "resolve":
			if (!state.save?.consequence || outcome.success !== false || state.save.applied) return null;
			return { ...state, save: { ...state.save, applied: true } };
		case "cooperative": {
			const help = change.cooperative;
			if (!help || !Number.isInteger(help.synergy) || !Number.isInteger(help.unnamed)) return null;
			return { ...state, cooperative: { synergy: help.synergy, unnamed: help.unnamed, ruined: Boolean(help.ruined) } };
		}
		default:
			return null;
	}
}
