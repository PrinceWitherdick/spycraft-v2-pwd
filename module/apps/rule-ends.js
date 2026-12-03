/**
 * No rule hangs over a heading. A list whose rows each close on a rule leaves one under its last row, over whatever
 * heading comes next; a one-column list drops it in CSS (:last-child), but rows laid out in columns (the Settings page's
 * two columns, a grid of as many as fit) end where the layout puts them, which CSS can't select. This marks each part
 * of such a container (data-ruled-columns) with nothing drawn under it in its column (data-rule-end), and the stylesheets
 * clear its rule.
 * The layout audit's "hang" check measures it (tests/foundry/layout-audit.js).
 */

/** Containers whose parts are ruled underneath and laid out in columns: each template marks its own. */
export const RULED_COLUMNS = "[data-ruled-columns]";

const shown = (element) => !element.hidden && element.getClientRects().length > 0;

/**
 * Mark the parts of one container that end their column: no part shown after it stands below it across any of its
 * width. A part followed in its column by something else (a button under the last row) isn't an end.
 * @param {Element} container
 */
export function markContainer(container) {
	const parts = [...container.children].filter(shown).map((part) => ({ part, box: part.getBoundingClientRect() }));
	parts.forEach(({ part, box }, index) => {
		const below = parts.slice(index + 1).some((other) => other.box.top >= box.bottom - 1
			&& other.box.left < box.right - 1 && other.box.right > box.left + 1);
		part.toggleAttribute("data-rule-end", !below);
	});
	// A part hidden now (a search's) is no end; it's marked again once it's shown.
	for (const part of container.children) if (!shown(part)) part.removeAttribute("data-rule-end");
}

/**
 * Mark every ruled container under `root` now.
 * @param {ParentNode} root
 */
export function markRuleEnds(root) {
	for (const container of root.querySelectorAll(RULED_COLUMNS)) markContainer(container);
}

/**
 * Marks a container again whenever its size changes: its window is resized, its tab shown, its columns balanced again.
 * The browser also reports a container taken out of the page, which is then let go. The rules are cleared by colour,
 * not removed, so marking changes no size and starts no loop. A ResizeObserver's callback runs after layout and before
 * paint, so no rule shows for a frame.
 */
let observer = null;

/**
 * Mark the ruled containers under `root` and keep them marked.
 * @param {ParentNode} root
 */
export function watchRuleEnds(root) {
	observer ??= new ResizeObserver((entries) => {
		for (const { target } of entries) {
			if (target.isConnected) markContainer(target);
			else observer.unobserve(target);
		}
	});
	for (const container of root.querySelectorAll(RULED_COLUMNS)) {
		observer.observe(container);
		markContainer(container);
	}
}

/** Watch every window's ruled containers as it's drawn. Call once, at init. */
export function registerRuleEnds() {
	Hooks.on("renderApplicationV2", (app, element) => watchRuleEnds(element));
}
