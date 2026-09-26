import { CONDITIONS, expandConditions, gainCondition } from "../rules/conditions.js";
import { CONSTRUCT_IMMUNITIES } from "../rules/npc-qualities.js";

/**
 * Conditions as status effects (p342–344). Each condition in
 * module/rules/conditions.js becomes a status the token HUD toggles; the
 * data models read an actor's statuses back into its numbers, so the effects
 * themselves carry no changes. These helpers add and remove them the way the
 * rules say, with an optional length in rounds that Foundry counts down.
 */

/** Called during init: replace Foundry's statuses with the book's conditions. */
export function registerStatusEffects() {
	// CONFIG.statusEffects is a Proxy that also indexes entries by id, so change it in place.
	CONFIG.statusEffects.length = 0;
	for (const [id, { img }] of Object.entries(CONDITIONS)) {
		CONFIG.statusEffects.push({ id, name: `spycraft.conditions.${id}`, img });
	}
	Object.assign(CONFIG.specialStatusEffects, { DEFEATED: "dead", BLIND: "blinded", INVISIBLE: "invisible" });
	// A condition that runs out is gone, rather than lingering as an expired effect.
	CONFIG.ActiveEffect.expiryAction = "delete";
}

/**
 * The effects on an actor that hold nothing but one status.
 * @param {Actor} actor
 * @param {string} id
 * @returns {ActiveEffect[]}
 */
function statusEffectsOf(actor, id) {
	return actor.effects.filter((effect) => effect.statuses.size === 1 && effect.statuses.has(id));
}

/**
 * Whether an actor is under a condition, held itself or implied by another it holds (sleeping is
 * blinded, dying is unconscious, pinned is held; p342–344). actor.statuses has only the former.
 * @param {Actor} actor
 * @param {string} id
 * @returns {boolean}
 */
export const hasCondition = (actor, id) => expandConditions(actor?.statuses ?? []).has(id);

/**
 * The statuses an actor holds from its own effects, without implied ones.
 * @param {Actor} actor
 * @returns {Set<string>}
 */
export function ownStatuses(actor) {
	return new Set(actor.effects.filter((effect) => effect.active).flatMap((effect) => [...effect.statuses]));
}

/**
 * The effect that gives an actor a status, or null if it has it already or can't gain it.
 * @param {Actor} actor
 * @param {string} id
 * @param {number} [rounds] How long it lasts, in rounds.
 * @returns {Promise<object|null>}
 */
async function statusEffectData(actor, id, rounds) {
	if (!CONFIG.statusEffects[id] || statusEffectsOf(actor, id).some((effect) => effect.active)) return null;
	// A construct never gains some conditions (p449).
	if (actor.system?.construct && CONSTRUCT_IMMUNITIES.includes(id)) return null;
	const effect = await foundry.documents.ActiveEffect.implementation.fromStatusEffect(id, { parent: actor });
	// The expiry event has to be named: Foundry only fills it in for a duration given at construction.
	if (rounds > 0) effect.updateSource({ duration: { value: rounds, units: "rounds", expiry: "turnStart" } });
	if (CONDITIONS[id]?.overlay) effect.updateSource({ "flags.core.overlay": true });
	return effect.toObject();
}

/**
 * Give an actor the statuses it hasn't got, all at once.
 * @param {Actor} actor
 * @param {string[]} ids
 * @param {object} [options]
 * @param {number} [options.rounds] How long they last, in rounds.
 * @returns {Promise<string[]>} The statuses added.
 */
export async function addStatuses(actor, ids, { rounds } = {}) {
	const unique = [...new Set(ids)];
	const data = await Promise.all(unique.map((id) => statusEffectData(actor, id, rounds)));
	const added = unique.filter((_, index) => data[index]);
	if (added.length) await actor.createEmbeddedDocuments("ActiveEffect", data.filter(Boolean));
	return added;
}

/**
 * Give an actor a status, if it hasn't got it.
 * @param {Actor} actor
 * @param {string} id
 * @param {object} [options] As for addStatuses.
 * @returns {Promise<boolean>} Whether it was added.
 */
export async function addStatus(actor, id, options) {
	return (await addStatuses(actor, [id], options)).length > 0;
}

/**
 * Take statuses off an actor.
 * @param {Actor} actor
 * @param {string[]} ids
 */
export async function removeStatuses(actor, ids) {
	const doomed = ids.flatMap((id) => statusEffectsOf(actor, id)).map((effect) => effect.id);
	if (doomed.length) await actor.deleteEmbeddedDocuments("ActiveEffect", doomed);
}

/**
 * Give an actor a condition as the rules have it (p342–344): a second
 * fatigue makes them exhausted, shaken numerals add, and so on.
 * @param {Actor} actor
 * @param {string} id
 * @param {object} [options] As for addStatuses.
 * @returns {Promise<string[]>} The statuses added.
 */
export async function gainConditionOn(actor, id, options) {
	const { add, remove } = gainCondition(ownStatuses(actor), id);
	if (remove.length) await removeStatuses(actor, remove);
	return addStatuses(actor, add, options);
}
