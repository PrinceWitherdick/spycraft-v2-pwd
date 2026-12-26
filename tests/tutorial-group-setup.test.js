/**
 * Setting up a group's tutorial and clearing it away (module/actions/tutorial-group.js and tutorial-world.js, M215),
 * with the compendiums' real data and stand-ins for Foundry's documents: who's made for whom, and that everything is
 * put back. tests/foundry/tutorial-group.smoke.js does it in Foundry.
 */
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copiedFromIds } from "../module/rules/gear.js";
import { isTutorialMade } from "../module/rules/tutorial-run.js";
import { SETTINGS } from "../module/settings.js";
import { SYSTEM_ID, packId } from "../module/system-id.js";
import { TEAM } from "../module/tutorial/scene.js";
import { hooksStub, settled } from "./tutorial-stubs.js";

const table = vi.hoisted(() => ({ picked: null }));

vi.mock("../module/apps/CoachPanel.js", () => ({
	CoachPanel: class {
		constructor(options) { this.options = options; this.progress = options.progress; }
		async open() { return this; }
		async take() {}
		async refresh() {}
		close() {}
	}
}));
vi.mock("../module/tutorial/watch.js", () => ({ watchTutorial: () => ({ standing: () => [], stop: () => {} }) }));
vi.mock("../module/tutorial/windows.js", () => ({ tutorialWindows: () => ({ windows: {}, remove: () => {} }) }));
vi.mock("../module/rulebook/BookReader.js", () => ({ openRulebook: () => {} }));
vi.mock("../module/rulebook/store.js", () => ({ canOpenPage: () => false }));
vi.mock("../module/dialogs.js", () => ({ spycraftDialog: { confirm: async () => true } }));
vi.mock("../module/actions/action-dice.js", () => ({
	gcDice: () => game.settings.get("", "gcActionDice"), startingDice: () => 3, playerAgents: () => game.actors.filter((actor) => actor.type === "agent" && !actor.flags?.made)
}));
vi.mock("../module/actions/briefing.js", () => ({ BRIEFING_TYPE: "briefing", currentIntelFiles: () => ({ files: {} }), openBriefing: () => {}, previewBriefing: () => {} }));
vi.mock("../module/actions/check.js", () => ({ chooseMany: async ({ entries }) => table.picked?.(entries) ?? new Set(entries.map(({ id }) => id)), chooseOption: async () => null }));
vi.mock("../module/actions/conditions.js", () => ({
	backOnFeet: async () => {}, UNHURT: { "system.vitality.damage": 0, "system.wounds.damage": 0, "system.stress": 0, "system.subdual": 0 }
}));
vi.mock("../module/actions/scene.js", () => ({ enlist: async () => {}, placedToken: () => null }));
vi.mock("../module/actions/intel-phase.js", () => ({ currentBoard: () => ({ transmissions: [] }) }));
vi.mock("../module/actions/token-moves.js", () => ({ FORCED_MOVE: "forced" }));
vi.mock("../module/actions/wrap-up.js", () => ({ NO_WRAP_UP: "noWrapUp" }));

const { makeGroupRun, openGroup, registerTutorialGroup } = await import("../module/actions/tutorial-group.js");
const { clearTutorial, live, registerTutorialWorld, stages } = await import("../module/actions/tutorial-world.js");

let ids;
let answers;
const settings = new Map();
const settle = () => settled(stages);
const flagOf = (document) => document.flags?.[SYSTEM_ID]?.tutorial;

/** Foundry's mergeObject, as far as these need it: dotted keys opened out, and plain objects merged in place. */
function merge(target, changes) {
	for (const [path, value] of Object.entries(changes)) {
		const keys = path.split(".");
		const last = keys.pop();
		const at = keys.reduce((within, key) => (within[key] ??= {}), target);
		const plain = value && typeof value === "object" && !Array.isArray(value);
		if (plain) merge(at[last] ??= {}, value);
		else at[last] = value;
	}
	return target;
}

/** A collection of one kind of document, with the class that makes them. */
function documents(name = "", prepare = () => {}) {
	const all = new Map();
	class Doc {
		constructor(data) { Object.assign(this, structuredClone(data)); this.id = this._id = `made${ids++}`; prepare(this, data); }
		static async create(data, options = {}) { const made = new Doc(data); if (name) Hooks.callAll(`preCreate${name}`, made, data, options); await table.creating?.(name); all.set(made.id, made); return made; }
		static async createDocuments(list, options) { return Promise.all(list.map((data) => Doc.create(data, options))); }
		static async updateDocuments(list) { for (const { _id, ...changes } of list) await all.get(_id).update(changes); }
		static async deleteDocuments(gone) { for (const id of gone) all.delete(id); }
		async update(changes) { merge(this, changes); }
		updateSource(changes) { merge(this, changes); }
		toObject() { return structuredClone(Object.fromEntries(Object.entries(this).filter(([, value]) => typeof value !== "function"))); }
	}
	return Object.assign(all, {
		documentClass: Doc, filter: (is) => [...all.values()].filter(is), find: (is) => [...all.values()].find(is), some: (is) => [...all.values()].some(is),
		map: (as) => [...all.values()].map(as)
	});
}

