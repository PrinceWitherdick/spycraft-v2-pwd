import { t } from "../i18n.js";
import {
	CATALOG_SOURCES, buildFacetGroups, catalogSource, changesRow, isRowHidden, matchesSearch, mergeRows, sourceForType, toggleChip
} from "../rules/catalog.js";
import { SYSTEM_ID, packId, templatePath } from "../system-id.js";
import { SOURCE_ROWS, catalogRow } from "./catalog-sources.js";
import { SingletonApp } from "./SingletonApp.js";

/** The world changes that can change a list. */
const WORLD_HOOKS = ["createItem", "updateItem", "deleteItem", "createActor", "updateActor", "deleteActor"];

/**
 * One window for looking through the system's compendiums, after Stonetop's catalogue browser: a
 * tab per list (module/rules/catalog.js), a search box, filter chips, and a row per entry. A row
 * opens its entry's sheet when clicked, and drags as the entry itself, the same `{type, uuid}` a
 * sidebar drag sends, so an agent's or NPC's sheet takes a weapon from here as it would from the
 * compendium, and the canvas places an NPC's token.
 *
 * Each list is read once per window and kept; switching tabs redraws from that copy, and the
 * filters and search hide rows in place, so the list keeps its scroll and the search box its text.
 * The GC's own material, the NPCs and agencies, is hidden from players.
 */
