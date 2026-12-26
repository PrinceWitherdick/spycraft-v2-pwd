/**
 * The solo tutorial's run (module/actions/tutorial.js, M214) against stand-ins for Foundry and the coach's panel: who it
 * belongs to, what's done with one cut short, and that a stage is set again if it wasn't finished. And Show me's way back
 * to the map (module/tutorial/windows.js). Playing it is in tests/foundry/tutorial.smoke.js.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { goOn } from "../module/rules/tutorial.js";
import { SETTINGS, TUTORIAL_RUN_HOOK } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";
import { NIGHT_DESK } from "../module/tutorial/night-desk.js";
import { hooksStub, settled } from "./tutorial-stubs.js";

const table = vi.hoisted(() => ({ breaks: false, panned: [], placed: [] }));

vi.mock("../module/apps/CoachPanel.js", () => ({
	CoachPanel: class {
		constructor(options) { Object.assign(this, { options, progress: options.progress, shown: false }); }
		to(progress) { this.progress = progress; this.options.onProgress(progress); }
		async open() { this.shown = true; return this; }
		get element() { return this.shown ? {} : null; }
		close() { if (this.shown) { this.shown = false; this.options.onClose?.(this.progress); } }
	}
}));
vi.mock("../module/tutorial/watch.js", () => ({ watchTutorial: () => ({ standing: () => [], stop: () => {} }) }));
vi.mock("../module/apps/RollRequestApp.js", () => ({ RollRequestApp: {} }));
vi.mock("../module/apps/combat-window.js", () => ({ openCombatWindow: () => {} }));
vi.mock("../module/chat/check-card.js", () => ({ CHECK_FLAG: "check", cardState: () => null }));
vi.mock("../module/chat/cards.js", () => ({ OF_COMBAT_FLAG: "ofCombat", flagState: (message, flag) => message?.flags?.[SYSTEM_ID]?.[flag] ?? null, flaggedMessages: () => [] }));
vi.mock("../module/rulebook/BookReader.js", () => ({ openRulebook: () => {} }));
vi.mock("../module/rulebook/store.js", () => ({ canOpenPage: () => false }));
vi.mock("../module/dialogs.js", () => ({ spycraftDialog: { confirm: async () => { table.asked?.(); return true; } } }));
vi.mock("../module/actions/action-dice.js", () => ({ gcDice: () => 5, startingDice: () => 3, playerAgents: () => [] }));
vi.mock("../module/actions/briefing.js", () => ({ BRIEFING_TYPE: "briefing", currentIntelFiles: () => ({ files: {} }), openBriefing: () => {}, openBriefingPage: () => {}, previewBriefing: () => {} }));
vi.mock("../module/actions/check.js", () => ({ confirm: async () => true, chooseMany: async () => null, chooseOption: async () => null }));
vi.mock("../module/actions/conditions.js", () => ({ backOnFeet: async () => {}, UNHURT: {} }));
vi.mock("../module/actions/scene.js", () => ({
	enlist: async (combat, tokens) => {
		if (table.breaks) throw new Error("cut short");
		combat.combatants.push(...tokens.map(({ id }) => ({ tokenId: id })));
	},
	panToPoint: async (id, point) => { table.panned.push([id, point]); },
	placedToken: (actor) => (actor && canvas.scene?.id === "map" ? { document: { parent: { id: "map" } }, center: { x: 1, y: 2 }, control: () => {} } : null)
}));
vi.mock("../module/actions/intel-phase.js", () => ({ currentBoard: () => ({ transmissions: [] }) }));
vi.mock("../module/actions/token-moves.js", () => ({ FORCED_MOVE: "forced" }));
vi.mock("../module/actions/wrap-up.js", () => ({ NO_WRAP_UP: "noWrapUp" }));

const { openTutorial, registerTutorial } = await import("../module/actions/tutorial.js");
const { live, stages } = await import("../module/actions/tutorial-world.js");
const { tutorialWindows } = await import("../module/tutorial/windows.js");

const settings = new Map();
const settle = () => settled(stages);
const stored = () => settings.get(SETTINGS.tutorialRun);
const actor = (part) => ({ id: part, uuid: `Actor.${part}`, flags: { [SYSTEM_ID]: { tutorial: { run: "run1", part } } } });
const none = () => Object.assign([], { documentClass: { deleteDocuments: async () => {} } });

/** Another browser writes the run's record, and this one hears of it. */
async function write(run) {
	settings.set(SETTINGS.tutorialRun, run);
	Hooks.callAll(TUTORIAL_RUN_HOOK);
	await settle();
}