beforeEach(async () => {
	ids = 1;
	answers = {};
	live.run = null;
	table.picked = null;
	table.creating = null;
	settings.clear();
	settings.set(SETTINGS.gcActionDice, 7);
	vi.stubGlobal("Hooks", hooksStub());
	const actors = documents("Actor", (actor, data) => {
		actor.uuid = `Actor.${actor.id}`;
		actor.statuses = new Set();
		if (actor.type === "agent") actor.system.careerLevel = data.level ?? 1;
		actor.testUserPermission = (user) => data.ownership?.[user.id] === 3;
		actor.getTokenDocument = async (more) => ({ toObject: () => ({ actorId: actor.id, name: actor.name, actorLink: data.prototypeToken?.actorLink, ...structuredClone(more) }) });
	});
	actors.fromCompendium = (source) => { const { _id, ...data } = structuredClone(source); return data; };
	const scenes = documents("Scene", (scene) => {
		const tokens = [];
		scene.tokens = Object.assign(tokens, { contents: tokens });
		scene.active = false;
		scene.view = async () => { canvas.scene = scene; };
		scene.activate = async () => { for (const other of scenes.values()) other.active = other === scene; };
		scene.createEmbeddedDocuments = async (type, list) => {
			if (type !== "Token") return [];
			const made = list.map((data) => ({ ...data, id: `token${ids++}`, parent: scene, actor: actors.get(data.actorId) }));
			tokens.push(...made);
			return made;
		};
		scene.updateEmbeddedDocuments = async () => {};
	});
	scenes.find = (is) => [...scenes.values()].find(is);
	Object.defineProperty(scenes, "active", { get: () => [...scenes.values()].find((scene) => scene.active) ?? null });
	const journal = documents("JournalEntry", (entry) => { entry.pages = { contents: [{ uuid: `JournalEntry.${entry.id}.page` }] }; });
	const [folders, combats, messages] = [documents("Folder"), documents(), documents()];

	const person = (id, isGM = false) => ({
		id, name: id, isGM, active: true, flags: {}, _source: { character: null },
		get isSelf() { return game.user === this; },
		get character() { return actors.get(this._source.character) ?? null; },
		async update(changes) { if ("character" in changes) this._source.character = changes.character; },
		async query(name, data) { answers[id] = data.options; return id === "ann" ? data.options.find(({ value }) => value.startsWith("own."))?.value : Promise.reject(new Error("no answer in time")); }
	});
	const users = new Map(["gc", "ann", "bob"].map((id) => [id, person(id, id === "gc")]));
	users.filter = (is) => [...users.values()].filter(is);
	users.documentClass = { updateDocuments: async (list) => { for (const { _id, ...changes } of list) await users.get(_id).update(changes); } };

	const pack = (dir) => {
		const all = readdirSync(new URL(`../packs/src/${dir}`, import.meta.url)).filter((file) => file.endsWith(".json"))
			.map((file) => JSON.parse(readFileSync(new URL(`../packs/src/${dir}/${file}`, import.meta.url), "utf8")));
		return { getIndex: async () => all.map(({ _id, name }) => ({ _id, name })), getDocument: async (id) => all.find((each) => each._id === id) ?? null };
	};
	vi.stubGlobal("canvas", { ready: false, scene: null });
	vi.stubGlobal("game", {
		users, user: users.get("gc"), actors, scenes, journal, folders, combats, messages, ready: true, release: { generation: 13 }, version: "13.350",
		items: { fromCompendium: ({ _id, ...data }) => structuredClone(data) }, packs: new Map(["agents", "npcs", "weapons"].map((name) => [packId(name), pack(name)])),
		settings: { get: (_scope, key) => settings.get(key), set: async (_scope, key, value) => { settings.set(key, value); Hooks.callAll(`${SYSTEM_ID}.${key}`); } },
		i18n: { has: () => false, localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" }
	});
	vi.stubGlobal("ui", { notifications: { info: vi.fn(), warn: vi.fn() } });
	vi.stubGlobal("CONFIG", { queries: {}, Actor: actors, User: users, Scene: scenes, JournalEntry: journal, Folder: folders, Combat: combats });
	vi.stubGlobal("CONST", { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OWNER: 3 }, TOKEN_DISPOSITIONS: { HOSTILE: -1, NEUTRAL: 0 }, WALL_SENSE_TYPES: { NORMAL: 20 }, WALL_MOVEMENT_TYPES: { NORMAL: 20 } });
	vi.stubGlobal("foundry", { utils: { mergeObject: merge, randomID: () => `run${ids++}` } });
	vi.stubGlobal("fromUuidSync", () => null);

	// A campaign under way: Ann's agent, hurt and stunned, and a scene everyone's on.
	const own = await actors.documentClass.create({
		name: "Ann's own", type: "agent", level: 3, ownership: { ann: 3 }, flags: {}, prototypeToken: {}, items: [], _stats: { compendiumSource: "Compendium.x.agents.Actor.packed" },
		effects: [{ name: "Stunned", statuses: ["stunned"] }, { name: "A feat's", statuses: [] }],
		system: { vitality: { damage: 9, temp: 2 }, wounds: { damage: 4 }, stress: 3, subdual: 1, actionDice: {} }
	});
	users.get("ann")._source.character = own.id;
	const scene = await scenes.documentClass.create({ name: "The campaign's" });
	scene.active = true;
	canvas.scene = scene;
	registerTutorialWorld();
	registerTutorialGroup();
});
afterEach(() => vi.unstubAllGlobals());

