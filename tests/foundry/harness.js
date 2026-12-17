/**
 * A small test runner for the in-Foundry smoke suite (run by scripts/smoke.js). It runs in the
 * browser with Foundry's globals, so it can't be Vitest.
 *
 * Each test's documents are deleted afterwards, the world settings it changed are put back, the
 * windows it opened are closed, and any dialog it raised is answered with its default button
 * unless the test queued its own answer with answerDialog(). DialogV2.confirm's default button is
 * "no", so a test that means yes queues answerDialog(() => "yes").
 */
import { BY_HAND_FLAG } from "../../module/apps/agent-builder/shared.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { STORE_DEFAULTS, ensureStore, getStored, setStored, storeEntry } from "../../module/world-store.js";
import { dialogButton, releaseTargets, renderSheet, waitFor, waits } from "./dom.js";

export { renderSheet, waitFor };

const tests = [];
let batch = "";
let file = "";

/** The batch file being imported (run.js), which its tests are recorded under. @param {string} name */
export function inFile(name) {
	file = name;
}

/** Whether the long sweeps run in full (npm run smoke -- --full, or any --grep), set before the batches load. */
export const sweeps = { full: false };

/**
 * What a sweep runs over: every entry under --full or --grep, otherwise the entries `pick` keeps. Use it for tests
 * that repeat one flow across a whole list (every archetype, every sample NPC), where a few entries check the flow.
 * @template T
 * @param {T[]} all
 * @param {(entry: T, index: number) => boolean} pick
 * @returns {T[]}
 */
export const sweep = (all, pick) => (sweeps.full ? [...all] : all.filter(pick));

/** @param {string} name @param {() => void} body */
export function describe(name, body) {
	batch = name;
	body();
	batch = "";
}

/**
 * @param {string} name
 * @param {() => Promise<void>|void} body
 * @param {{ timeout?: number }} [options]
 */
export function it(name, body, { timeout = 60_000 } = {}) {
	tests.push({ file, batch, name, body, timeout });
}

class AssertionError extends Error {}

const show = (value) => {
	try {
		return typeof value === "string" ? JSON.stringify(value) : JSON.stringify(value) ?? String(value);
	} catch {
		return String(value);
	}
};

/** Whether `actual` holds every field of `expected`, as Jest's toMatchObject: arrays match entry by entry. */
function matchesObject(actual, expected) {
	if (expected === null || typeof expected !== "object") return Object.is(actual, expected);
	if (actual === null || typeof actual !== "object") return false;
	if (Array.isArray(expected)) {
		return Array.isArray(actual) && actual.length === expected.length && expected.every((entry, index) => matchesObject(actual[index], entry));
	}
	return Object.entries(expected).every(([key, value]) => matchesObject(actual[key], value));
}

/** A few Jest-like matchers; `expect(x).not.toBe(y)` negates. */
export function expect(actual, label = "") {
	const make = (negate) => {
		const check = (pass, message) => {
			if (pass === negate) throw new AssertionError(`${label ? `${label}: ` : ""}${negate ? "not " : ""}${message}`);
		};
		return {
			toBe: (expected) => check(Object.is(actual, expected), `expected ${show(actual)} to be ${show(expected)}`),
			toEqual: (expected) => check(foundry.utils.objectsEqual(actual, expected) || show(actual) === show(expected),
				`expected ${show(actual)} to equal ${show(expected)}`),
			toBeTruthy: () => check(Boolean(actual), `expected ${show(actual)} to be truthy`),
			toBeFalsy: () => check(!actual, `expected ${show(actual)} to be falsy`),
			toBeNull: () => check(actual === null, `expected ${show(actual)} to be null`),
			toBeUndefined: () => check(actual === undefined, `expected ${show(actual)} to be undefined`),
			toBeDefined: () => check(actual !== undefined, `expected ${show(actual)} to be defined`),
			toBeFinite: () => check(Number.isFinite(actual), `expected ${show(actual)} to be a finite number`),
			toBeGreaterThan: (n) => check(actual > n, `expected ${show(actual)} > ${n}`),
			toBeLessThan: (n) => check(actual < n, `expected ${show(actual)} < ${n}`),
			toBeGreaterThanOrEqual: (n) => check(actual >= n, `expected ${show(actual)} >= ${n}`),
			toBeLessThanOrEqual: (n) => check(actual <= n, `expected ${show(actual)} <= ${n}`),
			toMatchObject: (expected) => check(matchesObject(actual, expected), `expected ${show(actual)} to match ${show(expected)}`),
			toContain: (item) => check(actual?.includes?.(item), `expected ${show(actual)} to contain ${show(item)}`),
			toHaveLength: (n) => check(actual?.length === n, `expected length ${actual?.length} to be ${n}`),
			toMatch: (pattern) => check(pattern.test(String(actual)), `expected ${show(actual)} to match ${pattern}`)
		};
	};
	return Object.assign(make(false), { not: make(true) });
}

