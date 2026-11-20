import { dialogClasses } from "../dialogs.js";

/**
 * The system's items: core's Create Item form and its "Are you sure?" before deleting, in the system's dialog look.
 * DialogV2 adds `classes` to its own, so the window keeps "dialog".
 */
export class SpycraftItem extends foundry.documents.Item {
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
