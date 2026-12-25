import { abilityKey } from "../rules/classes.js";
import { packId } from "../system-id.js";
import { actorsInPlay, rederiveActors } from "./scene.js";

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
 * @returns {{name: string, grants: object[], rules: object[], options: object[], classes: string[]}|null} Null before the
 *   world is ready; `classes` names the classes that have it.
 */
export function classAbilityDefinition(name) {
	return definitions.get(abilityKey(name)) ?? null;
}

/** @param {Actor} actor @returns {boolean} Whether it's an NPC with a class ability among its qualities (p448). */
export const hasClassAbility = (actor) => actor.type === "npc" && (actor.system.qualities ?? []).some((entry) => entry.key === "classAbility");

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
			if (!key) continue;
			// Every class that has the ability, so one whose classes the GC all left out can be told (p67).
			if (loaded.has(key)) loaded.get(key).classes.push(cls.name);
			else loaded.set(key, { name: ability.name, grants: ability.grants ?? [], rules: ability.rules ?? [], options: ability.options ?? [], classes: [cls.name] });
		}
	}
	definitions = loaded;
	rederiveActors(actorsInPlay({ type: "npc" }).filter(hasClassAbility));
}
