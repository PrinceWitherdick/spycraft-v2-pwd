/**
 * The check card's registered changes: those a single feature makes to a card, kept beside that feature's rules
 * instead of in module/rules/check-card.js. Pure, with no Foundry dependency, and with no imports, so any rules
 * module can register a change as it loads without importing check-card.js (most rules modules are imported by it).
 *
 * A feature's rules module calls `registerCardChange` at load, and check-card.js imports that module, so the change is
 * registered wherever `changeCard` runs, in Foundry and in the tests alike. `changeCard` applies the card's own changes
 * itself and looks any other type up here; `allowedActions` asks each registered change's `allowed` whether to offer it.
 * A `player` change is one a player may ask the GM to record (`isPlayerChange` in check-card.js).
 */

/**
 * @typedef {object} CardChangeEntry
 * @property {string} type  The change's `type`, and the action `allowedActions` offers for it.
 * @property {(state: object, change: object, outcome: object) => object|null} apply  The card with the change made, or
 *   null if the card refuses it. Given the card's outcome (`cardOutcome`) as it stands before the change.
 * @property {(state: object, outcome: object, user: object) => boolean} [allowed]  Whether `allowedActions` offers the
 *   action to this user, given as `allowedActions` is (`isGM`, `ownsRoller`, `hasOpponent`, `seesCard`). Asked only for
 *   a card with a state, which the user sees. A change without one is never offered (a reaction that records itself,
 *   say), though `changeCard` still applies it.
 * @property {boolean} [player=false]  A player may ask the GM to record it on a card they don't own, if `allowed` lets
 *   them.
 * @property {number} [order=0]  Where its action falls among the registered ones, lowest first; they follow the card's
 *   own re-roll in `allowedActions`, so this orders their buttons. Ties keep the order they were registered in.
 */

/** @type {Map<string, CardChangeEntry>} */
const CHANGES = new Map();

/** The registered changes in `order`. @type {CardChangeEntry[]} */
let ordered = [];

/**
 * Register a feature's card change. Registering a type again replaces it.
 * @param {CardChangeEntry} entry
 */
export function registerCardChange(entry) {
	if (!entry?.type || typeof entry.apply !== "function") throw new Error("A card change needs a type and an apply function.");
	CHANGES.set(entry.type, Object.freeze({ ...entry }));
	ordered = [...CHANGES.values()].map((each, index) => ({ each, index }))
		.sort((a, b) => (a.each.order ?? 0) - (b.each.order ?? 0) || a.index - b.index).map(({ each }) => each);
}

/**
 * A registered change by type.
 * @param {string} type
 * @returns {CardChangeEntry|null}
 */
export const cardChange = (type) => CHANGES.get(type) ?? null;

/**
 * Every registered change, in `order`.
 * @returns {CardChangeEntry[]}
 */
export const cardChanges = () => ordered;

/**
 * Whether a number is a d20's face, for a change that rolls the check again.
 * @param {unknown} natural
 * @returns {boolean}
 */
export const d20Face = (natural) => Number.isInteger(natural) && natural >= 1 && natural <= 20;

/**
 * A card with a new d20 in place of its roll (M68): what was spent on the old one is gone, boosts and activations
 * with it, and who activated its error. A re-roll and Convincing's forced one both start from this.
 * @param {object} state
 * @param {number} natural
 * @returns {object}
 */
export function rolledAgain(state, natural) {
	const { errorBy: _errorBy, errorFrom: _errorFrom, rolledTwice: _rolledTwice, ...rest } = state;
	return {
		...rest, natural, boosts: [], threatDice: 0, errorDice: 0, threatActivated: false, errorActivated: false, criticalDeclined: false
	};
}
