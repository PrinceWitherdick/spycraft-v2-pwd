import { describe, expect, it } from "vitest";
import { calculatedGain, dieTotals, errorCostBy, errorCostSources, keptNatural, ruleCardNumbers, ruleRangeNotes, taskChallengesWith } from "../../module/rules/check-feats.js";
import { rollFieldModifiers } from "../../module/rules/feat-rules.js";
import { SUCCEED_OVER } from "../../module/rules/sure-success.js";
import { rulesOf } from "./feats/feat-data.js";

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

	it("counts only the single lowest die of all a roll's boosts as the value (F-291)", () => {
		// Int +4: boosts of 2, 1 and 9 come to 2 + 4 + 9, not 4 + 4 + 9.
		const first = calculatedGain([{ result: 2 }], 4);
		const second = calculatedGain([{ result: 1 }], 4, [2]);
		const third = calculatedGain([{ result: 9 }], 4, [2, 1]);
		expect([first, second, third]).toEqual([2, 1, 0]);
		expect(2 + first + 1 + second + 9 + third).toBe(15);
		// A higher die later gains nothing; the earlier lowest keeps its value.
		expect(calculatedGain([{ result: 3 }], 4, [1])).toBe(0);
		expect(dieTotals([{ result: 4, exploded: true }, { result: 2 }, { result: 3 }])).toEqual([6, 3]);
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

describe("ruleCardNumbers (p33, p74, p79, p191, p202-203, p208)", () => {
	it("puts nothing on the card without the rules", () => {
		expect(ruleCardNumbers({})).toEqual({});
		expect(ruleCardNumbers(undefined)).toEqual({});
	});

	it("succeeds up to the class levels + 20, against a DC only for Put Your Backs Into It! (p33, p74)", () => {
		expect(SUCCEED_OVER).toBe(20);
		expect(ruleCardNumbers({ autoSucceed: 7 })).toEqual({ autoSucceed: 27 });
		expect(ruleCardNumbers({ autoSucceedDc: 4 })).toEqual({ autoSucceedDc: 24 });
	});

	it("keeps a synergy maximum only past +5 (Always Get Your Man, p208)", () => {
		expect(ruleCardNumbers({ synergyMax: 5 })).toEqual({});
		expect(ruleCardNumbers({ synergyMax: 8 })).toEqual({ synergyMax: 8 });
	});

	it("moves an error's 1 die cost, never below 0", () => {
		expect(ruleCardNumbers({ errorCost: 1 })).toEqual({ errorCost: 2 });
		expect(ruleCardNumbers({ errorCost: -1 })).toEqual({ errorCost: 0 });
		// Simply Irresistible's 1 less, never below 1 (p207; F-097).
		expect(ruleCardNumbers({ errorCostCut: 1 })).toEqual({ errorCost: 1 });
		expect(ruleCardNumbers({ errorCost: 2, errorCostCut: 1 })).toEqual({ errorCost: 2 });
		expect(ruleCardNumbers({ errorCost: -1, errorCostCut: 1 })).toEqual({ errorCost: 1 });
		expect(ruleCardNumbers({ errorCost: -3 })).toEqual({ errorCost: 0 });
	});

	it("passes on the Challenges, Advantages, boost cap, natural floor and any error the rules give", () => {
		expect(ruleCardNumbers({ challengeBonus: 1, moreAdvantages: 1, boostCap: 2, naturalFloor: 10, anyError: 1 }))
			.toEqual({ challengeBonus: 1, moreAdvantages: 1, boostCap: 2, naturalFloor: 10, anyError: true });
		expect(ruleCardNumbers({ challengeBonus: 0, moreAdvantages: -1, boostCap: 0 })).toEqual({});
	});
});

describe("ruleRangeNotes (p191, p202; F-135)", () => {
	it("names the rules that moved the ranges, lifted the cap or floored the roll", () => {
		expect(ruleRangeNotes([
			{ kind: "modifier", field: "threat", value: 5, name: "All or Nothing" },
			{ kind: "modifier", field: "error", value: 5, name: "All or Nothing" },
			{ kind: "effect", key: "anyError", value: true, name: "All or Nothing" },
			{ kind: "modifier", field: "bonus", value: 2, name: "Bullseye" },
			{ kind: "effect", key: "noCap", value: true, name: "The Dice are Hot" },
			{ kind: "effect", key: "naturalFloor", value: 10, name: "Practice Makes Perfect" },
			{ kind: "modifier", field: "error", value: -1, min: 1, name: "Mark of a Professional", cardName: "Mark of a Professional (Bluff)" }
		])).toEqual([
			{ name: "All or Nothing", part: "threat", value: 5 },
			{ name: "All or Nothing", part: "error", value: 5 },
			{ name: "The Dice are Hot", part: "noCap", value: 0 },
			{ name: "Practice Makes Perfect", part: "naturalFloor", value: 10 },
			{ name: "Mark of a Professional (Bluff)", part: "error", value: -1 }
		]);
	});

	it("adds one rule's changes to a part, and leaves out what comes to nothing", () => {
		expect(ruleRangeNotes([
			{ kind: "modifier", field: "cap", value: 2, name: "Kit" },
			{ kind: "modifier", field: "cap", value: 3, name: "Kit" },
			{ kind: "modifier", field: "threat", value: 0, name: "Nothing" }
		])).toEqual([{ name: "Kit", part: "cap", value: 5 }]);
		expect(ruleRangeNotes(null)).toEqual([]);
	});
});

describe("errorCostSources and errorCostBy (p199; F-145)", () => {
	const applied = [
		{ kind: "effect", key: "errorCost", value: 1, name: "Clean and Polished" },
		{ kind: "effect", key: "errorCost", value: 1, name: "Clean and Polished" },
		{ kind: "effect", key: "missCost", value: 1, name: "Clean and Polished (attack)" },
		{ kind: "effect", key: "errorCost", value: -1, name: "Forgiving" },
		{ kind: "modifier", field: "error", value: 1, name: "Other" }
	];

	it("names each rule that raises an error's price once, and none that doesn't", () => {
		expect(errorCostSources(applied)).toEqual(["Clean and Polished"]);
		expect(errorCostSources(applied, ["missCost"])).toEqual(["Clean and Polished (attack)"]);
		expect(errorCostSources(undefined)).toEqual([]);
	});

	it("keeps them on a card only while the price is above 1 die", () => {
		expect(errorCostBy(2, applied)).toEqual({ errorCostBy: ["Clean and Polished"] });
		// Simply Irresistible's cut brings it back to 1 (p207): nothing raised it, as far as the dialog can tell.
		expect(errorCostBy(1, applied)).toEqual({});
		expect(errorCostBy(2, [])).toEqual({});
	});
});

describe("a target's range notes (p198, p207; F-135)", () => {
	it("name the target's rules that widen the roller's error range, with their values", () => {
		// Silver Tongue's holder, Cha 16: a Sense Motive check aimed at them takes +3 error range (p207).
		const target = rulesOf(["silver-tongue"], { context: { mod: { cha: 3 } } });
		const parts = rollFieldModifiers(target, "against", { skill: "senseMotive", check: "detectLie" });
		expect(ruleRangeNotes(Object.values(parts).flatMap((part) => part.applied))).toEqual([{ name: "Silver Tongue", part: "error", value: 3 }]);
		// Nothing on a check the rule doesn't read.
		const other = rollFieldModifiers(target, "against", { skill: "notice", check: "awareness" });
		expect(ruleRangeNotes(Object.values(other).flatMap((part) => part.applied))).toEqual([]);
	});
});
