/**
 * A long list you can type in (M217): a `<select data-search-select>`, such as every check of every skill, drawn as a
 * text field over the same list (module/apps/combo-field.js). Typing narrows it to the entries holding every word typed,
 * in the entry or its group's caption, so "acro jump" finds Acrobatics' Jump. The select stays under it and holds the
 * value, so a form reads it and a listener hears its `change` as before. Words left in the field choose the entry the list
 * marks, the first that holds them. Words that name none put the field back on its entry and say so, and the press that
 * left the field does nothing, so a button never acts on an entry the user meant to change.
 *
 * The list is built when the field is first used, since the Group Check window has a list for every character.
 */

import { t, warn } from "../i18n.js";
import { firstMatch, uniqueLabels } from "../rules/search-text.js";

const SELECT = "select[data-search-select]";
/** Numbers the lists, for their fields' aria-controls. */
let lists = 0;

/** @param {HTMLSelectElement} select @returns {{option: HTMLOptionElement, group: string, label: string}[]} */
function entriesOf(select) {
	const entries = [...select.options].map((option) => ({
		option, group: option.parentElement.tagName === "OPTGROUP" ? option.parentElement.label : "", label: option.textContent.trim()
	}));
	const labels = uniqueLabels(entries);
	return entries.map((entry, index) => ({ ...entry, label: labels[index] }));
}

/** @param {string} className @param {Record<string, string>} [attributes] @returns {HTMLElement} */
function span(className, attributes = {}) {
	const element = document.createElement("span");
	element.className = className;
	for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
	return element;
}

/**
 * Fill a combo's list from its select's options, each group under its caption.
 * @param {HTMLElement} list
 * @param {{option: HTMLOptionElement, group: string, label: string}[]} entries
 */
function fillList(list, entries) {
	let group = null;
	let holder = list;
	for (const entry of entries) {
		if (entry.group !== group) {
			group = entry.group;
			holder = list;
			if (group) {
				const caption = span("spycraft-combo__caption", { id: `${list.id}-group-${list.children.length}` });
				caption.textContent = group;
				holder = span("spycraft-combo__group", { role: "group", "aria-labelledby": caption.id });
				holder.append(caption);
				list.append(holder);
			}
		}
		const row = span("spycraft-combo__option", { role: "option" });
		row.dataset.value = entry.label;
		row.dataset.search = `${group ?? ""} ${entry.label}`;
		row.textContent = entry.label;
		holder.append(row);
	}
}

/** Let the press under way, if there is one, do nothing: its click is stopped, unless it's on a window's title bar. */
function dropPress() {
	const events = ["pointerdown", "keydown"];
	const stop = () => {
		window.removeEventListener("click", drop, true);
		for (const name of events) window.removeEventListener(name, stop, true);
	};
	const drop = (event) => {
		stop();
		if (event.target.closest?.(".window-header")) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	};
	window.addEventListener("click", drop, true);
	for (const name of events) window.addEventListener(name, stop, true);
}

/**
 * Draw one select as a field to type in.
 * @param {HTMLSelectElement} select
 */
function enhance(select) {
	if (select.dataset.searchSelect === "on") return;
	select.dataset.searchSelect = "on";
	const combo = span("spycraft-combo spycraft-search-select");
	for (const name of [...select.classList]) combo.classList.add(name);
	// What shows and hides the select by the form's other choices does so for the field.
	if (select.dataset.modes) combo.dataset.modes = select.dataset.modes;
	if (select.dataset.kinds) combo.dataset.kinds = select.dataset.kinds;
	const list = span("spycraft-combo__list", { id: `spycraft-search-select-${++lists}`, role: "listbox", popover: "manual" });
	const field = document.createElement("input");
	Object.assign(field, { type: "text", autocomplete: "off", placeholder: select.dataset.placeholder || t("spycraft.searchSelect.placeholder"), disabled: select.disabled, autofocus: select.autofocus });
	for (const [name, value] of Object.entries({ role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": list.id })) field.setAttribute(name, value);
	const label = select.getAttribute("aria-label");
	if (label) field.setAttribute("aria-label", label);
	// The select's label now names the field.
	if (select.id) {
		field.id = select.id;
		select.removeAttribute("id");
	}
	const toggle = document.createElement("button");
	Object.assign(toggle, { type: "button", className: "spycraft-combo__toggle", tabIndex: -1, innerHTML: "<i class=\"fa-solid fa-caret-down\" inert></i>" });
	toggle.setAttribute("aria-label", t("spycraft.searchSelect.show"));
	const focused = document.activeElement === select || (select.autofocus && document.activeElement === document.body);
	select.replaceWith(combo);
	select.tabIndex = -1;
	combo.append(field, toggle, list, select);

	let entries = null;
	const read = () => (entries ??= entriesOf(select));
	const held = () => read().find(({ option }) => option.selected)?.label ?? "";
	const show = () => { field.value = held(); };
	const settle = () => {
		const typed = field.value.trim();
		const found = firstMatch(read(), typed);
		if (found && !found.option.selected) {
			select.value = found.option.value;
			select.dispatchEvent(new Event("change", { bubbles: true }));
		}
		show();
		if (document.activeElement === field) field.select();
		if (found || typed === field.value) return;
		warn(typed ? "spycraft.searchSelect.none" : "spycraft.searchSelect.empty", { typed, entry: field.value });
		dropPress();
	};
	field.addEventListener("focus", () => {
		if (!list.firstChild) fillList(list, read());
		// Typing replaces the entry shown rather than adding to it.
		field.select();
	});
	// A press in the field still in use drops that selection once its click is over, so it's made again while the entry
	// stands there whole.
	field.addEventListener("click", () => setTimeout(() => {
		if (field.selectionStart === field.selectionEnd && field.value === held()) field.select();
	}));
	field.addEventListener("change", (event) => {
		// The field has no value of its own to save: the select sends the change.
		event.stopPropagation();
		settle();
	});
	field.addEventListener("keydown", (event) => {
		// An open list takes Enter for the entry it marks (combo-field.js). With none open, words not chosen yet are settled
		// first, and the form waits for another Enter.
		if (event.key !== "Enter" || field.value === held()) return;
		event.preventDefault();
		event.stopPropagation();
		settle();
	});
	// Its value set by the form's own code.
	select.addEventListener("change", show);
	show();
	if (focused) field.focus();
}

/** Called during init: every window's marked lists, as it's drawn. */
export function registerSearchSelects() {
	Hooks.on("renderApplicationV2", (_app, element) => {
		for (const select of element?.querySelectorAll?.(SELECT) ?? []) enhance(select);
	});
}
