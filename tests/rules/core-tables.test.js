import { describe, expect, it } from "vitest";
import {
	actionDice,
	attributeModifier,
	maxSkillRank,
	narrowedError,
	pointBuyCost,
	POINT_BUY_BUDGET,
	requestDc,
	resultCap,
	subplotLimit,
	XP_BY_LEVEL
} from "../../module/rules/core-tables.js";

describe("narrowedError (p121–171, p408)", () => {
	it("cuts the error range, never below 1 by the cut", () => {
		expect(narrowedError(4, 2)).toBe(2);
		expect(narrowedError(2, 2)).toBe(1);
		expect(narrowedError(1, 3)).toBe(1);
		expect(narrowedError(0, 2)).toBe(0);
	});
});

describe("attributeModifier (Table 1.1)", () => {
	it.each([
		[1, -5], [2, -4], [3, -4], [7, -2], [8, -1], [9, -1], [10, 0], [11, 0],
		[12, 1], [13, 1], [17, 3], [18, 4], [19, 4], [20, 5], [31, 10]
	])("score %i gives %i", (score, mod) => {
		expect(attributeModifier(score)).toBe(mod);
	});
});

describe("pointBuyCost (Table 1.1)", () => {
	it("costs nothing to leave a score at 8", () => {
		expect(pointBuyCost(8)).toBe(0);
	});

	it("follows the book's costs up to 18", () => {
		expect([9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map(pointBuyCost)).toEqual([1, 2, 3, 4, 6, 8, 11, 14, 18, 22]);
	});

	it("won't sell scores outside 8–18", () => {
		expect(pointBuyCost(7)).toBeNull();
		expect(pointBuyCost(19)).toBeNull();
	});

	it("gives 36 points to spend", () => {
		expect(POINT_BUY_BUDGET).toBe(36);
	});
});

describe("Career Level progression (Table 1.3)", () => {
	it("lists XP for levels 0 to 20", () => {
		expect(XP_BY_LEVEL).toHaveLength(21);
		expect(XP_BY_LEVEL[1]).toBe(1000);
		expect(XP_BY_LEVEL[10]).toBe(150000);
		expect(XP_BY_LEVEL[20]).toBe(1000000);
	});

	it("rises with each level", () => {
		expect(XP_BY_LEVEL[0]).toBe(0);
		expect(XP_BY_LEVEL[6]).toBe(35000);
		expect(XP_BY_LEVEL.every((xp, level) => level === 0 || xp > XP_BY_LEVEL[level - 1])).toBe(true);
	});

	it.each([
		[0, 2, 4], [1, 3, 4], [5, 3, 4], [6, 4, 6], [10, 4, 6],
		[11, 5, 8], [15, 5, 8], [16, 6, 10], [20, 6, 10]
	])("Level %i starts each session with %id%i action dice", (level, count, die) => {
		expect(actionDice(level)).toEqual({ count, die });
	});

	it("caps skill ranks at Career Level + 3", () => {
		expect(maxSkillRank(0)).toBe(0);
		expect(maxSkillRank(1)).toBe(4);
		expect(maxSkillRank(20)).toBe(23);
	});

	it.each([[0, 0], [1, 1], [6, 1], [7, 2], [12, 2], [13, 3], [18, 3], [19, 4], [20, 4]])(
		"Level %i may run %i Subplots", (level, limit) => {
			expect(subplotLimit(level)).toBe(limit);
		});
});

describe("resultCap (Table 2.4)", () => {
	it.each([[0, 15], [1, 20], [3, 20], [4, 30], [6, 30], [7, 40], [9, 40], [10, 50], [12, 50], [13, 60], [23, 60]])(
		"%i ranks cap results at %i", (ranks, cap) => {
			expect(resultCap(ranks)).toBe(cap);
		});
});

describe("requestDc", () => {
	it("is ten times the Caliber", () => {
		expect(requestDc(2)).toBe(20);
		expect(requestDc(5)).toBe(50);
	});
});
