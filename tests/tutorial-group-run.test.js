/**
 * The group tutorial's run (module/actions/tutorial-group.js, M215) on one browser at a time, against stand-ins for
 * Foundry, the coach's panel and the listener: when a chapter opens, what the GC's browser writes down for a player, what
 * a player's is and isn't told, and that both let go when the run is cleared up. What it makes in the world, and two
 * browsers together, are in tests/foundry/tutorial-group.smoke.js.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { advance, goOn, skipStep } from "../module/rules/tutorial.js";
import { startGroup } from "../module/rules/tutorial-group.js";
import { TUTORIAL_RUN_HOOK } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";
import { NIGHT_DESK_GROUP } from "../module/tutorial/night-desk-group.js";
import { hooksStub, settled } from "./tutorial-stubs.js";

const table = vi.hoisted(() => ({ run: null, placed: [], fights: 0, listeners: [], coaches: [], stored: [] }));

vi.mock("../module/apps/CoachPanel.js", () => ({
	CoachPanel: class {
		constructor(options) { Object.assign(this, { options, progress: options.progress, opened: 0, shown: false, helped: 0 }); table.coaches.push(this); }
		async take(progress) { if (JSON.stringify(progress) !== JSON.stringify(this.progress)) this.to(progress); }
		to(progress) { if (progress !== this.progress) { this.progress = progress; this.options.onProgress(progress); } }
		async signal(signal) { this.to(advance(this.progress, NIGHT_DESK_GROUP, signal)); }
		async open() { if (!this.shown) { this.shown = true; this.opened++; } return this; }
		get element() { return this.shown ? {} : null; }
		async refresh() {}
		async showMe() { this.helped++; }
		close() { if (this.shown) { this.shown = false; this.options.onClose?.(this.progress); } }
	}
}));
vi.mock("../module/tutorial/watch.js", () => ({
	watchTutorial: (options) => { const listener = { ...options, stopped: false }; table.listeners.push(listener); return { standing: () => [], stop: () => { listener.stopped = true; } }; }
}));
vi.mock("../module/tutorial/windows.js", () => ({ tutorialWindows: () => ({ windows: {}, remove: () => {} }) }));
vi.mock("../module/rulebook/BookReader.js", () => ({ openRulebook: () => {} }));
vi.mock("../module/rulebook/store.js", () => ({ canOpenPage: () => false }));
vi.mock("../module/actions/action-dice.js", () => ({ gcDice: () => 5, playerAgents: () => [] }));
vi.mock("../module/actions/briefing.js", () => ({ currentIntelFiles: () => ({ files: {} }), openBriefing: () => {}, previewBriefing: () => {} }));
vi.mock("../module/actions/check.js", () => ({ chooseMany: async () => null, chooseOption: async () => null }));
vi.mock("../module/actions/conditions.js", () => ({ UNHURT: {} }));
vi.mock("../module/actions/scene.js", () => ({ enlist: () => {}, placedToken: () => null }));
vi.mock("../module/actions/intel-phase.js", () => ({ currentBoard: () => ({ transmissions: [] }) }));
vi.mock("../module/actions/tutorial-world.js", async () => {
	const { serialQueue } = await import("../module/queries.js");
	const { SYSTEM_ID: id } = await import("../module/system-id.js");
	const { TUTORIAL_RUN_HOOK: hook } = await import("../module/settings.js");
	const { partIn } = await import("../module/rules/tutorial-run.js");
	const flagsOf = (document) => document?.flags?.[id];
	const playsIn = (actor, run) => partIn(flagsOf(actor), run);
	return {
		CALIBER: 1, PLACE_FLAG: "tutorialPlace", live: { run: null }, stages: serialQueue(), flagsOf, playsIn, tagOf: (document) => flagsOf(document)?.tutorial ?? {},
		agentsOf: (run) => game.actors.filter((actor) => playsIn(actor, run.id) === "agent"), playersHere: () => game.users.filter((user) => user.active && !user.isGM),
		currentRun: () => (table.run?.id ? table.run : null),
		patchRun: async (run, changes) => {
			if (table.run?.id !== run) return null;
			table.run = { ...table.run, ...structuredClone(changes(table.run)) };
			Hooks.callAll(hook);
			return table.run;
		},
		placeTokens: async (_scene, updates) => { table.placed.push(updates); }, makeFight: async () => { table.fights++; }, runFight: () => null,
		clearTutorial: async () => {}, getUp: async () => {}, agentData: () => {}, dealDice: () => {}, dealGcDice: () => {}, BY_RUN: {}, makeBriefing: () => {}, makeFolders: () => {},
		makeScene: () => {}, npcData: () => {}, readyAgent: () => {}, runFlags: () => {}, takeOver: async (run) => run, tokenData: () => {}, setUp: () => {}
	};
});

const { openGroup, registerTutorialGroup } = await import("../module/actions/tutorial-group.js");
const { live, stages } = await import("../module/actions/tutorial-world.js");

const RUN = "run1";
const PLACE = `flags.${SYSTEM_ID}.tutorialPlace`;
let users;
let actors;
const settle = () => settled(stages);
const actor = (uuid, tutorial, statuses = []) => ({ uuid, id: uuid, statuses: new Set(statuses), flags: { [SYSTEM_ID]: { tutorial: { run: RUN, ...tutorial } } } });
const cardOf = (coach) => coach.progress.step;
const said = (user, more) => ({ who: "agent", actor: user, ...more });

/** Log this browser in as someone. */
async function login(id) {
	game.user = users.get(id);
	registerTutorialGroup();
	Hooks.callAll("ready");
	await settle();
	return live.run;
}

