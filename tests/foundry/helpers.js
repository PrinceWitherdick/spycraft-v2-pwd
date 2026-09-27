/**
 * Helpers the smoke batches share: fixed dice, dialogs, form fields, sheets, windows, chat cards,
 * settings and players. The runner itself (describe, it, cleanup) is in harness.js.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, expect, messagesSince, renderSheet, waitFor } from "./harness.js";

/** Options for a test that needs more than the harness's 60 seconds, e.g. while other smoke runs share the machine. */
export const SLOW = { timeout: 90_000 };

/** Wait a moment, for something that should not happen to have had its chance. */
export const pause = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- Dice ----

/**
 * The raw random number that lands a die on face n of `sides`. Foundry maps u to
 * ceil((1 - u) × faces), so every die rolled with it lands on the same fraction of its faces.
 */
export const everyDie = (n, sides = 20) => 1 - (n - 0.5) / sides;

/**
 * Run the body with the dice fixed. `dice` lists [face, sides] for the next dice rolled, in order,
 * after which they're random again; or it's a raw number (see everyDie) that every die uses.
 * @param {Array<[number, number]>|number} dice
 * @param {() => any} body
 */
export async function withDice(dice, body) {
	const original = CONFIG.Dice.randomUniform;
	const queue = typeof dice === "number" ? null : [...dice];
	CONFIG.Dice.randomUniform = () => {
		if (!queue) return dice;
		const next = queue.shift();
		return next ? everyDie(next[0], next[1]) : original();
	};
	try {
		return await body();
	} finally {
		CONFIG.Dice.randomUniform = original;
	}
}

// ---- Fields and dialogs ----

