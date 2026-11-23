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
 * The wind where a character stands, or "": an unlinked token's own scene's, else the canvas scene's when it holds the
 * actor's linked token. Derivation calls this for every actor, so the scene's wind is read before its tokens are
 * searched: a calm scene costs no scan.
 * @param {Actor|null|undefined} actor
 * @returns {string}
 */
export function actorWind(actor) {
	if (!actor) return "";
	if (actor.isToken) return windOf(actor.token?.parent);
	const scene = globalThis.canvas?.scene;
	const wind = windOf(scene);
	if (!wind) return "";
	return scene.tokens?.some?.((token) => token.actorLink && token.actorId === actor.id) ? wind : "";
}
