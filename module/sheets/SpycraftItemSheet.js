import { SYSTEM_ID, templatePath } from "../system-id.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

/**
 * A placeholder sheet for every item type: name, picture, source and
 * description. Type-specific fields arrive with the compendium milestones.
 */
export class SpycraftItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-item-window"],
		position: { width: 480, height: 520 },
		window: { resizable: true },
		form: { submitOnChange: true }
	};

	static PARTS = {
		sheet: {
			template: templatePath("item/item-sheet.hbs"),
			scrollable: [""]
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const item = this.item;

		return Object.assign(context, {
			item,
			system: item.system,
			typeLabel: game.i18n.localize(`TYPES.Item.${item.type}`),
			enrichedDescription: await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, {
				secrets: item.isOwner,
				relativeTo: item
			})
		});
	}
}