const made = (part) => game.actors.filter((actor) => flagOf(actor)?.part === part);

describe("setting up a group's tutorial", () => {
	it("makes each player the agent they chose, and a ready-made one for a player who didn't answer", async () => {
		const run = await makeGroupRun();
		expect(run.group).toMatchObject({ chapter: "briefing", players: ["ann", "bob"] });
		expect(answers.ann[0].value).toBe(`ready.${TEAM[0]}`);
		expect(answers.bob[0].value, "a different one first for each").toBe(`ready.${TEAM[1]}`);
		expect(answers.bob.some(({ value }) => value.startsWith("own.")), "nobody else's agent").toBe(false);
		const [ann, bob] = ["ann", "bob"].map((id) => made("agent").find((actor) => flagOf(actor).user === id));
		expect(ann).toMatchObject({
			name: "Ann's own", ownership: { default: 0, ann: 3 }, effects: [{ name: "A feat's" }],
			system: { vitality: { damage: 0, temp: 0 }, wounds: { damage: 0 }, stress: 0, subdual: 0, actionDice: { value: 3, spent: 0 } }
		});
		expect(game.actors.find((actor) => actor.level === 3 && !flagOf(actor)).system.vitality.damage, "the original is left alone").toBe(9);
		const original = game.actors.find((actor) => actor.level === 3 && !flagOf(actor));
		expect(copiedFromIds(ann._stats), "gear fitted to the original is fitted to the copy").toEqual([original.id, "packed"]);
		expect(bob.ownership).toEqual({ default: 0, bob: 3 });
		expect(bob.items.length).toBeGreaterThan(0);
		for (const [id, agent] of [["ann", ann], ["bob", bob]]) {
			expect(game.users.get(id).character).toBe(agent);
			expect(agent.flags.core.sheetClass).toBe(`${SYSTEM_ID}.ModernAgentSheet`);
		}
	});

	it("puts a guard for each on the map, of one character with his own health, and makes it the active scene", async () => {
		const run = await makeGroupRun();
		const scene = game.scenes.get(run.scene);
		expect(scene.active).toBe(true);
		expect(made("guard")).toHaveLength(1);
		expect(made("guard")[0]).toMatchObject({ system: { threatLevel: 2 }, prototypeToken: { actorLink: false, disposition: -1 } });
		expect(made("guard")[0].items.some(({ name }) => name.startsWith("SiG-Sauer P220"))).toBe(true);
		const guards = scene.tokens.filter((token) => flagOf(token)?.part === "guard");
		expect(guards.map((token) => [token.actorId, token.actorLink, token.hidden, flagOf(token).index])).toEqual([0, 1].map((index) => [made("guard")[0].id, false, true, index]));
		expect(new Set(guards.map(({ name }) => name)).size).toBe(2);
		expect(scene.tokens.filter((token) => token.actorLink)).toHaveLength(3);
		// One for each player here, and 2 for Caliber 1 (p399).
		expect(settings.get(SETTINGS.gcActionDice)).toBe(4);
	});

	it("makes nothing when the GC calls it off, or nobody's here", async () => {
		table.picked = () => new Set();
		const before = game.actors.size;
		expect(await makeGroupRun()).toBeNull();
		for (const id of ["ann", "bob"]) game.users.get(id).active = false;
		expect(await makeGroupRun()).toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalled();
		expect(game.actors.size).toBe(before);
		expect(settings.has(SETTINGS.tutorialRun)).toBe(false);
	});

	it("brings in a late arrival with an agent, a guard and a die for the GC", async () => {
		table.picked = () => new Set(["ann"]);
		const run = await makeGroupRun();
		const coach = await openGroup(run);
		await settle();
		const rows = coach.options.table.read().rows;
		expect(rows.map(({ id, add }) => [id, add])).toEqual([["ann", false], ["bob", true]]);
		await Promise.all([coach.options.table.add("bob"), coach.options.table.add("bob")]);
		await settle();
		const now = settings.get(SETTINGS.tutorialRun);
		expect(now.group.players).toEqual(["ann", "bob"]);
		expect(now.before.characters).toEqual({ ann: expect.any(String), bob: null });
		expect(game.users.get("bob").character).toBe(made("agent").find((actor) => flagOf(actor).user === "bob"));
		expect(game.scenes.get(run.scene).tokens.filter((token) => flagOf(token)?.part === "guard")).toHaveLength(2);
		expect(settings.get(SETTINGS.gcActionDice)).toBe(4);
	});
});

