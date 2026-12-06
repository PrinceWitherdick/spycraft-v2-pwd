import { describe, expect, it } from "vitest";
import { MODIFIER_TYPES, clamp, parseCount, parseDc, stackModifiers, synergyBonus, wholeNumber } from "../../module/rules/modifiers.js";

describe("MODIFIER_TYPES (p98)", () => {
	it("gives each named type its range", () => {
		expect(MODIFIER_TYPES).toEqual({
			discretionary: { min: -4, max: 4 },
			insight: { min: 0, max: 6 },
			gear: { min: -4, max: 4 },
			morale: { min: -4, max: 4 },
			size: { min: -Infinity, max: Infinity },
			synergy: { min: -5, max: 5 },
			forte: { min: 0, max: 1 }
		});
		expect(Object.isFrozen(MODIFIER_TYPES)).toBe(true);
	});
});

describe("clamp", () => {
	it("keeps a value within the range", () => {
		expect(clamp(5, { min: -4, max: 4 })).toBe(4);
		expect(clamp(-5, { min: -4, max: 4 })).toBe(-4);
		expect(clamp(3, { min: -4, max: 4 })).toBe(3);
		expect(clamp(4, { min: -4, max: 4 })).toBe(4);
		expect(clamp(99, { min: -Infinity, max: Infinity })).toBe(99);
	});
});

describe("wholeNumber", () => {
	it("cuts to a whole number toward 0", () => {
		expect(wholeNumber(3.9)).toBe(3);
		expect(wholeNumber("7")).toBe(7);
		expect(wholeNumber("2.5")).toBe(2);
	});

	it("counts anything that isn't a number as 0", () => {
		expect(wholeNumber("abc")).toBe(0);
		expect(wholeNumber(undefined)).toBe(0);
		expect(wholeNumber(null)).toBe(0);
		expect(wholeNumber(Number.NaN)).toBe(0);
	});

	it("is at least 0 by default and within any bounds given", () => {
		expect(wholeNumber(-3)).toBe(0);
		expect(wholeNumber(-3, { min: -10 })).toBe(-3);
		expect(wholeNumber(12, { max: 10 })).toBe(10);
		expect(wholeNumber("x", { min: 1, max: 5 })).toBe(1);
		expect(wholeNumber(Infinity)).toBe(Infinity);
	});
});

describe("parseDc and parseCount", () => {
	it("read a blank or anything that isn't a number as null", () => {
		for (const value of [null, undefined, "", "  ", "abc", Number.NaN, Infinity, "-Infinity"]) {
			expect(parseDc(value)).toBeNull();
			expect(parseCount(value)).toBeNull();
		}
	});

	it("cut what's typed to a whole number toward 0", () => {
		expect(parseDc("15")).toBe(15);
		expect(parseDc(" 7 ")).toBe(7);
		expect(parseDc(2.9)).toBe(2);
		expect(parseDc("-2.5")).toBe(-2);
		expect(parseDc(0)).toBe(0);
		expect(parseCount("4.8")).toBe(4);
		expect(parseCount(0)).toBe(0);
	});

	it("keep a negative DC, but count no less than 0", () => {
		expect(parseDc(-3)).toBe(-3);
		expect(parseCount(-3)).toBe(0);
		expect(parseCount("-1")).toBe(0);
	});
});