// ---- Cleanup ----

const WORLD_COLLECTIONS = ["Actor", "Item", "Scene", "Combat", "ChatMessage", "Folder", "JournalEntry", "Macro", "RollTable", "User"];
let created = [];
for (const name of WORLD_COLLECTIONS) {
	Hooks.on(`create${name}`, (document) => {
		// The world store is the system's own, made once (module/world-store.js), and its values are put back instead.
		if (!document.parent && !document.pack && document !== storeEntry()) created.push(document);
	});
}

const ownSettings = () => [...game.settings.settings.values()]
	.filter((setting) => setting.namespace === SYSTEM_ID && ["world", "client"].includes(setting.scope) && !Object.hasOwn(STORE_DEFAULTS, setting.key));

/** The world's settings and this client's, and what the world store holds in place of the settings it replaced. */
function snapshotSettings() {
	return {
		settings: new Map(ownSettings().map((setting) => [setting.key, foundry.utils.deepClone(game.settings.get(SYSTEM_ID, setting.key))])),
		store: new Map(Object.keys(STORE_DEFAULTS).map((key) => [key, foundry.utils.deepClone(getStored(key))]))
	};
}

async function restoreSettings({ settings, store }) {
	// A conflict's save still queued (a deleted card frees its slot) would put part of it back once it's gone.
	await (await import("../../module/actions/conflict/run.js")).conflictsSettled();
	for (const [key, value] of settings) {
		const now = game.settings.get(SYSTEM_ID, key);
		if (show(now) !== show(value)) await game.settings.set(SYSTEM_ID, key, value);
	}
	for (const [key, value] of store) {
		if (show(getStored(key)) !== show(value)) await setStored(key, value);
	}
}

async function deleteCreated() {
	const byClass = new Map();
	for (const document of created.reverse()) {
		// Already gone, or a world document that now lives in a pack.
		if (!document.collection?.has(document.id)) continue;
		const cls = document.constructor;
		if (!byClass.has(cls)) byClass.set(cls, []);
		byClass.get(cls).push(document.id);
	}
	created = [];
	// Combats before scenes before actors, so nothing points at what's already gone.
	const order = ["Combat", "ChatMessage", "Scene", "Actor", "Item", "Macro", "JournalEntry", "RollTable", "Folder", "User"];
	const entries = [...byClass].sort(([a], [b]) => order.indexOf(a.documentName) - order.indexOf(b.documentName));
	for (const [cls, ids] of entries) {
		await cls.deleteDocuments(ids);
		// A deleted save or Challenge card takes its count back from its Subplot; let that finish before the agent
		// holding the Subplot goes, or the update reaches the server after the agent is gone.
		if (cls.documentName === "ChatMessage") await (await import("../../module/chat/task-card.js")).subplotCardsSettled();
	}
}

const openApps = () => new Set(foundry.applications.instances.keys());

