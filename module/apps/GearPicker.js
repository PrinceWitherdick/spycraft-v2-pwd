import { compareText, t } from "../i18n.js";
import { buildFacetGroups, sourceForType, toggleChip } from "../rules/catalog.js";
import { kindFromName } from "../rules/gear-kinds.js";
import { GEAR_PICKER_TABS, caliberRowNames, heldKey, pickerRowShown, pickerTab } from "../rules/gear-picker.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { clearCatalogSearch, listenToCatalogControls, markFilters, openEntry, updateCatalogCount } from "./catalog-filters.js";
import { SOURCE_ROWS, catalogRow } from "./catalog-sources.js";
import { enrichOnce } from "./enrich-once.js";
import { pickCatalog } from "./pack-entries.js";
import { weaponKindArt } from "../importer/book-art.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The index fields the picker's rows read: those of every catalog list a tab draws its rows from. */
const GEAR_ROW_FIELDS = Object.freeze([...new Set(GEAR_PICKER_TABS.flatMap((tab) => SOURCE_ROWS[tab.list].fields))]);

/** @type {import("./catalog-filters.js").CatalogControls} */
const CONTROLS = Object.freeze({
	row: ".spycraft-gear-picker__row",
	search: ".spycraft-gear-picker__search",
	count: ".spycraft-gear-picker__count",
	clear: ".spycraft-gear-picker__clear",
	empty: ".spycraft-gear-picker__empty"
});

/**
 * Everything a pick buys, from the compendiums and the world, as a picker's host offers it: each entry with its
 * catalog row, its tab and the kind its name says it is, by name. Hosts keep the promise while they're open, since
 * reading the packs takes a while.
 * @returns {Promise<GearPickerEntry[]>}
 */
export async function gearPickerCatalog() {
	const catalog = await pickCatalog({ world: true, fields: GEAR_ROW_FIELDS });
	// A name listed at several Calibers is held only at the row's own (heldFor).
	const caliberRows = caliberRowNames(catalog);
	return catalog
		.map((entry) => ({
			...entry,
			caliberRows: caliberRows.has(heldKey(entry.type, entry.name)),
			row: catalogRow(sourceForType("Item", entry.type).key, entry),
			tab: pickerTab(entry.type, entry.system?.category),
			nameKind: kindFromName(entry.name) ?? ""
		}))
		// A name's rows by Caliber, as a resource's are (F-057).
		.sort((a, b) => compareText(a.name, b.name) || (Number(a.caliber) || 0) - (Number(b.caliber) || 0));
}

/**
 * What a gear picker is opened for: a window that lets gear be chosen, such as the character builder's gear step
 * (module/apps/AgentBuilder.js). The picker only shows and filters. The host says what fits, what's held, and what
 * a button does.
 * @typedef {object} GearPickerHost
 * @property {string} id Unique to the host, for the picker's window id.
 * @property {string} title The picker's title.
 * @property {() => Promise<GearPickerEntry[]>} catalog What may be chosen.
 * @property {() => {stateOf: (entry: GearPickerEntry) => GearPickerState, status: () => {label: string, over: boolean}[]}} state
 *   What's held now, read once per drawing. `status` is the sidebar's lines on what room is left.
 * @property {(entry: GearPickerEntry, button: {source: string, itemId: string, pressed: boolean}) => Promise<void>} choose
 *   A row's button was clicked. The host then calls the picker's `refresh`.
 */

/**
 * @typedef {object} GearPickerEntry A pickCatalog entry (module/apps/pack-entries.js) with:
 * @property {object} row Its catalog row (module/apps/catalog-sources.js catalogRow).
 * @property {string} tab Its tab (module/rules/gear-picker.js pickerTab).
 * @property {string} nameKind The gear kind its name says it is (module/rules/gear-kinds.js kindFromName), or "".
 * @property {boolean} caliberRows Whether the catalogue lists its name at several Calibers (caliberRowNames).
 */

