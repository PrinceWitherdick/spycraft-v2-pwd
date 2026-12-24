/**
 * module/foundry-compat.js: every function on Foundry 13 and 14, with the globals stubbed (M211; the pattern of
 * Stonetop's tests/utils/foundry-compat.test.js). Core-version glue, no book page, except the p348 start of an effect a
 * character's action brought.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	applyChatMode, askerData, askerUnheard, changedKeys, chatMode, chatModeIsPublic, codeChatMode, contextMenuEntry,
	coreGeneration, currentChatMode, deepEquals, deletedIn, deletionEntry, deletionTarget, deletionUpdate, effectDue,
	effectDuration, effectLength, effectLengthened, effectRegistry, effectStart, effectTiming, hasCoreExpiry, isForcedDeletion, isTimed,
	optionsChatMode, placeRegion, promptedStart, queryAsker, regionData, regionShape, replacementEntry,
	replacementUpdate, rollMessageOptions, statusConfig, touches, withAsker
} from "../module/foundry-compat.js";
import { SYSTEM_ID } from "../module/system-id.js";

class ForcedDeletion {}
class ForcedReplacement {
	static create(value) {
		return Object.assign(new ForcedReplacement(), { value });
	}
}

/** v13's objectsEqual, as core writes it: objects key by key, anything else by ===, arrays by their own equals. */
function objectsEqual(a, b) {
	if (a == null || b == null) return a === b;
	const plain = (value) => Object.prototype.toString.call(value) === "[object Object]";
	if (!plain(a) || !plain(b)) return a === b;
	if (Object.keys(a).length !== Object.keys(b).length) return false;
	return Object.keys(a).every((key) => (plain(a[key]) ? objectsEqual(a[key], b[key]) : a[key] === b[key]));
}