/** Load this browser's page afresh. */
function reload(id) {
	live.run = null;
	vi.stubGlobal("Hooks", hooksStub());
	return login(id);
}

/** A player's place is written on their User, and everyone's browser hears of it. */
function write(id, progress, more = {}) {
	users.get(id).flags = { [SYSTEM_ID]: { tutorialPlace: { ...more, run: RUN, progress } } };
	Hooks.callAll("updateUser", users.get(id), { flags: { [SYSTEM_ID]: { tutorialPlace: {} } } });
}
async function store(id, progress) {
	write(id, progress);
	await settle();
}

/** Go through cards until one, or to the chapter's end. */
function through(progress, step = null) {
	let now = progress;
	for (let card = 0; card < 60 && now.step !== step && now.step !== null; card++) now = skipStep(now, NIGHT_DESK_GROUP);
	return now;
}

beforeEach(() => {
	Object.assign(table, { placed: [], fights: 0, listeners: [], coaches: [], stored: [] });
	live.run = null;
	vi.stubGlobal("Hooks", hooksStub());
	const person = (id, isGM = false) => ({
		id, name: id, isGM, active: true, flags: {},
		async update(changes) {
			table.stored.push(changes);
			const [[, value]] = Object.entries(changes);
			if (value?.run) write(id, value.progress, value);
			else this.flags = {};
		}
	});
	users = new Map([["gc", person("gc", true)], ["ann", person("ann")], ["bob", person("bob")]]);
	for (const user of users.values()) user.isSelf = false;
	users.filter = (is) => [...users.values()].filter(is);
	actors = [actor("a", { part: "agent", user: "ann" }), actor("b", { part: "agent", user: "bob" }), actor("g1", { part: "guard" }), actor("g2", { part: "guard" }), actor("p", { part: "porter" })];
	const guards = { g1: 0, g2: 1 };
	const tokens = actors.map((each) => ({ id: `t-${each.uuid}`, actor: each, flags: { [SYSTEM_ID]: { tutorial: { run: RUN, index: guards[each.uuid] } } } }));
	const scene = { id: "scene", tokens: Object.assign(tokens, { contents: tokens }), view: async () => {} };
	vi.stubGlobal("game", {
		users, user: null, actors, scenes: new Map([["scene", scene]]), release: { generation: 13 }, version: "13", settings: { get: () => null },
		i18n: { has: () => false, localize: (key) => key, format: (key) => key }
	});
	vi.stubGlobal("canvas", { ready: false, scene });
	vi.stubGlobal("ui", { notifications: { info: vi.fn(), warn: vi.fn() } });
	vi.stubGlobal("CONFIG", { queries: {} });
	vi.stubGlobal("foundry", { utils: {}, data: { operators: {} } });
	vi.stubGlobal("fromUuidSync", (uuid) => actors.find((each) => each.uuid === uuid) ?? null);
	table.run = { id: RUN, user: "gc", scene: "scene", page: "page", before: {}, gcDice: 5, staged: [], progress: null, group: startGroup(NIGHT_DESK_GROUP, ["ann", "bob"]) };
});
afterEach(() => vi.unstubAllGlobals());

