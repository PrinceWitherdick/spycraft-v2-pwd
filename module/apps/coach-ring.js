import { showing } from "../rules/coach-place.js";
import { still } from "./lead-slide.js";

/**
 * The ring the tutorial's coach draws round what it's talking about (M213, module/apps/CoachPanel.js), over every window
 * and taking no presses. It goes round what shows of a thing: not the part scrolled out of sight, and nothing at all when
 * another window is in front of it, since a ring over that window would point at the wrong thing.
 */

/** How far outside the thing the ring stands, in CSS pixels. */
const REACH = 5;

/** The page's own element, whose size is the screen's. */
const page = () => document.documentElement;

/** @returns {{width: number, height: number}} The screen, in CSS pixels. */
export const screenSize = () => ({ width: page().clientWidth, height: page().clientHeight });

/**
 * The boxes that clip an element: the screen's, and each scrolling box's it's in, up to whatever is in the page's top
 * layer, which nothing outside it clips.
 * @param {HTMLElement} element
 * @returns {{left: number, top: number, right: number, bottom: number}[]}
 */
function clipsOf(element) {
	const { width, height } = screenSize();
	const clips = [{ left: 0, top: 0, right: width, bottom: height }];
	for (let at = element; at && at !== document.body; at = at.parentElement) {
		if (at !== element && /auto|scroll|hidden|clip/.test(getComputedStyle(at).overflow)) clips.push(at.getBoundingClientRect());
		if (at.matches(":popover-open, dialog:modal")) break;
	}
	return clips;
}

/** Whether another window stands over the middle of a box an element shows in. */
function coveredAt(element, box) {
	const top = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
	const window = top?.closest(".application, dialog");
	return Boolean(window) && !window.contains(element) && !window.matches(".spycraft-coach");
}

/**
 * Whether an element is drawn at all, in sight or not.
 * @param {Element|null|undefined} element
 * @returns {boolean}
 */
export function drawn(element) {
	if (!element?.isConnected || element.ownerDocument !== document) return false;
	const { width, height } = element.getBoundingClientRect();
	return width > 0 && height > 0 && element.checkVisibility({ visibilityProperty: true });
}

/**
 * The part of an element that can be seen now.
 * @param {HTMLElement|null|undefined} element
 * @returns {{left: number, top: number, right: number, bottom: number}|null} Null when none of it can.
 */
export function seenBox(element) {
	if (!drawn(element)) return null;
	const box = showing(element.getBoundingClientRect(), clipsOf(element));
	return box && !coveredAt(element, box) ? box : null;
}

/** The ring itself: an empty element in the page's top layer. Its owner puts it in the page and says where it goes. */
export class CoachRing {
	constructor() {
		this.element = document.createElement("div");
		this.element.className = "spycraft spycraft-coach-ring";
		this.element.popover = "manual";
		this.element.setAttribute("aria-hidden", "true");
		this.around(null);
	}

	/** The box last drawn round, as text, so a frame in which nothing moved writes nothing. */
	#drawn = "";

	/**
	 * Draw the ring round a box, or take it away.
	 * @param {{left: number, top: number, right: number, bottom: number}|null} box
	 */
	around(box) {
		const drawnAt = box ? [box.left, box.top, box.right, box.bottom].map(Math.round).join() : "none";
		if (drawnAt === this.#drawn) return;
		this.#drawn = drawnAt;
		this.element.classList.toggle("spycraft-coach-ring--off", !box);
		if (!box) return;
		Object.assign(this.element.style, {
			left: `${box.left - REACH}px`, top: `${box.top - REACH}px`,
			width: `${box.right - box.left + 2 * REACH}px`, height: `${box.bottom - box.top + 2 * REACH}px`
		});
	}

	/** Pulse a few times, for a new card or Show me. A viewer who wants no movement sees none. */
	pulse() {
		const { classList } = this.element;
		classList.remove("spycraft-coach-ring--pulse");
		if (still()) return;
		// Read between the two, or the browser takes them for no change and the pulse doesn't start over.
		void this.element.offsetWidth;
		classList.add("spycraft-coach-ring--pulse");
	}
}
