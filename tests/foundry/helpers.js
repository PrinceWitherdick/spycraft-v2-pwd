/**
 * Helpers the smoke batches share: fixed dice, dialogs, form fields, sheets, windows, chat cards,
 * settings, players, and armed agents on a scene. The runner itself (describe, it, cleanup) is in
 * harness.js.
 */
import { activeCampaign, saveSeason } from "../../module/actions/campaign.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { t } from "../../module/i18n.js";
import { OPERATED_FLAG, addOperated } from "../../module/rules/drivers.js";
import { SETTINGS, getSetting, setSetting as setSettingOf } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, expect, giveItems, makeActor, messagesSince, renderSheet, sceneWithTokens, stage, waitFor } from "./harness.js";
import { openWindow, releaseTargets } from "./dom.js";

// openTab(sheet, id), sheetOn(document, tab) and openWindow(id) live in dom.js, which tests/foundry/wiki-shots.js
// shares; the batches take them from here.
export { openTab, openWindow, releaseTargets, sheetOn } from "./dom.js";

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

/** Two animation frames: what a resize observer or a style change has laid out is drawn by then. */
export const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/**
 * Run `act` and wait for the warning it shows. A refused action warns as it gives up, so a test that checks nothing
 * happened can wait for that rather than pause.
 * @param {() => unknown} act
 * @param {string} [message] What the wait is for, should no warning come.
 * @returns {Promise<string[]>} The warnings shown.
 */
export async function warnedBy(act, message = "a warning") {
	const shown = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (text, ...rest) => {
		shown.push(String(text));
		return original.call(ui.notifications, text, ...rest);
	};
	try {
		await act();
		await waitFor(() => shown.length > 0, { message });
	} finally {
		ui.notifications.warn = original;
	}
	return shown;
}

/** Run `act`, then wait for the warning that marks its refusal: a button's handler runs after the click. */
export async function refusedWith(key, data, act) {
	const text = loc(key, data);
	const shown = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (message, ...rest) => {
		shown.push(String(message));
		return original.call(ui.notifications, message, ...rest);
	};
	try {
		await act();
		await waitFor(() => shown.includes(text), { message: `the warning "${text}"` });
	} finally {
		ui.notifications.warn = original;
	}
}

/**
 * Run a body with a world setting set, and put it back.
 * @param {string} key
 * @param {unknown} value
 * @param {() => Promise<unknown>} body
 */
export async function withSetting(key, value, body) {
	const before = game.settings.get(SYSTEM_ID, key);
	await game.settings.set(SYSTEM_ID, key, value);
	try {
		return await body();
	} finally {
		await game.settings.set(SYSTEM_ID, key, before);
	}
}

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
 * Record hours a driver has spent at a vehicle's controls, as the clock would (p53; M126), so that Vehicle Familiarity
 * may pick it without asking.
 * @param {Actor} vehicle
 * @param {Actor} driver
 * @param {number} [hours] Enough for any vehicle up to Caliber 2 at stage I.
 */