/** Stub the globals for a core generation. */
function onCore(generation, extra = {}) {
	vi.stubGlobal("game", { release: { generation }, ...extra.game });
	vi.stubGlobal("foundry", {
		data: { operators: { ForcedDeletion, ForcedReplacement } },
		utils: { objectsEqual, equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
		...extra.foundry
	});
	if (extra.CONFIG) vi.stubGlobal("CONFIG", extra.CONFIG);
}

afterEach(() => vi.unstubAllGlobals());

describe("coreGeneration", () => {
	it("reads the running core's generation, 0 when it can't", () => {
		onCore(13);
		expect(coreGeneration()).toBe(13);
		vi.stubGlobal("game", undefined);
		expect(coreGeneration()).toBe(0);
	});
});

describe("deleting and replacing (rows A–B)", () => {
	it("deletes with a fresh ForcedDeletion on v14, the key unchanged", () => {
		onCore(14);
		const [key, value] = deletionEntry(`flags.${SYSTEM_ID}.draft`);
		expect(key).toBe(`flags.${SYSTEM_ID}.draft`);
		expect(value).toBeInstanceOf(ForcedDeletion);
		expect(isForcedDeletion(value)).toBe(true);
	});

	it("uses the `-=leaf`/null form on v13 even though the operator class exists", () => {
		onCore(13);
		expect(deletionEntry(`flags.${SYSTEM_ID}.draft`)).toEqual([`flags.${SYSTEM_ID}.-=draft`, null]);
		expect(deletionUpdate("system.pending.dodge")).toEqual({ "system.pending.-=dodge": null });
		expect(deletionUpdate("draft")).toEqual({ "-=draft": null });
	});

	it("replaces with ForcedReplacement on v14 and `==leaf` on v13", () => {
		onCore(14);
		const [key, value] = replacementEntry("system", { a: 1 });
		expect(key).toBe("system");
		expect(value).toBeInstanceOf(ForcedReplacement);
		expect(value.value).toEqual({ a: 1 });
		onCore(13);
		expect(replacementUpdate("system", { a: 1 })).toEqual({ "==system": { a: 1 } });
		expect(replacementUpdate(`flags.${SYSTEM_ID}.disguise`, { b: 2 })).toEqual({ [`flags.${SYSTEM_ID}.==disguise`]: { b: 2 } });
	});
});

describe("reading a deletion back (row C)", () => {
	it("reads both spellings, and a `-=` leaf only with null", () => {
		onCore(14);
		expect(deletionTarget("flags.x.draft", new ForcedDeletion())).toBe("flags.x.draft");
		expect(deletionTarget("flags.x.-=draft", null)).toBe("flags.x.draft");
		expect(deletionTarget("flags.x.-=draft", "named so")).toBeNull();
		expect(deletionTarget("flags.x.draft", null)).toBeNull();
	});

	it("finds a deletion in nested or dotted changes on either core", () => {
		onCore(14);
		const flag = `flags.${SYSTEM_ID}.cargo`;
		expect(deletedIn({ flags: { [SYSTEM_ID]: { cargo: new ForcedDeletion() } } }, flag)).toBe(true);
		onCore(13);
		expect(deletedIn({ flags: { [SYSTEM_ID]: { "-=cargo": null } } }, flag)).toBe(true);
		expect(deletedIn({ [`flags.${SYSTEM_ID}.-=cargo`]: null }, flag)).toBe(true);
		// The whole scope going takes the flag with it.
		expect(deletedIn({ flags: { [`-=${SYSTEM_ID}`]: null } }, flag)).toBe(true);
		expect(deletedIn({ flags: { [SYSTEM_ID]: { cargo: [] } } }, flag)).toBe(false);
		expect(deletedIn({ flags: { [SYSTEM_ID]: { "-=other": null } } }, flag)).toBe(false);
	});

	it("names the plain paths changes touch", () => {
		onCore(13);
		expect(changedKeys({ flags: { s: { "-=a": null, b: 1 } }, "==system": { c: 2 } }).sort()).toEqual(["flags.s.a", "flags.s.b", "system.c"]);
		expect(touches({ flags: { s: { "-=a": null } } }, "flags.s.a")).toBe(true);
		expect(touches({ flags: { s: { b: 1 } } }, "flags.s")).toBe(true);
		expect(touches({ flags: { s: { b: 1 } } }, "flags.s.a")).toBe(false);
	});
});

describe("deepEquals (row D)", () => {
	it("uses equals on v14", () => {
		onCore(14);
		expect(deepEquals({ a: [1, 2] }, { a: [1, 2] })).toBe(true);
		expect(deepEquals([1], [2])).toBe(false);
	});

	it("wraps values for objectsEqual on v13, so arrays and primitives compare too", () => {
		onCore(13);
		expect(deepEquals({ a: { b: 1 } }, { a: { b: 1 } })).toBe(true);
		expect(deepEquals(3, 3)).toBe(true);
		expect(deepEquals(null, undefined)).toBe(false);
		expect(deepEquals({ a: 1 }, { a: 2 })).toBe(false);
	});
});

describe("who sent a query (row E)", () => {
	const player = { id: "p1", isGM: false };
	const gm = { id: "g1", isGM: true };
	const users = new Map([[player.id, player], [gm.id, gm]]);

	it("takes core's context first", () => {
		expect(queryAsker({ userId: "p1" }, { user: gm }, users)).toBe(gm);
	});

	it("reads the claimed id on v13, never as a GM's", () => {
		expect(queryAsker({ userId: "p1" }, { timeout: 5 }, users)).toBe(player);
		expect(queryAsker({ userId: "g1" }, { timeout: 5 }, users)).toBeNull();
		expect(queryAsker({ userId: "g1" }, {}, users, { allowGm: true })).toBe(gm);
		expect(queryAsker({ userId: 7 }, {}, users)).toBeNull();
		expect(queryAsker({}, {}, users)).toBeNull();
	});

	it("wraps a handler so it's told who asked, and senders say who they are", () => {
		vi.stubGlobal("game", { user: { id: "p1" }, users });
		const handler = vi.fn((data, { user }) => user?.id ?? null);
		const wrapped = withAsker(handler);
		expect(wrapped({ userId: "p1", x: 1 }, { timeout: 5 })).toBe("p1");
		expect(handler).toHaveBeenCalledWith({ userId: "p1", x: 1 }, { timeout: 5, user: player });
		expect(wrapped({ userId: "g1" }, {})).toBeNull();
		expect(wrapped.withAsker).toBe(true);
		expect(askerData({ scene: "s" })).toEqual({ scene: "s", userId: "p1" });
	});

	it("knows a second GC on v13 is answered as nobody, so it is told before asking (F-324)", () => {
		const second = { id: "g2", isGM: true };
		const onCoreAs = (generation, user, activeGM = gm) => onCore(generation, { game: { user, users: { activeGM } } });
		onCoreAs(13, second);
		expect(askerUnheard(), "a second GC on v13").toBe(true);
		onCoreAs(13, gm);
		expect(askerUnheard(), "the active GC").toBe(false);
		onCoreAs(13, player);
		expect(askerUnheard(), "a player, whose id is believed").toBe(false);
		onCoreAs(13, second, null);
		expect(askerUnheard(), "no active GC to ask").toBe(false);
		onCoreAs(14, second);
		expect(askerUnheard(), "v14 names the asker").toBe(false);
	});
});

describe("chat modes (row F)", () => {
	it("maps the code's names to each core's and back", () => {
		onCore(13);
		expect(chatMode("blind")).toBe("blindroll");
		expect(chatMode("gm")).toBe("gmroll");
		expect(chatMode("publicroll")).toBe("publicroll");
		expect(codeChatMode("selfroll")).toBe("self");
		onCore(14);
		expect(chatMode("blind")).toBe("blind");
		expect(chatMode("gmroll")).toBe("gm");
		expect(chatMode("ic")).toBe("ic");
	});

	it("reads this client's mode from each core's setting", () => {
		const get = vi.fn((_scope, key) => (key === "messageMode" ? "public" : "gmroll"));
		onCore(14, { game: { settings: { get } } });
		expect(currentChatMode()).toBe("public");
		expect(chatModeIsPublic()).toBe(true);
		onCore(13, { game: { settings: { get } } });
		expect(currentChatMode()).toBe("gmroll");
		expect(chatModeIsPublic()).toBe(false);
		onCore(13, { game: { settings: { get: () => { throw new Error("no"); } } } });
		expect(currentChatMode()).toBeNull();
		expect(chatModeIsPublic()).toBe(false);
	});

	it("applies a mode with each core's method, translated", () => {
		const applyMode = vi.fn();
		const applyRollMode = vi.fn();
		vi.stubGlobal("ChatMessage", { implementation: { applyMode, applyRollMode } });
		onCore(14, { game: { settings: { get: () => "public" } } });
		applyChatMode({}, "blind");
		expect(applyMode).toHaveBeenLastCalledWith({}, "blind");
		applyChatMode({});
		expect(applyMode).toHaveBeenLastCalledWith({}, "public");
		onCore(13, { game: { settings: { get: () => "publicroll" } } });
		applyChatMode({}, "blind");
		expect(applyRollMode).toHaveBeenLastCalledWith({}, "blindroll");
		applyChatMode({}, undefined);
		expect(applyRollMode).toHaveBeenLastCalledWith({}, "publicroll");
	});

	it("gives Roll#toMessage each core's option", () => {
		onCore(14);
		expect(rollMessageOptions("gm")).toEqual({ messageMode: "gm" });
		expect(rollMessageOptions(undefined)).toEqual({});
		onCore(13);
		expect(rollMessageOptions("gm")).toEqual({ rollMode: "gmroll" });
		expect(optionsChatMode({ messageOptions: { rollMode: "gmroll" } })).toBe("gm");
		expect(optionsChatMode({ messageMode: "blind" })).toBe("blind");
		expect(optionsChatMode({})).toBeUndefined();
	});
});

describe("context menus (row G)", () => {
	it("answers both cores on one entry", () => {
		const run = vi.fn((target) => target.id);
		const entry = contextMenuEntry({ label: "spycraft.x", icon: "fa-solid fa-dice", visible: (target) => target.id === "a", run });
		expect(entry.label).toBe("spycraft.x");
		expect(entry.name).toBe("spycraft.x");
		expect(entry.icon).toBe("<i class=\"fa-solid fa-dice\"></i>");
		expect(entry.visible({ id: "a" })).toBe(true);
		expect(entry.condition({ id: "b" })).toBe(false);
		expect(entry.onClick({}, { id: "a" })).toBe("a");
		expect(entry.callback({ id: "c" })).toBe("c");
		expect(contextMenuEntry({ label: "l", icon: "<i class=\"x\"></i>", run }).icon).toBe("<i class=\"x\"></i>");
	});
});

describe("effect durations (rows H–I, p348)", () => {
	const combatant = (id, initiative, actorId) => ({ id, initiative, actorId, tokenId: null });
	const shooter = combatant("cS", 18, "aS");
	const target = combatant("cT", 12, "aT");
	const fight = {
		id: "f1", started: true, round: 3, turn: 1, combatant: target, turns: [shooter, target], combatants: [shooter, target],
		getCombatantsByActor: (actor) => [shooter, target].filter((entry) => entry.actorId === actor.id)
	};
	const actor = (id) => ({ documentName: "Actor", id, isToken: false });

	beforeEach(() => vi.stubGlobal("CONFIG", { time: { roundTime: 6 } }));

	it("starts an effect a character's action brought at that character's count, not the one acting now", () => {
		onCore(13, { game: { combat: fight, time: { worldTime: 100 } } });
		expect(promptedStart(actor("aS"))).toEqual({ time: 100, combat: "f1", combatant: "cS", initiative: 18, round: 3, turn: 0 });
		// No prompter, or one outside the fight: the combatant acting now.
		expect(promptedStart(null)).toEqual({ time: 100, combat: "f1", combatant: "cT", initiative: 12, round: 3, turn: 1 });
		expect(promptedStart(actor("nobody")).combatant).toBe("cT");
	});

	it("writes v14's duration and start, leaving a create's start to core without a prompter", () => {
		const getEffectStart = vi.fn(() => ({ time: 100, combat: "f1", combatant: "cT", initiative: 12, round: 3, turn: 1 }));
		onCore(14, { game: { combat: fight, time: { worldTime: 100 } }, foundry: { documents: { ActiveEffect: { implementation: { getEffectStart } } } } });
		expect(effectTiming(2, "rounds", { start: false })).toEqual({ duration: { value: 2, units: "rounds", expiry: "turnStart", expired: false } });
		expect(effectTiming(2).start.combatant).toBe("cT");
		expect(effectTiming(2, "rounds", { prompter: actor("aS") }).start).toEqual({ time: 100, combat: "f1", combatant: "cS", initiative: 18, round: 3, turn: 0 });
		expect(effectTiming(null).duration).toEqual({ value: null, units: "seconds", expiry: null, expired: false });
		// The system's own flags come along, with no start of v13's in them.
		expect(effectTiming(2, "rounds", { start: false, flags: { about: "x" } }).flags).toEqual({ [SYSTEM_ID]: { about: "x" } });
		expect(effectTiming(2, "rounds", { start: false, flags: {} })).not.toHaveProperty("flags");
	});

	it("writes v13's duration with its start, and the whole start in the system's flag", () => {
		onCore(13, { game: { combat: fight, time: { worldTime: 100 } } });
		const timing = effectTiming(2, "rounds", { prompter: actor("aS") });
		expect(timing.duration).toEqual({ seconds: null, rounds: 2, turns: null, startTime: 100, combat: "f1", startRound: 3, startTurn: 0 });
		expect(timing.flags[SYSTEM_ID].start.combatant).toBe("cS");
		expect(effectTiming(2, "rounds", { flags: { about: "x" } }).flags[SYSTEM_ID]).toMatchObject({ about: "x", start: { combatant: "cT" } });
		expect(effectTiming(10, "minutes").duration.seconds).toBe(600);
	});

	it("reads a v13 effect's start, duration and timing back in v14's shape", () => {
		const start = { time: 100, combat: "f1", combatant: "cS", initiative: 18, round: 3, turn: 0 };
		const effect = { _source: { duration: { rounds: 2, startTime: 100, combat: "f1", startRound: 3, startTurn: 0 } }, flags: { [SYSTEM_ID]: { start } }, statuses: new Set(["dazed"]) };
		onCore(13, { game: { time: { worldTime: 106 }, combats: new Map([["f1", { ...fight, round: 4 }]]) } });
		expect(effectStart(effect)).toEqual(start);
		expect(effectDuration(effect)).toEqual({ value: 2, units: "rounds", expiry: "turnStart", remaining: 1, secondsRemaining: 6 });
		expect(isTimed(effect)).toBe(true);
		// v13 calls any effect with a status temporary; a bare status has no time here.
		expect(isTimed({ _source: { duration: {} }, statuses: new Set(["prone"]), isTemporary: true })).toBe(false);
		// With no flag, the duration's own start fields.
		expect(effectStart({ _source: { duration: { startTime: 5, combat: null, startRound: null } } })).toMatchObject({ time: 5, combatant: null });
	});

	it("reads v14's fields as they are", () => {
		onCore(14);
		const effect = { duration: { value: 2, units: "rounds", remaining: 1 }, start: { round: 3 }, isTemporary: true };
		expect(effectDuration(effect)).toBe(effect.duration);
		expect(effectStart(effect)).toMatchObject({ round: 3, combat: null });
		expect(isTimed(effect)).toBe(true);
	});

	it("gives the length an effect was given, which v14 shows in seconds outside a fight", () => {
		onCore(14);
		const shown = { _source: { duration: { value: 5, units: "rounds", expiry: "turnStart" } }, duration: { value: 30, units: "seconds", remaining: 30 } };
		expect(effectLength(shown)).toEqual({ value: 5, units: "rounds" });
		onCore(13, { game: { time: { worldTime: 0 }, combats: new Map() } });
		expect(effectLength({ _source: { duration: { rounds: 5, startTime: 0 } } })).toEqual({ value: 5, units: "rounds" });
		expect(effectLength({ _source: { duration: { seconds: 600 } } })).toEqual({ value: 10, units: "minutes" });
	});

	it("lengthens a timed effect by rounds, its start left where it was (p103)", () => {
		const CONFIG = { time: { roundTime: 6 } };
		onCore(14, { CONFIG });
		expect(effectLengthened({ _source: { duration: { value: 10, units: "rounds", expiry: "turnStart" } } }, 1))
			.toEqual({ duration: { value: 11, units: "rounds", expiry: "turnStart", expired: false } });
		expect(effectLengthened({ _source: { duration: { value: 4, units: "hours" } } }, 1).duration).toMatchObject({ value: 14406, units: "seconds", expiry: null });
		expect(effectLengthened({ _source: { duration: { value: null, units: "seconds" } } }, 1)).toEqual({});
		onCore(13, { CONFIG, game: { time: { worldTime: 0 }, combats: new Map() } });
		const start = { time: 100, combat: "f1", combatant: "cS", initiative: 18, round: 3, turn: 0 };
		const inFight = { _source: { duration: { rounds: 10, startTime: 100, combat: "f1", startRound: 3, startTurn: 0 } }, flags: { [SYSTEM_ID]: { start } } };
		expect(effectLengthened(inFight, 1)).toEqual({ duration: { seconds: null, rounds: 11, turns: null, startTime: 100, combat: "f1", startRound: 3, startTurn: 0 } });
		expect(effectLengthened({ _source: { duration: { seconds: 14400, startTime: 50 } } }, 1).duration).toMatchObject({ seconds: 14406, rounds: null, startTime: 50 });
	});

	it("reads v14's start with its fight and combatant as ids (F-172)", () => {
		onCore(14);
		const effect = { start: { time: 6, combat: { id: "f1" }, combatant: { id: "c1" }, round: 2 } };
		expect(effectStart(effect)).toMatchObject({ time: 6, combat: "f1", combatant: "c1", round: 2 });
	});

	it("ends a rounds effect at the prompter's count, that many rounds on, on v13 (p348)", () => {
		const start = { time: 100, combat: "f1", combatant: "cS", initiative: 18, round: 3, turn: 0 };
		const effect = { _source: { duration: { rounds: 2, startTime: 100, combat: "f1", startRound: 3 } }, flags: { [SYSTEM_ID]: { start } } };
		onCore(13, { game: { time: { worldTime: 112 }, combats: new Map([["f1", { ...fight, round: 5 }]]) } });
		expect(effectDue(effect, { combatId: "f1", round: 5, combatantId: "cT" })).toBe(false);
		expect(effectDue(effect, { combatId: "f1", round: 4, combatantId: "cS" })).toBe(false);
		expect(effectDue(effect, { combatId: "f1", round: 5, combatantId: "cS" })).toBe(true);
		// A start that names no combatant counts from the bearer's.
		const bare = { _source: { duration: { rounds: 1, startTime: 100, combat: "f1", startRound: 3 } }, flags: {} };
		expect(effectDue(bare, { combatId: "f1", round: 4, combatantId: "cT", bearerId: "cT" })).toBe(true);
		// Out of a fight, by the clock: 2 rounds of 6 seconds from 100.
		expect(effectDue({ ...effect, flags: { [SYSTEM_ID]: { start: { ...start, combat: null } } } }, {})).toBe(true);
		onCore(13, { game: { time: { worldTime: 105 } } });
		expect(effectDue({ ...effect, flags: { [SYSTEM_ID]: { start: { ...start, combat: null } } } }, {})).toBe(false);
	});

	it("leaves expiry and the registry to core on v14 only", () => {
		const registry = new Set();
		onCore(14, { foundry: { documents: { ActiveEffect: { registry } } } });
		expect(hasCoreExpiry()).toBe(true);
		expect(effectRegistry()).toBe(registry);
		onCore(13, { foundry: { documents: { ActiveEffect: { registry } } } });
		expect(hasCoreExpiry()).toBe(false);
		expect(effectRegistry()).toBeNull();
	});
});

describe("Regions (rows J–K)", () => {
	const data = {
		name: "Blast",
		shapes: [{ type: "polygon", points: [0, 0, 100, 0, 100, 100], origin: { x: 50, y: 50 } }, { type: "circle", x: 0, y: 0, radius: 50 }],
		displayMeasurements: false,
		flags: { [SYSTEM_ID]: { rings: { increment: 1 } } }
	};

	it("leaves v14's data alone", () => {
		onCore(14);
		expect(regionData(data)).toBe(data);
		expect(regionShape(data)).toBe(data.shapes[0]);
	});

	it("keeps a polygon's origin in the flags on v13, drops the measurements, and reads it back", () => {
		onCore(13);
		const adapted = regionData(data);
		expect(adapted.displayMeasurements).toBeUndefined();
		expect(adapted.shapes[0]).toEqual({ type: "polygon", points: [0, 0, 100, 0, 100, 100] });
		expect(adapted.shapes[1]).toBe(data.shapes[1]);
		expect(adapted.flags[SYSTEM_ID]).toEqual({ rings: { increment: 1 }, shapes: [{ origin: { x: 50, y: 50 } }, {}] });
		expect(regionShape(adapted)).toEqual(data.shapes[0]);
		expect(regionShape(adapted, 1)).toBe(data.shapes[1]);
	});

	it("uses core's placeRegion where it's there, read at call time", async () => {
		const corePlace = vi.fn(async () => ({ shapes: [{ x: 1 }] }));
		vi.stubGlobal("canvas", { regions: { placeRegion: corePlace } });
		await expect(placeRegion(data, { create: false })).resolves.toEqual({ shapes: [{ x: 1 }] });
		expect(corePlace).toHaveBeenLastCalledWith(data, { create: false });
	});
});

describe("status effects by id (row L, F-322)", () => {
	const entries = [{ id: "prone", name: "spycraft.conditions.prone" }, { id: "stunned", name: "spycraft.conditions.stunned" }];

	it("finds an entry by its id in v13's plain array, which answers no id itself", () => {
		onCore(13, { CONFIG: { statusEffects: [...entries] } });
		expect(CONFIG.statusEffects.stunned).toBeUndefined();
		expect(statusConfig("stunned")).toBe(CONFIG.statusEffects[1]);
		expect(statusConfig("dying")).toBeNull();
		expect(statusConfig("")).toBeNull();
	});

	it("finds the same entry in v14's list, a Proxy that also answers to ids", () => {
		const list = [...entries];
		const proxy = new Proxy(list, { get: (target, key) => (key in target ? target[key] : target.find((entry) => entry.id === key)) });
		onCore(14, { CONFIG: { statusEffects: proxy } });
		expect(statusConfig("prone")).toBe(list[0]);
		expect(statusConfig("dying")).toBeNull();
		vi.stubGlobal("CONFIG", {});
		expect(statusConfig("prone")).toBeNull();
	});
});
