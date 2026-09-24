import { ATTRIBUTES } from "../config.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * A placeholder sheet for every actor type: name, picture, attributes for
 * agents, and notes. It exists so actors open while the real agent sheet is
 * built (milestone M1 in docs/ROADMAP.md).
 */
export class SpycraftActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window"],
		position: { width: 560, height: 600 },
		window: { resizable: true },
		form: { submitOnChange: true }
	};

	static PARTS = {
		sheet: {
			template: templatePath("actor/actor-sheet.hbs"),
			scrollable: [""]
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		const system = actor.system;

		return Object.assign(context, {
			actor,
			system,
			typeLabel: game.i18n.localize(`TYPES.Actor.${actor.type}`),
			attributes: system.attributes
				? ATTRIBUTES.map((key) => ({
					key,
					label: game.i18n.localize(`spycraft.attributes.${key}`),
					value: system.attributes[key].value,
					mod: system.attributes[key].mod
				}))
				: null,
			enrichedNotes: await foundry.applications.ux.TextEditor.implementation.enrichHTML(system.notes, {
				secrets: actor.isOwner,
				relativeTo: actor
			})
		});
	}
}
