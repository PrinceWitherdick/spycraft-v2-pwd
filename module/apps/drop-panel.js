import { placeVertically, shutPopovers } from "./anchored-popover.js";

/**
 * A panel dropped from a button, such as Game Control's Threat Level steps. The browser opens and shuts it: the button
 * names it as its `popovertarget`, a press elsewhere shuts it, and it's drawn in the page's top layer, so no window clips
 * it. This puts it under its button, and keeps its Escape from also closing the window (module/apps/anchored-popover.js).
 *
 * Markup (templates/actor/gm-toolkit/header.hbs has one):
 *   <button type="button" id="…" popovertarget="ID">…</button>
 *   <section id="ID" class="spycraft-drop-panel" popover>…</section>
 *
 * Listeners sit on the document once, so a redrawn window needs nothing wired again. A window that redraws the part a
 * panel is in reopens it with DropPanelsMixin.
 */

const PANEL = ".spycraft-drop-panel";
/** The gap between the button and its panel, in CSS pixels. */
const GAP = 4;
/** How near the screen's edges a panel may stand. */
const MARGIN = 8;

/**
 * Put a panel under its button, their right edges in line: over it where there's only room there, and within the screen.
 * Not drawn yet, it has no size, so it's placed again once it's shown.
 * @param {HTMLElement} panel
 */
function place(panel) {
	const button = document.querySelector(`[popovertarget="${CSS.escape(panel.id)}"]`);
	if (!button) return;
	const rect = button.getBoundingClientRect();
	const { clientWidth } = document.documentElement;
	panel.style.right = `${Math.max(Math.min(clientWidth - rect.right, clientWidth - panel.offsetWidth - MARGIN), MARGIN)}px`;
	placeVertically(panel, rect, { gap: GAP, margin: MARGIN });
}

/** The panel that's open, if any: the browser keeps one at a time. */
const openPanel = () => document.querySelector(`${PANEL}:popover-open`);

/** Called during init: the document's listeners. */
export function registerDropPanels() {
	// Neither event bubbles, so they're caught on the way down.
	for (const type of ["beforetoggle", "toggle"]) {
		document.addEventListener(type, (event) => {
			if (event.newState === "open" && event.target.matches?.(PANEL)) place(event.target);
		}, true);
	}
	shutPopovers({
		escape: () => {
			const panel = openPanel();
			panel?.hidePopover();
			return Boolean(panel);
		},
		// A panel stays by its button.
		all: () => openPanel()?.hidePopover()
	});
}

/**
 * For a window whose parts hold drop panels: a part redrawn while one of its panels is open (Game Control's banner,
 * redrawn as a player logging in moves the Threat Level) opens the same panel again.
 * @template {typeof foundry.applications.api.ApplicationV2} T
 * @param {T} Base A class built with HandlebarsApplicationMixin.
 */
export const DropPanelsMixin = (Base) => class extends Base {
	/** @override */
	_preSyncPartState(partId, newElement, priorElement, state) {
		super._preSyncPartState(partId, newElement, priorElement, state);
		state.dropPanel = priorElement.querySelector(`${PANEL}:popover-open`)?.id ?? "";
	}

	/** @override */
	_syncPartState(partId, newElement, priorElement, state) {
		super._syncPartState(partId, newElement, priorElement, state);
		if (state.dropPanel) newElement.querySelector(`${PANEL}#${CSS.escape(state.dropPanel)}`)?.showPopover();
	}
};
