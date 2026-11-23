import { SYSTEM_ID } from "../system-id.js";

/**
 * The scene's wind where a character stands (Table 7.3, p404; M144), kept apart from module/actions/map-reading.js so
 * the data models can read it without that module's imports: a Speed loss in derivation, an attack's penalty, a fire's
 * save. The weather is the scene's `weather.wind` flag, which Nature's Fury's "Set the weather" writes and the scene's
 * config shows.
 */

/**
 * A scene's wind level, or "" for none.
 * @param {Scene|null|undefined} scene
 * @returns {string}
 */
export const windOf = (scene) => scene?.getFlag?.(SYSTEM_ID, "weather.wind") ?? "";

/**
 * The scene a character stands on: an unlinked token's own, else the scene on the canvas when it holds the actor's
 * linked token. Null off the map.
 * @param {Actor|null|undefined} actor
 * @returns {Scene|null}
 */
export function sceneOfActor(actor) {
	if (!actor) return null;
	if (actor.isToken) return actor.token?.parent ?? null;
	const scene = globalThis.canvas?.scene;
	return scene?.tokens?.some?.((token) => token.actorLink && token.actorId === actor.id) ? scene : null;
}

/**
 * The wind where a character stands, or "".
 * @param {Actor|null|undefined} actor
 * @returns {string}
 */
export const actorWind = (actor) => windOf(sceneOfActor(actor));
