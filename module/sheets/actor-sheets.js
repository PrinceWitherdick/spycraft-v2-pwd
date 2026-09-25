import { rollKnowledgeCheck, rollSkillCheck } from "../actions/check.js";
import { HEALTH_TRACKS } from "../data-models/fields.js";
import { templatePath } from "../system-id.js";

/**
 * What the agent, NPC and vehicle sheets share: the partials their templates
 * include, their item and roll buttons, typed current health, and notes.
 */

/** Shared partials by name, from templates/actor. */
const PARTIALS = Object.freeze({
	"spycraft-combat": "actor/combat.hbs",
	"spycraft-conditions": "actor/conditions.hbs",
	"spycraft-injuries": "actor/injuries.hbs",
	"spycraft-membership": "actor/membership.hbs",
	"spycraft-notes": "actor/notes-editor.hbs"
});

/** Called during init. */
export async function registerActorPartials() {
	await foundry.applications.handlebars.loadTemplates(Object.fromEntries(Object.entries(PARTIALS)
		.map(([name, path]) => [name, templatePath(path)])));
}

/**
 * Handlers for the buttons the sheets share, for DEFAULT_OPTIONS.actions.
 * Each is called with the sheet as `this`.
 */
export const actorSheetActions = {
	/** Open an owned item's sheet. */
	editItem(_event, target) {
		this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.sheet.render(true);
	},

	/** Delete an owned item; an agent's class takes its Career Levels with it (ClassModel). */
	async deleteItem(_event, target) {
		await this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.deleteDialog();
	},

	async rollSkill(_event, target) {
		await rollSkillCheck(this.actor, target.dataset.skill);
	},

	async rollKnowledge() {
		await rollKnowledgeCheck(this.actor);
	}
};

/**
 * Form data with typed current vitality and wounds turned into damage
 * taken, which is what the models store. For a sheet's _processFormData.
 * @param {Actor} actor
 * @param {object} data The expanded form data, changed in place.
 * @returns {object} The same data.
 */
export function healthFormData(actor, data) {
	for (const track of HEALTH_TRACKS) {
		const value = data.system?.[track]?.value;
		if (value === undefined) continue;
		delete data.system[track].value;
		if (Number.isFinite(value)) foundry.utils.mergeObject(data, actor.system.healthUpdate(track, value));
	}
	return data;
}

/**
 * Form data with list rows, which come back keyed by index, merged into the
 * stored lists so the lists are written whole. For a sheet's _processFormData.
 * @param {Actor} actor
 * @param {object} data The expanded form data, changed in place.
 * @param {string[]} paths The lists under `system`.
 * @returns {object} The same data.
 */
export function listFormData(actor, data, paths) {
	for (const path of paths) {
		const changes = data.system?.[path];
		if (!changes || Array.isArray(changes)) continue;
		const list = foundry.utils.deepClone(actor.system._source[path]);
		for (const [index, change] of Object.entries(changes)) if (list[index]) Object.assign(list[index], change);
		data.system[path] = list;
	}
	return data;
}

/**
 * An actor's notes, enriched for the notes partial.
 * @param {Actor} actor
 * @returns {Promise<string>}
 */
export function enrichNotes(actor) {
	return foundry.applications.ux.TextEditor.implementation.enrichHTML(actor.system.notes, { secrets: actor.isOwner, relativeTo: actor });
}
