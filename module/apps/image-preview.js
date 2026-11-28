/**
 * Hover a picture in any Spycraft window and see it larger: a card with the whole picture at its own shape, and a
 * caption when the image names one (`data-preview-name`). Every window gets it from one listener on the document, so
 * a class card in the builder, a gear row's icon and a sheet's portrait all enlarge the same way.
 *
 * The card sits on <body> at a fixed position, not inside the window, because the pictures sit in scrolling lists that
 * would clip it. It is skipped where it would add nothing: a picture already drawn about as large as the card would be
 * (a briefing's photo), one in a button that opens its own viewer (the locator's shots), and any image or ancestor
 * marked `data-no-preview`.
 */

import { schemeOf } from "../dialogs.js";

/** The class the card carries, so there is only ever one, found by a query. */
const PREVIEW_CLASS = "spycraft-image-preview";
/** Where hovering a picture shows the card: the system's windows and its chat cards. */
const SCOPE = ".spycraft.application img, .chat-message .spycraft-card img";
/** Where it doesn't. */
const SKIP = "[data-no-preview], [data-action=enlarge]";
/** Clearance from the picture, and from the screen's edge. */
const GAP = 8;
const EDGE = 8;
/** The longest the enlarged picture may be on each side, and the share of the screen's height it may take. */
export const MAX_WIDTH = 280;
export const MAX_HEIGHT = 400;
const MAX_HEIGHT_SHARE = 0.7;
/** A small icon grows at most this much: past ~3× a raster picture is mush. */
export const MAX_UPSCALE = 3;
/** A card that would be less than this many times the drawn picture isn't worth showing. */
export const MIN_GAIN = 1.4;
/** A short wait before the card opens, so running the pointer down a list of rows doesn't flash one per row. */
const DELAY = 120;

/**
 * The picture's size in the card: its own shape, fitted inside the card's box, grown at most MAX_UPSCALE times.
 * @param {number} naturalWidth
 * @param {number} naturalHeight
 * @param {{maxWidth?: number, maxHeight?: number, maxUpscale?: number}} [box]
 * @returns {{width: number, height: number}|null} Null when the picture's size isn't known (not loaded yet).
 */
export function fitPreview(naturalWidth, naturalHeight, { maxWidth = MAX_WIDTH, maxHeight = MAX_HEIGHT, maxUpscale = MAX_UPSCALE } = {}) {
	if (!(naturalWidth > 0) || !(naturalHeight > 0)) return null;
	const scale = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight, maxUpscale);
	return { width: Math.max(1, Math.round(naturalWidth * scale)), height: Math.max(1, Math.round(naturalHeight * scale)) };
}

/**
 * Whether the card would show the picture meaningfully larger than it's drawn: by MIN_GAIN on its longer side.
 * @param {{width: number, height: number}} drawn The picture's box on screen.
 * @param {{width: number, height: number}|null} fitted What fitPreview gave.
 */
export function worthPreviewing(drawn, fitted) {
	if (!fitted || !(drawn.width > 0) || !(drawn.height > 0)) return false;
	return Math.max(fitted.width / drawn.width, fitted.height / drawn.height) >= MIN_GAIN;
}

/**
 * Where the card goes: to the picture's right, centred on it, or to its left when the right would run off the screen;
 * then held inside the screen on both axes.
 * @param {{top: number, bottom: number, left: number, right: number, height: number}} anchor The picture's box.
 * @param {number} width The card's width.
 * @param {number} height The card's height.
 * @param {{width: number, height: number}} view The screen.
 * @returns {{top: number, left: number}}
 */
export function placePreview(anchor, width, height, view) {
	let left = anchor.right + GAP;
	if (left + width > view.width - EDGE) left = anchor.left - width - GAP;
	const top = anchor.top + anchor.height / 2 - height / 2;
	return {
		top: Math.max(EDGE, Math.min(top, view.height - height - EDGE)),
		left: Math.max(EDGE, Math.min(left, view.width - width - EDGE))
	};
}

