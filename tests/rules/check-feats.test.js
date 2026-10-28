import { describe, expect, it } from "vitest";
import { calculatedGain, keptNatural, taskChallengesWith } from "../../module/rules/check-feats.js";

describe("keptNatural (p73-77)", () => {
	it("keeps the higher of two rolls", () => {
		expect(keptNatural(5, 12)).toEqual({ natural: 12, other: 5, keptSecond: true });
		expect(keptNatural(17, 3)).toEqual({ natural: 17, other: 3, keptSecond: false });
	});

	it("keeps the first on a tie", () => {
		expect(keptNatural(9, 9)).toEqual({ natural: 9, other: 9, keptSecond: false });
	});

	it("handles the die's extremes", () => {
		expect(keptNatural(1, 20)).toEqual({ natural: 20, other: 1, keptSecond: true });
		expect(keptNatural(20, 1)).toEqual({ natural: 20, other: 1, keptSecond: false });
	});
});

describe("calculatedGain (p80)", () => {
	it("raises the lowest die to the value", () => {
		expect(calculatedGain([{ result: 2 }, { result: 4 }], 3)).toBe(1);
		expect(calculatedGain([{ result: 1 }], 4)).toBe(3);
	});

	it("gains nothing when the lowest die already shows the value or more", () => {
		expect(calculatedGain([{ result: 3 }, { result: 5 }], 3)).toBe(0);
		expect(calculatedGain([{ result: 4 }], 2)).toBe(0);
	});

	it("counts an exploding die as one die with all its rolls", () => {
		// 4 explodes into 1: one die of 5, then a 3.
		expect(calculatedGain([{ result: 4, exploded: true }, { result: 1 }, { result: 3 }], 4)).toBe(1);
		// The low 1 belongs to the exploded die, so the lowest die is the 3.
		expect(calculatedGain([{ result: 3 }, { result: 4, exploded: true }, { result: 1 }], 4)).toBe(1);
	});

	it("still counts a die whose last roll is marked exploded", () => {
		expect(calculatedGain([{ result: 4, exploded: true }], 6)).toBe(2);
	});

	it("skips inactive and discarded results", () => {
		expect(calculatedGain([{ result: 1, active: false }, { result: 3 }], 3)).toBe(0);
		expect(calculatedGain([{ result: 1, discarded: true }, { result: 2 }], 3)).toBe(1);
	});

	it("cuts the value to a whole number and counts a non-number as 0", () => {
		expect(calculatedGain([{ result: 1 }], 3.8)).toBe(2);
		expect(calculatedGain([{ result: 1 }], "3")).toBe(2);
		expect(calculatedGain([{ result: 1 }], "x")).toBe(0);
		expect(calculatedGain([{ result: 2 }], -1)).toBe(0);
	});

	it("counts a non-number result as 0", () => {
		expect(calculatedGain([{ result: "x" }, { result: 4 }], 2)).toBe(2);
	});

	it("gains nothing with no dice", () => {
		expect(calculatedGain([], 4)).toBe(0);
		expect(calculatedGain(null, 4)).toBe(0);
		expect(calculatedGain(undefined, 4)).toBe(0);
		expect(calculatedGain([{ result: 1, discarded: true }], 4)).toBe(0);
	});
});

describe("taskChallengesWith (p73, p211)", () => {
	it("adds the rules' shift to the Challenges", () => {
		expect(taskChallengesWith(5, -2)).toBe(3);
		expect(taskChallengesWith(4, 1)).toBe(5);
		expect(taskChallengesWith(6, 0)).toBe(6);
	});

	it("never needs fewer than 1", () => {
		expect(taskChallengesWith(2, -2)).toBe(1);
		expect(taskChallengesWith(3, -9)).toBe(1);
		expect(taskChallengesWith(0, 0)).toBe(1);
	});

	it("cuts the shift to a whole number and counts a non-number as 0", () => {
		expect(taskChallengesWith(5, -1.7)).toBe(4);
		expect(taskChallengesWith(5, "-2")).toBe(3);
		expect(taskChallengesWith(5, "x")).toBe(5);
		expect(taskChallengesWith(5, undefined)).toBe(5);
	});
});
