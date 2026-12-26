import { slideMs, slidePosition } from "../rules/conflict-record.js";

/**
 * The Lead bar's movement: the Lead's tile slides from where it was, and the arrow over the bar grows with it. The
 * window draws the bar again at each change, often several times for one, so a slide is kept here, not in the bar: a
 * redraw goes on with it, and a new move sets out from wherever the tile is by then.
 */

/** The slide's easing, which slidePosition's cubic matches. */
const EASING = "cubic-bezier(0.215, 0.61, 0.355, 1)";

/** @returns {boolean} Whether this viewer wants no movement: their browser's choice, or Foundry's photosensitive mode. */
export function still() {
	return Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches || game.settings.get("core", "photosensitiveMode"));
}

export class LeadSlide {
	/** The conflict last drawn and its Lead. @type {{id: string, lead: number}|null} */
	#seen = null;

	/** The slide under way. @type {{from: number, to: number, started: number}|null} */
	#slide = null;

	/** Forget what was drawn, so the next bar drawn is still (the window closed). */
	reset() {
		this.#seen = null;
		this.#slide = null;
	}

	/**
	 * Play or go on with the slide on a bar just drawn. Another conflict's bar is drawn still.
	 * @param {string|null} id The conflict drawn.
	 * @param {HTMLElement|null} bar The Lead bar's section.
	 */
	drawn(id, bar) {
		const cells = [...(bar?.querySelectorAll(".spycraft-conflict__track > li") ?? [])];
		const lead = cells.findIndex((cell) => cell.matches(".spycraft-conflict__cell--here"));
		if (!id || lead < 0) {
			this.reset();
			return;
		}
		const now = performance.now();
		if (this.#seen?.id !== id) this.#slide = null;
		else if (this.#seen.lead !== lead) this.#slide = { from: this.#slide ? slidePosition(this.#slide, now) : this.#seen.lead, to: lead, started: now };
		this.#seen = { id, lead };
		if (this.#slide && now - this.#slide.started >= slideMs(this.#slide)) this.#slide = null;
		if (!this.#slide || still()) return;
		this.#play(bar, cells, now - this.#slide.started);
	}

	/** Run the slide under way on a bar, from `elapsed` milliseconds in. */
	#play(bar, cells, elapsed) {
		const { from, to } = this.#slide;
		const timing = { duration: slideMs(this.#slide), easing: EASING };
		const pitch = cells[0].parentElement.offsetWidth / cells.length;
		const run = (element, frames) => {
			element.animate(frames, timing).currentTime = elapsed;
		};
		run(cells[to], [{ transform: `translateX(${(from - to) * pitch}px)` }, { transform: "none" }]);
		const arrow = bar.querySelector(".spycraft-conflict__arrow");
		if (!arrow) return;
		// The arrow's tip keeps with the tile. It has no length while the tile is on the far side of its tail.
		const back = arrow.classList.contains("spycraft-conflict__arrow--back");
		const left = arrow.offsetLeft;
		const width = arrow.offsetWidth;
		const tip = Math.max(0, Math.min(width, width - (back ? from - to : to - from) * pitch));
		run(arrow, [{ left: `${back ? left + width - tip : left}px`, width: `${tip}px` }, { left: `${left}px`, width: `${width}px` }]);
	}
}
