/**
 * The state a check's chat card keeps, and the changes it allows (p63–64,
 * p98). Pure functions with no Foundry dependency: the card stores this state
 * in a message flag, and every client works out the same buttons from it.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { resolveCheck } from "./checks.js";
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
 */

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
 * A card's outcome and what may happen next.
 * @param {CardState} state
 */
export function cardOutcome(state) {
	const boost = state.boosts.reduce((sum, value) => sum + value, 0);
	const { bonus } = cardModifiers(state);
	const outcome = resolveCheck({ ...state, bonus, boost });
	const critical = state.threatDice > 0;
	const criticalFailure = state.errorDice > 0;
	return {
		...outcome,
		bonus,
		// The result before any helpers joined in, which sets their DC (p93).
		baseResult: state.cooperative ? resolveCheck({ ...state, boost }).result : outcome.result,
		ruined: Boolean(state.cooperative?.ruined),
		boost,
		critical,
		criticalFailure,
		// Boosting stops once an error has been activated (p64).
		canBoost: state.boostable && !criticalFailure,
		// The roller turns a threat into a critical with 1 die or more (p64, p98), and may add more after.
		canActivateThreat: outcome.threat && !criticalFailure,
		// The opponent decides on an error before the roller boosts (p64), and may add more after.
		canActivateError: criticalFailure || (outcome.error && !critical && !state.boosts.length)
	};
}

/** Changes a player may ask the GM to record on a card they don't own; setting the DC is the GM's own business. */
export const PLAYER_CHANGES = Object.freeze(["boost", "threat", "error"]);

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
 * @returns {("boost"|"threat"|"error"|"dc")[]}
 */
export function allowedActions(outcome, { isGM, ownsRoller, hasOpponent, seesCard }) {
	const actions = [];
	if (outcome.canBoost && ownsRoller) actions.push("boost");
	if (!seesCard) return actions;
	if (outcome.canActivateThreat && ownsRoller) actions.push("threat");
	if (outcome.canActivateError && (isGM || (hasOpponent && !ownsRoller))) actions.push("error");
	if (isGM) actions.push("dc");
	return actions;
}

/**
 * @typedef {{type: "boost", total: number}
 *   | {type: "threat", dice: number}
 *   | {type: "error", dice: number, by?: string}
 *   | {type: "dc", dc: number|null}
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
			if (!outcome.canActivateThreat || !(change.dice > 0)) return null;
			// The first activation costs the full price; more dice can follow for a bigger effect.
			if (!state.threatDice && change.dice < state.threatCost) return null;
			return { ...state, threatDice: state.threatDice + change.dice };
		}
		case "error":
			if (!outcome.canActivateError || !(change.dice > 0)) return null;
			if (state.errorDice) return { ...state, errorDice: state.errorDice + change.dice };
			return { ...state, errorDice: change.dice, errorBy: change.by ?? "" };
		case "dc":
			if (change.dc !== null && !Number.isInteger(change.dc)) return null;
			return { ...state, dc: change.dc };
		case "cooperative": {
			const help = change.cooperative;
			if (!help || !Number.isInteger(help.synergy) || !Number.isInteger(help.unnamed)) return null;
			return { ...state, cooperative: { synergy: help.synergy, unnamed: help.unnamed, ruined: Boolean(help.ruined) } };
		}
		default:
			return null;
	}
}
