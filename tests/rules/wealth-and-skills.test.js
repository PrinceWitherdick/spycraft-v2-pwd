import { describe, expect, it } from "vitest";
import { checkPointBuy } from "../../module/rules/creation.js";
import { focusesEarned, freeFocuses, rankCost } from "../../module/rules/skills.js";
import {
	formatPossessions,
	lifestyleBenefits,
	missionCash,
	personalVehicles,
	possessionPicks,
	wealthAllocated,
	wealthScore
} from "../../module/rules/wealth.js";

describe("checkPointBuy (Table 1.1, p17)", () => {
	it("prices scores and reports what's left", () => {
		const result = checkPointBuy({ str: 10, dex: 14, con: 12, int: 13, wis: 12, cha: 10 });
		expect(result.spent).toBe(2 + 8 + 4 + 6 + 4 + 2);
		expect(result.remaining).toBe(10);
		expect(result.valid).toBe(true);
	});

	it("flags overspending and scores that can't be bought", () => {
		const result = checkPointBuy({ str: 18, dex: 18, con: 7, int: 8, wis: 8, cha: 19 });
		expect(result.remaining).toBe(36 - 44);
		expect(result.invalid).toEqual(["con", "cha"]);
		expect(result.valid).toBe(false);
	});

	it("knows when what's left buys nothing (F-009)", () => {
		// 35 spent, every score 12 or more: each raise costs 2 or 3, so the last point can't be spent.
		const stuck = checkPointBuy({ str: 13, dex: 15, con: 12, int: 12, wis: 13, cha: 12 });
		expect(stuck.remaining).toBe(1);
		expect(stuck.spendable).toBe(false);
		// A score under 12 raises for 1.
		expect(checkPointBuy({ str: 11, dex: 15, con: 13, int: 12, wis: 13, cha: 12 }).spendable).toBe(true);
		expect(checkPointBuy({ str: 13, dex: 15, con: 12, int: 12, wis: 13, cha: 13 }).spendable, "none left").toBe(false);
	});
});

describe("skill ranks and focuses (p89, p100)", () => {
	it("costs 1 per class rank and 2 per cross-class rank", () => {
		expect(rankCost(true)).toBe(1);
		expect(rankCost(false)).toBe(2);
	});

	it("earns a focus at Level 1 and one per 4 ranks", () => {
		expect(focusesEarned(0, 0)).toBe(0);
		expect(focusesEarned(0, 1)).toBe(1);
		expect(focusesEarned(7, 4)).toBe(2);
		expect(focusesEarned(8, 5)).toBe(3);
	});

	it("gives a positive Int modifier's worth of free focuses", () => {
		expect(freeFocuses(2, 1)).toBe(2);
		expect(freeFocuses(-1, 1)).toBe(0);
		expect(freeFocuses(3, 0)).toBe(0);
	});
});

describe("Wealth (p217–219)", () => {
	it("adds a positive Charisma modifier only", () => {
		// The Snoop example: class Wealth 1, Cha 15, Wealth 3.
		expect(wealthScore(1, 2)).toBe(3);
		expect(wealthScore(4, -1)).toBe(4);
	});

	it("counts points spent above each statistic's starting 1", () => {
		expect(wealthAllocated({ lifestyle: 2, possessions: 2, spendingCash: 2 })).toBe(3);
		expect(wealthAllocated({ lifestyle: 1, possessions: 1, spendingCash: 1 })).toBe(0);
	});

	it.each([[1, 2, 1, -2], [3, 6, 1, 0], [5, 10, 2, 1], [8, 50, 4, 2], [10, 100, 4, 4]])(
		"Lifestyle %i houses %i with a Caliber %i vehicle and %i Appearance (Table 4.1)", (level, housing, vehicle, appearance) => {
			expect(lifestyleBenefits(level)).toMatchObject({ housing, vehicle, appearance });
		});

	// The options taken from lower Lifestyles can't be identical (Table 4.1 *), and a vehicle option is its Caliber: II
	// and I at Lifestyle 5; IV, III and II at Lifestyle 10 (M120).
	it.each([[1, 1, 1, [1]], [4, 1, 2, [2]], [5, 2, 2, [2, 1]], [9, 1, 4, [4]], [10, 3, 4, [4, 3, 2]]])(
		"Lifestyle %i gives %i personal vehicle(s) up to Caliber %i (Table 4.1)", (level, count, caliber, calibers) => {
			expect(personalVehicles(level)).toEqual({ count, caliber, calibers });
		});

	it.each([[1, "1/II, 2/I"], [2, "1/II, 3/I"], [6, "2/III, 2/II, 4/I"], [10, "1/IV, 3/III, 3/II, 5/I"]])(
		"Possessions %i gives %s (Table 4.2)", (level, picks) => {
			expect(formatPossessions(possessionPicks(level))).toBe(picks);
		});

	it("pays $100 × Spending Cash squared", () => {
		expect(missionCash(2)).toBe(400);
		expect(missionCash(10)).toBe(10000);
	});
});