/** Take the card down, if one is up. */
export function removeImagePreview() {
	document.querySelector(`.${PREVIEW_CLASS}`)?.remove();
}

/** Whether the picture's window is drawn dark, so the card matches it, as its dialogs do (module/dialogs.js). */
const isDark = (img) => schemeOf(img.closest(".application")) === "dark";

/**
 * Show the card for `img`, if it's worth showing.
 * @param {HTMLImageElement} img
 * @returns {HTMLElement|null} The card.
 */
export function showImagePreview(img) {
	removeImagePreview();
	const src = img.getAttribute("src");
	if (!src || !img.isConnected) return null;
	const fitted = fitPreview(img.naturalWidth, img.naturalHeight, {
		maxHeight: Math.min(MAX_HEIGHT, window.innerHeight * MAX_HEIGHT_SHARE)
	});
	const drawn = img.getBoundingClientRect();
	if (!worthPreviewing(drawn, fitted)) return null;

	const card = document.createElement("div");
	card.className = `${PREVIEW_CLASS}${isDark(img) ? ` ${PREVIEW_CLASS}--dark` : ""}`;
	card.setAttribute("aria-hidden", "true");
	const big = document.createElement("img");
	big.src = src;
	big.alt = "";
	big.style.width = `${fitted.width}px`;
	big.style.height = `${fitted.height}px`;
	card.append(big);
	const name = img.dataset.previewName?.trim() || img.alt?.trim();
	if (name) {
		const caption = document.createElement("span");
		caption.className = `${PREVIEW_CLASS}__caption`;
		caption.textContent = name;
		caption.style.maxWidth = `${Math.max(fitted.width, 128)}px`;
		card.append(caption);
	}
	document.body.append(card);
	const { top, left } = placePreview(drawn, card.offsetWidth, card.offsetHeight, { width: window.innerWidth, height: window.innerHeight });
	card.style.top = `${top}px`;
	card.style.left = `${left}px`;
	// Over the window that raised it: Foundry writes a window's z-index on it as it comes to the front.
	const z = Number.parseInt(img.closest(".application")?.style.zIndex, 10) || 0;
	card.style.zIndex = String(Math.max(10000, z + 2));

	// The picture can leave the page under a still pointer (a redraw, a closed window, a new tab), and then no
	// mouseleave comes: watch for that while the card is up.
	const watch = () => {
		if (!card.isConnected) return;
		if (!img.isConnected) return card.remove();
		requestAnimationFrame(watch);
	};
	requestAnimationFrame(watch);
	return card;
}

/** Hover pictures in the system's windows to see them larger. Called once, at init. */
export function registerImagePreview() {
	let timer = null;
	let current = null;
	const target = (event) => {
		const img = event.target;
		if (!(img instanceof HTMLImageElement) || !img.matches(SCOPE) || img.closest(SKIP)) return null;
		return img;
	};
	const clear = () => {
		clearTimeout(timer);
		timer = null;
		current = null;
		removeImagePreview();
	};
	// Capture: mouseenter and mouseleave don't bubble, so one listener on the document only sees them on the way down.
	document.addEventListener("mouseenter", (event) => {
		const img = target(event);
		if (!img) return;
		clearTimeout(timer);
		current = img;
		timer = setTimeout(() => {
			timer = null;
			if (current !== img) return;
			if (img.complete) showImagePreview(img);
			else img.addEventListener("load", () => { if (current === img) showImagePreview(img); }, { once: true });
		}, DELAY);
	}, true);
	document.addEventListener("mouseleave", (event) => {
		if (event.target === current) clear();
	}, true);
	// Clicking a portrait to change it, scrolling the list or dragging an item away all take the card down.
	for (const type of ["pointerdown", "wheel", "dragstart", "keydown"]) document.addEventListener(type, () => { if (current) clear(); }, { capture: true, passive: true });
}