beforeEach(() => {
	Object.assign(table, { asked: null, breaks: false, panned: [], placed: [] });
	live.run = null;
	settings.clear();
	vi.stubGlobal("Hooks", hooksStub());
	vi.stubGlobal("ui", { notifications: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } });
	vi.stubGlobal("fromUuidSync", () => null);
	vi.stubGlobal("document", { createElement: () => ({ style: {}, remove: () => {} }) });
	vi.stubGlobal("foundry", { applications: { instances: new Map() }, utils: {} });
	const actors = Object.assign(["agent", "guard", "porter"].map(actor), { get: () => null, documentClass: none().documentClass });
	const scene = (id) => ({ id, view: async () => { canvas.scene = game.scenes.get(id); } });
	const map = { ...scene("map"), tokens: actors.map((each) => ({ id: `token-${each.id}`, actor: each })), updateEmbeddedDocuments: async (_type, updates) => { table.placed.push(updates); } };
	const scenes = Object.assign(new Map([["map", map], ["other", scene("other")]]), none(), { filter: () => [] });
	const combats = none();
	combats.get = (id) => combats.find((combat) => combat.id === id);
	combats.documentClass.create = async (data) => { const made = { ...data, combatants: [] }; combats.push(made); return made; };
	vi.stubGlobal("CONFIG", { queries: {}, Combat: combats });
	vi.stubGlobal("canvas", { ready: true, scene: scenes.get("map") });
	const users = new Map(["gc", "gc2"].map((id) => [id, { id, name: id, isGM: true, active: id === "gc", flags: {}, get isSelf() { return game.user === this; } }]));
	users.filter = (is) => [...users.values()].filter(is);
	vi.stubGlobal("game", {
		users, user: users.get("gc"), actors, scenes, combats, messages: none(), journal: none(), folders: none(), release: { generation: 13 }, version: "13.350",
		settings: { get: (_scope, key) => settings.get(key), set: async (_scope, key, value) => { settings.set(key, value); Hooks.callAll(`${SYSTEM_ID}.${key}`); } },
		i18n: { has: () => false, localize: (key) => key, format: (key) => key, lang: "en" }
	});
	settings.set(SETTINGS.tutorialRun, { id: "run1", user: "gc", scene: "map", page: "page", before: { scene: "other", gcDice: 5 }, gcDice: 5, staged: [], progress: null });
	registerTutorial();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("whose run it is", () => {
	it("is the GC's who takes it on, and the first one's coach is put away", async () => {
		settings.set(SETTINGS.tutorialRun, { ...stored(), user: "gc2" });
		await openTutorial();
		await settle();
		expect(stored().user).toBe("gc");
		const { coach } = live.run;
		await write({ ...stored(), user: "gc2" });
		expect(coach.shown).toBe(false);
		expect(live.run).toBeNull();
	});

	it("isn't taken from a GC who's still at it", async () => {
		settings.set(SETTINGS.tutorialRun, { ...stored(), user: "gc2" });
		game.users.get("gc2").active = true;
		await openTutorial();
		expect(live.run).toBeNull();
		expect(stored().user).toBe("gc2");
	});

	it("lets go of the coach when another GC clears it up", async () => {
		for (const gone of [(run) => ({ ...run, clearing: true }), () => ({})]) {
			const run = stored();
			const coach = await openTutorial();
			await settle();
			await write(gone(run));
			expect(coach.shown).toBe(false);
			expect(live.run).toBeNull();
			await write(run);
		}
	});
});

describe("the GC's dice", () => {
	const spend = async (count) => { await game.settings.set("", SETTINGS.gcActionDice, count); await settle(); };
	it("are the run's own doing while it's played, and the campaign's once the coach is put away or at its end", async () => {
		const coach = await openTutorial();
		await spend(3);
		expect(stored().gcDice).toBe(3);
		coach.progress = { ...coach.progress, finished: true };
		await spend(8);
		expect(stored().gcDice, "at its end").toBe(3);
		coach.progress = { ...coach.progress, finished: false };
		// A group's coach goes on listening with its panel away.
		coach.shown = false;
		await spend(9);
		expect(live.run).not.toBeNull();
		expect(stored().gcDice, "put away").toBe(3);
	});
});

describe("the chat's cards", () => {
	const said = (flags) => {
		const message = { flags: { [SYSTEM_ID]: flags }, updateSource: vi.fn() };
		Hooks.callAll("preCreateChatMessage", message);
		return message.updateSource.mock.calls.map(([change]) => Object.values(change)[0]);
	};
	it("about the run's fight are the run's from whichever GC's browser posts them, and nobody else's are", () => {
		game.combats.push({ id: "ours", flags: { [SYSTEM_ID]: { tutorial: { run: "run1" } } } }, { id: "theirs", flags: {} });
		expect(live.run, "a browser with no coach").toBeNull();
		expect(said({ card: true, ofCombat: "ours" })).toEqual([{ run: "run1" }]);
		expect([{ card: true, ofCombat: "theirs" }, { card: true, ofCombat: "gone" }, { card: true }].map(said)).toEqual([[], [], []]);
	});
});

it("makes nothing over another GC's run begun while this one was being asked about", async () => {
	settings.set(SETTINGS.tutorialRun, {});
	const theirs = { id: "run2", user: "gc2", scene: "", before: {} };
	table.asked = () => settings.set(SETTINGS.tutorialRun, theirs);
	expect(await openTutorial()).toBeNull();
	expect(stored()).toBe(theirs);
	expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
	expect(ui.notifications.error).not.toHaveBeenCalled();
});

it("clears up a group's run cut short as it was made, rather than play it alone", async () => {
	settings.set(SETTINGS.tutorialRun, { ...stored(), before: { ...stored().before, characters: {} } });
	await openTutorial();
	expect(live.run).toBeNull();
	expect(stored()).toEqual({});
});

it("sets a stage again that was cut short, and only then", async () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	const coach = await openTutorial();
	table.breaks = true;
	coach.to({ ...coach.progress, chapter: "desk", step: "guard-comes" });
	await settle();
	expect(stored().progress.step, "the place is kept all the same").toBe("guard-comes");
	expect(stored().staged).toEqual([]);
	coach.close();
	table.breaks = false;
	const again = await openTutorial();
	await settle();
	expect(stored().staged).toEqual(["guard-comes"]);
	expect(game.combats).toHaveLength(1);
	expect(game.combats[0].combatants.map(({ tokenId }) => tokenId)).toEqual(["token-agent", "token-guard"]);
	const sets = table.placed.length;
	again.to(goOn(again.progress, NIGHT_DESK));
	await settle();
	expect(table.placed).toHaveLength(sets);
});

it("goes back to the run's map to show a token, from whatever scene is on screen", async () => {
	canvas.scene = game.scenes.get("other");
	const { windows } = tutorialWindows({ actorsOf: (part) => [actor(part)], scene: () => game.scenes.get("map"), page: () => null });
	await windows.guardToken.open();
	expect(canvas.scene.id).toBe("map");
	expect(table.panned).toEqual([["map", { x: 1, y: 2 }]]);
});
