import { canSeeLocation, currentLocation, loadAtlas, locationShown, locatorPlan, openLocationEditor, showLocation } from "../actions/locator.js";
import { playCue } from "../audio/synth.js";
import { t } from "../i18n.js";
import { formatCoordinates } from "../rules/globe.js";
import { cameraAt, cuesBetween, locatorTimeline, normalizeLocation, sampleTimeline, statusKey } from "../rules/locator.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";
import { GlobeRenderer } from "./globe/renderer.js";
import { applyOpsMotion, decodeText, flashOps } from "./ops/motion.js";

/**
 * The mission globe (module/actions/locator.js): a world that turns to where the mission is, lights the country, and
 * enhances down to the place in three steps, each tearing and then resolving, with pictures of the place coming up as
 * it goes. It opens for everyone when the GC shows the team the place, and from the Intel Phase window after that.
 * Skip shows it found (as Space does) and Replay plays it again.
 *
 * Each browser plays it as its Briefing animation setting says: in full, as a cut from view to view, or found already.
 * The globe is a canvas (module/apps/globe/renderer.js); the words and pictures over it are the page's own.
 */
export class LocatorViewer extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-locator`,
		// The ops look is dark in both of Foundry's themes (styles/ops.css).
		classes: ["spycraft", "spycraft-locator", "spycraft-ops", "themed", "theme-dark"],
		tag: "section",
		window: { title: "spycraft.locator.title", icon: "fa-solid fa-earth-americas", resizable: true },
		position: { width: 980, height: 680 },
		actions: {
			replay: LocatorViewer.#onReplay,
			skip: LocatorViewer.#onSkip,
			showTeam: () => showLocation(),
			edit: () => openLocationEditor(),
			enlarge: LocatorViewer.#onEnlarge,
			shrink: LocatorViewer.#onShrink
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/locator/viewer.hbs") }
	};

	/** @type {import("../rules/locator.js").MissionLocation|null} A place shown in the mission's stead: the GC's draft. */
	preview = null;

	/** Whether to play it (false shows it found). */
	animate = true;

	/** @type {GlobeRenderer|null} */
	#renderer = null;

	/** @type {import("../rules/locator.js").Timeline|null} */
	#timeline = null;

	/** The country to light, by its index on the map. */
	#country = -1;

	/** How far into the show it is (ms). */
	#time = 0;

	/** The time the last sound played was due at. */
	#cued = 0;

	/** @type {number|null} The animation frame asked for. */
	#frame = null;

	/** @type {ResizeObserver|null} */
	#observer = null;

	/** Counts renders, so one overtaken while the map loads gives way. */
	#run = 0;

	/** What the words and pictures over the globe show now, so each is written only when it changes. */
	#shown = {};

	/** The place as it was drawn, to tell when the ledger's has changed. */
	#drawn = "";

	/** @type {Promise<void>} */
	#finished = Promise.resolve();

	#resolve = () => {};

	/**
	 * Open the globe, in place of whatever it was showing.
	 * @param {object} [options]
	 * @param {boolean} [options.animate=true] False shows it found.
	 * @param {object|null} [options.location] A place to preview in the mission's stead.
	 * @returns {Promise<LocatorViewer>}
	 */
	static async show({ animate = true, location = null } = {}) {
		const app = this.instance ?? new this();
		app.preview = location ? normalizeLocation(location) : null;
		app.animate = animate;
		await app.render({ force: true });
		app.bringToFront?.();
		return app;
	}

	/** @returns {import("../rules/locator.js").MissionLocation|null} The place on show. */
	get location() {
		return this.preview ?? currentLocation();
	}

	/** Resolves once the show has played out, been skipped, closed or replaced. */
	get finished() {
		return this.#finished;
	}

	/** Whether the show is still playing. */
	get playing() {
		return this.#frame !== null;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const gm = game.user.isGM;
		const location = this.location;
		if (!location) return { ...context, gm, missing: true };
		return {
			...context,
			gm,
			missing: false,
			preview: Boolean(this.preview),
			name: location.name,
			region: location.region,
			coordinates: formatCoordinates(location.lat, location.lon),
			images: location.images,
			shown: locationShown()
		};
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#stop();
		// Whoever waited on what this replaces is told it's over.
		this.#resolve();
		this.#finished = new Promise((resolve) => {
			this.#resolve = resolve;
		});
		const motion = applyOpsMotion(this.element);
		this.element.addEventListener("keydown", this.#onKey);
		const stage = this.element.querySelector("[data-stage]");
		const canvas = this.element.querySelector("[data-globe]");
		const location = this.location;
		this.#drawn = JSON.stringify(location);
		if (context.missing || !stage || !canvas || !location) return this.#resolve();
		const run = ++this.#run;
		let atlas;
		try {
			atlas = await loadAtlas();
		} catch (error) {
			console.error(error);
			const status = this.element.querySelector("[data-status]");
			if (status) status.textContent = t("spycraft.locator.mapFailed");
			return this.#resolve();
		}
		// Another render, or the window's closing, overtook the map's loading.
		if (run !== this.#run || !canvas.isConnected) return;
		const plan = locatorPlan(atlas.world, location);
		this.#country = plan.country;
		// With pictures down the right-hand side, the globe sits left of the middle.
		this.#renderer = new GlobeRenderer(canvas, { world: atlas.world, places: atlas.places, centre: [location.images.length ? 0.39 : 0.5, 0.5] });
		this.#timeline = locatorTimeline({ stages: plan.stages, images: location.images.length, hasCountry: plan.country >= 0, reduced: motion === "reduced" });
		this.#shown = {};
		this.#observer = new ResizeObserver(() => this.#draw(true));
		this.#observer.observe(stage);
		if (this.animate && motion !== "off") this.#play();
		else this.#end();
	}

	/** Space skips, unless a control has the key. @param {KeyboardEvent} event */
	#onKey = (event) => {
		if (event.key === "Escape" && this.#shrink()) return event.stopPropagation();
		if (event.key !== " " || event.target.closest?.("button, a, input, select, textarea")) return;
		event.preventDefault();
		this.skip();
	};

	/** Start the show from its beginning. */
	#play() {
		const started = performance.now();
		this.#time = 0;
		this.#cued = -1;
		const step = (now) => {
			this.#frame = null;
			const timeline = this.#timeline;
			if (!timeline || !this.element?.isConnected) return;
			const before = this.#time;
			this.#time = Math.min(timeline.duration, now - started);
			// A tab left in the background comes back far along: it doesn't play all it missed at once.
			if (this.#time - before < 500) for (const cue of cuesBetween(timeline, this.#cued, this.#time)) playCue(cue.cue, { volume: cue.volume ?? 1 });
			this.#cued = this.#time;
			this.#draw();
			if (this.#time < timeline.duration) this.#frame = requestAnimationFrame(step);
			else this.#resolve();
		};
		this.#draw(true);
		this.#frame = requestAnimationFrame(step);
	}

	/** Show it found: the last moment of the show, with nothing playing. */
	#end() {
		if (this.#frame !== null) cancelAnimationFrame(this.#frame);
		this.#frame = null;
		this.#time = this.#timeline?.duration ?? 0;
		this.#draw(true);
		this.#resolve();
	}

	/** Stop what's playing and let go of the canvas. */
	#stop() {
		if (this.#frame !== null) cancelAnimationFrame(this.#frame);
		this.#frame = null;
		this.#observer?.disconnect();
		this.#observer = null;
		this.#renderer = null;
		this.#timeline = null;
	}

	/**
	 * Draw the show as it stands, and bring the words and pictures over it into step.
	 * @param {boolean} [quiet=false] Without the flourish a piece makes as it comes up: for a redraw, not a moment of the show.
	 */
	#draw(quiet = false) {
		const location = this.location;
		if (!this.#renderer || !this.#timeline || !location) return;
		const frame = sampleTimeline(this.#timeline, this.#time);
		const camera = cameraAt(frame, location);
		this.#renderer.draw({
			...camera,
			blocks: frame.blocks,
			glitch: frame.glitch,
			time: this.#time,
			country: this.#country,
			countryLit: frame.country,
			ring: frame.ring > 0 ? { lat: location.lat, lon: location.lon, amount: frame.ring } : null,
			pin: frame.pin > 0 ? { lat: location.lat, lon: location.lon, amount: frame.pin } : null,
			ranges: frame.stage >= 2 && !frame.enhancing
		});
		this.#sync(frame, camera, quiet);
	}

	/**
	 * The words and pictures over the globe, for a moment of the show. Each is written only when it changes; a piece
	 * coming up decodes or flashes, unless `quiet`.
	 * @param {import("../rules/locator.js").Frame} frame
	 * @param {{lat: number, lon: number}} camera
	 * @param {boolean} quiet
	 */
	#sync(frame, camera, quiet) {
		const root = this.element;
		const stage = root?.querySelector("[data-stage]");
		if (!stage) return;
		const was = this.#shown;
		const now = {
			status: statusKey(frame),
			// While the globe turns the readout follows it, to fewer places.
			coords: formatCoordinates(camera.lat, camera.lon, frame.turn < 1 ? 1 : 4),
			region: frame.country > 0 || frame.pin > 0 || frame.stage > 0,
			place: frame.pin >= 0.6,
			lock: frame.locked,
			enhancing: frame.enhancing,
			images: frame.images
		};
		this.#shown = now;
		if (now.status !== was.status) {
			const status = root.querySelector("[data-status]");
			if (status) status.textContent = t(`spycraft.locator.status.${now.status}`);
			stage.dataset.beat = now.status;
		}
		if (now.coords !== was.coords) {
			const coords = root.querySelector("[data-coords]");
			if (coords) coords.textContent = now.coords;
		}
		for (const key of ["region", "place"]) {
			if (now[key] === was[key]) continue;
			const label = root.querySelector(`[data-${key}]`);
			if (!label) continue;
			label.classList.toggle("spycraft-locator__label--on", now[key]);
			if (now[key] && !quiet) decodeText(label);
		}
		if (now.lock !== was.lock) {
			const lock = root.querySelector("[data-lock]");
			lock?.classList.toggle("spycraft-locator__lock--on", now.lock);
			if (now.lock && !quiet) flashOps(lock, "spycraft-locator__lock--strike", 500);
		}
		if (now.enhancing !== was.enhancing) root.querySelector("[data-enhance]")?.classList.toggle("spycraft-locator__enhance--on", now.enhancing);
		if (now.images !== was.images) {
			root.querySelectorAll("[data-shot]").forEach((shot, index) => {
				const on = index < now.images;
				if (on === shot.classList.contains("spycraft-locator__shot--on")) return;
				shot.classList.toggle("spycraft-locator__shot--on", on);
				if (on && !quiet) flashOps(shot, "spycraft-locator__shot--flash", 520);
			});
		}
	}

	/** Show it found now. */
	skip() {
		if (this.#timeline) this.#end();
	}

	/** Play it again from the start. */
	replay() {
		if (!this.#timeline) return;
		this.#shrink();
		if (applyOpsMotion(this.element) === "off") return this.#end();
		if (this.#frame !== null) cancelAnimationFrame(this.#frame);
		this.#finished = new Promise((resolve) => {
			this.#resolve = resolve;
		});
		this.#play();
	}

	/**
	 * The ledger changed. If the place on show did, the globe shows what's there now, found; a player whose place was
	 * taken away loses the window.
	 */
	locationChanged() {
		if (this.preview || JSON.stringify(currentLocation()) === this.#drawn) return;
		if (!game.user.isGM && !canSeeLocation()) return this.close();
		this.animate = false;
		return this.render();
	}

	/**
	 * Put a picture up large, over the globe.
	 * @param {string} id
	 */
	#enlarge(id) {
		const image = this.location?.images.find((entry) => entry.id === id);
		const large = this.element.querySelector("[data-large]");
		if (!image || !large) return;
		large.querySelector("img").src = image.src;
		large.querySelector("img").alt = image.caption;
		large.querySelector("[data-large-caption]").textContent = image.caption;
		const credit = large.querySelector("[data-large-credit]");
		credit.textContent = image.credit;
		// A picture found on the web links to its own page; the GC's own files have none.
		if (image.link) credit.href = image.link;
		else credit.removeAttribute("href");
		credit.hidden = !image.credit;
		large.classList.add("spycraft-locator__large--on");
		large.querySelector("[data-action=shrink]")?.focus();
	}

	/** Take the large picture down. @returns {boolean} Whether one was up. */
	#shrink() {
		const large = this.element?.querySelector(".spycraft-locator__large--on");
		large?.classList.remove("spycraft-locator__large--on");
		return Boolean(large);
	}

	/** @override */
	async _onClose(options) {
		this.#run++;
		this.#stop();
		this.#resolve();
		this.element?.removeEventListener("keydown", this.#onKey);
		await super._onClose?.(options);
	}

	/** @this {LocatorViewer} */
	static #onReplay() {
		return this.replay();
	}

	/** @this {LocatorViewer} */
	static #onSkip() {
		this.skip();
	}

	/** @this {LocatorViewer} */
	static #onEnlarge(_event, target) {
		this.#enlarge(target.dataset.id);
	}

	/** @this {LocatorViewer} */
	static #onShrink() {
		this.#shrink();
	}
}
