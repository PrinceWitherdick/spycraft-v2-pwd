const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Windows still on their first render, by class. Core lists a window in `foundry.applications.instances` only once
 * that render has read its data and drawn it, so a change in between would otherwise never reach it.
 * @type {WeakMap<typeof SingletonApp, SingletonApp>}
 */
const opening = new WeakMap();

/**
 * @param {typeof SingletonApp} cls
 * @returns {SingletonApp} The open or opening window, or a new one.
 */
const windowOf = (cls) => cls.instance ?? opening.get(cls) ?? new cls();

/**
 * Render a window, and hold it as opening until its first render is done.
 * @param {typeof SingletonApp} cls
 * @param {SingletonApp} app
 * @param {object} [options] More render options.
 */
function renderOpen(cls, app, options) {
	const rendered = app.render({ ...options, force: true });
	if (!cls.instance) {
		opening.set(cls, app);
		const done = () => opening.get(cls) === app && opening.delete(cls);
		rendered.then(done, done);
	}
	return rendered;
}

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
		return renderOpen(this, windowOf(this));
	}

	/**
	 * Open the window, or the one open or opening, set up by `configure`, and bring it forward: a briefing or the globe
	 * to play, a conflict or a feat to show.
	 * @param {(app: SingletonApp) => object|void|Promise<object|void>} configure Sets up the window; returns (or resolves
	 *   to) any more render options. Only one that returns a promise is waited on, so a plain one opens in the same tick.
	 * @returns {Promise<SingletonApp>}
	 */
	static async play(configure) {
		const app = windowOf(this);
		const options = configure(app);
		await renderOpen(this, app, options instanceof Promise ? await options : options);
		app.bringToFront?.();
		return app;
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
	static DEFAULT_OPTIONS = {
		actions: {
			/** @this {PlayingApp} */
			skip() {
				this.skip();
			},
			/** @this {PlayingApp} */
			replay() {
				return this.replay();
			}
		}
	};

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

	/** Play it again. */
	replay() {}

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
