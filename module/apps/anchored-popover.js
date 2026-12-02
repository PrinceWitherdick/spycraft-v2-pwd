/**
 * What the system's popovers share: each is drawn in the page's top layer, so no window clips it, dropped from what it
 * belongs to (a drop panel's button, module/apps/drop-panel.js; a combo field's text field, module/apps/combo-field.js).
 * It stands under that at a gap, or over it where it only fits there; an Escape that shuts it doesn't also close the
 * window under it; and resizing the screen shuts it, since it no longer stands by what it dropped from.
 */

/**
 * Set a shown popover's top: under its anchor at `gap`, or over it when it doesn't fit below and there's more room
 * above, and within `margin` of the screen's top and bottom. Its left or right is the caller's.
 * @param {HTMLElement} popover Shown, so it has a size.
 * @param {DOMRect} anchor The box of what it drops from.
 * @param {{gap: number, margin?: number}} spacing In CSS pixels.
 */
export function placeVertically(popover, anchor, { gap, margin = 0 }) {
	const height = popover.offsetHeight;
	const below = document.documentElement.clientHeight - margin - anchor.bottom - gap;
	const above = anchor.top - gap - margin;
	popover.style.top = `${height > below && above > below ? Math.max(anchor.top - gap - height, margin) : anchor.bottom + gap}px`;
}

/**
 * Called during init for each kind of popover: Escape shuts the open one, caught in the capture phase so the window
 * under it doesn't close too, and resizing the screen shuts every one.
 * @param {object} shut
 * @param {(event: KeyboardEvent) => boolean} shut.escape Shut the popover this Escape is for, if one is open; whether it did.
 * @param {() => void} shut.all Shut every open one.
 */
export function shutPopovers({ escape, all }) {
	window.addEventListener("keydown", (event) => {
		if (event.key !== "Escape" || !escape(event)) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	}, true);
	window.addEventListener("resize", () => all());
}