/** What a run changes. */
const world = () => ({
	...Object.fromEntries(["actors", "scenes", "journal", "folders", "combats", "messages"].map((name) => [name, [...game[name].keys()]])),
	active: game.scenes.active.id, looking: canvas.scene.id,
	characters: [...game.users.values()].map((user) => user._source.character), dice: settings.get(SETTINGS.gcActionDice)
});

describe("clearing it up while it's being set up", () => {
	it.each(["Folder", "Actor", "Scene", "JournalEntry"])("stops it there and leaves nothing, from the first %s on", async (kind) => {
		const before = world();
		let done = false;
		const late = [];
		let clearing = null;
		// The press comes while the server is still at it, so what it makes arrives after.
		table.creating = async (name) => {
			if (name === kind) clearing ??= clearTutorial().finally(() => { done = true; });
			await new Promise((resolve) => setTimeout(resolve, 10));
			if (done) late.push(name);
		};
		expect(await makeGroupRun()).toBeNull();
		expect(await clearing).toBe(true);
		expect(late, "made after it said it was done").toEqual([]);
		await settle();
		expect(world()).toEqual(before);
		expect(settings.get(SETTINGS.tutorialRun)).toEqual({});
	});

	it("is only for the GC whose browser is at it, while they're here", async () => {
		await makeGroupRun();
		const run = { ...settings.get(SETTINGS.tutorialRun), user: "bob", scene: "" };
		settings.set(SETTINGS.tutorialRun, run);
		expect(await clearTutorial()).toBe(false);
		expect(settings.get(SETTINGS.tutorialRun)).toBe(run);
		game.users.get("bob").active = false;
		expect(await clearTutorial()).toBe(true);
	});
});

describe("another GC's run", () => {
	const theirs = () => ({ id: "theirs", user: "gc2", scene: "", before: {} });
	it("begun while the players choose stands, and nothing's made", async () => {
		const run = theirs();
		const before = world();
		const { query } = game.users.get("ann");
		game.users.get("ann").query = function (...args) { settings.set(SETTINGS.tutorialRun, run); return query.apply(this, args); };
		expect(await makeGroupRun()).toBeNull();
		expect(settings.get(SETTINGS.tutorialRun)).toBe(run);
		expect(world()).toEqual(before);
	});

	it("begun in the same moment stands, and what this one had made goes", async () => {
		const run = theirs();
		const before = world();
		table.creating = async (name) => { if (name === "Actor") settings.set(SETTINGS.tutorialRun, run); };
		expect(await makeGroupRun()).toBeNull();
		expect(settings.get(SETTINGS.tutorialRun)).toBe(run);
		expect(world()).toEqual(before);
	});
});

describe("clearing it up", () => {
	it("leaves a copy the GC made of one of its characters, which is the campaign's", async () => {
		await makeGroupRun();
		const [agent] = made("agent");
		const copy = await game.actors.documentClass.create({ ...agent.toObject(), name: "To keep" });
		expect(isTutorialMade(copy.flags[SYSTEM_ID])).toBe(false);
		expect(isTutorialMade(agent.flags[SYSTEM_ID])).toBe(true);
		await clearTutorial();
		expect(game.actors.has(copy.id)).toBe(true);
		expect(game.actors.has(agent.id)).toBe(false);
	});

	it("takes away all it made, and gives everyone back what they had", async () => {
		const before = world();
		const run = await makeGroupRun();
		await openGroup(run);
		await settle();
		expect(world()).not.toEqual(before);
		expect(await clearTutorial()).toBe(true);
		await settle();
		expect(world()).toEqual(before);
		expect(settings.get(SETTINGS.tutorialRun)).toEqual({});
		expect(live.run).toBeNull();
	});

	it("leaves a character the GC has given a player since", async () => {
		await makeGroupRun();
		const other = await game.actors.documentClass.create({ name: "Another", type: "agent", system: {}, flags: {} });
		game.users.get("ann")._source.character = other.id;
		await clearTutorial();
		expect(game.users.get("ann").character).toBe(other);
	});
});