describe("on the GC's browser", () => {
	it("opens the next chapter, its map set, once everyone's done and not before", async () => {
		const { coach } = await login("gc");
		expect(cardOf(coach)).toBe("welcome-gc");
		coach.to(through(coach.progress));
		const at = () => through({ ...coach.progress, seats: ["agent"], step: "welcome-player", trail: [], results: {} });
		await store("ann", at());
		expect(table.run.group.chapter).toBe("briefing");
		await store("bob", at());
		expect(table.run.group.chapter).toBe("wall");
		expect(coach.progress).toMatchObject({ chapter: "wall", step: "gc-wall" });
		expect(table.run.progress.step, "the GC's own place is stored").toBe("gc-wall");
	});

	it("doesn't wait for someone who's left, and stays put with every player gone", async () => {
		const { coach } = await login("gc");
		users.get("ann").active = false;
		users.get("bob").active = false;
		coach.to(through(coach.progress));
		await settle();
		expect(table.run.group.chapter).toBe("briefing");
		users.get("ann").active = true;
		await store("ann", through({ ...coach.progress, seats: ["agent"], step: "welcome-player", trail: [], results: {} }));
		expect(table.run.group.chapter).toBe("wall");
	});

	it("moves on at a press, once each, and stands each player where their climb put them", async () => {
		const { coach } = await login("gc");
		const { moveOn } = coach.options.table;
		await Promise.all([moveOn(), moveOn()]);
		await settle();
		expect(table.run.group.chapter).toBe("wall");
		await store("ann", { ...coach.progress, seats: ["agent"], step: null, results: { climb: "success" } });
		await store("bob", { ...coach.progress, seats: ["agent"], step: "climb", results: { climb: "failure" } });
		await moveOn();
		await settle();
		expect(table.run.group.chapter).toBe("hall");
		const placed = Object.fromEntries(table.placed.at(-1).map(({ _id, x, y }) => [_id, [x / 100, y / 100]]));
		expect(placed).toMatchObject({ "t-a": [6, 2], "t-b": [7, 9], "t-g1": [10, 5] });
		expect(table.fights).toBe(0);
		await moveOn();
		await moveOn();
		await settle();
		expect(table.run.group.chapter).toBe("desk");
		expect(table.fights).toBe(1);
	});

	it("leaves the GC where they are over a reload once they've finished or put it away, until they press Resume", async () => {
		const scene = game.scenes.get("scene");
		scene.view = vi.fn(async () => { canvas.scene = scene; });
		await login("gc");
		canvas.scene = { id: "campaign" };
		for (const leave of [(coach) => coach.close(), (coach) => coach.to({ ...coach.progress, finished: true })]) {
			leave(live.run.coach);
			await settle();
			const { coach } = await reload("gc");
			expect(coach.shown).toBe(false);
			expect(scene.view).not.toHaveBeenCalled();
			expect(canvas.scene.id).toBe("campaign");
			await openGroup(table.run);
			await settle();
			expect(coach.shown).toBe(true);
			expect(canvas.scene).toBe(scene);
			expect(table.run.shut).toBeNull();
			canvas.scene = { id: "campaign" };
			scene.view.mockClear();
		}
	});

	it("writes down a player's secret roll without how it went, even when it's seen before their place is", async () => {
		await login("gc");
		table.listeners[0].onSignal(said("a", { signal: "check", skill: "bluff", check: "deception", secret: true, outcome: "failure" }));
		await settle();
		expect(table.run.group.settled).toEqual({});
		await store("ann", { script: NIGHT_DESK_GROUP.id, seats: ["agent"], gated: true, chapter: "porter", step: "lie", trail: [], results: { "who-talks": "offered" }, due: [], seen: [], finished: false });
		expect(table.run.group.settled).toEqual({ ann: { lie: "done" } });
	});

	it("counts the guards beaten once the last is down", async () => {
		const { coach } = await login("gc");
		coach.progress = { ...coach.progress, chapter: "desk", step: "fight-on" };
		const down = { signal: "down", who: "guard" };
		actors[2].statuses.add("unconscious");
		table.listeners[0].onSignal(down);
		expect(cardOf(coach)).toBe("fight-on");
		actors[3].statuses.add("dead");
		table.listeners[0].onSignal(down);
		expect(cardOf(coach)).toBe("end-fight");
	});
});