async function closeAppsSince(before) {
	for (const [id, app] of foundry.applications.instances) {
		if (before.has(id)) continue;
		try {
			await app.close({ animate: false });
		} catch {
			// Closing a window that's half torn down is fine to skip.
		}
	}
}

// ---- Dialogs ----

const dialogAnswers = [];
/** Every DialogV2 the current test raised: { title, answered }. */
export const dialogLog = [];

/**
 * Queue an answer for the next dialog. The function gets the dialog and its element, and may fill
 * fields; return the data-action of the button to press, "close" for the title bar's ✕ (the dialogs have no Cancel),
 * or nothing for the default button.
 * @param {(dialog: object, element: HTMLElement) => (string|void|Promise<string|void>)} answer
 */
export function answerDialog(answer) {
	dialogAnswers.push(answer);
}

Hooks.on("renderDialogV2", (dialog) => {
	// Let the dialog finish rendering and binding before pressing anything.
	setTimeout(async () => {
		const element = dialog.element;
		if (!element?.isConnected) return;
		const entry = { title: dialog.title, answered: null };
		dialogLog.push(entry);
		const answer = dialogAnswers.shift();
		const action = answer ? await answer(dialog, element) : undefined;
		const button = action === "close" ? element.querySelector(".window-header [data-action=close]") : dialogButton(element, action);
		entry.answered = button?.dataset.action ?? null;
		button?.click();
	}, 50);
});

// ---- Helpers ----

// Set when a test times out, so the rest of its body stops at its next wait rather than running
// on into the next test.
let aborted = false;
let currentStage = "start";

/** Mark how far a test has got, so a timeout says where it stuck. */
export function stage(label) {
	if (aborted) throw new AssertionError(`abandoned after timing out, at: ${label}`);
	currentStage = label;
}

// waitFor (dom.js) stops at its next try once a test has timed out, and fails as an assertion.
Object.assign(waits, { abandoned: () => aborted, Failure: AssertionError });

/** The newest chat message and its rendered element in the chat log. */
export async function lastCard() {
	const message = game.messages.contents.at(-1);
	if (!message) return { message: null, element: null };
	const element = await waitFor(() => document.querySelector(`#chat .chat-log [data-message-id="${message.id}"]`)
		?? document.querySelector(`[data-message-id="${message.id}"]`), { message: "the chat card to render" }).catch(() => null);
	return { message, element };
}

/** Messages posted since `count` (take game.messages.size before acting). */
export const messagesSince = (count) => game.messages.contents.slice(count);

/** A document from one of the system's packs, by name. */
export async function fromPack(pack, name) {
	const collection = game.packs.get(`${SYSTEM_ID}.${pack}`);
	const entry = collection.index.find((row) => row.name === name) ?? (name ? null : collection.index.contents[0]);
	if (!entry) throw new AssertionError(`${pack} has no entry named ${name}`);
	return collection.getDocument(entry._id);
}

/** Import a pack document into the world (it's cleaned up with the test). */
export async function importFromPack(pack, name) {
	const document = await fromPack(pack, name);
	return document.constructor.create(document.toObject());
}

/**
 * Make embedded documents and hand them back in the order given. Foundry's server makes the documents of one call side
 * by side and returns each as its id comes back (server-backend.mjs _createDocuments), so the result isn't always in
 * the order asked for. Each entry is given a fresh id to keep, and matched to its document by that id, so entries with
 * the same name (one pack item twice) or renamed on creation still come back in place.
 * @param {foundry.abstract.Document} parent
 * @param {string} type The embedded document type ("Item", "Wall", …).
 * @param {object[]} data
 * @returns {Promise<Array<foundry.abstract.Document|null>>} Null for an entry that was refused.
 */
export async function createInOrder(parent, type, data) {
	// Any id the data brings (a pack document's) is replaced: the same entry twice would otherwise collide.
	const entries = data.map((entry) => ({ ...entry, _id: foundry.utils.randomID() }));
	const created = await parent.createEmbeddedDocuments(type, entries, { keepId: true });
	const byId = new Map(created.map((document) => [document.id, document]));
	return entries.map((entry) => byId.get(entry._id) ?? null);
}

