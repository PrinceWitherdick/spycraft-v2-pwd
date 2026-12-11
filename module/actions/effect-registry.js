/**
 * Foundry v14 tracks timed Active Effects in `ActiveEffect.registry`, and expires them as the clock moves or a combat
 * turns. Deleting a token unregisters its actor's effects (Token#_onDelete), but deleting a whole scene doesn't: the
 * effects on its unlinked tokens stay registered. The next clock move or combat turn past their end then asks the
 * server to delete them from a scene that's gone, and the server logs "The Scene … does not exist in scenes".
 * So forget a deleted scene's token effects ourselves. Foundry 13 has no registry: there, module/actions/effect-expiry.js
 * expires effects, and this does nothing (M211).
 */

import { effectRegistry } from "../foundry-compat.js";

/**
 * Drop from the registry every effect whose token's scene no longer exists.
 * @returns {number} How many were dropped.
 */
export function forgetDeletedSceneEffects() {
	const registry = effectRegistry();
	if (!registry) return 0;
	let dropped = 0;
	for (const effect of [...registry]) {
		const scene = effect.actor?.token?.parent;
		if (scene && !game.scenes.has(scene.id) && registry.delete(effect)) dropped++;
	}
	return dropped;
}

/** Called during init. */
export function registerEffectRegistry() {
	Hooks.on("deleteScene", () => forgetDeletedSceneEffects());
}
