/**
 * A window whose parts redraw only when what they show has changed. A part signs what it shows as its context is
 * prepared (`_signPart`, from the window's `_preparePartContext`). A render given `ifChanged: true` then leaves each
 * signed part that comes out the same as when it was drawn, and its `options.parts` names only the parts it drew.
 * Parts that sign nothing, any other render, and the first render draw as usual.
 *
 * It suits a window redrawn often for changes that mostly don't show in it, such as an agent's ammo or action dice:
 * the part's context is worked out once a redraw, and its HTML is put in only when it differs.
 * @template {typeof foundry.applications.api.ApplicationV2} T
 * @param {T} Base A class built with HandlebarsApplicationMixin.
 */
export const RedrawIfChanged = (Base) => class extends Base {
	/** @type {Map<string, string>} Each signed part's signature as drawn. */
	#drawn = new Map();

	/** @type {Map<string, string>} The signatures of the parts this render prepared. */
	#signed = new Map();

	/**
	 * Sign what a part shows, from the window's `_preparePartContext`.
	 * @param {string} partId
	 * @param {unknown} shows A string, or anything compared as JSON.
	 */
	_signPart(partId, shows) {
		this.#signed.set(partId, typeof shows === "string" ? shows : JSON.stringify(shows));
	}

	/** @override */
	async _renderHTML(context, options) {
		this.#signed.clear();
		const result = await super._renderHTML(context, options);
		for (const [partId, signature] of this.#signed) {
			if (options.ifChanged && !options.isFirstRender && this.#drawn.get(partId) === signature) delete result[partId];
			else this.#drawn.set(partId, signature);
		}
		this.#signed.clear();
		options.parts = options.parts.filter((partId) => Object.hasOwn(result, partId));
		return result;
	}
};
