import { DRAMATIC_EXPLODE, explodesDramatic } from "./rules/action-dice.js";

/** Explosions per die before giving up, as Foundry's own `x` does. */
const MAX_EXPLOSIONS = 1000;

/**
 * Explode on the lowest and the highest face, and keep exploding (p426).
 * Called as a Die modifier, so `this` is the Die.
 * @this {foundry.dice.terms.Die}
 */
async function explodeDramatic() {
	let checked = 0;
	while (checked < this.results.length) {
		const result = this.results[checked];
		checked++;
		if (!result.active) continue;
		if (explodesDramatic(result.result, this.faces)) {
			result.exploded = true;
			await this.roll({ explode: true });
		}
		if (checked > MAX_EXPLOSIONS) throw new Error("Too many dramatic explosions on one die");
	}
}

/** Called during init: the `xe` dice modifier for GC dice in dramatic scenes. */
export function registerDice() {
	foundry.dice.terms.Die.MODIFIERS[DRAMATIC_EXPLODE] = explodeDramatic;
}
