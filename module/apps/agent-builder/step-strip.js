/**
 * The builder's step strip on one line (styles/builder.css). A strip too narrow for every step's number and name drops
 * the numbers (the strip runs in the book's order anyway), then the names of all but the open step, which keep their
 * icon, their status and a tooltip. A name only hidden (sr-only) stays the button's name to a screen reader. It is
 * measured, not set at fixed widths, so it holds for Chapter 1's ten steps, a level's seven and any language's names.
 */

import { watchWidth } from "../../sheets/actor-sheets.js";

/** The strip's class while its numbers are dropped. */
const COMPACT = "spycraft-builder__rail--compact";

/**
 * Lay the strip out: everything first, then fewer words for as long as its steps wrap to a second row.
 * @param {HTMLElement} rail The builder's `.spycraft-builder__rail`.
 */
export function fitStepStrip(rail) {
	const list = rail.querySelector(".spycraft-builder__steps");
	if (!list) return;
	const labels = [...list.querySelectorAll(".spycraft-builder__step-button:not(.spycraft-builder__step-button--current) .spycraft-builder__step-label")];
	rail.classList.remove(COMPACT);
	for (const label of labels) label.classList.remove("sr-only");
	// The steps wrap (flex-wrap) when their words don't fit, so a last step lower than the first is a strip too narrow.
	const wraps = () => list.children.length > 1 && list.lastElementChild.offsetTop > list.firstElementChild.offsetTop;
	if (!wraps()) return;
	rail.classList.add(COMPACT);
	if (!wraps()) return;
	for (const label of labels) label.classList.add("sr-only");
}

/**
 * Keep the strip fitted as the window's width changes. The strip is drawn afresh with each render. The window is
 * watched, not the strip: refitting changes the strip's height, which would set its own observer off again.
 * @param {HTMLElement} root The builder's element.
 * @returns {ResizeObserver|null} To disconnect on the next render or the close.
 */
export function watchStepStrip(root) {
	const rail = root.querySelector(".spycraft-builder__rail");
	const list = rail?.querySelector(".spycraft-builder__steps");
	return list ? watchWidth(root, () => fitStepStrip(rail), { now: true }) : null;
}
