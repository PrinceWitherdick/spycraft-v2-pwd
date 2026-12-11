import { describe, expect, it } from "vitest";
import { STORE_DEFAULTS, decode, encode, isStoreKey, storeChanges } from "../module/world-store.js";

const REMOVE = Symbol("remove");
/** v14's deletion entry: the operator under the key (module/foundry-compat.js deletionEntry). */
const remove = (key) => [key, REMOVE];

/** Applies storeChanges' output the way Foundry merges an update. */
function apply(target, changes) {
	if (changes === null || typeof changes !== "object" || Array.isArray(changes)) return changes;
	const result = { ...(target ?? {}) };
	for (const [key, value] of Object.entries(changes)) {
		if (value === REMOVE) delete result[key];
		else if (value && typeof value === "object" && result[key] && typeof result[key] === "object") result[key] = apply(result[key], value);
		else result[key] = value;
	}
	return result;
}

describe("the world store's encoding (module/world-store.js)", () => {
	it("keeps the keys the settings used to hold", () => {
		expect(Object.keys(STORE_DEFAULTS).sort()).toEqual(["codes", "conflicts", "intel", "intelFiles", "intelPhaseBoard", "inventions", "mission", "missionLog"]);
		expect(isStoreKey("conflicts")).toBe(true);
		expect(isStoreKey("gcActionDice")).toBe(false);
		expect(isStoreKey("toString")).toBe(false);
	});

	it("round-trips nested objects, arrays and primitives", () => {
		const value = {
			a: [1, "two", { three: [3, [4]] }],
			empty: [],
			none: {},
			flag: false,
			zero: 0,
			text: "",
			nothing: null
		};
		expect(decode(encode(value))).toEqual(value);
	});

	it("turns arrays into objects keyed by index, so an update can change one element", () => {
		expect(encode([5, 6])).toEqual({ __list: 2, 0: 5, 1: 6 });
		// A missing index is a hole two writes left, dropped (M157); a null stored stays.
		expect(decode({ __list: 3, 0: "a", 2: "c" })).toEqual(["a", "c"]);
		expect(decode({ __list: 3, 0: "a", 1: null, 2: "c" })).toEqual(["a", null, "c"]);
	});

	it("escapes keys an update would split or read as an operator", () => {
		const value = { "Actor.abc.Item.def": 1, "-=gone": 2, "==swap": 3, __list: 4, "50%": 5, "%2E": 6 };
		const encoded = encode(value);
		for (const key of Object.keys(encoded)) {
			expect(key).not.toContain(".");
			expect(key).not.toMatch(/^[-=_]/);
		}
		expect(decode(encoded)).toEqual(value);
	});

	it("reads values as JSON would, as a setting does", () => {
		expect(decode(encode({ gone: undefined, kept: 1, list: [undefined], when: Infinity }))).toEqual({ kept: 1, list: [null], when: null });
		expect(encode(undefined)).toBeUndefined();
	});
});

describe("storeChanges", () => {
	it("gives nothing when nothing changed", () => {
		const value = encode({ a: { b: [1, 2] } });
		expect(storeChanges(value, encode({ a: { b: [1, 2] } }), remove)).toEqual({});
	});

	it("sends only the conflict that changed", () => {
		const before = encode({ one: { round: 1, sides: { a: { lead: 2 } } }, two: { round: 4 } });
		const after = encode({ one: { round: 2, sides: { a: { lead: 2 } } }, two: { round: 4 } });
		expect(storeChanges(before, after, remove)).toEqual({ one: { round: 2 } });
	});

	it("deletes keys that went", () => {
		const before = encode({ one: { round: 1 }, two: { round: 4, note: "x" } });
		const after = encode({ two: { round: 4 } });
		expect(storeChanges(before, after, remove)).toEqual({ one: REMOVE, two: { note: REMOVE } });
	});

	it("deletes in v13's spelling when handed its entry", () => {
		const before = encode({ one: { round: 1 }, two: { round: 4, note: "x" } });
		const after = encode({ two: { round: 4 } });
		expect(storeChanges(before, after, (key) => [`-=${key}`, null])).toEqual({ "-=one": null, two: { "-=note": null } });
	});

	it("appends to an array with just the new element and length", () => {
		const before = encode([{ mission: 1 }, { mission: 2 }]);
		const after = encode([{ mission: 1 }, { mission: 2 }, { mission: 3 }]);
		expect(storeChanges(before, after, remove)).toEqual({ __list: 3, 2: { mission: 3 } });
	});

	it("shortens an array by deleting its tail", () => {
		const before = encode(["a", "b", "c"]);
		expect(storeChanges(before, encode(["a"]), remove)).toEqual({ __list: 1, 1: REMOVE, 2: REMOVE });
	});

	it("replaces a value whose kind changed", () => {
		expect(storeChanges(encode({ a: { b: 1 } }), encode({ a: 5 }), remove)).toEqual({ a: 5 });
		expect(storeChanges(encode({ a: 5 }), encode({ a: { b: 1 } }), remove)).toEqual({ a: { b: 1 } });
		expect(storeChanges(undefined, encode({ a: 1 }), remove)).toEqual({ a: 1 });
	});

	it("applied, gives the value wanted", () => {
		const cases = [
			[{ log: [{ id: 1 }, { id: 2 }], effects: [] }, { log: [{ id: 2 }], effects: [{ kind: "backDoor" }] }],
			[{ x: { "Actor.a": { hp: 3 } } }, { x: { "Actor.a": { hp: 1 }, "Actor.b": {} } }],
			[{ a: [1, [2, 3]] }, { a: [[2], 1, 4] }],
			[{ keep: 1, go: { deep: true } }, {}]
		];
		for (const [from, to] of cases) {
			const before = encode(from);
			expect(decode(apply(before, storeChanges(before, encode(to), remove)))).toEqual(to);
		}
	});
});
