/**
 * M110: the Chance feats' reactions on an attack card (p192). Pure parts; module/actions/chance.js is the Foundry side.
 *
 * - Lucky Break (`forceMiss`): once a scene, an attack on the character that hits by 1 or less misses instead.
 * - Peculiar Dodge (`dodgeRoll`): after a hit, before any threat is activated, the character spends 1 action die and
 *   rolls it without exploding; an odd result makes the hit a miss.
 * - Misfortune (`discard`): an attack's threat on a player or special character, left unactivated, lets the attacker
 *   spend 1 die so the target discards 1 (the GC discards for an NPC).
 *
 * The card changes themselves (`forceMiss`, `forgoCritical`) are in module/rules/check-card.js.
 */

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
