import { describe, expect, it } from "vitest";
import { TIME_ORDER, affordable, cheaper, timeOverrides } from "../../module/rules/action-time.js";

/** An `actionTime` effect as module/rules/feat-rules.js would produce it. */
const rule = (id, actions, time, extra = {}) => ({ id, kind: "effect", key: "actionTime", value: { actions, time, ...extra } });

describe("TIME_ORDER (Table 5.15)", () => {
	it("runs from cheapest to dearest and is frozen", () => {
		expect(TIME_ORDER).toEqual(["free", "half", "full", "round"]);
		expect(Object.isFrozen(TIME_ORDER)).toBe(true);
	});
});

describe("cheaper", () => {
	it("compares every pair by the order", () => {
		for (const [i, a] of TIME_ORDER.entries()) {
			for (const [j, b] of TIME_ORDER.entries()) expect(cheaper(a, b)).toBe(i < j);
		}
	});

	it("is false for an unknown time on either side", () => {
		expect(cheaper("instant", "half")).toBe(false);
		expect(cheaper("free", "minute")).toBe(false);
		expect(cheaper(undefined, "round")).toBe(false);
		expect(cheaper("free", undefined)).toBe(false);
	});
});

describe("timeOverrides", () => {
	it("keeps only actionTime effects for the action that cost less than now", () => {
		const rules = [
			rule("a", ["diversion"], "free"),
			rule("b", ["aim"], "free"),
			rule("c", ["diversion"], "half"),
			rule("d", ["diversion"], "round"),
			{ id: "e", kind: "effect", key: "defense", value: { actions: ["diversion"], time: "free" } },
			{ id: "f", kind: "check", key: "actionTime", value: { actions: ["diversion"], time: "free" } }
		];
		expect(timeOverrides(rules, "diversion", "half").map((entry) => entry.id)).toEqual(["a"]);
		expect(timeOverrides(rules, "diversion", "full").map((entry) => entry.id)).toEqual(["a", "c"]);
	});

	it("offers nothing when the action already costs as little", () => {
		expect(timeOverrides([rule("a", ["diversion"], "free")], "diversion", "free")).toEqual([]);
	});

	it("sorts cheapest first, then those costing fewer action dice", () => {
		const rules = [
			rule("half", ["feint"], "half"),
			rule("free-wily", ["feint"], "free", { dice: 1 }),
			rule("free", ["feint"], "free"),
			rule("free-two", ["feint"], "free", { dice: "2" })
		];
		expect(timeOverrides(rules, "feint", "full").map((entry) => entry.id)).toEqual(["free", "free-wily", "free-two", "half"]);
	});

	it("ignores rules with no actions or an unknown time", () => {
		const rules = [
			{ kind: "effect", key: "actionTime", value: { time: "free" } },
			{ kind: "effect", key: "actionTime" },
			rule("x", ["feint"], "instant")
		];
		expect(timeOverrides(rules, "feint", "full")).toEqual([]);
	});

	it("gives nothing without an action or rules", () => {
		expect(timeOverrides([rule("a", ["feint"], "free")], "", "full")).toEqual([]);
		expect(timeOverrides([rule("a", ["feint"], "free")], undefined, "full")).toEqual([]);
		expect(timeOverrides(null, "feint", "full")).toEqual([]);
		expect(timeOverrides([], "feint", "full")).toEqual([]);
	});

	it("doesn't reorder the rules passed in", () => {
		const rules = [rule("half", ["feint"], "half"), rule("free", ["feint"], "free")];
		timeOverrides(rules, "feint", "round");
		expect(rules.map((entry) => entry.id)).toEqual(["half", "free"]);
	});
});

describe("affordable (Wily's die, p83; F-242)", () => {
	const wily = { kind: "effect", key: "actionTime", value: { actions: ["regroup"], time: "free", dice: 1 } };
	const free = { kind: "effect", key: "actionTime", value: { actions: ["diversion"], time: "free" } };
	it("lets a rule that costs no dice through always", () => {
		expect(affordable(free, { have: 0, noDice: true })).toBe(true);
	});
	it("needs the die in the pool, more while shaken, and none while no die may be spent", () => {
		expect(affordable(wily, { have: 1 })).toBe(true);
		expect(affordable(wily, { have: 0 })).toBe(false);
		expect(affordable(wily, { have: 1, surcharge: 1 })).toBe(false);
		expect(affordable(wily, { have: 2, surcharge: 1 })).toBe(true);
		expect(affordable(wily, { have: 5, surcharge: Infinity })).toBe(false);
		expect(affordable(wily, { have: 5, noDice: true })).toBe(false);
	});
});
