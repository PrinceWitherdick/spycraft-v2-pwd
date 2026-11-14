import { COOL_CUSTOMER_MARK } from "../rules/class-abilities.js";
import { SETTINGS, safeSetting } from "../settings.js";

/**
 * Cool Customer (Con Artist, p70; M109): whether a Con Artist has made this scene mellow, and from Level 8 standard. The
 * ability's action sets its scene mark (module/actions/feat-rules.js useFeatAction); this reads the world's agents for
 * one in force. Kept apart from module/actions/class-play.js so the damage and dramatic-scene code can read it
 * without importing the rest.
 */

/** The last answer, for the scene count it was read in, until an actor or the scene count changes. */
let cached = null;

/** The document hooks that can change an answer: an actor's marks, level or rules, or the scene count. */
const CHANGES = [
	"createActor", "updateActor", "deleteActor", "createItem", "updateItem", "deleteItem",
	"createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "updateSetting"
];

let watching = false;

/** Forget the cached answer whenever something it reads changes. Done once, the first time it's read. */
function watch() {
	if (watching || typeof Hooks === "undefined") return;
	watching = true;
	for (const hook of CHANGES) Hooks.on(hook, () => { cached = null; });
}

/**
 * The scene's Cool Customer, if any: mellow while a holder's scene mark is in force, and standard too when that holder's
 * rules make it so (the `coolStandard` effect, from Level 8). Read on every roll and chat card, so the walk over the
 * world's actors is kept until one of them, or the scene count, changes.
 * @returns {{mellow: boolean, standard: boolean}}
 */
export function coolCustomerScene() {
	let actors;
	try {
		actors = game.actors?.contents ?? [];
	} catch {
		return { mellow: false, standard: false };
	}
	const scene = String(safeSetting(SETTINGS.sceneCount, 1));
	if (cached?.scene === scene && cached.actors === game.actors) return cached.answer;
	watch();
	const holders = actors.filter((actor) => (actor.system?.marks ?? [])
		.some((mark) => mark.key === COOL_CUSTOMER_MARK && mark.per === "scene" && String(mark.until) === scene));
	const answer = Object.freeze({ mellow: holders.length > 0, standard: holders.some((actor) => Boolean(actor.system?.featEffects?.coolStandard)) });
	// Only cached once the hooks that clear it are on.
	if (watching) cached = { scene, actors: game.actors, answer };
	return answer;
}
