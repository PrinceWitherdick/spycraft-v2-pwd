import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let hooks;
let settings;
let docs;
let unloadListeners;
let registerSheetRestore;
let restoreOpenSheets;
let registerRestorableWindow;

const fire = (hook, sheet) => (hooks[hook] ?? []).forEach((callback) => callback(sheet));
const unload = () => unloadListeners.forEach((listener) => listener());
const savedHere = () => settings.openSheets["world-a"];

/**
 * A sheet over a world document, positioned the way ApplicationV2 reports it.
 * @param {string} uuid
 */
function fakeSheet(uuid, { position = { left: 100, top: 50, width: 860, height: 920, zIndex: 101 }, pack = null, canSee = true } = {}) {
	const sheet = { position, minimized: false, render: vi.fn(async () => sheet), minimize: vi.fn() };
	sheet.document = { uuid, pack, sheet, testUserPermission: () => canSee };
	docs[uuid] = sheet.document;
	return sheet;
}

beforeEach(async () => {
	vi.useFakeTimers();
	hooks = {};
	settings = {};
	docs = {};
	unloadListeners = [];

	globalThis.Hooks = { on: (name, callback) => (hooks[name] ??= []).push(callback) };
	globalThis.window = {
		addEventListener: (type, listener) => {
			if (type === "beforeunload") unloadListeners.push(listener);
		}
	};
	globalThis.fromUuid = async (uuid) => docs[uuid] ?? null;
	globalThis.game = {
		world: { id: "world-a" },
		user: {},
		settings: {
			register: (_namespace, key, config) => { settings[key] = config.default; },
			get: (_namespace, key) => settings[key],
			set: async (_namespace, key, value) => { settings[key] = value; }
		}
	};

	// The list of open sheets lives in the module, so each test gets a fresh copy.
	vi.resetModules();
	({ registerRestorableWindow, registerSheetRestore, restoreOpenSheets } = await import("../../module/sheets/restore-open-sheets.js"));
	registerSheetRestore();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("saving open sheets", () => {
	it("saves where each actor, item and journal sheet is, under this world", () => {
		fire("renderActorSheetV2", fakeSheet("Actor.agent"));
		fire("renderItemSheetV2", fakeSheet("Actor.agent.Item.pistol", { position: { left: 5, top: 6, width: 480, height: 520, zIndex: 102 } }));
		fire("renderJournalEntrySheet", fakeSheet("JournalEntry.briefing"));
		vi.advanceTimersByTime(500);

		expect(savedHere()).toEqual({
			"Actor.agent": { left: 100, top: 50, width: 860, height: 920, zIndex: 101 },
			"Actor.agent.Item.pistol": { left: 5, top: 6, width: 480, height: 520, zIndex: 102 },
			"JournalEntry.briefing": { left: 100, top: 50, width: 860, height: 920, zIndex: 101 }
		});
	});

	it("forgets a sheet once it closes", () => {
		const sheet = fakeSheet("Actor.agent");
		fire("renderActorSheetV2", sheet);
		fire("closeActorSheetV2", sheet);
		vi.advanceTimersByTime(500);
		expect(savedHere()).toEqual({});
	});

	it("keeps the sheet that replaced another over the same document when the old one closes after", () => {
		const old = fakeSheet("Actor.agent");
		const replacement = fakeSheet("Actor.agent");
		fire("renderActorSheetV2", old);
		fire("renderActorSheetV2", replacement);
		fire("closeActorSheetV2", old);
		vi.advanceTimersByTime(500);
		expect(Object.keys(savedHere())).toEqual(["Actor.agent"]);
	});

	it("marks a minimized sheet and leaves out an automatic height", () => {
		const sheet = fakeSheet("Actor.agent", { position: { left: 1, top: 2, width: 300, height: "auto", zIndex: 3 } });
		sheet.minimized = true;
		fire("renderActorSheetV2", sheet);
		vi.advanceTimersByTime(500);
		expect(savedHere()["Actor.agent"]).toEqual({ left: 1, top: 2, width: 300, zIndex: 3, minimized: true });
	});

	it("saves where a sheet was dragged to as the page unloads", () => {
		const sheet = fakeSheet("Actor.agent");
		fire("renderActorSheetV2", sheet);
		// Dragging moves the window without rendering it again.
		sheet.position.left = 640;
		unload();
		expect(savedHere()["Actor.agent"].left).toBe(640);
	});

	it("saves the page each tab group is on, as the page unloads", () => {
		const sheet = fakeSheet("Actor.agent");
		sheet.tabGroups = { primary: "main" };
		fire("renderActorSheetV2", sheet);
		// Picking a tab shows the page without rendering the sheet again.
		sheet.tabGroups.primary = "gear";
		unload();
		expect(savedHere()["Actor.agent"].tabs).toEqual({ primary: "gear" });
	});

	it("leaves out sheets over compendium entries", () => {
		fire("renderItemSheetV2", fakeSheet("Compendium.spycraft.classes.Item.soldier", { pack: "spycraft.classes" }));
		vi.advanceTimersByTime(500);
		unload();
		expect(savedHere()).toEqual({});
	});

	it("keeps the sheets other worlds in this browser saved", () => {
		settings.openSheets = { "world-b": { "Actor.theirs": { left: 1, top: 1 } } };
		fire("renderActorSheetV2", fakeSheet("Actor.mine"));
		vi.advanceTimersByTime(500);
		expect(settings.openSheets["world-b"]).toEqual({ "Actor.theirs": { left: 1, top: 1 } });
		expect(Object.keys(savedHere())).toEqual(["Actor.mine"]);
	});

	it("saves nothing while the setting is off", () => {
		settings.restoreOpenSheets = false;
		fire("renderActorSheetV2", fakeSheet("Actor.agent"));
		vi.advanceTimersByTime(500);
		unload();
		expect(settings.openSheets).toEqual({});
	});
});

describe("reopening sheets", () => {
	it("reopens each sheet where it was", async () => {
		const sheet = fakeSheet("Actor.agent");
		settings.openSheets = { "world-a": { "Actor.agent": { left: 10, top: 20, width: 700, height: 800, zIndex: 105 } } };
		await restoreOpenSheets();
		expect(sheet.render).toHaveBeenCalledWith({ force: true, position: { left: 10, top: 20, width: 700, height: 800 } });
		expect(sheet.minimize).not.toHaveBeenCalled();
	});

	it("opens the back-most sheet first, so the front one ends in front", async () => {
		const opened = [];
		for (const uuid of ["Actor.front", "Actor.back", "Actor.middle"]) {
			fakeSheet(uuid).render.mockImplementation(async () => opened.push(uuid));
		}
		settings.openSheets = {
			"world-a": {
				"Actor.front": { zIndex: 110 },
				"Actor.back": { zIndex: 101 },
				"Actor.middle": { zIndex: 105 }
			}
		};
		await restoreOpenSheets();
		expect(opened).toEqual(["Actor.back", "Actor.middle", "Actor.front"]);
	});

	it("reopens a sheet on the tab it was showing", async () => {
		const sheet = fakeSheet("Actor.agent");
		sheet.tabGroups = {};
		sheet.render.mockImplementation(async () => expect(sheet.tabGroups.primary).toBe("career"));
		settings.openSheets = { "world-a": { "Actor.agent": { left: 10, top: 20, tabs: { primary: "career" } } } };
		await restoreOpenSheets();
		expect(sheet.render).toHaveBeenCalledWith({ force: true, position: { left: 10, top: 20 } });
	});

	it("opens on the default tab when the saved one is gone", async () => {
		const sheet = fakeSheet("Actor.agent");
		sheet.tabGroups = {};
		sheet._getTabsConfig = () => ({ tabs: [{ id: "main" }, { id: "skills" }] });
		settings.openSheets = { "world-a": { "Actor.agent": { tabs: { primary: "retired" } } } };
		await restoreOpenSheets();
		expect(sheet.tabGroups).toEqual({});
	});

	it("minimizes a sheet that was minimized", async () => {
		const sheet = fakeSheet("Actor.agent");
		settings.openSheets = { "world-a": { "Actor.agent": { left: 10, top: 20, minimized: true } } };
		await restoreOpenSheets();
		expect(sheet.render).toHaveBeenCalledWith({ force: true, position: { left: 10, top: 20 } });
		expect(sheet.minimize).toHaveBeenCalled();
	});

	it("leaves shut a sheet whose document is gone or that this user can no longer see", async () => {
		const hidden = fakeSheet("Actor.hidden", { canSee: false });
		const visible = fakeSheet("Actor.visible");
		settings.openSheets = { "world-a": { "Actor.deleted": {}, "Actor.hidden": {}, "Actor.visible": {} } };
		await restoreOpenSheets();
		expect(hidden.render).not.toHaveBeenCalled();
		expect(visible.render).toHaveBeenCalled();
	});

	it("carries on past a sheet that fails to render", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		fakeSheet("Actor.broken").render.mockRejectedValue(new Error("template missing"));
		const working = fakeSheet("Actor.working");
		settings.openSheets = { "world-a": { "Actor.broken": { zIndex: 1 }, "Actor.working": { zIndex: 2 } } };
		await restoreOpenSheets();
		expect(working.render).toHaveBeenCalled();
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});

	it("reopens nothing another world left open", async () => {
		const sheet = fakeSheet("Actor.theirs");
		settings.openSheets = { "world-b": { "Actor.theirs": { left: 10, top: 20 } } };
		await restoreOpenSheets();
		expect(sheet.render).not.toHaveBeenCalled();
	});

	it("reopens nothing while the setting is off", async () => {
		const sheet = fakeSheet("Actor.agent");
		settings.restoreOpenSheets = false;
		settings.openSheets = { "world-a": { "Actor.agent": { left: 10, top: 20 } } };
		await restoreOpenSheets();
		expect(sheet.render).not.toHaveBeenCalled();
	});

	it("keeps every saved sheet when the page unloads before they have all reopened", async () => {
		const saved = { "Actor.first": { left: 1, top: 1, zIndex: 1 }, "Actor.second": { left: 2, top: 2, zIndex: 2 } };
		settings.openSheets = { "world-a": saved };
		const first = fakeSheet("Actor.first");
		const second = fakeSheet("Actor.second");
		first.render.mockImplementation(async () => fire("renderActorSheetV2", first));
		let finishSecond;
		second.render.mockImplementation(() => new Promise((resolve) => {
			finishSecond = () => resolve(fire("renderActorSheetV2", second));
		}));

		const restoring = restoreOpenSheets();
		await vi.advanceTimersByTimeAsync(1000);
		unload();
		expect(savedHere()).toEqual(saved);

		finishSecond();
		await restoring;
		await vi.advanceTimersByTimeAsync(500);
		expect(Object.keys(savedHere())).toEqual(["Actor.first", "Actor.second"]);
	});
});

describe("windows that aren't sheets", () => {
	const fakeWindow = (extra = {}) => {
		const app = { position: { left: 40, top: 30, width: 900, height: 820, zIndex: 120 }, minimized: false, minimize: vi.fn(), ...extra };
		app.render = vi.fn(async () => app);
		return app;
	};

	it("saves a registered window under its class while it's open", () => {
		registerRestorableWindow("MissionLedger", () => null);
		const app = fakeWindow();
		fire("renderMissionLedger", app);
		vi.advanceTimersByTime(500);
		expect(savedHere()).toEqual({ "window:MissionLedger:": { left: 40, top: 30, width: 900, height: 820, zIndex: 120 } });
		fire("closeMissionLedger", app);
		vi.advanceTimersByTime(500);
		expect(savedHere()).toEqual({});
	});

	it("tells one of a class's windows from another by its key", () => {
		registerRestorableWindow("AgentBuilder", () => null, (app) => `create:${app.actorId}`);
		const one = fakeWindow({ actorId: "a1" });
		const two = fakeWindow({ actorId: "a2", position: { left: 1, top: 2, zIndex: 130 } });
		fire("renderAgentBuilder", one);
		fire("renderAgentBuilder", two);
		fire("closeAgentBuilder", one);
		vi.advanceTimersByTime(500);
		expect(savedHere()).toEqual({ "window:AgentBuilder:create:a2": { left: 1, top: 2, zIndex: 130 } });
	});

	it("reopens it where it was, on its tab, among the sheets in front-to-back order", async () => {
		const app = fakeWindow({ tabGroups: {} });
		const opened = [];
		app.render.mockImplementation(async () => opened.push("window"));
		fakeSheet("Actor.front").render.mockImplementation(async () => opened.push("Actor.front"));
		const reopen = vi.fn(async () => app);
		registerRestorableWindow("AgentBuilder", reopen, () => "x");
		settings.openSheets = {
			"world-a": {
				"Actor.front": { zIndex: 110 },
				"window:AgentBuilder:level:a1": { left: 7, top: 8, zIndex: 101, tabs: { primary: "feats" } }
			}
		};
		await restoreOpenSheets();
		expect(reopen).toHaveBeenCalledWith("level:a1");
		expect(app.render).toHaveBeenCalledWith({ force: true, position: { left: 7, top: 8 } });
		expect(app.tabGroups).toEqual({ primary: "feats" });
		expect(opened).toEqual(["window", "Actor.front"]);
	});

	it("leaves it shut when it says it can't open, or nothing registers its class", async () => {
		registerRestorableWindow("GcDicePanel", () => null);
		settings.openSheets = { "world-a": { "window:GcDicePanel:": { left: 7, top: 8 }, "window:Retired:": { left: 1, top: 1 } } };
		await restoreOpenSheets();
		vi.advanceTimersByTime(500);
		expect(savedHere()).toEqual({});
	});
});