/**
 * @typedef {object} GearPickerState
 * @property {boolean} fits Whether it still fits.
 * @property {boolean} held Whether it's held already.
 * @property {{source: string, label: string, pressed: boolean, tooltip: string, itemId: string}[]} buttons
 */

/**
 * A window for choosing gear: a tab for each kind (module/rules/gear-picker.js) down the side, with what room is left
 * under them; a search box, the catalog browser's filter chips and "only what still fits"; a row per entry with its
 * buttons; and the chosen row's details. It stays open while gear is chosen, and the host redraws it after each choice.
 * The search, the chips and the "fits" tick hide rows in place, so typing keeps its focus.
 */
export class GearPicker extends HandlebarsApplicationMixin(ApplicationV2) {
	/** @param {GearPickerHost} host */
	constructor(host, options = {}) {
		super({ ...options, id: `${SYSTEM_ID}-gear-picker-${host.id}` });
		this.host = host;
	}

	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-gear-picker"],
		window: { icon: "fa-solid fa-toolbox", resizable: true },
		position: { width: 1000, height: 700 },
		actions: {
			pickTab: GearPicker.#onPickTab,
			toggleChip: GearPicker.#onToggleChip,
			clearFilters: GearPicker.#onClearFilters,
			selectRow: GearPicker.#onSelectRow,
			choose: GearPicker.#onChoose,
			openSheet: GearPicker.#onOpenSheet
		}
	};

	static PARTS = {
		sidebar: { template: templatePath("apps/gear-picker/sidebar.hbs"), scrollable: [".spycraft-gear-picker__tabs"] },
		controls: { template: templatePath("apps/gear-picker/controls.hbs") },
		list: { template: templatePath("apps/gear-picker/list.hbs"), scrollable: [""] },
		detail: { template: templatePath("apps/gear-picker/detail.hbs"), scrollable: [""] }
	};

	/** @type {string} The tab on screen. */
	#tab = GEAR_PICKER_TABS[0].key;

	/** @type {Record<string, Record<string, string>>} The chosen chip in each group, by tab. */
	#active = {};

	/** @type {string} What's typed in the search box; it follows the viewer from tab to tab. */
	#query = "";

	/** @type {boolean} Whether only what still fits shows: at first, yes. */
	#fitsOnly = true;

	/** @type {string} The uuid of the row whose details show. */
	#selected = "";

	/**
	 * What the last drawing read.
	 * @type {{entries: GearPickerEntry[], states: Map<string, GearPickerState>, byUuid: Map<string, GearPickerEntry>, pick: object}|null}
	 */
	#view = null;

	/** Whether the next drawing scrolls the chosen row into view (showEntry). */
	#reveal = false;

	/** Descriptions already enriched, by uuid. */
	#enriched = new Map();

	/** @override */
	get title() {
		return this.host.title;
	}

	/** @returns {string} The tab on screen. */
	get tab() {
		return this.#tab;
	}

	/**
	 * Show another tab.
	 * @param {string} key
	 * @returns {boolean} Whether that changed the tab.
	 */
	selectTab(key) {
		if (key === this.#tab || !GEAR_PICKER_TABS.some((tab) => tab.key === key)) return false;
		this.#tab = key;
		return true;
	}

	/**
	 * Show one entry: its tab, its row chosen, and the search cleared so its row isn't hidden.
	 * @param {GearPickerEntry} entry
	 */
	showEntry(entry) {
		this.#tab = entry.tab;
		this.#selected = entry.uuid;
		this.#query = "";
		this.#active[entry.tab] = {};
		this.#reveal = true;
	}

	/** Draw again with what the host holds now, keeping the tab, the filters and the scroll. */
	refresh() {
		if (this.rendered) return this.render();
	}

	/** The filter on one tab. */
	#filterFor(key) {
		return { query: this.#query, active: (this.#active[key] ??= {}), fitsOnly: this.#fitsOnly };
	}

	/** Whether the filters show an entry. */
	#shows(entry, states) {
		return pickerRowShown(entry.row, states.get(entry.uuid), this.#filterFor(entry.tab));
	}

	/**
	 * The entries the filters show, and each tab's count of them, in one pass.
	 * @returns {{shown: Set<string>, counts: Map<string, number>}} The shown entries' uuids, and the counts by tab.
	 */
	#filterPass() {
		const { entries, states } = this.#view;
		const shown = new Set();
		const counts = new Map();
		for (const entry of entries) {
			if (!this.#shows(entry, states)) continue;
			shown.add(entry.uuid);
			counts.set(entry.tab, (counts.get(entry.tab) ?? 0) + 1);
		}
		return { shown, counts };
	}

	/** The chosen entry's details, from the entries and states last drawn. */
	async #selectedDetail() {
		const selected = this.#view.byUuid.get(this.#selected);
		return selected ? this.#detailContext(selected, this.#view.states.get(selected.uuid)) : null;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		// Choosing a row redraws only its details, from what the rest of the window already shows.
		if (this.#view && options.parts?.length === 1 && options.parts[0] === "detail") {
			return Object.assign(context, { detail: await this.#selectedDetail() });
		}
		// Changing tabs changes nothing held, so it redraws from the entries and states already read.
		if (!(this.#view && options.sameView)) {
			const entries = await this.host.catalog();
			const pick = this.host.state();
			const states = new Map(entries.map((entry) => [entry.uuid, pick.stateOf(entry)]));
			this.#view = { entries, states, byUuid: new Map(entries.map((entry) => [entry.uuid, entry])), pick };
		}
		const { entries, states, pick } = this.#view;
		const { shown, counts } = this.#filterPass();
		const tab = GEAR_PICKER_TABS.find((entry) => entry.key === this.#tab);
		const inTab = entries.filter((entry) => entry.tab === tab.key);
		const active = this.#filterFor(tab.key).active;
		const groups = SOURCE_ROWS[tab.list].groups().filter((group) => tab.groups.includes(group.key));
		const tabLabel = t(`spycraft.gearPicker.tabs.${tab.key}`);
		return Object.assign(context, {
			tabs: GEAR_PICKER_TABS.map((entry) => ({
				key: entry.key,
				icon: entry.icon,
				label: t(`spycraft.gearPicker.tabs.${entry.key}`),
				active: entry.key === tab.key,
				count: counts.get(entry.key) ?? 0
			})),
			status: pick.status(),
			groups: buildFacetGroups(groups, inTab.map((entry) => entry.row), active),
			query: this.#query,
			fitsOnly: this.#fitsOnly,
			searchLabel: t("spycraft.gearPicker.search", { tab: tabLabel }),
			tabLabel,
			rows: inTab.map((entry) => this.#rowContext(entry, states.get(entry.uuid), !shown.has(entry.uuid))),
			detail: await this.#selectedDetail()
		});
	}

	/** One entry's row. */
	#rowContext(entry, state, hidden) {
		const { row } = entry;
		// With every entry showing, one that wouldn't fit says so.
		// Its badge says why: no room, or above the Caliber or the Tools (F-057).
		const why = { aboveCaliber: "spycraft.gearPicker.aboveCaliber", aboveTools: "spycraft.gearPicker.aboveTools", phaseOver: "spycraft.gearPicker.phaseOver" }[state.reason];
		const flags = state.fits || state.held ? row.flags : [...row.flags, { label: t(why ?? "spycraft.gearPicker.noRoom"), mod: "bad" }];
		return {
			uuid: entry.uuid,
			title: row.title,
			img: row.img,
			flags,
			badges: row.badges,
			summary: row.summary,
			note: row.note,
			fits: state.fits,
			held: state.held,
			buttons: state.buttons,
			selected: entry.uuid === this.#selected,
			hidden
		};
	}

	/** The chosen entry's details: its badges as a list of what each is, its description, and its buttons. */
	async #detailContext(entry, state) {
		const description = await enrichOnce(this.#enriched, entry.uuid, entry.system?.description);
		return {
			uuid: entry.uuid,
			title: entry.row.title,
			img: entry.row.img,
			flags: entry.row.flags,
			stats: entry.row.badges.map((badge) => ({ label: badge.hint, value: badge.label })),
			note: entry.row.note,
			description,
			buttons: state.buttons,
			// A weapon's kind as the book draws it, when the GC imported it (module/importer/book-art.js).
			kindArt: entry.type === "weapon" ? await weaponKindArt(entry.system?.category) : null
		};
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// On the window, which lasts across renders; its contents are redrawn each time.
		listenToCatalogControls(this.element, CONTROLS, {
			onSearch: (query) => {
				this.#query = query;
				this.#applyFilters();
			},
			onSelect: (group, value) => {
				this.#active[this.#tab] = { ...this.#filterFor(this.#tab).active, [group]: value };
				this.#applyFilters();
			},
			onEnter: (uuid) => this.#select(uuid)
		});
		this.element.addEventListener("change", ({ target }) => {
			if (!target.matches(".spycraft-gear-picker__fits")) return;
			this.#fitsOnly = target.checked;
			this.#applyFilters();
		});
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#updateCount();
		if (this.#reveal) {
			this.#reveal = false;
			this.element.querySelector(".spycraft-gear-picker__row.active")?.scrollIntoView({ block: "center" });
		}
	}

	/** Show and hide rows, mark the chosen chips and count each tab again, without redrawing. */
	#applyFilters() {
		if (!this.#view) return;
		const { byUuid } = this.#view;
		markFilters(this.element, this.#filterFor(this.#tab).active);
		const { shown, counts } = this.#filterPass();
		for (const element of this.element.querySelectorAll(CONTROLS.row)) {
			element.hidden = byUuid.has(element.dataset.uuid) && !shown.has(element.dataset.uuid);
		}
		for (const count of this.element.querySelectorAll(".spycraft-gear-picker__tab-count")) count.textContent = String(counts.get(count.dataset.tab) ?? 0);
		this.#updateCount();
	}

	/** "12 of 80 entries", counted from what's on screen, and the empty line when nothing is. */
	#updateCount() {
		updateCatalogCount(this.element, CONTROLS, { active: this.#filterFor(this.#tab).active, query: this.#query });
	}

	/** Show a row's details, marking it chosen in place. */
	async #select(uuid) {
		if (!uuid) return;
		this.#selected = uuid;
		for (const row of this.element.querySelectorAll(CONTROLS.row)) {
			const chosen = row.dataset.uuid === uuid;
			row.classList.toggle("active", chosen);
			row.setAttribute("aria-current", String(chosen));
		}
		await this.render({ parts: ["detail"] });
	}

	/** @this {GearPicker} */
	static #onPickTab(_event, target) {
		if (this.selectTab(target.dataset.tab)) this.render({ sameView: true });
	}

	/** @this {GearPicker} */
	static #onToggleChip(_event, target) {
		this.#active[this.#tab] = toggleChip(this.#filterFor(this.#tab).active, target.dataset.group, target.dataset.key);
		this.#applyFilters();
	}

	/** @this {GearPicker} */
	static #onClearFilters() {
		this.#active[this.#tab] = {};
		this.#query = "";
		clearCatalogSearch(this.element, CONTROLS);
		this.#applyFilters();
	}

	/** @this {GearPicker} */
	static #onSelectRow(_event, target) {
		return this.#select(target.dataset.uuid);
	}

	/** @this {GearPicker} */
	static async #onChoose(_event, target) {
		const { uuid, source, itemId } = target.dataset;
		const entry = this.#view?.byUuid.get(uuid);
		if (!entry) return;
		target.disabled = true;
		await this.host.choose(entry, { source, itemId: itemId ?? "", pressed: target.getAttribute("aria-pressed") === "true" });
	}

	/** @this {GearPicker} */
	static #onOpenSheet(_event, target) {
		return openEntry(target.dataset.uuid);
	}
}