describe("on a player's browser", () => {
	it("opens a coach by itself, on their own cards, and tells the GC's where they are", async () => {
		const { coach, gc } = await login("ann");
		expect(gc).toBe(false);
		expect(coach.shown).toBe(true);
		expect(cardOf(coach)).toBe("welcome-player");
		expect(coach.options.table).toBeNull();
		expect(users.get("ann").flags[SYSTEM_ID].tutorialPlace).toMatchObject({ run: RUN, progress: { step: "welcome-player" } });
		coach.to(goOn(coach.progress, NIGHT_DESK_GROUP));
		await settle();
		expect(users.get("ann").flags[SYSTEM_ID].tutorialPlace.progress.step).toBe("get-briefing");
		expect(table.stored.every((change) => Object.keys(change)[0].replace("==", "") === PLACE)).toBe(true);
	});

	it("knows their own agent from the others", async () => {
		await login("ann");
		expect(actors.map(table.listeners[0].partOf)).toEqual(["agent", "ally", "guard", "guard", "porter"]);
	});

	it("isn't told how a secret roll went, nor what rests on the GC's rolls", async () => {
		const { coach } = await login("ann");
		coach.progress = { ...coach.progress, chapter: "porter", step: "lie", results: { "who-talks": "offered" } };
		table.listeners[0].onSignal(said("a", { signal: "check", skill: "bluff", check: "deception", secret: true, outcome: "failure", threat: false, error: true, natural: 1 }));
		await settle();
		expect(coach.progress).toMatchObject({ step: "secret", results: { lie: "done" }, due: [] });
		coach.progress = { ...coach.progress, chapter: "hall", step: "hide-result" };
		table.listeners[0].onSignal(said("a", { signal: "settled", skill: "sneak", check: "hide", outcome: "success" }));
		expect(cardOf(coach)).toBe("hide-result");
		// The GC's browser says so in the run's record.
		table.run = { ...table.run, group: { ...table.run.group, chapter: "hall", settled: { ann: { "hide-result": "failure" } } } };
		Hooks.callAll(TUTORIAL_RUN_HOOK);
		await settle();
		expect(cardOf(coach)).toBe("seen");
	});

	it("comes back with the next chapter, or when the GC asks", async () => {
		const { coach } = await login("ann");
		coach.close();
		expect(ui.notifications.info).toHaveBeenCalledTimes(1);
		table.run = { ...table.run, group: { ...table.run.group, chapter: "wall" } };
		Hooks.callAll(TUTORIAL_RUN_HOOK);
		await settle();
		expect(coach.shown).toBe(true);
		expect(coach.progress.chapter).toBe("wall");
		coach.close();
		const help = CONFIG.queries[`${SYSTEM_ID}.tutorialHelp`];
		expect(help({}, { user: users.get("bob") }), "only a GC may").toBe(false);
		expect(help({}, { user: users.get("gc") })).toBe(true);
		await settle();
		expect(coach).toMatchObject({ shown: true, helped: 1 });
	});

	it("stays put away over a reload, until the next chapter or Help", async () => {
		const { coach } = await login("ann");
		coach.close();
		await settle();
		expect(users.get("ann").flags[SYSTEM_ID].tutorialPlace).toMatchObject({ shut: "briefing" });
		const { coach: again } = await reload("ann");
		expect(again).not.toBe(coach);
		expect(again.shown).toBe(false);
		expect(CONFIG.queries[`${SYSTEM_ID}.tutorialHelp`]({}, { user: users.get("gc") })).toBe(true);
		await settle();
		expect(again.shown).toBe(true);
		expect(users.get("ann").flags[SYSTEM_ID].tutorialPlace.shut).toBeNull();
		again.close();
		await settle();
		table.run = { ...table.run, group: { ...table.run.group, chapter: "wall" } };
		expect((await reload("ann")).coach, "a chapter that opened while they were away").toMatchObject({ shown: true, progress: { chapter: "wall" } });
	});

	it("lets go when the run's being cleared up, and leaves nothing on their user", async () => {
		const { coach } = await login("ann");
		table.run = { ...table.run, clearing: true };
		Hooks.callAll(TUTORIAL_RUN_HOOK);
		await settle();
		expect(live.run).toBeNull();
		expect(coach.shown).toBe(false);
		expect(table.listeners[0].stopped).toBe(true);
		expect(ui.notifications.info, "that isn't a pause").not.toHaveBeenCalled();
		table.run = {};
		Hooks.callAll(TUTORIAL_RUN_HOOK);
		await settle();
		expect(users.get("ann").flags).toEqual({});
	});

	it("stays out of a run they aren't in", async () => {
		table.run.group.players = ["bob"];
		expect(await login("ann")).toBeNull();
		table.run = { ...table.run, group: { ...table.run.group, players: ["bob", "ann"], chapter: "hall" } };
		Hooks.callAll(TUTORIAL_RUN_HOOK);
		await settle();
		expect(live.run.coach.progress, "until they're added, at the chapter it's on").toMatchObject({ chapter: "hall", step: "target-guard" });
	});
});
