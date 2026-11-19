import { CIPHER_ALPHABET, motionFor, scramble, seedOf, seededRandom } from "../../rules/briefing.js";
import { SETTINGS, safeSetting } from "../../settings.js";

/**
 * Motion for the "ops" look (styles/ops.css, docs/design/ops-style.md). Each surface is marked with how much this
 * browser wants, from the Briefing animation setting and its reduced-motion choice, and the stylesheets write every
 * animation under `[data-ops-motion="full"]`. So nothing moves for someone who asked it not to.
 */

/** @returns {"full"|"reduced"|"off"} How much motion this browser wants. */
export function opsMotion() {
	const prefersReduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
	return motionFor(safeSetting(SETTINGS.briefingMotion, "auto"), prefersReduced);
}

/**
 * Mark a surface with this browser's motion, for its stylesheet to read.
 * @param {HTMLElement|null|undefined} element
 * @returns {"full"|"reduced"|"off"}
 */
export function applyOpsMotion(element) {
	const motion = opsMotion();
	if (element) element.dataset.opsMotion = motion;
	return motion;
}

/**
 * Play a surface's opening once: its panels power up in order. The class comes off when they're done, so a later
 * redraw of a part doesn't play it again.
 * @param {HTMLElement|null|undefined} element The surface.
 * @param {string} [selector] What powers up, in document order.
 */
export function bootOps(element, selector = ".spycraft-panel, .spycraft-ops__panel, .spycraft-ops__boot") {
	if (!element || applyOpsMotion(element) !== "full") return;
	const pieces = [...element.querySelectorAll(selector)];
	pieces.forEach((piece, index) => piece.style.setProperty("--spycraft-ops-order", String(index)));
	element.classList.add("spycraft-ops--boot");
	setTimeout(() => {
		element.classList.remove("spycraft-ops--boot");
		for (const piece of pieces) piece.style.removeProperty("--spycraft-ops-order");
	}, 420 + pieces.length * 70 + 100);
}

/**
 * Replay a one-shot animation on an element the user just acted on: the class goes on, and comes off when it ends.
 * @param {HTMLElement|null|undefined} element
 * @param {string} className
 * @param {number} [ms=600] How long the animation runs.
 */
export function flashOps(element, className, ms = 600) {
	if (!element || opsMotion() !== "full") return;
	element.classList.remove(className);
	// Reading a layout property restarts the animation if the class was on.
	void element.offsetWidth;
	element.classList.add(className);
	setTimeout(() => element.classList.remove(className), ms);
}

/**
 * Resolve an element's words out of scrambled glyphs, left to right, as a decoded line does. The words are in place
 * from the start (so the layout doesn't move), and a reader of the DOM finds them whole when it ends.
 * @param {HTMLElement|null|undefined} element An element holding only text.
 * @param {object} [options]
 * @param {number} [options.ms=650] How long it takes.
 * @returns {Promise<void>} Settles when the words are whole.
 */
export function decodeText(element, { ms = 650 } = {}) {
	const text = element?.textContent ?? "";
	if (!element || !text.trim() || opsMotion() !== "full" || typeof requestAnimationFrame !== "function") return Promise.resolve();
	const rng = seededRandom(seedOf(text));
	const length = [...text].length;
	const started = performance.now();
	element.setAttribute("aria-label", text);
	return new Promise((resolve) => {
		const step = (now) => {
			const shown = Math.floor(((now - started) / ms) * length);
			if (shown >= length || !element.isConnected) {
				element.textContent = text;
				element.removeAttribute("aria-label");
				resolve();
				return;
			}
			element.textContent = scramble(text, shown, rng, CIPHER_ALPHABET);
			requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	});
}
