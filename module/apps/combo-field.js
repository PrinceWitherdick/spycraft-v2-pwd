/**
 * A text field with a list of its own: pick an entry or type anything. Unlike a `<datalist>`, whose list the browser cuts
 * to what the field already holds, the arrow and Down show every entry, the one held marked; typing narrows the list to
 * the entries holding what's typed. Choosing an entry fills the field and sends its `change`, so a sheet saves it as it
 * would a typed one.
 *
 * Markup (templates/actor/agent/panels/profile.hbs has one):
 *   <span class="spycraft-combo">
 *     <input type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ID" …>
 *     <button type="button" class="spycraft-combo__toggle" tabindex="-1" aria-label="…"><i class="fa-solid fa-caret-down" inert></i></button>
 *     <span class="spycraft-combo__list" id="ID" role="listbox" popover="manual">
 *       <span class="spycraft-combo__option" role="option" data-value="…">…</span>…
 *     </span>
 *   </span>
 *
 * The entries may stand in groups under captions, a group hidden while typing leaves none of its entries
 * (templates/actor/gm-toolkit/campaign.hbs has them):
 *   <span class="spycraft-combo__group" role="group" aria-labelledby="CAPTION">
 *     <span class="spycraft-combo__caption" id="CAPTION">…</span>
 *     <span class="spycraft-combo__option" role="option" data-value="…">…</span>…
 *   </span>
 *
 * An entry with `data-search` is found by every word typed in that text, and typing marks the first one found for Enter
 * (module/apps/search-select.js).
 *
 * The list opens in the page's top layer, so no window's scroll box clips it (module/apps/anchored-popover.js). Listeners
 * sit on the document once, so a redrawn sheet needs nothing wired again.
 */

import { matchesSearch, searchIndex } from "../rules/catalog.js";
import { placeVertically, shutPopovers } from "./anchored-popover.js";

const COMBO = ".spycraft-combo";
const FIELD = `${COMBO} > input[role=combobox]`;
/** The gap between the field and its list, in CSS pixels. */
const GAP = 2;

/** The combos whose list is open. */
const openCombos = new Set();

/** @param {Element} combo @returns {{field: HTMLInputElement, list: HTMLElement, options: HTMLElement[]}} */
function parts(combo) {
	const field = combo.querySelector(":scope > input");
	const list = combo.querySelector(":scope > .spycraft-combo__list");
	return { field, list, options: [...list.querySelectorAll("[role=option]")] };
}

/** @param {HTMLElement} list @returns {boolean} */
const isOpen = (list) => list.matches(":popover-open");

/**
 * Show the list under the field (over it, where there's no room below).
 * @param {Element} combo
 * @param {boolean} all Every entry, as the arrow and Down show it; else those holding what's typed.
 */
function open(combo, all) {
	const { field, list, options } = parts(combo);
	const typed = field.value.trim().toLocaleLowerCase();
	let shown = 0;
	for (const [index, option] of options.entries()) {
		option.id ||= `${list.id}-${index}`;
		const found = option.dataset.search ? matchesSearch(searchIndex(option.dataset.search), typed) : option.dataset.value.toLocaleLowerCase().includes(typed);
		const hidden = !all && typed !== "" && !found;
		option.hidden = hidden;
		option.setAttribute("aria-selected", String(option.dataset.value === field.value));
		if (!hidden) shown++;
	}
	for (const group of list.querySelectorAll(".spycraft-combo__group")) group.hidden = !group.querySelector("[role=option]:not([hidden])");
	if (!shown) return close(combo);
	if (!isOpen(list)) list.showPopover();
	openCombos.add(combo);
	field.setAttribute("aria-expanded", "true");
	const rect = field.getBoundingClientRect();
	list.style.minWidth = `${rect.width}px`;
	list.style.left = `${rect.left}px`;
	placeVertically(list, rect, { gap: GAP });
	setActive(combo, options.find((option) => !option.hidden && option.dataset.value === field.value)
		?? (all || !typed ? null : options.find((option) => !option.hidden && option.dataset.search)) ?? null);
}

/** @param {Element} combo */
function close(combo) {
	const { field, list } = parts(combo);
	if (isOpen(list)) list.hidePopover();
	openCombos.delete(combo);
	field.setAttribute("aria-expanded", "false");
	setActive(combo, null);
}

