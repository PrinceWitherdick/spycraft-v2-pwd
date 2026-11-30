/**
 * Waiting on Foundry's page: for a condition, a window, a sheet or a sheet's tab, and pressing a
 * dialog's default button. Nothing here runs on import, so tests/foundry/wiki-shots.js can use it
 * without harness.js, which answers every dialog the moment it opens. harness.js and helpers.js
 * hand these on to the smoke batches.
 */

/**
 * How a wait gives up early and what it throws. harness.js stops waits once a test has timed out,
 * and throws its assertion errors so a failure reads as a message rather than a stack.
 */
export const waits = { abandoned: () => false, Failure: Error };

/**
 * Tokens slide to where they move at 6 squares a second, and while they do, their document reads
 * part-way. Tests read positions as soon as a move resolves, so they only passed when the page
 * was too slow to notice (the canvas drawn on the CPU). Make the slide all but instant: run.js
 * calls this on the GM's page, scripts/smoke.js on the player's.
 */
export function quickMoves() {
	CONFIG.Token.movement.defaultSpeed = 600;
	// A test's pointerdown with no pointerup is a long press half a second later, by when the next test is running and
	// core's ping throws on a scene that's gone. No test long-presses.
	foundry.canvas.interaction.MouseInteractionManager.LONG_PRESS_DURATION_MS = 2 ** 31 - 1;
}

/**
 * Aim at no one. A token whose scene was deleted is only dropped from the set: un-targeting it through the canvas throws.
 */
export function releaseTargets() {
	for (const token of [...game.user.targets]) {
		if (token.document?.parent && game.scenes.has(token.document.parent.id)) token.setTarget(false, { releaseOthers: false });
		else game.user.targets.delete(token);
	}
}

/**
 * Wait until the predicate (which may be async) is truthy and return its value, or throw after the timeout.
 * @param {() => any} predicate
 * @param {{ timeout?: number, message?: string }} [options]
 */
export async function waitFor(predicate, { timeout = 10_000, message = "condition" } = {}) {
	const start = Date.now();
	while (Date.now() - start < timeout) {
		if (waits.abandoned()) throw new waits.Failure(`abandoned after timing out, waiting for ${message}`);
		const value = await predicate();
		if (value) return value;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	throw new waits.Failure(`timed out waiting for ${message}`);
}

/**
 * An open application by id, once it's rendered.
 * @param {string} id
 * @param {{ timeout?: number }} [options] How long to wait, if longer than waitFor's default.
 */
export function openWindow(id, { timeout } = {}) {
	return waitFor(() => {
		const app = foundry.applications.instances.get(id);
		return app?.rendered && app.element?.isConnected ? app : null;
	}, { message: `the ${id} window`, timeout });
}

/**
 * Render a document's sheet and resolve once it's in the DOM.
 * @param {foundry.abstract.Document} document
 * @param {{ timeout?: number }} [options]
 */
export async function renderSheet(document, { timeout } = {}) {
	const sheet = document.sheet;
	await sheet.render({ force: true });
	await waitFor(() => sheet.rendered && sheet.element?.isConnected, { message: `${document.name}'s sheet`, timeout });
	return sheet;
}

/**
 * Show a sheet's primary tab and return its panel.
 * @param {foundry.applications.api.ApplicationV2} sheet
 * @param {string} id
 * @param {{ timeout?: number }} [options]
 */
export async function openTab(sheet, id, { timeout } = {}) {
	sheet.changeTab(id, "primary", { force: true });
	return waitFor(() => sheet.element.querySelector(`.tab[data-tab="${id}"].active`), { message: `the ${id} tab`, timeout });
}

/**
 * Render a document's sheet, open on a tab if one is named.
 * @param {foundry.abstract.Document} document
 * @param {string} [tab]
 * @param {{ timeout?: number }} [options]
 */
export async function sheetOn(document, tab, options = {}) {
	const sheet = await renderSheet(document, options);
	if (tab) await openTab(sheet, tab, options);
	return sheet;
}

/**
 * The button a dialog would press: the one whose data-action is `action` if given, else its
 * default (or autofocused) button, else its first.
 * @param {HTMLElement} element The dialog's element.
 * @param {string} [action]
 * @returns {HTMLButtonElement|null}
 */
export function dialogButton(element, action) {
	const buttons = [...(element?.querySelectorAll("footer button[data-action], .form-footer button[data-action]") ?? [])];
	return (action && buttons.find((button) => button.dataset.action === action))
		?? buttons.find((button) => button.classList.contains("default") || button.autofocus)
		?? buttons[0]
		?? null;
}

/**
 * Press a dialog's default button (dialogButton), if it has one.
 * @param {foundry.applications.api.DialogV2} dialog
 * @returns {HTMLButtonElement|null} The button pressed.
 */
export function pressDefault(dialog) {
	const button = dialogButton(dialog.element);
	button?.click();
	return button;
}