/** Set a field's value (or tick a checkbox) and fire its change event, as a user tabbing out would. */
export function change(field, value) {
	if (field.type === "checkbox") field.checked = Boolean(value);
	else field.value = String(value);
	field.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Change a form's fields by name, failing if one is missing. */
export function fill(element, values) {
	for (const [name, value] of Object.entries(values)) {
		const field = element.querySelector(`[name="${name}"]`);
		expect(field, `a field named ${name}`).toBeTruthy();
		change(field, value);
	}
}

/** Answer the next dialog by filling its fields, then pressing `action` or its default button. */
export function fillNext(values = {}, action) {
	answerDialog((_dialog, element) => {
		fill(element, values);
		return action;
	});
}

// ---- Sheets and windows ----

/** The element to search in: an application's, or the element itself. */
const rootOf = (root) => (root instanceof HTMLElement ? root : root?.element);

/** One element inside an application or element, failing the test if it isn't there. */
export function find(root, selector) {
	const element = rootOf(root)?.querySelector(selector);
	expect(element, `the ${selector}`).toBeTruthy();
	return element;
}

/** Wait for an enabled element inside an application or element, as it re-renders, and click it. */
export async function click(root, selector) {
	const element = await waitFor(() => {
		const found = rootOf(root)?.querySelector(selector);
		return found && !found.disabled ? found : null;
	}, { message: `an enabled ${selector}` });
	element.click();
	return element;
}

/** Show a sheet's primary tab and return its panel. */
export async function openTab(sheet, id) {
	sheet.changeTab(id, "primary", { force: true });
	return waitFor(() => sheet.element.querySelector(`.tab[data-tab="${id}"].active`), { message: `the ${id} tab` });
}

/** Render a document's sheet, open on a tab if one is named. */
export async function sheetOn(document, tab) {
	const sheet = await renderSheet(document);
	if (tab) await openTab(sheet, tab);
	return sheet;
}

const parts = (sheet) => [...sheet.element.querySelectorAll("[data-application-part]")];

/**
 * Run `act`, which updates the sheet's document, then wait for the sheet to draw again and for any
 * render still queued from before to finish too, so the sheet shows the latest data.
 */
export async function redraw(sheet, act) {
	for (const part of parts(sheet)) part.dataset.smokeStale = "1";
	await act();
	await waitFor(() => sheet.rendered && !sheet.element.querySelector("[data-application-part][data-smoke-stale]"), { message: "the sheet to redraw", timeout: 15_000 });
	let drawn = parts(sheet);
	for (;;) {
		await pause(150);
		const now = parts(sheet);
		if (now.length === drawn.length && now.every((part, index) => part === drawn[index])) return;
		drawn = now;
	}
}

/** An open application by id, once it's rendered. */
export function openWindow(id) {
	return waitFor(() => {
		const app = foundry.applications.instances.get(id);
		return app?.rendered && app.element?.isConnected ? app : null;
	}, { message: `the ${id} window` });
}

/** Drop a document on an element, as a drag from the sidebar would. */
export function drop(element, document) {
	const transfer = new DataTransfer();
	transfer.setData("text/plain", JSON.stringify({ type: document.documentName, uuid: document.uuid }));
	element.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
}

/** The warning keys an actor's data derives. */
export const warningKeys = (actor) => actor.system.warnings.map((warning) => warning.key);

// ---- Chat cards ----

/** A system flag on a message. */
export const flagOf = (message, key) => message?.flags?.[SYSTEM_ID]?.[key] ?? null;

/** A message's card in the chat log now, by message or id. */
export const cardElement = (message) => document.querySelector(`#chat [data-message-id="${message.id ?? message}"]`);

/** Wait for a message's card to be in the chat log, and for it to pass `until` if given (a redraw). */
export function rendered(message, until = () => true) {
	return waitFor(() => {
		const element = cardElement(message);
		return element && until(element) ? element : null;
	}, { message: `the card ${message.id ?? message} to show` });
}

/** Wait for an enabled button on a message's card and click it. */
export async function clickCard(message, selector) {
	// Look the card up on every try, since it's replaced each time it redraws.
	const button = await waitFor(() => {
		const found = cardElement(message)?.querySelector(selector);
		return found && !found.disabled ? found : null;
	}, { message: `${selector} on the card` });
	button.click();
	return button;
}

/** Wait for a message posted since `count` (take game.messages.size before acting) that matches. */
export const newMessage = (count, predicate, what = "a new chat message") => waitFor(() => messagesSince(count).find(predicate), { message: what });

/** Wait for a message posted since `count` whose content holds the text. */
export const cardWith = (text, count = 0) => newMessage(count, (message) => message.content.includes(text), `a card saying "${text}"`);

// ---- World ----

/** Localize a key, formatting it with data if given. */
export const loc = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** A system setting's value. */
export const setting = (key) => game.settings.get(SYSTEM_ID, key);

/** Change a system setting (the harness puts world settings back after the test). */
export const setSetting = (key, value) => game.settings.set(SYSTEM_ID, key, value);

/** A player user (the harness deletes it after the test). */
export const makePlayer = () => CONFIG.User.documentClass.create({ name: `Smoke player ${foundry.utils.randomID(4)}`, role: CONST.USER_ROLES.PLAYER });

/** The canvas token for an actor on the viewed scene. */
export const tokenOf = (actor) => canvas.tokens.placeables.find((token) => token.document.actorId === actor.id);

/** A combat on the viewed scene with the tokens, at set Initiative counts if given. */
export async function fight(tokens, counts = null) {
	const combat = await CONFIG.Combat.documentClass.create({ scene: canvas.scene.id, active: true });
	await combat.createEmbeddedDocuments("Combatant", tokens.map((token) => ({ tokenId: token.id, sceneId: canvas.scene.id, actorId: token.document.actorId })));
	if (counts) {
		await combat.updateEmbeddedDocuments("Combatant", tokens.map((token, index) => ({
			_id: combat.combatants.find((combatant) => combatant.tokenId === token.id).id, initiative: counts[index]
		})));
	}
	return combat;
}
