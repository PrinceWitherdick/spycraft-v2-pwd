import { SYSTEM_ID, templatePath } from "../system-id.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * A placeholder sheet for NPCs and vehicles: name, picture and notes. Their
 * real sheets arrive with milestones M5 and M6 in docs/ROADMAP.md; agents
 * have their own (AgentSheet).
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
			enrichedNotes: await foundry.applications.ux.TextEditor.implementation.enrichHTML(system.notes, {
				secrets: actor.isOwner,
				relativeTo: actor
			})
		});
	}
}
