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

/**
 * A window that plays something out, such as a briefing or the mission globe. Its `finished` resolves once what's
 * playing is all shown, skipped, closed or replaced. A skip key shows it all at once, unless a control has the key.
 */
export class PlayingApp extends SingletonApp {
	/** The keys that skip to the end. */
	static SKIP_KEYS = Object.freeze([" "]);

	/** @type {Promise<void>} */
	#finished = Promise.resolve();

	#resolve = () => {};

	/** Resolves once what's playing is all shown, skipped, closed, or replaced by a replay or another show. */
	get finished() {
		return this.#finished;
	}

	/** Something starts playing. Whoever waited on what it replaces is told that's over, not left waiting. */
	_startPlaying() {
		this.#resolve();
		this.#finished = new Promise((resolve) => {
			this.#resolve = resolve;
		});
	}

	/** What's playing is over. */
	_finishPlaying() {
		this.#resolve();
	}

	/** Show it all now. */
	skip() {}

	/**
	 * A key pressed in the window, before the skip keys.
	 * @param {KeyboardEvent} _event
	 * @returns {boolean} Whether it was handled.
	 */
	_onPlayingKey(_event) {
		return false;
	}

	/** @param {KeyboardEvent} event */
	#onKey = (event) => {
		if (this._onPlayingKey(event)) return;
		if (!this.constructor.SKIP_KEYS.includes(event.key) || event.target.closest?.("button, a, input, select, textarea")) return;
		event.preventDefault();
		this.skip();
	};

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.element.addEventListener("keydown", this.#onKey);
	}

	/** @override */
	async _onClose(options) {
		this._finishPlaying();
		this.element?.removeEventListener("keydown", this.#onKey);
		await super._onClose(options);
	}
}