/** Add pack items to an actor, as a drop onto its sheet would, in the order named. */
export async function giveItems(actor, pack, names) {
	const items = [];
	for (const name of [].concat(names)) items.push((await fromPack(pack, name)).toObject());
	return createInOrder(actor, "Item", items);
}

let counter = 0;
/**
 * A world actor of the given type, with extra data merged in. An agent is marked as filled in by
 * hand, so its sheet opens on the sheet rather than a new agent's first page (templates/actor/agent/start.hbs);
 * a test of that page passes `flags.<system>.byHand: false`.
 */
export function makeActor(type, data = {}) {
	const byHand = type === "agent" ? { flags: { [SYSTEM_ID]: { [BY_HAND_FLAG]: true } } } : {};
	return Actor.create(foundry.utils.mergeObject({ name: `Smoke ${type} ${++counter}`, type, ...byHand }, data));
}

/**
 * A scene with a token for each entry, viewed so the canvas has them. An entry is an actor, or
 * { actor, x, y, disposition } to put its token on a square (x and y count 100 px grid squares) or
 * give it a disposition. Tokens without a square stand in a row from square 5,5, two squares apart
 * by their place in the list; without a disposition they keep their prototype's. The first canvas
 * of a run can take longer to draw than the usual wait, so a caller may pass a longer `timeout`.
 * @param {Array<Actor|{actor: Actor, x?: number, y?: number, disposition?: number}>} entries
 * @param {{ timeout?: number }} [options]
 */
export async function sceneWithTokens(entries, { timeout = 10_000 } = {}) {
	// Without token vision, so every token is seen: an agent's token sees (F-027), and a GC controlling it would see only
	// what it sees, in an unlit scene no one, nor would the targeting readout (module/actions/targeting.js) show them.
	// Without padding, so a square's coordinates are on the scene: in the padding a token stands outside its edge, which
	// blocks sight (inSight, F-035) to anyone on the scene.
	const scene = await CONFIG.Scene.documentClass.create({
		name: `Smoke scene ${++counter}`, width: 3000, height: 2000, padding: 0, grid: { size: 100 }, tokenVision: false
	});
	await scene.view();
	const tokens = await Promise.all(entries.map(async (entry, index) => {
		const { actor, x = 5 + index * 2, y = 5, disposition } = entry.documentName === "Actor" ? { actor: entry } : entry;
		const data = await actor.getTokenDocument({ x: x * 100, y: y * 100, ...(disposition === undefined ? {} : { disposition }) });
		return data.toObject();
	}));
	await scene.createEmbeddedDocuments("Token", tokens);
	await waitFor(() => canvas.ready && canvas.scene?.id === scene.id && canvas.tokens.placeables.length === entries.length, {
		message: "the scene's tokens", timeout
	});
	return scene;
}

// ---- Running ----

/**
 * Tell scripts/smoke.js how far the run has got, so it can tell a frozen page from a slow test and keep the results of
 * one that froze. Awaited, so it may read the page between tests. A page with no runner (--keep) has no one to tell.
 * @param {object} event
 */
const tell = (event) => globalThis.smokeReport?.(event);

/** The sheet the suite opens NPCs on unless a test picks another (M207): the one it was written on. */
export const CLASSIC_NPC_SHEET = `${SYSTEM_ID}.ClassicNpcSheet`;

/**
 * Make a sheet the world's default for an actor type, through core's default sheets (applied at once, by the setting's
 * onChange).
 * @param {string} type An actor type.
 * @param {string} sheet The sheet's id ("spycraft-v2-pwd.ClassicNpcSheet").
 * @returns {Promise<() => Promise<void>>} What puts the world's own back. Core skips an empty value, so it names the
 *   default there was first (the registered one, if the world had none), then puts the world's own back.
 */
