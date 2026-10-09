import { abilityKey } from "../rules/classes.js";
import { packId } from "../system-id.js";

/**
 * Class abilities' written data by ability key, read from the classes
 * compendium once the world is ready: what an NPC's class ability quality
 * (p448) does, since the NPC has no class item to carry it. The first class
 * that defines an ability supplies it.
 * @type {Map<string, {name: string, grants: object[], rules: object[], options: object[]}>}
 */
let definitions = new Map();

/**
 * The written data of a class ability, by its name as a stat block or quality gives it ("Evasion I").
 * @param {string} name
 * @returns {{name: string, grants: object[], rules: object[], options: object[]}|null} Null before the world is ready.
 */
export function classAbilityDefinition(name) {
	return definitions.get(abilityKey(name)) ?? null;
}

/**
 * Read the classes compendium's abilities, then work out again the NPCs
 * prepared before they were known. Called once the world is ready.
 */
export async function loadClassAbilities() {
	const pack = game.packs.get(packId("classes"));
	if (!pack) return;
	const loaded = new Map();
	// The index carries the abilities' data without building every class.
	for (const cls of await pack.getIndex({ fields: ["system.abilities"] })) {
		for (const ability of cls.system?.abilities ?? []) {
			const key = abilityKey(ability.name);
			if (!key || loaded.has(key)) continue;
			loaded.set(key, { name: ability.name, grants: ability.grants ?? [], rules: ability.rules ?? [], options: ability.options ?? [] });
		}
	}
	definitions = loaded;
	const holds = (actor) => actor?.type === "npc" && (actor.system.qualities ?? []).some((entry) => entry.key === "classAbility");
	for (const actor of game.actors) if (holds(actor)) actor.reset();
	for (const token of canvas?.tokens?.placeables ?? []) if (!token.document.actorLink && holds(token.actor)) token.actor.reset();
}
