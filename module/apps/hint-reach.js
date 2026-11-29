/**
 * A hover hint shows over its title's words, not over the empty width of whatever carries it (CLAUDE.md, "Layout").
 * A table's column head, a caption stretched across a grid cell or a line of text set as a block is far wider than its
 * words, and core's tooltips open anywhere over the box. Here, in the system's own windows, chat cards and HUD, core's
 * hover activation is let through only while the pointer is over the element's words or icons. Moving onto them shows
 * the hint, and moving off them, still inside the box, hides it.
 *
 * Left as core has them:
 * - a box drawn on its own (a button with an edge or a fill, a chip, a pill, a tile), which is its own title;
 * - an element with no words (an icon, a picture, a field), the whole of which is its title;
 * - a hint shown from code or the keyboard (a strategy card's Advantage on focus), where the pointer isn't over it;
 * - core's own windows.
 */

/** The system's surfaces: its windows, its chat cards, anything it draws with a spycraft- class. */
const SCOPE = ".spycraft, .spycraft-card, [class*='spycraft-']";
/** What counts as words' company: an icon drawn beside them is part of the title. */
const GLYPH = "i[class*='fa-'], svg, img";
/** Elements that are a title whole: fields, pictures, icons. */
const WHOLE = "input, select, textarea, img, svg, i, canvas, video, multi-select, multi-checkbox";
/** How far outside a word's box the pointer may be and still be on it, in CSS pixels. */
export const SLACK = 2;

/**
 * Whether a point is on any of the boxes, give or take `slack`.
 * @param {{left: number, right: number, top: number, bottom: number}[]} rects
 * @param {number} x
 * @param {number} y
 * @param {number} [slack]
 * @returns {boolean}
 */
export function withinRects(rects, x, y, slack = SLACK) {
	return rects.some((rect) => x >= rect.left - slack && x <= rect.right + slack && y >= rect.top - slack && y <= rect.bottom + slack);
}

/** Whether an element draws a box of its own: a border, or a fill unlike its parent's. */
function boxed(element) {
	const style = getComputedStyle(element);
	const edged = parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none" && !/rgba?\(.*,\s*0\)$|transparent/.test(style.borderTopColor);
	const parent = element.parentElement && getComputedStyle(element.parentElement).backgroundColor;
	const filled = style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== parent;
	return edged || filled;
}

/**
 * The boxes of an element's words and icons, cut to the element's own box (an ellipsis hides the rest), or null when
 * the whole element is the title.
 * @param {HTMLElement} element
 * @returns {DOMRect[]|null}
 */
export function titleRects(element) {
	if (!element.matches(SCOPE) && !element.closest(SCOPE)) return null;
	if (element.matches(WHOLE) || boxed(element)) return null;
	const box = element.getBoundingClientRect();
	const clip = (rect) => {
		const left = Math.max(rect.left, box.left), right = Math.min(rect.right, box.right);
		const top = Math.max(rect.top, box.top), bottom = Math.min(rect.bottom, box.bottom);
		return right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : null;
	};
	const rects = [];
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (!node.textContent.trim()) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		for (const rect of range.getClientRects()) if (rect.width > 0) rects.push(clip(rect));
	}
	// No words: an icon or a picture is the title, whole.
	if (!rects.length) return null;
	for (const glyph of element.querySelectorAll(GLYPH)) rects.push(clip(glyph.getBoundingClientRect()));
	return rects.filter(Boolean);
}

/**
 * No hint on a window's close button: an × needs no "Close Window". Core writes it into every ApplicationV2's frame;
 * this takes the hint off and keeps the aria-label for screen readers. Call once, at init.
 */
export function registerNoCloseHint() {
	Hooks.on("renderApplicationV2", (app, element) => {
		const frame = element?.closest?.(".application") ?? element;
		frame?.querySelector?.(".window-header [data-action='close']")?.removeAttribute("data-tooltip");
	});
}

/**
 * Hold core's hover hints to their words. Call once, at init: it wraps core's TooltipManager#activate, which both the
 * hover delay and code call, and follows the pointer on the document.
 */
export function registerHintReach() {
	const Manager = foundry.helpers.interaction.TooltipManager;
	const activate = Manager.prototype.activate;
	const pointer = { x: -1, y: -1 };
	/** The hinted element the pointer is in but off the words of, whose hint waits for it to reach them. */
	let waiting = null;
	/** The hinted element whose hint this module let open on the pointer's word, so it may close it again. */
	let opened = null;

	/** Whether the hint shows: anywhere for a whole-element title, else on the words. */
	const onWords = (element) => {
		const rects = titleRects(element);
		return !rects || withinRects(rects, pointer.x, pointer.y);
	};

	Manager.prototype.activate = function(element, options = {}) {
		// Only a hover is held to the words: a hint opened from code or the keyboard, or with its own text, isn't.
		const hovered = element?.matches?.(":hover") && !options.text && !options.html;
		if (!hovered || onWords(element)) {
			waiting = null;
			opened = hovered ? element : null;
			return activate.call(this, element, options);
		}
		// The pointer is in the box but off the words: close the hint it came from (core would have swapped it), and
		// wait for the words.
		if (this.element && !this.element.contains(element)) this.deactivate();
		waiting = element;
		opened = null;
	};

	let frame = null;
	document.addEventListener("pointermove", (event) => {
		pointer.x = event.clientX;
		pointer.y = event.clientY;
		// Nothing waits for its words or is open on them: no frame to check.
		if (frame || !(waiting || opened)) return;
		frame = requestAnimationFrame(() => {
			frame = null;
			const manager = game.tooltip;
			if (!manager) return;
			if (waiting) {
				if (!waiting.isConnected || !waiting.matches(":hover")) waiting = null;
				else if (onWords(waiting)) {
					const element = waiting;
					waiting = null;
					opened = element;
					activate.call(manager, element);
				}
			} else if (opened && manager.element === opened) {
				if (!opened.isConnected || !opened.matches(":hover")) opened = null;
				else if (!onWords(opened)) {
					manager.deactivate();
					waiting = opened;
					opened = null;
				}
			}
		});
	}, { capture: true, passive: true });
}
