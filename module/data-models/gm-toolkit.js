import { gmToolkits } from "../actions/gm-toolkit.js";
import { t } from "../i18n.js";

/**
 * The GM Toolkit (module/actions/gm-toolkit.js). It stores nothing yet: its
 * main page writes each agent's Crossroads Title to the agent, and its
 * Settings page writes the world's and the GM's own settings, rather than
 * anything on the Actor. A field added
 * here later must give an `initial`, so toolkits made before it still load.
 *
 * Each world has exactly one, made by a GM: a second is refused, whether it
 * comes from Create Actor, a duplicate, an import or a macro, and the last
 * is never deleted. A compendium may hold as many as it likes.
 */
export class GmToolkitModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {};
	}

	/** Toolkits each batch of deletions has asked to delete so far, by the batch's options. */
	static #deleting = new WeakMap();

	/** @override */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		if (options.pack || this.parent.pack) return;
		if (!user.isGM) {
			ui.notifications.warn(t("spycraft.gmToolkit.gmOnly"));
			return false;
		}
		if (!gmToolkits().length) return;
		ui.notifications.warn(t("spycraft.gmToolkit.onlyOne"));
		return false;
	}

	/**
	 * Actors deleted together share one options object, so deleting two
	 * toolkits at once still keeps one.
	 * @override
	 */
	async _preDelete(options, user) {
		if ((await super._preDelete(options, user)) === false) return false;
		const actor = this.parent;
		if (actor.pack) return;
		const batch = GmToolkitModel.#deleting.get(options) ?? new Set();
		batch.add(actor.id);
		GmToolkitModel.#deleting.set(options, batch);
		if (gmToolkits().some((toolkit) => !batch.has(toolkit.id))) return;
		batch.delete(actor.id);
		ui.notifications.warn(t("spycraft.gmToolkit.keep"));
		return false;
	}
}