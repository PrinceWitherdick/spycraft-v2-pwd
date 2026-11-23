import { confirm } from "../actions/check.js";
import { countryOf, currentLocation, findImages, hideLocation, imageRoom, loadAtlas, openLocator, setMissionLocation } from "../actions/locator.js";
import { playCue } from "../audio/synth.js";
import { t, warn } from "../i18n.js";
import { clampBetween, formatCoordinates, searchPlaces, wrapLon } from "../rules/globe.js";
import { MAX_IMAGES, SITE_SCALE, normalizeLocation, safeSource } from "../rules/locator.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";
import { GlobeRenderer } from "./globe/renderer.js";
import { applyOpsMotion } from "./ops/motion.js";

/**
 * The GC's form for where the mission is (module/actions/locator.js). On one side a globe to find the place on:
 * dragged to turn it, scrolled to close in, clicked to pin. On the other the place's name, found among the map's
 * cities or typed, what it's in, its coordinates, and its pictures: the GC's own files, addresses on the web, or
 * ones looked up on Wikimedia. Nothing is kept until Save, and Preview plays the globe on what's here.
 */
export class LocationEditor extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-location-editor`,
		classes: ["spycraft", "spycraft-location-editor", "spycraft-ops", "themed", "theme-dark"],
		tag: "section",
		window: { title: "spycraft.locator.edit.title", icon: "fa-solid fa-location-dot", resizable: true },
		position: { width: 940, height: 660 },
		actions: {
			pickResult: LocationEditor.#onPickResult,
			addImage: LocationEditor.#onAddImage,
			removeImage: LocationEditor.#onRemoveImage,
			findImages: LocationEditor.#onFindImages,
			addFound: LocationEditor.#onAddFound,
			preview: LocationEditor.#onPreview,
			save: LocationEditor.#onSave,
			clear: LocationEditor.#onClear
		}
	};

	static PARTS = {
		map: { template: templatePath("apps/locator/editor-map.hbs") },
		form: { template: templatePath("apps/locator/editor-form.hbs"), scrollable: [""] }
	};

	/** What's being written: the mission's place as it was when the form opened, changed here until it's saved. */
	draft = (() => {
		const location = currentLocation();
		return { ...(location ?? { name: "", region: "", country: "", lat: 0, lon: 0, images: [] }), images: [...(location?.images ?? [])] };
	})();

	/** Whether a place is pinned. A new form has none until the GC picks one. */
	placed = Boolean(currentLocation());

	/** Where the form's globe looks from. */
	camera = this.placed ? { lat: this.draft.lat, lon: this.draft.lon, scale: 4 } : { lat: 20, lon: 10, scale: 1 };

	/** Whether the region follows the country the pin is in: until the GC types one of their own. */
	#regionFollows = !this.draft.region || this.draft.region === this.draft.country;

	/** @type {{world: import("../rules/globe.js").World, places: import("../rules/globe.js").Place[]}|null} */
	#atlas = null;

	/** @type {GlobeRenderer|null} */
	#renderer = null;

	/** @type {ResizeObserver|null} */
	#observer = null;

	/** @type {number|null} The animation frame a drag or a wheel asked to draw in. */
	#frame = null;

	/** The country lit, by its index on the map. */
	#country = -1;

	/** @type {import("../rules/globe.js").Place[]} What the search last found. */
	#results = [];

	/** @type {{src: string, caption: string, credit: string, link: string}[]|null} Pictures a lookup found, to choose among. */
	#found = null;

	/** Whether a lookup is under way. */
	#finding = false;

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const { draft } = this;
		return {
			...context,
			draft,
			placed: this.placed,
			coordinates: this.placed ? formatCoordinates(draft.lat, draft.lon) : "",
			countryLine: this.#countryLine(),
			images: draft.images,
			imageCount: t("spycraft.locator.edit.imageCount", { count: draft.images.length, max: MAX_IMAGES }),
			room: imageRoom(draft) > 0,
			found: this.#found?.map((image, index) => ({ ...image, index })) ?? null,
			finding: this.#finding
		};
	}

	/** What the globe will light for the pin, in words. */
	#countryLine() {
		if (!this.placed) return t("spycraft.locator.edit.noPin");
		return this.draft.country ? t("spycraft.locator.edit.lights", { country: this.draft.country }) : t("spycraft.locator.edit.noCountry");
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// On the window, which lasts across redraws of the form.
		this.element.addEventListener("input", (event) => {
			if (event.target.matches("[data-search]")) this.#search(event.target.value);
		});
		this.element.addEventListener("change", (event) => this.#onChange(event.target));
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		applyOpsMotion(this.element);
		const canvas = this.element.querySelector("[data-globe]");
		if (canvas && canvas !== this.#renderer?.canvas) await this.#setUp(canvas);
	}

	/**
	 * Put the globe on its canvas, and listen for the GC turning it, closing in and pinning.
	 * @param {HTMLCanvasElement} canvas
	 */
	async #setUp(canvas) {
		try {
			this.#atlas = await loadAtlas();
		} catch (error) {
			console.error(error);
			warn("spycraft.locator.mapFailed");
			return;
		}
		if (!canvas.isConnected) return;
		this.#renderer = new GlobeRenderer(canvas, this.#atlas);
		if (this.placed) this.#country = countryOf(this.#atlas.world, this.draft).index;
		this.#observer?.disconnect();
		this.#observer = new ResizeObserver(() => this.#draw());
		this.#observer.observe(canvas);
		const map = canvas.parentElement;
		let from = null;
		let turned = false;
		canvas.addEventListener("pointerdown", (event) => {
			if (event.button !== 0) return;
			from = { x: event.clientX, y: event.clientY };
			turned = false;
			canvas.setPointerCapture(event.pointerId);
		});
		canvas.addEventListener("pointermove", (event) => {
			if (!from) return;
			const dx = event.clientX - from.x;
			const dy = event.clientY - from.y;
			if (!turned && Math.hypot(dx, dy) < 4) return;
			turned = true;
			map.classList.add("spycraft-location-editor__map--turning");
			from = { x: event.clientX, y: event.clientY };
			// A drag carries the ground under the pointer with it.
			const perPx = 180 / Math.PI / this.#renderer.radius(this.camera.scale);
			this.camera.lat = clampBetween(this.camera.lat + dy * perPx, -89, 89);
			this.camera.lon = wrapLon(this.camera.lon - dx * perPx / Math.max(0.2, Math.cos(this.camera.lat * Math.PI / 180)));
			this.#drawSoon();
		});
		const release = (event) => {
			if (!from) return;
			from = null;
			map.classList.remove("spycraft-location-editor__map--turning");
			if (turned || event.type === "pointercancel") return;
			const box = canvas.getBoundingClientRect();
			const place = this.#renderer.pick(event.clientX - box.left, event.clientY - box.top);
			if (place) this.#pin(place.lat, place.lon);
		};
		canvas.addEventListener("pointerup", release);
		canvas.addEventListener("pointercancel", release);
		canvas.addEventListener("wheel", (event) => {
			event.preventDefault();
			this.camera.scale = clampBetween(this.camera.scale * Math.exp(-event.deltaY * 0.0015), 1, SITE_SCALE);
			this.#drawSoon();
		}, { passive: false });
		this.#draw();
	}

	/** Draw at the next frame: a pointer or a wheel can fire faster than the screen redraws. */
	#drawSoon() {
		this.#frame ??= requestAnimationFrame(() => {
			this.#frame = null;
			this.#draw();
		});
	}

	/** Draw the form's globe. */
	#draw() {
		this.#renderer?.draw({
			...this.camera,
			country: this.#country,
			pin: this.placed ? { lat: this.draft.lat, lon: this.draft.lon, amount: 1 } : null
		});
	}

	/**
	 * Pin a place, and light the country it's in.
	 * @param {number} lat
	 * @param {number} lon
	 * @param {object} [options]
	 * @param {boolean} [options.follow=false] Whether the globe turns to face the pin.
	 */
	#pin(lat, lon, { follow = false } = {}) {
		const { draft } = this;
		draft.lat = Math.round(clampBetween(lat, -90, 90) * 10000) / 10000;
		draft.lon = Math.round(wrapLon(lon) * 10000) / 10000;
		this.placed = true;
		if (this.#atlas) {
			const country = countryOf(this.#atlas.world, { lat: draft.lat, lon: draft.lon });
			this.#country = country.index;
			draft.country = country.name;
			if (this.#regionFollows) draft.region = country.name;
		}
		playCue("key");
		// The fields are written in place: redrawing the form would take the GC's cursor out of the one they're in.
		const root = this.element;
		const set = (selector, value) => {
			const field = root.querySelector(selector);
			if (field && field.value !== String(value)) field.value = value;
		};
		set("[name=lat]", draft.lat);
		set("[name=lon]", draft.lon);
		set("[name=region]", draft.region);
		const line = root.querySelector("[data-country-line]");
		if (line) line.textContent = this.#countryLine();
		for (const button of root.querySelectorAll("[data-needs-pin]")) button.disabled = false;
		if (follow) Object.assign(this.camera, { lat: draft.lat, lon: draft.lon });
		this.#draw();
	}

	/**
	 * A field changed: the draft takes it.
	 * @param {HTMLElement} target
	 */
	#onChange(target) {
		const { draft } = this;
		if (target.matches("[data-caption]")) {
			const image = draft.images.find((entry) => entry.id === target.dataset.caption);
			if (image) image.caption = target.value.trim();
			return;
		}
		switch (target.name) {
			case "name":
				draft.name = target.value.trim();
				break;
			case "region":
				draft.region = target.value.trim();
				// Cleared, it follows the country again.
				this.#regionFollows = !draft.region;
				if (!draft.region && draft.country) {
					draft.region = draft.country;
					target.value = draft.region;
				}
				break;
			case "lat":
			case "lon": {
				const lat = Number(this.element.querySelector("[name=lat]")?.value);
				const lon = Number(this.element.querySelector("[name=lon]")?.value);
				if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
				this.#pin(lat, lon, { follow: true });
				break;
			}
		}
	}

	/**
	 * List the cities a search finds, each a button.
	 * @param {string} query
	 */
	#search(query) {
		const list = this.element.querySelector("[data-results]");
		if (!list || !this.#atlas) return;
		this.#results = searchPlaces(this.#atlas.places, query);
		list.replaceChildren(...this.#results.map((place, index) => {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "spycraft-location-editor__result";
			button.dataset.action = "pickResult";
			button.dataset.index = String(index);
			const name = document.createElement("strong");
			name.textContent = place[0];
			const country = document.createElement("span");
			country.className = "spycraft-muted spycraft-ops__grow";
			country.textContent = this.#atlas.world.countries[place[4]]?.name ?? "";
			button.append(name, country);
			const item = document.createElement("li");
			item.append(button);
			return item;
		}));
	}

	/** Redraw the form, keeping the globe. */
	#redrawForm() {
		return this.render({ parts: ["form"] });
	}

	/** Take a city the search found: its name and its place. @this {LocationEditor} */
	static #onPickResult(_event, target) {
		const place = this.#results[Number(target.dataset.index)];
		if (!place) return;
		this.draft.name = place[0];
		const name = this.element.querySelector("[name=name]");
		if (name) name.value = place[0];
		const search = this.element.querySelector("[data-search]");
		if (search) search.value = "";
		this.#search("");
		Object.assign(this.camera, { lat: place[1], lon: place[2], scale: Math.max(this.camera.scale, 5) });
		this.#pin(place[1], place[2]);
	}

	/** Add the picture named in the picker: one of Foundry's files, or an address on the web. @this {LocationEditor} */
	static #onAddImage() {
		const picker = this.element.querySelector("[data-new-image]");
		const src = safeSource(picker?.value ?? "");
		if (!src) return warn("spycraft.locator.edit.badImage");
		if (!imageRoom(this.draft)) return warn("spycraft.locator.edit.imagesFull", { max: MAX_IMAGES });
		this.draft.images.push({ id: foundry.utils.randomID(), src, caption: "", credit: "", link: "" });
		return this.#redrawForm();
	}

	/** @this {LocationEditor} */
	static #onRemoveImage(_event, target) {
		this.draft.images = this.draft.images.filter((image) => image.id !== target.dataset.id);
		return this.#redrawForm();
	}

	/** Look up pictures of the pinned place on Wikimedia, to choose among. @this {LocationEditor} */
	static async #onFindImages() {
		if (!this.placed || this.#finding) return;
		this.#finding = true;
		await this.#redrawForm();
		try {
			this.#found = await findImages(this.draft);
			if (!this.#found.length) {
				this.#found = null;
				warn("spycraft.locator.edit.noneFound");
			}
		} catch (error) {
			console.error(error);
			this.#found = null;
			warn(error?.status === 429 ? "spycraft.locator.edit.lookupBusy" : "spycraft.locator.edit.lookupFailed");
		} finally {
			this.#finding = false;
			await this.#redrawForm();
		}
	}

	/** Add the found pictures that are ticked, as far as there's room. @this {LocationEditor} */
	static #onAddFound() {
		const ticked = [...this.element.querySelectorAll("[data-found]:checked")].map((box) => this.#found?.[Number(box.dataset.found)]).filter(Boolean);
		const have = new Set(this.draft.images.map((image) => image.src));
		const fresh = ticked.filter((image) => !have.has(image.src));
		if (fresh.length > imageRoom(this.draft)) warn("spycraft.locator.edit.imagesFull", { max: MAX_IMAGES });
		for (const image of fresh.slice(0, imageRoom(this.draft))) this.draft.images.push({ id: foundry.utils.randomID(), ...image });
		this.#found = null;
		return this.#redrawForm();
	}

	/** Play the globe on what's here, saved or not. @this {LocationEditor} */
	static #onPreview() {
		if (!this.placed) return warn("spycraft.locator.edit.noPin");
		return openLocator({ animate: true, location: normalizeLocation(this.draft) });
	}

	/** Keep the place in the mission ledger. @this {LocationEditor} */
	static async #onSave() {
		if (!this.placed) return warn("spycraft.locator.edit.noPin");
		await setMissionLocation(this.draft);
		ui.notifications.info(t("spycraft.locator.edit.saved"));
		return this.close();
	}

	/** Take the place out of the mission ledger, and back from the players' window. @this {LocationEditor} */
	static async #onClear() {
		if (currentLocation() && !await confirm(t("spycraft.locator.edit.clear"), t("spycraft.locator.edit.clearConfirm"))) return;
		await hideLocation();
		await setMissionLocation(null);
		return this.close();
	}

	/** @override */
	async _onClose(options) {
		if (this.#frame !== null) cancelAnimationFrame(this.#frame);
		this.#frame = null;
		this.#observer?.disconnect();
		this.#observer = null;
		this.#renderer = null;
		await super._onClose?.(options);
	}
}
