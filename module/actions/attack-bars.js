import { warn } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Bars on one character attacking another for a while in a running fight, each kept in a combat flag of its own:
 * Clobber's for the rest of the round (p178; module/actions/holds.js) and Terminally Harmless's for its rounds (p76;
 * module/actions/identities.js). The attack dialog asks here once, before it opens (module/actions/attack/roll.js).
 */

/**
 * @typedef {object} AttackBar
 * @property {string} flag The combat flag that holds the bar's entries.
 * @property {(entries: object[], at: {attacker: string, target: string, round: number}) => boolean} bars Whether the
 *   entries bar this attacker's attacks on this target in this round (module/rules: clobberBars, harmlessBars).
 * @property {string} warning The localization key that says so, given the target's `name`.
 */

/** @type {Map<string, AttackBar>} */
const BARS = new Map();

/**
 * Add a kind of attack bar.
 * @param {string} key
 * @param {AttackBar} bar
 */
export function registerAttackBar(key, bar) {
	BARS.set(key, bar);
}

/**
 * The bar that keeps an attacker from attacking a target now, if any: in a fight that has started, at its round.
 * @param {Actor|null|undefined} attacker
 * @param {Actor|null|undefined} target
 * @param {string} [only] One kind of bar to ask about.
 * @returns {AttackBar|null}
 */
export function attackBarOn(attacker, target, only) {
	if (!attacker || !target || attacker === target) return null;
	const kinds = only ? [BARS.get(only)].filter(Boolean) : [...BARS.values()];
	for (const combat of game.combats) {
		if (!combat.started) continue;
		const at = { attacker: attacker.uuid, target: target.uuid, round: combat.round };
		const bar = kinds.find((kind) => kind.bars(combat.getFlag(SYSTEM_ID, kind.flag) ?? [], at));
		if (bar) return bar;
	}
	return null;
}

/**
 * Warn when a bar keeps this attack from being made; true when it should stop. The GC may go on.
 * @param {Actor} attacker
 * @param {{actor: Actor, token: Token}|null} target
 * @returns {boolean}
 */
export function attackBarred(attacker, target) {
	const bar = attackBarOn(attacker, target?.actor);
	if (!bar) return false;
	warn(bar.warning, { name: target.token.name });
	return !game.user.isGM;
}
