import { describe, expect, it } from "vitest";
import { OUT_OF_FIGHT, inFight, mergeSide, sideBonuses, sideCoverSteps } from "../../module/rules/team.js";

describe("OUT_OF_FIGHT and inFight (p174)", () => {
	it("takes out the fallen, frozen", () => {
		expect(OUT_OF_FIGHT).toEqual(["dead", "dying", "unconscious", "helpless"]);
		expect(Object.isFrozen(OUT_OF_FIGHT)).toBe(true);
	});

	it.each(OUT_OF_FIGHT)("counts a %s character out", (status) => {
		expect(inFight([status])).toBe(false);
		expect(inFight(new Set(["flatFooted", status]))).toBe(false);
	});

	it("keeps the flat-footed, stunned, held and unhurt in", () => {
		expect(inFight(["flatFooted", "stunned", "grappled", "prone"])).toBe(true);
		expect(inFight([])).toBe(true);
		expect(inFight(null)).toBe(true);
	});

	it("reads any iterable of statuses", () => {
		function* statuses() {
			yield "stunned";
			yield "dying";
		}
		expect(inFight(statuses())).toBe(false);
	});
});

describe("sideBonuses (Stratagem, p83)", () => {
	it("gives every member of a side its best able holder's value", () => {
		const bonuses = sideBonuses([
			{ id: "a", side: 1, value: 2, able: true },
			{ id: "b", side: 1, value: 4, able: true },
			{ id: "c", side: 1, value: 0, able: true }
		]);
		expect([...bonuses]).toEqual([
			["a", { value: 4, from: "b" }], ["b", { value: 4, from: "b" }], ["c", { value: 4, from: "b" }]
		]);
	});

	it("keeps sides apart", () => {
		const bonuses = sideBonuses([
			{ id: "a", side: 1, value: 2, able: true },
			{ id: "x", side: -1, value: 3, able: true },
			{ id: "y", side: -1, value: 0, able: true },
			{ id: "z", side: 2, value: 0, able: true }
		]);
		expect(bonuses.get("a")).toEqual({ value: 2, from: "a" });
		expect(bonuses.get("y")).toEqual({ value: 3, from: "x" });
		expect(bonuses.has("z")).toBe(false);
	});

	it("takes the first holder when two tie", () => {
		const bonuses = sideBonuses([
			{ id: "a", side: 1, value: 3, able: true },
			{ id: "b", side: 1, value: 3, able: true }
		]);
		expect(bonuses.get("b")).toEqual({ value: 3, from: "a" });
	});

	it("falls back to the next holder when the best can't act", () => {
		const bonuses = sideBonuses([
			{ id: "a", side: 1, value: 6, able: false },
			{ id: "b", side: 1, value: 2, able: true }
		]);
		expect(bonuses.get("a")).toEqual({ value: 2, from: "b" });
	});

	it("gives nothing when no one able holds it, or to members with no side", () => {
		expect(sideBonuses([{ id: "a", side: 1, value: 5, able: false }]).size).toBe(0);
		expect(sideBonuses([{ id: "a", side: 1, value: -2, able: true }]).size).toBe(0);
		expect(sideBonuses([{ id: "a", side: 0, value: 5, able: true }, { id: "b", side: 0, value: 0, able: true }]).size).toBe(0);
		expect(sideBonuses([]).size).toBe(0);
		expect(sideBonuses(undefined).size).toBe(0);
	});
});

describe("mergeSide", () => {
	it("asks whether anyone holds it for \"any\", and by default", () => {
		expect(mergeSide([false, 0, "x"], "any")).toBe(true);
		expect(mergeSide([false, null], "any")).toBe(false);
		expect(mergeSide([true], undefined)).toBe(true);
		expect(mergeSide([true], "unknown")).toBe(true);
		expect(mergeSide(null, "any")).toBe(false);
	});

	it("takes the best holder for \"max\", never below 0", () => {
		expect(mergeSide([1, "4", 2], "max")).toBe(4);
		expect(mergeSide([-3, -1], "max")).toBe(0);
		expect(mergeSide(["x", undefined], "max")).toBe(0);
		expect(mergeSide(null, "max")).toBe(0);
	});

	it("adds everyone up for \"sum\", ignoring what isn't a number", () => {
		expect(mergeSide([1, "2", null, "x", 3], "sum")).toBe(6);
		expect(mergeSide([2, -1], "sum")).toBe(1);
		expect(mergeSide([], "sum")).toBe(0);
	});

	it("joins every entry once for \"set\", single values and lists alike", () => {
		expect(mergeSide(["a", ["b", "a"], ["c"]], "set")).toEqual(["a", "b", "c"]);
		expect(mergeSide([[], []], "set")).toEqual([]);
		expect(mergeSide(undefined, "set")).toEqual([]);
	});
});

describe("sideCoverSteps (Horde Basics, Portable Cover; p51, p176)", () => {
	it("reaches the whole side from an entry without a range", () => {
		expect(sideCoverSteps([{ steps: 2, feet: 500 }])).toBe(2);
		expect(sideCoverSteps([{ steps: 2, within: null, feet: Infinity }])).toBe(2);
	});

	it("reaches a member within range, on the edge included", () => {
		expect(sideCoverSteps([{ steps: 3, within: 10, feet: 10 }])).toBe(3);
		expect(sideCoverSteps([{ steps: 3, within: 10, feet: 11 }])).toBe(0);
		expect(sideCoverSteps([{ steps: 3, within: 10, feet: 0 }])).toBe(3);
	});

	it("doesn't reach a ranged entry when the distance isn't known", () => {
		expect(sideCoverSteps([{ steps: 3, within: 10, feet: Number.NaN }])).toBe(0);
		expect(sideCoverSteps([{ steps: 3, within: 10, feet: undefined }])).toBe(0);
	});

	it("takes the best reaching entry, not their sum", () => {
		expect(sideCoverSteps([{ steps: 1, feet: 0 }, { steps: 2, feet: 0 }, { steps: 1, feet: 0 }])).toBe(2);
	});

	it("caps cover at total (4 quarters) and floors it at none", () => {
		expect(sideCoverSteps([{ steps: 6, feet: 0 }])).toBe(4);
		expect(sideCoverSteps([{ steps: -2, feet: 0 }])).toBe(0);
		expect(sideCoverSteps([{ steps: "x", feet: 0 }])).toBe(0);
		expect(sideCoverSteps([{ steps: "3", feet: 0 }])).toBe(3);
		expect(sideCoverSteps(null)).toBe(0);
	});
});