/** Mark the entry the keys are on. @param {Element} combo @param {HTMLElement|null} option */
function setActive(combo, option) {
	const { field, options } = parts(combo);
	for (const entry of options) entry.classList.toggle("spycraft-combo__option--active", entry === option);
	if (option) {
		field.setAttribute("aria-activedescendant", option.id);
		option.scrollIntoView({ block: "nearest" });
	} else field.removeAttribute("aria-activedescendant");
}

/** Fill the field with an entry and send its change. @param {Element} combo @param {HTMLElement} option */
function choose(combo, option) {
	const { field } = parts(combo);
	close(combo);
	if (field.value === option.dataset.value) return;
	field.value = option.dataset.value;
	field.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Move the keys' mark by `step` among the shown entries. @param {Element} combo @param {number} step */
function move(combo, step) {
	const { options } = parts(combo);
	const shown = options.filter((option) => !option.hidden);
	if (!shown.length) return;
	const at = shown.findIndex((option) => option.classList.contains("spycraft-combo__option--active"));
	const next = at < 0 ? (step > 0 ? 0 : shown.length - 1) : (at + step + shown.length) % shown.length;
	setActive(combo, shown[next]);
}

/** Close every open list but the one in `keep`. @param {Element|null} [keep] */
function closeOthers(keep = null) {
	for (const combo of [...openCombos]) if (combo !== keep) close(combo);
}

/** Called during init: the document's listeners. */
export function registerComboFields() {
	// The arrow and the entries take the press without taking the field's focus.
	document.addEventListener("pointerdown", (event) => {
		const toggle = event.target.closest?.(`${COMBO} > .spycraft-combo__toggle`);
		const option = event.target.closest?.(`${COMBO} [role=option]`);
		if (toggle || option) event.preventDefault();
		else if (!event.target.closest?.(".spycraft-combo__list")) closeOthers(event.target.closest?.(COMBO) ?? null);
	}, true);
	document.addEventListener("click", (event) => {
		const toggle = event.target.closest?.(`${COMBO} > .spycraft-combo__toggle`);
		const option = event.target.closest?.(`${COMBO} [role=option]`);
		if (option) {
			event.preventDefault();
			choose(option.closest(COMBO), option);
		} else if (toggle) {
			event.preventDefault();
			const combo = toggle.closest(COMBO);
			const { field, list } = parts(combo);
			if (isOpen(list)) close(combo);
			else {
				field.focus();
				open(combo, true);
			}
		}
	});
	document.addEventListener("input", (event) => {
		if (event.target.matches?.(FIELD)) open(event.target.closest(COMBO), false);
	});
	document.addEventListener("focusout", (event) => {
		if (!event.target.matches?.(FIELD)) return;
		const combo = event.target.closest(COMBO);
		if (!combo.contains(event.relatedTarget)) close(combo);
	});
	// In the capture phase, so an Escape that closes a list doesn't also close the window.
	window.addEventListener("keydown", (event) => {
		if (!event.target.matches?.(FIELD)) return;
		const combo = event.target.closest(COMBO);
		const { list, options } = parts(combo);
		const opened = isOpen(list);
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			if (!opened) open(combo, true);
			else if (event.altKey) close(combo);
			else move(combo, event.key === "ArrowDown" ? 1 : -1);
		} else if (event.key === "Enter" && opened) {
			const active = options.find((option) => option.classList.contains("spycraft-combo__option--active"));
			close(combo);
			if (active) {
				event.preventDefault();
				event.stopImmediatePropagation();
				choose(combo, active);
			}
		}
	}, true);
	// Escape closes the field's list and not the window; resizing the screen closes every list.
	shutPopovers({
		escape: (event) => {
			if (!event.target.matches?.(FIELD)) return false;
			const combo = event.target.closest(COMBO);
			if (!isOpen(parts(combo).list)) return false;
			close(combo);
			return true;
		},
		all: closeOthers
	});
	// A list stays by its field: scrolling the page under it closes it.
	window.addEventListener("scroll", (event) => {
		if (!event.target.closest?.(".spycraft-combo__list")) closeOthers();
	}, true);
}
