import { SYSTEM_ID } from "../system-id.js";

/**
 * The scene's wind where a character stands (Table 7.3, p404; M144), kept apart from module/actions/map-reading.js so
 * the data models can read it without that module's imports: a Speed loss in derivation, an attack's penalty, a fire's
 * save. The weather is the scene's `weather.wind` flag, which Nature's Fury's "Set the weather" writes and the scene's
 * config shows. Where a character stands is read from the scenes' tokens, never from the scene a client happens to be
 * viewing, so every client works out the same Speed.
 */

/**
 * A scene's wind level, or "" for none.
 * @param {Scene|null|undefined} scene
 * @returns {string}
 */
export const windOf = (scene) => scene?.getFlag?.(SYSTEM_ID, "weather.wind") ?? "";

/**
 * The scenes in wind, the active one first, as every client lists them.
 * @returns {Scene[]}
 */
export function windyScenes() {
	const scenes = globalThis.game?.scenes?.filter?.((scene) => windOf(scene)) ?? [];
	return scenes.sort((a, b) => Number(b.active) - Number(a.active));
}

/**
 * The wind where a character stands, or "": an unlinked token's own scene's, else that of the first scene in wind
 * (the active one first) that holds the actor's linked token. Derivation calls this for every actor, so only the
 * scenes in wind are searched: calm ones cost no scan.
 * @param {Actor|null|undefined} actor
 * @returns {string}
 */
export function actorWind(actor) {
	if (!actor) return "";
	if (actor.isToken) return windOf(actor.token?.parent);
	const scene = windyScenes().find((each) => each.tokens.some((token) => token.actorLink && token.actorId === actor.id));
	return windOf(scene);
}