export async function setDefaultSheet(type, sheet) {
	const before = foundry.utils.deepClone(game.settings.get("core", "sheetClasses") ?? {});
	const { defaultClass } = foundry.applications.apps.DocumentSheetConfig.getSheetClassesForSubType("Actor", type);
	const set = (value) => game.settings.set("core", "sheetClasses", foundry.utils.mergeObject(foundry.utils.deepClone(before), { Actor: { [type]: value } }));
	await set(sheet);
	return async () => {
		await set(before.Actor?.[type] || defaultClass);
		await game.settings.set("core", "sheetClasses", before);
	};
}

/**
 * Run a body with a sheet the world's default for an actor type, and put the world's own back.
 * @param {string} type
 * @param {string} sheet
 * @param {() => Promise<unknown>} body
 */
export async function withDefaultSheet(type, sheet, body) {
	const restore = await setDefaultSheet(type, sheet);
	try {
		return await body();
	} finally {
		await restore();
	}
}

/** When the page last heard from the server or spoke to it. */
let lastTalk = 0;
/** How long the server must be silent for a test's hooks to have settled, and how long to wait for that. */
const QUIET = 30;
const SETTLE = 250;

/** Wait for the hooks a test set off to settle, so their errors land on it: until the server has gone quiet. */
async function settle() {
	const start = performance.now();
	let now = start;
	while (now - Math.max(lastTalk, start) < QUIET && now - start < SETTLE) {
		await new Promise((resolve) => setTimeout(resolve, 10));
		now = performance.now();
	}
}

