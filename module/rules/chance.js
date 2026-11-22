/**
 * M110: the Chance feats' reactions on an attack card (p192). Pure parts; module/actions/chance.js is the Foundry side.
 *
 * - Lucky Break (`forceMiss`): once a scene, an attack on the character that hits by 1 or less misses instead.
 * - Peculiar Dodge (`dodgeRoll`): after a hit, before any threat is activated, the character spends 1 action die and
 *   rolls it without exploding; an odd result makes the hit a miss.
 * - Misfortune (`discard`): an attack's threat on a player or special character, left unactivated, lets the attacker
 *   spend 1 die so the target discards 1 (the GC discards for an NPC).
 *
 * The card changes themselves (`forceMiss`, `forgoCritical`) are registered here; module/rules/check-card.js's
 * cardOutcome reads what they set (`attack.forcedMiss`, `attack.criticalForgone`).
 */
import { registerCardChange } from "./card-changes.js";

/**
 * Whether a Peculiar Dodge's die misses the hit (p192): an odd result.
 * @param {number} result The die's face.
 * @returns {boolean}
 */
export const dodgeMisses = (result) => Math.abs(Math.trunc(Number(result) || 0)) % 2 === 1;

/**
 * Whose pool loses Misfortune's die (p192): a player character's own, the GC's for a special NPC (or a special
 * character built as an agent no player owns), and none for a standard NPC, whom Misfortune can't target.
 * @param {object} target
 * @param {boolean} target.player A player's agent.
 * @param {boolean} target.special A special character, as the damage rules count them (p454).
 * @returns {"agent"|"gc"|null}
 */
export function misfortuneDiscard({ player, special }) {
	if (player) return "agent";
	return special ? "gc" : null;
}

/**
 * Whether a Chance feat may still turn an attack card's hit into a miss (Lucky Break, Peculiar Dodge, p192; M110): it
 * hit, its damage isn't rolled, and it's not a miss already. Peculiar Dodge also comes before any threat is activated.
 * @param {object|null} state
 * @param {{success: boolean|null}} outcome
 * @param {object} [options]
 * @param {boolean} [options.beforeThreat=false]
 * @returns {boolean}
 */
export function forceMissDue(state, outcome, { beforeThreat = false } = {}) {
	const attack = state?.attack;
	if (!attack || attack.forcedMiss || attack.damageMessage || outcome?.success !== true) return false;
	return !beforeThreat || (!state.threatActivated && !(state.threatDice > 0));
}

/**
 * Whether Lucky Break may still make a skill check aimed at the holder fail (p192; M138): a skill card (not an attack)
 * with a target and a DC, that succeeded by `by` or less, and isn't forced to fail already.
 * @param {object|null} state
 * @param {{success: boolean|null, result?: number}} outcome
 * @param {number} [by=1]
 * @returns {boolean}
 */
export function forceFailDue(state, outcome, by = 1) {
	if (!state || state.attack || state.forcedFail || !state.target?.uuid || state.dc == null) return false;
	return outcome?.success === true && Number(outcome.result) - Number(state.dc) <= by;
}

/**
 * Whether an attack card's threat may still be given up for Misfortune (p192; M110): a threat on a hit, not yet a
 * critical, nor given up already.
 * @param {object|null} state
 * @param {{success: boolean|null, threat?: boolean, critical?: boolean}} outcome
 * @returns {boolean}
 */
export const forgoCriticalDue = (state, outcome) => Boolean(state?.attack && !state.attack.criticalForgone && outcome?.threat && outcome.success === true && !outcome.critical);

// Lucky Break or Peculiar Dodge: the hit misses instead, once (p192; M110). Recorded with the reaction through
// module/actions/chance.js's own query, so no button offers it.
registerCardChange({
	type: "forceMiss",
	apply: (state, change, outcome) => (forceMissDue(state, outcome, { beforeThreat: Boolean(change.beforeThreat) })
		? { ...state, attack: { ...state.attack, forcedMiss: String(change.by ?? "") || true } }
		: null)
});

// Lucky Break on a skill check aimed at the holder: it fails instead, once (p192; M138).
registerCardChange({
	type: "forceFail",
	apply: (state, change, outcome) => (forceFailDue(state, outcome, Number(change.within) || 1) ? { ...state, forcedFail: String(change.by ?? "") || true } : null)
});

// Misfortune: the attacker leaves the threat unactivated, for good (p192; M110).
registerCardChange({
	type: "forgoCritical",
	apply: (state, change, outcome) => (forgoCriticalDue(state, outcome) ? { ...state, attack: { ...state.attack, criticalForgone: true } } : null)
});
