import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { removeStatuses } from "./conditions.js";

/**
 * The end of a scene (p333–335): standard NPCs lose all their damage, and
 * critical injuries that heal with the scene (bleeding) are gone. GM only.
 */

/**
 * Every actor in play: the world's, and those of unlinked tokens, whose data
 * sits apart from the world actor's.
 * @param {object} [options]
 * @param {boolean} [options.allScenes=false] Unlinked tokens on every scene, not only the one on the canvas.
 * @returns {Actor[]}
 */
export function actorsInPlay({ allScenes = false } = {}) {
	const scenes = allScenes ? game.scenes.contents : [canvas.scene].filter(Boolean);
	const actors = new Set(game.actors.contents);
	for (const token of scenes.flatMap((scene) => scene.tokens.contents)) if (token.actor && !token.actorLink) actors.add(token.actor);
	return [...actors];
}

/**
 * Work actors out again after something they read from elsewhere changed.
 * @param {Iterable<Actor>} actors
 */
export function rederiveActors(actors) {
	for (const actor of actors) {
		actor.reset();
		// Re-render only sheets already open; reading `actor.sheet` would build one for every actor.
		actor.render();
	}
}

/** End the scene. */
export async function endScene() {
	if (!game.user.isGM) return;
	let npcs = 0;
	let injuries = 0;
	const worldUpdates = [];
	const tokenUpdates = [];
	const bleeding = [];
	for (const actor of actorsInPlay()) {
		const system = actor.system;
		const update = {};
		if (actor.type === "npc" && !system.special && (system.sceneDamage || system.toughUsed)) {
			Object.assign(update, { "system.sceneDamage": 0, "system.toughUsed": 0 });
			npcs++;
		}
		const healed = (system.injuries ?? []).filter((injury) => injury.missions <= 0);
		if (healed.length) {
			update["system.injuries"] = system.injuries.filter((injury) => injury.missions > 0);
			if (healed.some((injury) => injury.key === "bleeding")) bleeding.push(actor);
			injuries += healed.length;
		}
		if (foundry.utils.isEmpty(update)) continue;
		if (actor.isToken) tokenUpdates.push(actor.update(update));
		else worldUpdates.push({ _id: actor.id, ...update });
	}
	if (worldUpdates.length) tokenUpdates.push(Actor.implementation.updateDocuments(worldUpdates));
	await Promise.all(tokenUpdates);
	await Promise.all(bleeding.map((actor) => removeStatuses(actor, ["bleeding"])));
	await postNote(null, t("spycraft.combat.sceneEnded", { npcs, injuries }), { mode: "gm" });
}
