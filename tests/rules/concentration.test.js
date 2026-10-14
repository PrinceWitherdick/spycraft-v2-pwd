import { describe, expect, it } from "vitest";
import { concentrationDc, concentrationRounds, interrupts, recentDamage } from "../../module/rules/concentration.js";

describe("Concentration (p103, p149)", () => {
	it("is interrupted by 5 vitality or any wounds", () => {
		expect(interrupts({ vitality: 4, wounds: 0 })).toBe(false);
		expect(interrupts({ vitality: 5, wounds: 0 })).toBe(true);
		expect(interrupts({ vitality: 0, wounds: 1 })).toBe(true);
	});

	it("follows the book's example: DC 18, then 28, then 45", () => {
		expect(concentrationDc({ damage: 8 }).dc).toBe(18);
		expect(concentrationDc({ rounds: 1, damage: 13 }).dc).toBe(28);
		expect(concentrationDc({ rounds: 2, damage: 25 }).dc).toBe(45);
	});

	it("adds the worst combat condition and the GC's situation (Table 2.37)", () => {
		expect(concentrationDc({ statuses: ["bleeding", "exhausted"] })).toEqual({ dc: 25, error: 2 });
		expect(concentrationDc({ statuses: ["shaken4"], situation: "moderate" })).toEqual({ dc: 40, error: 4 });
	});

	it("counts the last minute's damage, or only the latest after a threat", () => {
		const hits = [{ time: 0, amount: 6 }, { time: 30, amount: 8 }, { time: 70, amount: 5 }];
		expect(recentDamage(hits, 70)).toBe(13);
		expect(recentDamage(hits, 70, true)).toBe(5);
	});

	it("holds the maker a minute's 10 rounds, not past an action, and leaves longer work to the GC", () => {
		expect(concentrationRounds({ count: 1, unit: "minute" })).toBe(10);
		expect(concentrationRounds({ count: 1, unit: "full" })).toBe(0);
		expect(concentrationRounds({ count: 8, unit: "hour" })).toBeNull();
		expect(concentrationRounds({ count: null, unit: "varies" })).toBeNull();
	});
});
