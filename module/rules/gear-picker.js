import { isRowHidden, matchesSearch } from "./catalog.js";

/**
 * A gear pick by type and name, which is how a held item is matched to the picker's entry for it.
 * @param {string} type
 * @param {string} name
 * @returns {string}
 */
export const heldKey = (type, name) => `${type}|${String(name).toLowerCase()}`;

/**
 * Held items by their heldKey, each name's in the order held.
 * @param {{type: string, name: string}[]} items
 * @returns {Map<string, object[]>}
 */
export function heldByKey(items) {
	return Map.groupBy(items, (item) => heldKey(item.type, item.name));
}

/**
 * The names the catalogue lists at more than one Caliber, as a resource is, a row per Caliber (p232; F-057).
 * @param {{type: string, name: string, caliber?: number}[]} entries
 * @returns {Set<string>} Their heldKeys.
 */
export function caliberRowNames(entries) {
	const calibers = new Map();
	for (const entry of entries) {
		const key = heldKey(entry.type, entry.name);
		calibers.set(key, (calibers.get(key) ?? new Set()).add(Number(entry.caliber)));
	}
	return new Set([...calibers].filter(([, seen]) => seen.size > 1).map(([key]) => key));
}

/**
 * The item held for a picker's entry (F-057). A name the catalogue lists at several Calibers (`caliberRows`, from
 * caliberRowNames) is held only at the entry's own; any other is held whatever Caliber the item has come to, as an
 * item whose Caliber was edited, or whose entry the packs changed since, is still the one taken.
 * @param {Map<string, object[]>} held heldByKey's.
 * @param {{type: string, name: string, caliber?: number, caliberRows?: boolean}} entry
 * @returns {object|undefined}
 */
export function heldFor(held, entry) {
	const items = held.get(heldKey(entry.type, entry.name)) ?? [];
	const caliber = Number(entry.caliber);
	if (!Number.isFinite(caliber)) return items[0];
	return items.find((item) => Number(item.system?.caliber) === caliber) ?? (entry.caliberRows ? undefined : items[0]);
}

/**
 * One of a picker row's buttons, for a source a pick can be held under. It's pressed when the item is held there.
 * @param {string} source
 * @param {string} label
 * @param {{id: string, system: {pick: {source: string}}}|undefined} item The item held for this entry, if any.
 * @param {(pressed: boolean) => string} tooltip
 * @returns {{source: string, label: string, pressed: boolean, tooltip: string, itemId: string}}
 */
export function pickButton(source, label, item, tooltip) {
	const pressed = item?.system.pick.source === source;
	return { source, label, pressed, tooltip: tooltip(pressed), itemId: item?.id ?? "" };
}

/**
 * The button that takes one more of an item already held: it names no item, so its host makes a new one.
 * @param {string} source
 * @param {string} label
 * @param {string} tooltip
 * @returns {{source: string, label: string, pressed: boolean, tooltip: string, itemId: string}}
 */
export const anotherButton = (source, label, tooltip) => ({ source, label, pressed: false, tooltip, itemId: "" });

/**
 * The gear picker's tabs and filtering (module/apps/GearPicker.js). No Foundry globals.
 *
 * The book lists what a pick buys by kind (Chapter 4, p217–227): the gear categories by their
 * letters (p213), kits and gadgets, weapons, armor and vehicles. Each of those is one tab, so no
 * list runs to hundreds of rows. A tab's `list` names the catalog browser's list
 * (module/apps/catalog-sources.js) whose filter groups it offers, and `groups` names which of
 * them. A gear tab keeps only the Caliber, because its own kind is the tab.
 */
export const GEAR_PICKER_TABS = Object.freeze([
	{ key: "weapons", icon: "fa-solid fa-gun", list: "weapons", groups: ["proficiency", "weaponType", "caliber"] },
	{ key: "armor", icon: "fa-solid fa-shield-halved", list: "armor", groups: ["armorType", "caliber"] },
	{ key: "electronic", icon: "fa-solid fa-microchip", list: "gear", groups: ["caliber"] },
	{ key: "security", icon: "fa-solid fa-lock", list: "gear", groups: ["caliber"] },
	{ key: "tradecraft", icon: "fa-solid fa-user-secret", list: "gear", groups: ["caliber"] },
	{ key: "resource", icon: "fa-solid fa-briefcase", list: "gear", groups: ["caliber"] },
	{ key: "kits", icon: "fa-solid fa-toolbox", list: "gear", groups: ["caliber"] },
	{ key: "gadgets", icon: "fa-solid fa-wand-magic-sparkles", list: "gear", groups: ["caliber"] },
	{ key: "vehicles", icon: "fa-solid fa-car-side", list: "vehicles", groups: ["vehicleType", "caliber"] }
]);

/** The tab for each gear category letter (p213). */
const CATEGORY_TABS = Object.freeze({ E: "electronic", G: "gadgets", R: "resource", S: "security", T: "tradecraft", V: "vehicles", W: "weapons" });

/** The tab for each item type that's no plain gear. */
const TYPE_TABS = Object.freeze({ weapon: "weapons", armor: "armor", vehicle: "vehicles", kit: "kits", mechanism: "gadgets" });

/**
 * The tab an entry is listed under.
 * @param {string} type The item type.
 * @param {string} [category] A gear item's category letter.
 * @returns {string} One of GEAR_PICKER_TABS' keys. Gear with no known category goes under Tradecraft.
 */
export function pickerTab(type, category = "") {
	if (type === "gear") return CATEGORY_TABS[category] ?? "tradecraft";
	return TYPE_TABS[type] ?? "tradecraft";
}

/**
 * Whether the picker shows an entry. An entry the agent holds always shows, so it can be put back
 * from its row even when nothing else of its size would fit.
 * @param {{facets?: object, search: string}} row The entry's catalog row.
 * @param {{fits: boolean, held: boolean}} state
 * @param {{query?: string, active?: Record<string, string>, fitsOnly?: boolean}} filter
 * @returns {boolean}
 */
export function pickerRowShown(row, state, { query = "", active = {}, fitsOnly = false } = {}) {
	if (isRowHidden(row, active) || !matchesSearch(row.search, query)) return false;
	return !fitsOnly || state.fits || state.held;
}
