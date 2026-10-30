import { describe, expect, it } from "vitest";
import {
	dive,
	fallAp,
	fallCatch,
	fallDamage,
	fallDice,
	fallFeet,
	fallRounds,
	fallSaveDcBonus,
	fallSprawls,
	fallStress
} from "../../module/rules/falling.js";

describe("falling damage (p338)", () => {
	it("deals 1d6 per 10 ft. to at most 20d6, armor-piercing 1 per 10 ft.", () => {
		expect(fallDice(35)).toBe(3);
		expect(fallDice(400)).toBe(20);
		expect(fallAp(35)).toBe(3);
	});

	it("counts a soft landing 10 ft. shorter", () => {
		expect(fallFeet(30, true)).toBe(20);
		expect(fallFeet(5, true)).toBe(0);
	});

	it("brings 2 stress per lethal die from 30 ft. or more", () => {
		expect(fallStress({ feet: 30, dice: 3, lethal: true })).toBe(6);
		expect(fallStress({ feet: 20, dice: 2, lethal: true })).toBe(0);
		expect(fallStress({ feet: 50, dice: 5, lethal: false })).toBe(0);
	});

	it("sets a dive's DC and depth", () => {
		expect(dive(50)).toEqual({ dc: 25, depth: 17 });
		expect(dive(20)).toEqual({ dc: 15, depth: 7 });
	});

	it("takes a while past 150 ft.", () => {
		expect(fallRounds(150)).toBe(0);
		expect(fallRounds(600)).toBe(1);
		expect(fallRounds(1001)).toBe(3);
	});
});

describe("the Falling check (p108–109)", () => {
	const dice = [4, 5, 6];

	it("takes a quarter of the result off, never below 1 a die", () => {
		expect(fallDamage(dice, "success", 22)).toEqual({ total: 10, reduced: 5 });
		expect(fallDamage(dice, "success", 80)).toEqual({ total: 3, reduced: 12 });
	});

	it("takes half on a threat and all on a critical success, never below 1 for the fall", () => {
		expect(fallDamage(dice, "threat", 22)).toEqual({ total: 4, reduced: 11 });
		expect(fallDamage(dice, "criticalSuccess", 22)).toEqual({ total: 1, reduced: 14 });
	});

	it("adds 1 a die on a critical failure, and takes the full fall otherwise", () => {
		expect(fallDamage(dice, "criticalFailure", 3)).toEqual({ total: 18, reduced: 0 });
		expect(fallDamage(dice, null)).toEqual({ total: 15, reduced: 0 });
		expect(fallDamage([], "success", 30)).toEqual({ total: 0, reduced: 0 });
	});

	it("sprawls anyone without a success, and an error makes the injury saves harder", () => {
		expect(fallSprawls(null)).toBe(true);
		expect(fallSprawls("failure")).toBe(true);
		expect(fallSprawls("threat")).toBe(false);
		expect(fallSaveDcBonus("error")).toBe(2);
		expect(fallSaveDcBonus("criticalFailure")).toBe(0);
	});
});

describe("catching yourself in a fall (fallCatch, p115–116)", () => {
	it("drops a climber who fails by 5 or more, to be caught at the DC + 10", () => {
		expect(fallCatch(20, 16)).toEqual({ dc: null, fell: false });
		expect(fallCatch(20, 15)).toEqual({ dc: 30, fell: true });
	});

	it("can't catch on a surface of DC 30 or more, nor without a DC", () => {
		expect(fallCatch(30, 10)).toEqual({ dc: null, fell: true });
		expect(fallCatch(null, 3)).toEqual({ dc: null, fell: false });
	});
});