export async function operatedFor(vehicle, driver, hours = 4) {
	await vehicle.setFlag(SYSTEM_ID, OPERATED_FLAG, addOperated(vehicle.getFlag(SYSTEM_ID, OPERATED_FLAG), driver.uuid, hours * 3600));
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

/**
 * Game Control on one of its pages, once it's drawn there. Its Action dice and Mission pages hold what was the Action
 * Dice window until M202.
 * @param {string} [tab] The page, e.g. "dice" or "mission"; the page it's on already if none.
 */
export async function openGameControl(tab) {
	const sheet = await game.system.api.openGmToolkit(tab);
	await waitFor(() => sheet?.rendered && sheet.element?.isConnected && (!tab || sheet.tabGroups.primary === tab) ? sheet : null, {
		message: `Game Control${tab ? ` on its ${tab} page` : ""}`
	});
	return sheet;
}

/**
 * Close Game Control, left on its first page as it opens: the sheet is kept between tests.
 * @param {foundry.applications.api.ApplicationV2} [sheet]
 */
export async function closeGameControl(sheet) {
	if (!sheet?.rendered) return;
	sheet.changeTab("agents", "primary", { force: true });
	await sheet.close({ animate: false });
}

/** Each actor type's Modern sheet, which Configure Sheet offers beside its Classic one. */
const MODERN_SHEETS = Object.freeze({ agent: "ModernAgentSheet", organization: "OrganizationSheet", npc: "ModernNpcSheet", vehicle: "VehicleSheet" });

/** Each actor type's Classic sheet. */
const CLASSIC_SHEETS = Object.freeze({ agent: "ClassicAgentSheet", organization: "ClassicOrganizationSheet", npc: "ClassicNpcSheet", vehicle: "ClassicVehicleSheet" });

/** Put an agent, organization, NPC or vehicle on its Modern sheet (the agent's is the file, M148; the NPC's, M203). */
export async function onModern(actor) {
	await actor.update({ "flags.core.sheetClass": `${SYSTEM_ID}.${MODERN_SHEETS[actor.type]}` });
	return actor;
}

/** A sheet's edit switch, in its title bar. */
export const editToggle = (sheet) => sheet.element.querySelector(".window-header .spycraft-edit-toggle input");

/** Turn a sheet's edit mode on or off and wait for it to show its fields, or its text. */
export async function setEditMode(sheet, on) {
	// Flipped to where it already is, a redrawing sheet still redraws, and the wait below would pass mid-render.
	if (sheet.element.classList.contains("spycraft-editing") === on) return;
	change(editToggle(sheet), on);
	// The agent sheets don't redraw on the switch (EDIT_MODE_REDRAWS): only the window's class changes, and the
	// Classic record keeps its name field either way.
	const redraws = sheet.constructor.EDIT_MODE_REDRAWS !== false;
	await waitFor(() => sheet.element.classList.contains("spycraft-editing") === on
		&& (!redraws || Boolean(sheet.element.querySelector("input[name='name']")) === on), { message: `edit mode ${on ? "on" : "off"}` });
}

/** An item's sheet, open with its fields showing: it opens to read (M194). */
export async function itemForm(item) {
	const sheet = await renderSheet(item);
	await setEditMode(sheet, true);
	return sheet;
}

/** Fail if a field name is in the sheet's form twice, which would save it as a list. Radio groups share theirs. */
export function expectNamesOnce(sheet, where) {
	const names = [...sheet.element.querySelectorAll("[name]")].filter((field) => field.type !== "radio").map((field) => field.name);
	const twice = names.filter((name, index) => names.indexOf(name) !== index);
	expect(twice, `${where}: fields named twice`).toEqual([]);
}

/** Whether an element is drawn in ink: a fill of its own. */
export const inked = (element) => getComputedStyle(element).backgroundColor !== "rgba(0, 0, 0, 0)";

/**
 * A Classic sheet's chips and boxes stand level: each chip as tall as the boxes it's butted to, each box butted to the
 * one before it, and each box in a banner halfway down it.
 * @param {HTMLElement} root
 */
export function expectPairsLevel(root) {
	for (const pair of root.querySelectorAll(".spycraft-pair")) {
		const label = pair.textContent.trim().replace(/\s+/g, " ");
		const pieces = [...pair.querySelectorAll(":scope > .spycraft-chip, :scope > .spycraft-box")].map((piece) => piece.getBoundingClientRect());
		for (const [index, rect] of pieces.entries()) {
			if (!index) continue;
			expect(Math.abs(pieces[0].top - rect.top), `${label}: level tops`).toBeLessThan(0.5);
			expect(Math.abs(pieces[0].bottom - rect.bottom), `${label}: level bottoms`).toBeLessThan(0.5);
			expect(Math.abs(rect.left - pieces[index - 1].right), `${label}: butted`).toBeLessThan(0.5);
		}
	}
	for (const box of root.querySelectorAll(".spycraft-heading__box")) {
		const banner = box.closest(".spycraft-heading").getBoundingClientRect();
		const rect = box.getBoundingClientRect();
		expect(Math.abs((rect.top + rect.bottom) / 2 - (banner.top + banner.bottom) / 2), "a box halfway down its banner").toBeLessThan(1);
	}
}

/** A worksheet tab's banners, in order: the top box's beside the portrait, then the boxes under it. */
export const WORKSHEET_BANNERS = ":scope > .spycraft-worksheet__top > .spycraft-panel > .spycraft-heading, :scope > .spycraft-panel > .spycraft-heading";

/**
 * A worksheet's portrait has its own column at the tab's top left, as on the Classic agent sheet: a square level with
 * the top of the box beside it, which takes the rest of the row.
 * @param {HTMLElement} tab
 */
export function expectPortraitTopLeft(tab) {
	const top = tab.firstElementChild;
	expect(top?.classList.contains("spycraft-worksheet__top"), "the portrait row leads the tab").toBe(true);
	const img = top.firstElementChild;
	expect(img?.matches("img.spycraft-header__img"), "the portrait first in its row").toBe(true);
	const portrait = img.getBoundingClientRect();
	const box = top.querySelector(":scope > .spycraft-panel").getBoundingClientRect();
	const row = top.getBoundingClientRect();
	expect(Math.abs(portrait.width - portrait.height), "a square portrait").toBeLessThan(0.5);
	expect(portrait.width, "a portrait drawn").toBeGreaterThan(64);
	expect(Math.abs(portrait.left - row.left), "the portrait at the left").toBeLessThan(0.5);
	expect(Math.abs(portrait.top - box.top), "the portrait level with the box").toBeLessThan(0.5);
	expect(box.left, "the box right of the portrait").toBeGreaterThan(portrait.right);
	expect(Math.abs(box.right - row.right), "the box to the row's end").toBeLessThan(0.5);
}

/**
 * An actor opens its type's Classic sheet, Configure Sheet offers that and the Modern one, the sheet has these primary
 * tabs, and, when `blank` names the kind of actor, a new, empty one opens with its fields showing. Organizations and
 * vehicles open Classic by default; NPCs open the NPC file (M207), so for an NPC this checks the Classic sheet the suite
 * makes the world's default for its run (harness.js).
 * @param {Actor} actor An organization, NPC or vehicle.
 * @param {string[]} tabs
 * @param {{ blank?: string }} [options] e.g. "NPC", for "a blank NPC opens unlocked".
 * @returns {Promise<foundry.applications.api.ApplicationV2>} The sheet, rendered.
 */
export async function expectClassicDefault(actor, tabs, { blank } = {}) {
	const sheet = await renderSheet(actor);
	const modern = MODERN_SHEETS[actor.type];
	const classic = CLASSIC_SHEETS[actor.type];
	expect(sheet.constructor.name, "the default sheet").toBe(classic);
	expect(Object.keys(CONFIG.Actor.sheetClasses[actor.type]).sort(), "Configure Sheet's choices").toEqual([`${SYSTEM_ID}.${classic}`, `${SYSTEM_ID}.${modern}`].sort());
	expect(sheet.constructor.TABS.primary.tabs.map((tab) => tab.id), "its tabs").toEqual(tabs);
	if (blank) expect(editToggle(sheet)?.checked, `a blank ${blank} opens unlocked`).toBe(true);
	return sheet;
}

/**
 * A Classic sheet cut to `height` scrolls its tab rather than squashing its boxes: the tab is taller than the window, and
 * every box keeps its full height.
 * @param {foundry.applications.api.ApplicationV2} sheet Open on the tab.
 * @param {string} tab
 * @param {number} height
 * @returns {Promise<HTMLElement>} The tab.
 */
export async function expectScrollsUnsquashed(sheet, tab, height) {
	sheet.setPosition({ height });
	const element = await waitFor(() => {
		const found = sheet.element.querySelector(`.tab[data-tab=${tab}].active`);
		return found && found.clientHeight < height ? found : null;
	}, { message: "the short tab" });
	expect(element.scrollHeight, "taller than the window, so it scrolls").toBeGreaterThan(element.clientHeight + 100);
	for (const panel of element.querySelectorAll(":scope > .spycraft-panel")) {
		const name = panel.querySelector(".spycraft-heading")?.textContent.trim() || "a box";
		expect(panel.clientHeight, `${name} at full height`).toBeGreaterThan(panel.scrollHeight - 1);
	}
	return element;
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

// ---- The character builder ----

/** Options for each builder test: the builder re-renders on every change, which is slow while other smoke runs share the machine. */
export const BUILDING = { timeout: 240_000 };

/** A builder window by id, once drawn. The first one reads the compendiums, which is slow on a busy machine. */
export const builderWindow = (id) => openWindow(id, { timeout: 60_000 });

/**
 * Run `act`, which draws only a builder's step part again (the feat tree's own actions, M164), and wait for that part.
 * @param {object} builder
 * @param {() => unknown} act
 */
export async function redrawStep(builder, act) {
	const part = () => builder.element.querySelector("[data-application-part=step]");
	part().dataset.smokeStale = "1";
	await act();
	await waitFor(() => builder.rendered && part() && !part().dataset.smokeStale, { message: "the step to redraw", timeout: 15_000 });
	await pause(150);
}

/**
 * A Level 1 Soldier's builder on the Feats step in the feat tree view (M164), showing the Style tree, whose bands have
 * stubs and which has loose feats, with one of its loose feats taken and selected, so the panel shows its buttons.
 * The view is the player's setting: call `restore` when done.
 * @returns {Promise<{builder: object, restore: () => Promise<void>}>}
 */
export async function featTreeBuilder() {
	const before = getSetting(SETTINGS.featView);
	await setSettingOf(SETTINGS.featView, "tree");
	const restore = () => setSettingOf(SETTINGS.featView, before);
	const actor = await makeActor("agent", { system: { attributes: { int: { base: 14 }, wis: { base: 14 }, cha: { base: 14 } } } });
	const [soldier] = await giveItems(actor, "classes", "Soldier");
	await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
	AgentBuilder.open(actor);
	const builder = await builderWindow(windowId(actor));
	await redraw(builder, () => click(builder, "[data-action=goStep][data-step=feats]"));
	await redrawStep(builder, () => click(builder, "[data-action=pickFeatTree][data-tree=style]"));
	// Style's loose feats all ask for skill ranks, which a new agent has none of; failing one, a chain's first feat
	// that asks only for Charisma (Charmer, Hard Core: Cha 13).
	const loose = await waitFor(() => builder.element.querySelector(".spycraft-feat-tree__loose [data-feat-node][data-state=available]")
		?? builder.element.querySelector(".spycraft-feat-tree__bands [data-feat-node][data-state=available]:not(.spycraft-feat-tree__node--stub)"), { message: "a Style feat to take" });
	const { uuid } = loose.dataset;
	await redrawStep(builder, () => loose.click());
	await redraw(builder, () => click(builder, ".spycraft-feat-tree__detail [data-action=addFeat]"));
	await waitFor(() => builder.element.querySelector(`[data-feat-node][data-uuid="${CSS.escape(uuid)}"][data-state=taken]`), { message: "the Style feat taken" });
	return { builder, restore };
}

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
// Through the system's t(), so its "(s)" plurals settle as the system shows them (F-046).
export const loc = (key, data) => t(key, data);

/** A system setting's value. */
export const setting = (key) => getSetting(key);

/** Change a system setting (the harness puts world settings back after the test). */
export const setSetting = (key, value) => setSettingOf(key, value);

/** Put the season's qualities in play and wait for the campaign to be worked out with them (none clears it). */
export async function season(...qualities) {
	await saveSeason({ qualities, year: null });
	await waitFor(() => activeCampaign().keys.length === qualities.length && qualities.every((key) => activeCampaign().keys.includes(key)), {
		message: `the season's qualities: ${qualities.join(", ") || "none"}`
	});
}

/** The conflict started by name, once it's saved. */
export const named = (name) => waitFor(() => Object.values(setting("conflicts")).find((entry) => entry.name === name), { message: name });

/**
 * Put actors on the new-conflict dialog's sides.
 * @param {HTMLElement} element The dialog's.
 * @param {Record<string, string>} roles Each actor's role ("predator", "prey"), by its name.
 */
export function setSides(element, roles) {
	for (const row of element.querySelectorAll(".spycraft-new-conflict__candidates li")) {
		const role = roles[row.dataset.name];
		if (role) change(row.querySelector("select"), role);
	}
}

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
 * Advance the game clock. On both cores this ends timed effects whose time has passed: v14's own expiry registry, from
 * which a deleted scene's effects are dropped as it goes (module/actions/effect-registry.js), and on v13 the system's
 * (module/actions/effect-expiry.js, M211), which on v14 also ends rounds effects begun outside a fight (F-001).
 * @param {number} seconds
 */
export async function advanceClock(seconds) {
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

/** An agent's Spending Cash of 10: $10,000 on hand, enough for the Project Investments a Repair or Optimize check pays (M140). */
export const FUNDED = { system: { wealth: { spendingCash: 10 } } };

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

/**
 * The work of a Concentration check rolled out of a fight is over (p103): its maker is held to it on the game clock
 * (module/actions/concentration.js), so a test that goes on to another such check without moving the clock takes the
 * status off, as the GC would. A check that failed as it was posted held no one.
 * @param {Actor} actor The check's maker, or a patient who concentrates too.
 * @param {ChatMessage} card The check's card, as it was rolled.
 */
export async function workDone(actor, card) {
	if (cardOutcome(cardState(card)).success === false) return;
	await waitFor(() => actor.statuses.has("concentrating"), { message: `${actor.name} concentrating on the check` });
	await actor.toggleStatusEffect("concentrating", { active: false });
	await waitFor(() => !actor.statuses.has("concentrating"), { message: `${actor.name}'s work over` });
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
