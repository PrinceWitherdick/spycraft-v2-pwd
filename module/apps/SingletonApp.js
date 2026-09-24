const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * A window there's only ever one of, found by the `id` in its DEFAULT_OPTIONS.
 */
export class SingletonApp extends HandlebarsApplicationMixin(ApplicationV2) {
	/** @returns {SingletonApp|undefined} The open window, if any. */
	static get instance() {
		return foundry.applications.instances.get(this.DEFAULT_OPTIONS.id);
	}

	/** Open the window, or bring it forward if it's open. */
	static open() {
		return (this.instance ?? new this()).render({ force: true });
	}

	/** Re-render the window, if it's open. */
	static refresh() {
		this.instance?.render();
	}
}
