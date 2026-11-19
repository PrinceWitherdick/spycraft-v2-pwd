const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Windows still on their first render, by class. Core lists a window in `foundry.applications.instances` only once
 * that render has read its data and drawn it, so a change in between would otherwise never reach it.
 * @type {WeakMap<typeof SingletonApp, SingletonApp>}
 */
const opening = new WeakMap();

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
		const app = this.instance ?? opening.get(this) ?? new this();
		const rendered = app.render({ force: true });
		if (!this.instance) {
			opening.set(this, app);
			const done = () => opening.get(this) === app && opening.delete(this);
			rendered.then(done, done);
		}
		return rendered;
	}

	/**
	 * Re-render the window, if it's open or opening. Core queues renders one after another, so a window still on its
	 * first render draws again with the new data once that's done.
	 * @param {object} [options] Render options, such as the `parts` to redraw.
	 */
	static refresh(options) {
		(this.instance ?? opening.get(this))?.render(options);
	}
}
