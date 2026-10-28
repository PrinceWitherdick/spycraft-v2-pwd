/**
 * Helpers the smoke batches share: fixed dice, dialogs, form fields, sheets, windows, chat cards,
 * settings, players, and armed agents on a scene. The runner itself (describe, it, cleanup) is in
 * harness.js.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { getSetting, setSetting as setSettingOf } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, expect, giveItems, makeActor, messagesSince, renderSheet, sceneWithTokens, stage, waitFor } from "./harness.js";

/**
 * Give an agent compendium feats as granted by name, so prerequisites the test doesn't set up don't make them
 * lapse (p173).
 * @param {Actor} actor
 * @param {string|string[]} names
 * @returns {Promise<Item[]>}
 */
export async function giveFeats(actor, names) {
	const feats = await giveItems(actor, "feats", names);
	await actor.updateEmbeddedDocuments("Item", feats.map((feat) => ({ _id: feat.id, "system.waived": true })));
	return feats.map((feat) => actor.items.get(feat.id));
}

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

/**
 * Aim at no one, so no check reads a target left from another test. A token whose scene an earlier batch deleted is
 * only dropped from the set: un-targeting it through the canvas throws.
 */
export function releaseTargets() {
	for (const token of [...game.user.targets]) {
		if (token.document?.parent && game.scenes.has(token.document.parent.id)) token.setTarget(false, { releaseOthers: false });
		else game.user.targets.delete(token);
	}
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

/** Pick an entry from a window's header menu, by its action, failing the test if the menu doesn't offer it. */
export function pickHeaderControl(app, action) {
	const control = [...app._headerControlButtons()].find((entry) => entry.action === action);
	expect(control, `the header menu's ${action}`).toBeTruthy();
	const entry = [...app._headerControlContextEntries()].find((other) => other.label === control.label);
	entry.onClick(new PointerEvent("click"), document.createElement("li"));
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

// ---- The character builder ----

/** Options for each builder test: the builder re-renders on every change, which is slow while other smoke runs share the machine. */
export const BUILDING = { timeout: 240_000 };

/** A builder window by id, once drawn. The first one reads the compendiums, which is slow on a busy machine. */
export const builderWindow = (id) => openWindow(id, { timeout: 60_000 });

/** Drop a document on an element, as a drag from the sidebar would. */
export function drop(element, document) {
	const transfer = new DataTransfer();
	transfer.setData("text/plain", JSON.stringify({ type: document.documentName, uuid: document.uuid }));
	element.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
}

/** Bought scores that cost 34 of the 36 points (Table 1.1). */
export const BUY = Object.freeze({ str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 10 });

/** @param {Record<string, number>} scores @returns {object} Bought scores as the attributes' source data. */
export const boughtAttributes = (scores) => Object.fromEntries(Object.entries(scores).map(([key, base]) => [key, { base, bonus: 0 }]));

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
export const setting = (key) => getSetting(key);

/** Change a system setting (the harness puts world settings back after the test). */
export const setSetting = (key, value) => setSettingOf(key, value);

/** A player user (the harness deletes it after the test). */
export const makePlayer = () => CONFIG.User.documentClass.create({ name: `Smoke player ${foundry.utils.randomID(4)}`, role: CONST.USER_ROLES.PLAYER });

/** The canvas token for an actor on the viewed scene. */
export const tokenOf = (actor) => canvas.tokens.placeables.find((token) => token.document.actorId === actor.id);

/**
 * Wait for actors' tokens to draw their target arrows: targeting one any sooner trips core's arrow animation on a
 * fresh canvas.
 * @param {...Actor} actors
 * @returns {Promise<Token[]>} Their tokens.
 */
export const tokensDrawn = (...actors) => waitFor(() => actors.every((actor) => tokenOf(actor)?.targetArrows) && actors.map(tokenOf), { message: "the tokens drawn" });

/**
 * Start a test afresh: no targets, a new scene, and a new agent.
 * @param {object} [data] For the agent (makeActor).
 * @returns {Promise<Actor>}
 */
export async function freshAgent(data = {}) {
	releaseTargets();
	await endScene();
	return makeActor("agent", data);
}

/**
 * Advance the game clock. Foundry v14 keeps the timed effects of a deleted scene's unlinked tokens
 * registered (Scene#_onDelete doesn't unregister them as Token#_onDelete does), and the clock then
 * tries to delete them from a scene that's gone, which the server logs as an error. Earlier tests'
 * scenes are deleted with timed conditions on their NPCs, so forget those first.
 * @param {number} seconds
 */
export async function advanceClock(seconds) {
	const registry = foundry.documents.ActiveEffect.registry;
	for (const effect of [...registry]) {
		const token = effect.actor?.token;
		if (token && !game.scenes.has(token.parent?.id)) registry.delete(effect);
	}
	await game.time.advance(seconds);
}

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

/**
 * A scene with the entries' tokens, viewed (see sceneWithTokens for the entries). The first canvas of
 * a run can take longer to draw than the harness usually waits, so this waits longer.
 * @param {Parameters<typeof sceneWithTokens>[0]} entries
 */
export const viewScene = (entries) => sceneWithTokens(entries, { timeout: 40_000 });

// ---- Armed agents and attacks ----

/** Weapons from the weapons pack that the combat batches arm agents with. */
export const RIFLE = "Colt M4A1, 5.56x45mm NATO";
export const PISTOL = "Glock 17, 9mm P";

/**
 * An agent with a linked token, three Soldier levels, some action dice, and the pack weapons named
 * (a rifle and a pistol unless told otherwise).
 * @param {string[]} [weapons] Names in the weapons pack.
 */
export async function agentWithGear(weapons = [RIFLE, PISTOL]) {
	const agent = await makeActor("agent", {
		prototypeToken: { actorLink: true },
		system: { attributes: { str: { base: 12 }, dex: { base: 14 }, con: { base: 12 }, int: { base: 12 }, wis: { base: 12 } } }
	});
	const [soldier] = await giveItems(agent, "classes", "Soldier");
	await agent.update({ "system.advancement": [1, 2, 3].map(() => ({ class: soldier.id, vitality: 6 })), "system.actionDice.value": 6 });
	await giveItems(agent, "weapons", weapons);
	return agent;
}

/**
 * Attack from an agent's sheet, with a weapon's row or, without a weapon, the unarmed row, answering
 * the dialog with the values. Resolves with the new message `isCard` picks: the attack card, unless
 * the attack posts something else first (a hang-time note, say).
 * @param {Actor} agent
 * @param {Item|null} weapon
 * @param {object} [values] The attack dialog's fields, by name.
 * @param {(message: ChatMessage) => any} [isCard]
 */
export async function attackFromSheet(agent, weapon, values = {}, isCard = (message) => cardState(message)?.attack) {
	stage("attack: rendering the sheet");
	const sheet = await renderSheet(agent);
	sheet.changeTab("main", "primary", { force: true });
	const count = game.messages.size;
	fillNext(values);
	const selector = weapon ? `[data-item-id="${weapon.id}"] [data-action="rollAttack"]` : "[data-action=\"rollAttack\"]:not([data-item-id] *)";
	stage("attack: clicking the button");
	await click(sheet.element, selector);
	stage("attack: waiting for the card");
	const card = await newMessage(count, isCard, "the attack card");
	stage("attack: posted");
	return card;
}

/** Actor data for a linked token, so the actor on the map is the world's. */
export const linked = { prototypeToken: { actorLink: true } };

/**
 * Roll a skill check as the GC, answering its dialog and those after it, and return its card.
 * @param {Actor} actor
 * @param {string} skill
 * @param {string} check
 * @param {object} [options]
 * @param {object} [options.values] The check dialog's fields.
 * @param {object[]} [options.more] Answers for the dialogs that follow, in order.
 * @param {number} [options.natural=15]
 */
export async function rollGcCheck(actor, skill, check, { values = {}, more = [], natural = 15 } = {}) {
	fillNext(values);
	for (const answer of more) fillNext(answer);
	return withDice([[natural, 20]], () => rollSkillCheck(actor, skill, { check }));
}

/** Press a card's Apply button (module/actions/check-results.js). */
export const applyResult = (card) => clickCard(card, "[data-check-action=applyResult]");

/** As the GM, set a card's DC (Defense) from its button. */
export async function setDc(message, dc) {
	stage("setting the DC");
	fillNext({ dc });
	await clickCard(message, "[data-check-action=dc]");
	await waitFor(() => {
		const current = game.messages.get(message.id);
		return current && cardState(current)?.dc === dc;
	}, { message: "the DC to change" });
}