export class CatalogBrowser extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-catalog`,
		classes: ["spycraft", "spycraft-catalog"],
		window: { title: "spycraft.catalog.title", icon: "fa-solid fa-magnifying-glass", resizable: true },
		position: { width: 760, height: 680 },
		actions: {
			pickSource: CatalogBrowser.#onPickSource,
			toggleChip: CatalogBrowser.#onToggleChip,
			openRow: CatalogBrowser.#onOpenRow,
			clearFilters: CatalogBrowser.#onClearFilters
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/catalog.hbs"), scrollable: [".spycraft-catalog__list"] }
	};

	/**
	 * Open the browser, or bring it forward, on a list if one is named.
	 * @param {{source?: string}} [context]
	 */
	static open({ source } = {}) {
		const app = this.instance ?? new this();
		const moved = app.selectSource(source);
		// An open window on the same list isn't redrawn, so it keeps its place.
		if (app.rendered && !moved) return app.bringToFront();
		return app.render({ force: true });
	}

	/** @type {string} The list on screen. */
	#source = this.#sources()[0]?.key ?? "";

	/** @type {Record<string, Record<string, string>>} The chosen chip in each group, by list. */
	#active = {};

	/** @type {string} What's typed in the search box; it follows the viewer from list to list. */
	#query = "";

	/** @type {Map<string, Promise<object[]>>} Each list's rows, once read. */
	#rows = new Map();

	/** @type {[string, number][]} The world hooks followed while the window is open, with their ids. */
	#worldHooks = [];

	/** The lists this user may see. */
	#sources() {
		return CATALOG_SOURCES.filter((source) => !source.gcOnly || game.user.isGM);
	}

	/**
	 * Show another list.
	 * @param {string} [key]
	 * @returns {boolean} Whether that changed the list on screen.
	 */
	selectSource(key) {
		if (!key || key === this.#source || !this.#sources().some((source) => source.key === key)) return false;
		this.#source = key;
		return true;
	}

	/** @returns {string} The list on screen. */
	get source() {
		return this.#source;
	}

	/**
	 * A list's rows, read once and kept. A read that fails is forgotten, so the next try reads again.
	 * @param {string} key
	 * @returns {Promise<object[]>}
	 */
	rowsFor(key) {
		if (!this.#rows.has(key)) {
			const reading = loadRows(key).catch((error) => {
				if (this.#rows.get(key) === reading) this.#rows.delete(key);
				throw error;
			});
			this.#rows.set(key, reading);
		}
		return this.#rows.get(key);
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const source = catalogSource(this.#source);
		const rows = await this.rowsFor(source.key);
		const active = this.#activeFor(source.key);
		const counts = await Promise.all(this.#sources().map((entry) =>
			(this.#rows.has(entry.key) ? this.rowsFor(entry.key).then((list) => list.length, () => null) : null)));
		return Object.assign(context, {
			sources: this.#sources().map((entry, index) => ({
				key: entry.key,
				icon: entry.icon,
				label: t(`spycraft.catalog.sources.${entry.key}`),
				active: entry.key === source.key,
				// Lists not opened yet show no count, rather than being read just to be counted.
				count: counts[index],
				hasCount: counts[index] !== null
			})),
			groups: buildFacetGroups(SOURCE_ROWS[source.key].groups(), rows, active),
			rows: rows.map((row) => ({ ...row, hidden: this.#hides(row, active) })),
			query: this.#query,
			searchLabel: t("spycraft.catalog.search", { list: t(`spycraft.catalog.sources.${source.key}`) }),
			dragHint: t(source.documentName === "Actor" ? "spycraft.catalog.dragActor" : "spycraft.catalog.dragItem")
		});
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// On the window, which lasts across renders; its contents are redrawn each time.
		this.element.addEventListener("input", (event) => {
			if (!event.target.matches(".spycraft-catalog__search")) return;
			this.#query = event.target.value;
			this.#applyFilters();
		});
		this.element.addEventListener("change", (event) => {
			const select = event.target.closest(".spycraft-catalog__select");
			if (!select) return;
			this.#active[this.#source] = { ...this.#activeFor(this.#source), [select.dataset.group]: select.value };
			this.#applyFilters();
		});
		// Core's own drag data, so every drop target that takes a sidebar drag takes one from here.
		this.element.addEventListener("dragstart", (event) => {
			const row = event.target.closest?.(".spycraft-catalog__row[data-uuid]");
			if (!row) return;
			event.dataTransfer.setData("text/plain", JSON.stringify({ type: row.dataset.documentName, uuid: row.dataset.uuid }));
			event.dataTransfer.effectAllowed = "copy";
		});
		// A row is a button, so Enter opens it too.
		this.element.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || !event.target.matches(".spycraft-catalog__row")) return;
			event.preventDefault();
			openEntry(event.target.dataset.uuid);
		});
		this.#worldHooks = WORLD_HOOKS.map((hook) => [hook, Hooks.on(hook, (document, changed) =>
			this.#onWorldChange(document, hook.startsWith("update") ? changed : null))]);
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#updateCount();
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		for (const [hook, id] of this.#worldHooks) Hooks.off(hook, id);
		this.#worldHooks = [];
	}

	/** @returns {Record<string, string>} The chosen chips for a list. */
	#activeFor(key) {
		return (this.#active[key] ??= {});
	}

	/** Whether the filters or the search hide a row. */
	#hides(row, active) {
		return isRowHidden(row, active) || !matchesSearch(row.search, this.#query);
	}

	/** Show and hide rows, and mark the chosen chips, without redrawing the list. */
	async #applyFilters() {
		const rows = await this.rowsFor(this.#source);
		const active = this.#activeFor(this.#source);
		const byKey = rowsByKey(rows);
		for (const chip of this.element.querySelectorAll(".spycraft-catalog__chip")) {
			const chosen = (active[chip.dataset.group] ?? "") === chip.dataset.key;
			chip.classList.toggle("active", chosen);
			chip.setAttribute("aria-pressed", String(chosen));
		}
		for (const select of this.element.querySelectorAll(".spycraft-catalog__select")) {
			select.value = active[select.dataset.group] ?? "";
			select.classList.toggle("active", Boolean(select.value));
		}
		for (const element of this.element.querySelectorAll(".spycraft-catalog__row")) {
			const row = byKey.get(element.dataset.key);
			element.hidden = Boolean(row) && this.#hides(row, active);
		}
		this.#updateCount();
	}

	/** "12 of 549 weapons", counted from what's on screen, and the empty line when nothing is. */
	#updateCount() {
		const rows = [...this.element.querySelectorAll(".spycraft-catalog__row")];
		const shown = rows.filter((row) => !row.hidden).length;
		const count = this.element.querySelector(".spycraft-catalog__count");
		if (count) {
			count.textContent = shown === rows.length
				? t("spycraft.catalog.count", { total: rows.length })
				: t("spycraft.catalog.countOf", { shown, total: rows.length });
		}
		const filtered = Object.values(this.#activeFor(this.#source)).some(Boolean) || Boolean(this.#query.trim());
		this.element.querySelector(".spycraft-catalog__clear")?.toggleAttribute("disabled", !filtered);
		this.element.querySelector(".spycraft-catalog__empty")?.toggleAttribute("hidden", shown > 0);
	}

	/**
	 * A world document was made, changed or deleted: forget the list it belongs in, and redraw if
	 * that list is on screen. Embedded items and token actors are in no list, and a change no row
	 * shows leaves the list as it is.
	 * @param {foundry.abstract.Document} document
	 * @param {object|null} changed An update's changes; null when it was made or deleted.
	 */
	#onWorldChange(document, changed) {
		if (document.parent || document.pack || document.isToken) return;
		const source = sourceForType(document.documentName, document.type);
		if (!source || !this.#rows.has(source.key)) return;
		if (changed && !changesRow(changed, SOURCE_ROWS[source.key].fields)) return;
		this.#rows.delete(source.key);
		if (this.rendered && source.key === this.#source) this.#redraw();
	}

	/** One edit can arrive as several updates, so they share a redraw. */
	#redraw = foundry.utils.debounce(() => this.rendered && this.render(), 150);

	/** @this {CatalogBrowser} */
	static #onPickSource(_event, target) {
		if (this.selectSource(target.dataset.source)) this.render();
	}

	/** @this {CatalogBrowser} */
	static #onToggleChip(_event, target) {
		this.#active[this.#source] = toggleChip(this.#activeFor(this.#source), target.dataset.group, target.dataset.key);
		this.#applyFilters();
	}

	/** @this {CatalogBrowser} */
	static #onClearFilters() {
		this.#active[this.#source] = {};
		this.#query = "";
		const search = this.element.querySelector(".spycraft-catalog__search");
		if (search) search.value = "";
		this.#applyFilters();
	}

	/** @this {CatalogBrowser} */
	static #onOpenRow(_event, target) {
		return openEntry(target.dataset.uuid);
	}
}

/** Open an entry's sheet; the browser only summarizes. */
async function openEntry(uuid) {
	const document = uuid ? await fromUuid(uuid) : null;
	return document?.sheet?.render({ force: true });
}

/** Each list's rows by key, made once per read of the list rather than on every keystroke. */
const rowIndexes = new WeakMap();

/**
 * @param {object[]} rows A list's rows, as loadRows reads them.
 * @returns {Map<string, object>}
 */
function rowsByKey(rows) {
	if (!rowIndexes.has(rows)) rowIndexes.set(rows, new Map(rows.map((row) => [row.key, row])));
	return rowIndexes.get(rows);
}

/**
 * Read a list: its compendiums' entries this user can see, and the world's documents of its types.
 * @param {string} key
 * @returns {Promise<object[]>}
 */
async function loadRows(key) {
	const source = catalogSource(key);
	const { fields } = SOURCE_ROWS[key];
	// The compendiums are read together, each index a round trip to the server.
	const packs = await Promise.all(Object.entries(source.packs).map(async ([name, types]) => {
		const pack = game.packs.get(packId(name));
		if (!pack?.visible) return [];
		const index = await pack.getIndex({ fields });
		return [...index].filter((entry) => types.includes(entry.type))
			.map((entry) => catalogRow(key, { ...entry, uuid: entry.uuid ?? pack.getUuid(entry._id), system: entry.system ?? {}, world: false }));
	}));
	const packed = packs.flat();
	const collection = source.documentName === "Actor" ? game.actors : game.items;
	const world = collection
		.filter((document) => source.worldTypes.includes(document.type) && document.visible)
		.map((document) => catalogRow(key, {
			name: document.name, img: document.img, uuid: document.uuid, type: document.type, system: document.system, world: true
		}));
	return mergeRows(world, packed).map((row) => ({ ...row, documentName: source.documentName }));
}
