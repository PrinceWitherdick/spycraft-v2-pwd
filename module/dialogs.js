/**
 * The system's dialogs: core's DialogV2 in the system's look. Every confirmation, prompt and question the system
 * asks goes through here, so none opens in Foundry's own (ESLint rejects a bare DialogV2.confirm, prompt, wait or
 * input outside this file).
 */

import { adopt, ownerNow } from "./apps/window-owner.js";

/** How wide a window may be on this screen: a small one takes what there is, with a little to spare (M193, M196). */
export const screenWidth = () => window.innerWidth - 20;

/**
 * The colour scheme a window is drawn in: its own sheet theme (core's sheet configuration), else the applications'
 * scheme from core's UI settings. Null when neither names one (the browser's).
 * @param {HTMLElement|null} [element] The window's element.
 * @returns {string|null} "dark" or "light".
 */
export function schemeOf(element) {
	const own = [...(element?.classList ?? [])].find((name) => name.startsWith("theme-"))?.slice("theme-".length);
	return own ?? game.settings.get("core", "uiConfig")?.colorScheme?.applications ?? null;
}

/**
 * The classes for a dialog: the system's dialog look, in the colour scheme of the window that opened it. A dialog
 * takes the applications' scheme from the page, but a document can be given a sheet theme of its own (core's sheet
 * configuration), so without this its sheet's dialog could open in the other.
 * @param {ApplicationV2} [app] The window the dialog is opened from, if any.
 * @param {...string} extra More classes for the dialog. One naming a theme (theme-dark) keeps it in that theme.
 * @returns {string[]}
 */
export function dialogClasses(app, ...extra) {
	const themed = extra.some((name) => name.startsWith("theme-"));
	const scheme = themed ? null : schemeOf(app?.element);
	return [...new Set(["spycraft", "spycraft-dialog", ...extra, ...(scheme ? ["themed", `theme-${scheme}`] : [])])];
}

/**
 * A DialogV2 call's options with the system's classes added to any of their own.
 * @param {object} options
 * @param {ApplicationV2} [app]
 * @returns {object}
 */
export const styled = (options = {}, app) => ({ ...options, classes: dialogClasses(app, ...(options.classes ?? [])) });

/** The window titles (i18n keys) of core's own dialogs that take no options from the system, given its look. */
const CORE_TITLES = new Set();

/**
 * Give one of core's dialogs the system's look when core opens it with options the system can't pass in (End Combat,
 * from the tracker), rather than copying core's method to add classes. Core passes the window title as its i18n key,
 * so the key picks the dialog out; a renamed key only leaves it in Foundry's look. Called during init.
 * @param {string} titleKey
 */
export function styleCoreDialog(titleKey) {
	if (!CORE_TITLES.size) {
		// Core freezes a window's options, but not their list of classes, which it reads as it draws the frame.
		Hooks.on("preRenderDialogV2", (dialog, _context, options) => {
			const classes = dialog.options.classes;
			if (!options.isFirstRender || !CORE_TITLES.has(dialog.options.window?.title)) return;
			classes.push(...dialogClasses(null).filter((name) => !classes.includes(name)));
		});
	}
	CORE_TITLES.add(titleKey);
}

/**
 * Close a question once its time is up, and say so. Closing it is a no.
 * @param {ApplicationV2} dialog
 * @param {number} closeAt When, by this client's clock.
 */
function closeWhenDue(dialog, closeAt) {
	const timer = setTimeout(() => {
		if (!dialog.rendered) return;
		ui.notifications.info(game.i18n.localize("spycraft.check.askedTooLong"));
		dialog.close();
	}, Math.max(0, closeAt - Date.now()));
	dialog.addEventListener("close", () => clearTimeout(timer), { once: true });
}

const api = () => foundry.applications.api.DialogV2;

/**
 * A DialogV2 call's options, styled, and kept in front of the window it's opened from (module/apps/window-owner.js):
 * the one given, or else the window in front as it opens, found before the dialog takes the front itself. It's drawn
 * in that window's colour scheme, so Rest from a paper agent file opens light in a dark Foundry (M198).
 * `closeAt` closes one that answers another client's question before the asker stops waiting (M217; answerBy in
 * module/queries.js), so a late yes can't spend dice for something that has gone on without it.
 * @param {object} [options]
 * @param {ApplicationV2} [app]
 * @returns {object}
 */
function owned({ closeAt = null, ...options } = {}, app) {
	const owner = ownerNow(app);
	const render = options.render;
	let timed = false;
	return {
		...styled(options, owner ?? app),
		render: (event, dialog) => {
			if (closeAt != null && !timed) {
				timed = true;
				closeWhenDue(dialog, closeAt);
			}
			// Each redraw asks again; adopting twice is a no-op.
			adopt(owner, dialog);
			return render?.(event, dialog);
		}
	};
}

/**
 * DialogV2's static helpers, styled. Each takes the options DialogV2's does, and the window it's opened from.
 * @type {Record<"confirm"|"prompt"|"wait"|"input"|"pick",(options?: object, app?: ApplicationV2) => Promise<any>>}
 */
export const spycraftDialog = {
	confirm: (options, app) => api().confirm(owned(options, app)),
	prompt: (options, app) => api().prompt(owned(options, app)),
	wait: (options, app) => api().wait(owned(options, app)),
	input: (options, app) => api().input(owned(options, app)),
	/**
	 * A window of choices, picking one of which closes it (a condition, a conflict type): no Cancel at its foot, as the
	 * window's close button and Escape close it. DialogV2 can't be made without a button, so it's given one and its foot
	 * is hidden (styles/spycraft.css, `spycraft-dialog--footless`). Resolves null when it's closed.
	 */
	pick: (options, app) => api().wait(owned({
		...options,
		classes: [...(options.classes ?? []), "spycraft-dialog--footless"],
		buttons: [{ action: "cancel", label: game.i18n.localize("Cancel") }],
		rejectClose: false
	}, app))
};
