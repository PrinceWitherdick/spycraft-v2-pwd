import { t } from "../i18n.js";

/**
 * What the catalog browser (module/apps/CatalogBrowser.js) and the gear picker (module/apps/GearPicker.js) share of
 * filtering a list in place: the search box, the filter chips and selects (templates/apps/catalog/filters.hbs), the
 * count, and opening a row's entry. Each window says where its own pieces are.
 *
 * @typedef {object} CatalogControls Selectors for a window's pieces.
 * @property {string} row A list row.
 * @property {string} search The search box.
 * @property {string} count The "12 of 80" line.
 * @property {string} clear The clear button.
 * @property {string} empty The line shown when no row is.
 */

/**
 * Mark the chips that are on.
 * @param {HTMLElement} root
 * @param {Record<string, string>} active The chosen chip's key in each group.
 * @param {object} [options]
 * @param {string} [options.chips] Which elements are the chips.
 * @param {(chip: HTMLElement) => string} [options.groupOf] The group a chip is in.
 */
export function markChips(root, active, { chips = ".spycraft-catalog__chip", groupOf = (chip) => chip.dataset.group } = {}) {
	for (const chip of root.querySelectorAll(chips)) {
		const chosen = (active[groupOf(chip)] ?? "") === chip.dataset.key;
		chip.classList.toggle("active", chosen);
		chip.setAttribute("aria-pressed", String(chosen));
	}
}

/**
 * Show what's chosen on the filter chips and selects.
 * @param {HTMLElement} root
 * @param {Record<string, string>} active
 */
export function markFilters(root, active) {
	markChips(root, active);
	for (const select of root.querySelectorAll(".spycraft-catalog__select")) {
		select.value = active[select.dataset.group] ?? "";
		select.classList.toggle("active", Boolean(select.value));
	}
}

/**
 * "12 of 80 entries", counted from what's on screen; the empty line when nothing is; and the clear button, live while
 * anything is filtered.
 * @param {HTMLElement} root
 * @param {CatalogControls} controls
 * @param {{active: Record<string, string>, query: string}} filter
 */
export function updateCatalogCount(root, controls, { active, query }) {
	const rows = [...root.querySelectorAll(controls.row)];
	const shown = rows.filter((row) => !row.hidden).length;
	const count = root.querySelector(controls.count);
	if (count) {
		count.textContent = shown === rows.length
			? t("spycraft.catalog.count", { total: rows.length })
			: t("spycraft.catalog.countOf", { shown, total: rows.length });
	}
	const filtered = Object.values(active).some(Boolean) || Boolean(query.trim());
	root.querySelector(controls.clear)?.toggleAttribute("disabled", !filtered);
	root.querySelector(controls.empty)?.toggleAttribute("hidden", shown > 0);
}

/**
 * Empty the search box.
 * @param {HTMLElement} root
 * @param {CatalogControls} controls
 */
export function clearCatalogSearch(root, controls) {
	const search = root.querySelector(controls.search);
	if (search) search.value = "";
}

/**
 * Follow the search box, the filter selects and Enter on a row. Call once, on the window's element, which lasts across
 * renders while its contents are redrawn.
 * @param {HTMLElement} root
 * @param {CatalogControls} controls
 * @param {object} handlers
 * @param {(query: string) => void} handlers.onSearch
 * @param {(group: string, value: string) => void} handlers.onSelect
 * @param {(uuid: string) => void} handlers.onEnter A row is a button of its own, so Enter does what a click does.
 */
export function listenToCatalogControls(root, controls, { onSearch, onSelect, onEnter }) {
	root.addEventListener("input", (event) => {
		if (event.target.matches(controls.search)) onSearch(event.target.value);
	});
	root.addEventListener("change", (event) => {
		const select = event.target.closest(".spycraft-catalog__select");
		if (select) onSelect(select.dataset.group, select.value);
	});
	root.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" || !event.target.matches(controls.row)) return;
		event.preventDefault();
		onEnter(event.target.dataset.uuid);
	});
}

/**
 * Open an entry's sheet; the lists only summarize.
 * @param {string} [uuid]
 */
export async function openEntry(uuid) {
	const document = uuid ? await fromUuid(uuid) : null;
	return document?.sheet?.render({ force: true });
}