describe("stackModifiers (p94)", () => {
	it("applies only the best bonus and the worst penalty of a named type", () => {
		const result = stackModifiers([
			{ value: 2, type: "gear", label: "a" },
			{ value: 3, type: "gear", label: "b" },
			{ value: -1, type: "gear", label: "c" },
			{ value: -2, type: "gear", label: "d" }
		]);
		expect(result.total).toBe(1);
		expect(result.byType).toEqual({ gear: 1 });
		expect(result.modifiers.map((modifier) => [modifier.label, modifier.applied])).toEqual([
			["a", false], ["b", true], ["c", false], ["d", true]
		]);
	});

	it("stacks every unnamed modifier", () => {
		const result = stackModifiers([{ value: 2 }, { value: 2, type: "circumstance" }, { value: -1 }]);
		expect(result.total).toBe(3);
		expect(result.byType).toEqual({});
		expect(result.modifiers.every((modifier) => modifier.applied)).toBe(true);
	});

	it("adds the types together and to the unnamed ones", () => {
		const result = stackModifiers([
			{ value: 2, type: "gear" },
			{ value: 1, type: "morale" },
			{ value: 2, type: "insight" },
			{ value: 4, type: "synergy" },
			{ value: 1 }
		]);
		expect(result.total).toBe(10);
		expect(result.byType).toEqual({ gear: 2, morale: 1, insight: 2, synergy: 4 });
	});

	it("keeps each named value within its type's range", () => {
		const result = stackModifiers([
			{ value: 6, type: "gear" },
			{ value: -7, type: "morale" },
			{ value: 8, type: "insight" },
			{ value: 9, type: "synergy" }
		]);
		expect(result.byType).toEqual({ gear: 4, morale: -4, insight: 6, synergy: 5 });
		expect(result.total).toBe(11);
	});

	it("lets no insight modifier be a penalty", () => {
		const result = stackModifiers([{ value: -2, type: "insight" }]);
		expect(result.byType.insight).toBe(0);
		expect(result.total).toBe(0);
	});

	it("leaves Size unclamped", () => {
		expect(stackModifiers([{ value: 16, type: "size" }]).total).toBe(16);
		expect(stackModifiers([{ value: -20, type: "size" }, { value: -4, type: "size" }]).total).toBe(-20);
	});

	it("folds every discretionary modifier into one, within ±4", () => {
		const two = stackModifiers([{ value: 2, type: "discretionary" }, { value: 1, type: "discretionary" }]);
		expect(two.total).toBe(3);
		expect(two.modifiers.every((modifier) => modifier.applied)).toBe(true);
		expect(stackModifiers([{ value: 3, type: "discretionary" }, { value: 3, type: "discretionary" }]).total).toBe(4);
		expect(stackModifiers([{ value: -3, type: "discretionary" }, { value: -2, type: "discretionary" }]).total).toBe(-4);
		expect(stackModifiers([{ value: 3, type: "discretionary" }, { value: -2, type: "discretionary" }]).total).toBe(1);
	});

	it("marks only the first of equal best bonuses", () => {
		const result = stackModifiers([{ value: 2, type: "gear", label: "a" }, { value: 2, type: "gear", label: "b" }]);
		expect(result.total).toBe(2);
		expect(result.modifiers.map((modifier) => modifier.applied)).toEqual([true, false]);
	});

	it("drops zeroes, non-numbers and empty entries, keeping input order", () => {
		const result = stackModifiers([
			{ value: 0, type: "gear" },
			null,
			{ value: Number.NaN },
			{ value: Infinity },
			{ value: "2" },
			{ value: 1, label: "kept" },
			{ value: -1, type: "morale", label: "also" }
		]);
		expect(result.modifiers.map((modifier) => modifier.label)).toEqual(["kept", "also"]);
		expect(result.total).toBe(0);
		expect(result.byType).toEqual({ morale: -1 });
	});

	it("gives nothing for no modifiers and leaves the input as it was", () => {
		expect(stackModifiers([])).toEqual({ total: 0, modifiers: [], byType: {} });
		const input = [{ value: 2, type: "gear" }];
		stackModifiers(input);
		expect(input[0]).toEqual({ value: 2, type: "gear" });
	});
});

describe("synergyBonus (p94)", () => {
	it("gives +1 per full 5 ranks", () => {
		expect(synergyBonus(4)).toBe(0);
		expect(synergyBonus(5)).toBe(1);
		expect(synergyBonus(9)).toBe(1);
		expect(synergyBonus(10)).toBe(2);
		expect(synergyBonus(24)).toBe(4);
	});

	it("is at most +5 and never negative", () => {
		expect(synergyBonus(25)).toBe(5);
		expect(synergyBonus(40)).toBe(5);
		expect(synergyBonus(0)).toBe(0);
		expect(synergyBonus(-5)).toBe(0);
	});
});