/** A step's outcome, or an error if it never comes: a cleanup that hangs would stop the whole run. */
async function within(step, ms) {
	let timer;
	const late = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new Error(`cleaning up took over ${ms / 1000}s`)), ms);
	});
	try {
		return await Promise.race([step(), late]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Run the registered tests: those whose "batch > name" contains `grep`, or that `titles` lists, and that `skip` doesn't.
 * @param {{ grep?: string|null, titles?: string[]|null, skip?: string[] }} options
 */
export async function runTests({ grep = null, titles = null, skip = [] } = {}) {
	const wanted = titles && new Set(titles);
	const unwanted = new Set(skip);
	const talked = () => (lastTalk = performance.now());
	game.socket.onAny?.(talked);
	game.socket.onAnyOutgoing?.(talked);
	const results = [];
	const pageErrors = [];
	const onError = (event) => pageErrors.push(event.error?.stack ?? event.reason?.stack ?? String(event.reason ?? event.message));
	window.addEventListener("error", onError);
	window.addEventListener("unhandledrejection", onError);
	// Scrolling status text outlives a short test, and Foundry throws destroying it on the next scene.
	const scrolling = game.settings.get("core", "scrollingStatusText");
	if (scrolling) await game.settings.set("core", "scrollingStatusText", false);
	// The suite was written on the Modern agent sheet, so it picks Modern through the agentSheet setting
	// (module/sheets/agent-sheet-style.js). The Classic sheet's tests pick their own.
	const agentSheet = game.settings.get(SYSTEM_ID, "agentSheet");
	await game.settings.set(SYSTEM_ID, "agentSheet", "modern");
	// NPCs open the NPC file in a new world (M207), but the suite was written on the Classic NPC sheet, so it makes
	// Classic the world's default for its run, through core's default sheets (applied at once, by the setting's
	// onChange). The NPC file's tests pick it (onModern); a test that changes the world's default puts this back.
	const restoreNpcSheet = await setDefaultSheet("npc", CLASSIC_NPC_SHEET);
	// The turn panel opening itself on every turn (M153) would put windows in front of every fight's test; the tests
	// of it turn it on.
	const turnPanel = game.settings.get(SYSTEM_ID, "turnPanelOpens");
	await game.settings.set(SYSTEM_ID, "turnPanelOpens", false);
	// A conflict revealing and resolving by itself (M160) would race the tests that click Reveal and Resolve; the tests
	// of it turn it on.
	const conflictAuto = game.settings.get(SYSTEM_ID, "conflictAutoAdvance");
	await game.settings.set(SYSTEM_ID, "conflictAutoAdvance", false);
	// The GC's client makes the world store as the world loads; a test shouldn't be the one that sees it made.
	await ensureStore();
	const consoleError = console.error;
	console.error = (...parts) => {
		pageErrors.push(parts.map((part) => part?.stack ?? String(part)).join(" "));
		consoleError.apply(console, parts);
	};
	try {
		for (const test of tests) {
			const title = `${test.batch} > ${test.name}`;
			if (grep && !title.toLowerCase().includes(grep.toLowerCase())) continue;
			if ((wanted && !wanted.has(title)) || unwanted.has(title)) continue;
			await tell({ event: "start", file: test.file, batch: test.batch, name: test.name, timeout: test.timeout });
			const result = await runOne(test, pageErrors);
			results.push(result);
			await tell({ event: "done", result });
		}
	} finally {
		window.removeEventListener("error", onError);
		window.removeEventListener("unhandledrejection", onError);
		console.error = consoleError;
		if (scrolling) await game.settings.set("core", "scrollingStatusText", true);
		await game.settings.set(SYSTEM_ID, "agentSheet", agentSheet);
		await restoreNpcSheet();
		await game.settings.set(SYSTEM_ID, "turnPanelOpens", turnPanel);
		await game.settings.set(SYSTEM_ID, "conflictAutoAdvance", conflictAuto);
	}
	return results;
}

/**
 * Show the chat log in the sidebar. With it collapsed or on another tab, Foundry pops each card up
 * as a notification, and one updated or deleted during the pop-up's animation throws. A test may
 * switch tabs (to the combat tracker, say), so this runs before each one.
 */
async function showChat() {
	ui.sidebar?.expand?.();
	await ui.sidebar?.changeTab?.("chat", "primary");
}

async function runOne(test, pageErrors) {
	await showChat();
	const settings = snapshotSettings();
	const apps = openApps();
	created = [];
	dialogAnswers.length = 0;
	dialogLog.length = 0;
	pageErrors.length = 0;
	aborted = false;
	currentStage = "start";
	const start = performance.now();
	let error = null;
	try {
		let timer;
		const timeout = new Promise((_, reject) => {
			timer = setTimeout(() => {
				aborted = true;
				reject(new AssertionError(`timed out after ${test.timeout / 1000}s, stuck at: ${currentStage}`));
			}, test.timeout);
		});
		try {
			await Promise.race([test.body(), timeout]);
		} finally {
			clearTimeout(timer);
		}
		await settle();
		if (pageErrors.length) error = `errors logged during the test:\n${pageErrors.join("\n")}`;
	} catch (thrown) {
		error = thrown instanceof AssertionError ? thrown.message : thrown?.stack ?? String(thrown);
		if (pageErrors.length) error += `\nalso logged:\n${pageErrors.join("\n")}`;
	}
	if (aborted) {
		// Give the abandoned body a moment to hit a wait and stop, and shut any dialog it left open.
		for (const app of foundry.applications.instances.values()) {
			if (app instanceof foundry.applications.api.DialogV2) await app.close({ animate: false }).catch(() => {});
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	const cleanup = [];
	// A target left on would be aimed at by every later check, until its scene went.
	for (const step of [() => closeAppsSince(apps), async () => releaseTargets(), deleteCreated, () => restoreSettings(settings)]) {
		try {
			await within(step, 30_000);
		} catch (thrown) {
			cleanup.push(thrown?.stack ?? String(thrown));
		}
	}
	if (cleanup.length) error = `${error ? `${error}\n` : ""}cleanup failed:\n${cleanup.join("\n")}`;
	return { file: test.file, batch: test.batch, name: test.name, ok: !error, error, ms: Math.round(performance.now() - start), dialogs: [...dialogLog] };
}
