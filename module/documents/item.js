import { dialogClasses } from "../dialogs.js";
import { iconsOnBothCores } from "../rules/core-icons.js";

/**
 * The system's items: core's Create Item form and its "Are you sure?" before deleting, in the system's dialog look.
 * DialogV2 adds `classes` to its own, so the window keeps "dialog".
 */
export class SpycraftItem extends foundry.documents.Item {
	/**
	 * A core icon Foundry 13 hasn't got is read as one both cores have (F-004).
	 * @override
	 */
	static migrateData(source) {
		iconsOnBothCores(source);
		return super.migrateData(source);
	}

	/** @override */
	static async createDialog(data = {}, createOptions = {}, { classes = [], ...options } = {}) {
		return super.createDialog(data, createOptions, { classes: dialogClasses(null, ...classes), ...options });
	}

	/** @override */
	async deleteDialog({ classes = [], ...options } = {}, operation = {}) {
		return super.deleteDialog({ classes: dialogClasses(null, ...classes), ...options }, operation);
	}
}

/** Called during init. */
export function registerItem() {
	CONFIG.Item.documentClass = SpycraftItem;
}
