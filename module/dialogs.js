/**
 * The system's dialogs: core's DialogV2 in the system's look. Every confirmation, prompt and question the system
 * asks goes through here, so none opens in Foundry's own (ESLint rejects a bare DialogV2.confirm, prompt, wait or
 * input outside this file).
 */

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
	const own = [...(app?.element?.classList ?? [])].find((name) => name.startsWith("theme-"))?.slice("theme-".length);
	const scheme = themed ? null : own ?? game.settings.get("core", "uiConfig")?.colorScheme?.applications;
	return [...new Set(["spycraft", "spycraft-dialog", ...extra, ...(scheme ? ["themed", `theme-${scheme}`] : [])])];
}

/**
 * A DialogV2 call's options with the system's classes added to any of their own.
 * @param {object} options
 * @param {ApplicationV2} [app]
 * @returns {object}
 */
export const styled = (options = {}, app) => ({ ...options, classes: dialogClasses(app, ...(options.classes ?? [])) });

const api = () => foundry.applications.api.DialogV2;

/**
 * DialogV2's static helpers, styled. Each takes the options DialogV2's does, and the window it's opened from.
 * @type {Record<"confirm"|"prompt"|"wait"|"input",(options?: object, app?: ApplicationV2) => Promise<any>>}
 */
export const spycraftDialog = {
	confirm: (options, app) => api().confirm(styled(options, app)),
	prompt: (options, app) => api().prompt(styled(options, app)),
	wait: (options, app) => api().wait(styled(options, app)),
	input: (options, app) => api().input(styled(options, app))
};
