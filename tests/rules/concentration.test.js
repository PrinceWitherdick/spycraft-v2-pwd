import { describe, expect, it } from "vitest";
import {
	SHARED_CONCENTRATION, canShareConcentration, concentrationDc, concentrationRounds, interrupts, recentDamage, sharesConcentration,
	weatherDistraction
} from "../../module/rules/concentration.js";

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

	it("adds up Table 2.37's modifiers, one row of each condition family (p149; M141)", () => {
		// Bleeding +5 and exhausted +15/+2: several modifiers apply.
		expect(concentrationDc({ statuses: ["bleeding", "exhausted"] })).toEqual({ dc: 30, error: 2 });
		// Exhausted supersedes fatigued; drunk and shaken add their own rows.
		expect(concentrationDc({ statuses: ["fatigued", "exhausted", "drunk", "shaken2"] })).toEqual({ dc: 40, error: 3 });
		expect(concentrationDc({ statuses: ["shaken4"], situations: ["moderate"] })).toEqual({ dc: 40, error: 4 });
	});

	it("adds one row of each kind of situation: motion or weather, shouting, a blast or fire (p149; M141)", () => {
		expect(concentrationDc({ situations: ["mild", "crowdShouting", "majorBlast"] })).toEqual({ dc: 45, error: 4 });
		// Two rows of one kind: only the worse counts.
		expect(concentrationDc({ situations: ["mild", "violent"] })).toEqual({ dc: 30, error: 3 });
		expect(concentrationDc({ situations: "oneShouting" })).toEqual({ dc: 15, error: 0 });
	});

	it("reads the Motion/Weather row from the weather Table 2.37 names (p149; M141)", () => {
		expect(weatherDistraction({ precipitation: "moderate" })).toBe("mild");
		expect(weatherDistraction({ precipitation: "heavy" })).toBe("moderate");
		expect(weatherDistraction({ storm: "thunderstorm" })).toBe("extreme");
		expect(weatherDistraction({ storm: "hurricane", precipitation: "heavy" })).toBe("violent");
		expect(weatherDistraction({ wind: "tornado" })).toBe("violent");
		expect(weatherDistraction({ precipitation: "light", fog: "dense" })).toBe("none");
		expect(weatherDistraction()).toBe("none");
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

describe("a check its target concentrates on too (p145)", () => {
	it("is Medicine/Therapy alone", () => {
		expect(SHARED_CONCENTRATION).toEqual(["medicine.therapy"]);
		expect(sharesConcentration("medicine", "therapy")).toBe(true);
		expect(sharesConcentration("medicine", "surgery")).toBe(false);
		expect(sharesConcentration("medicine", null)).toBe(false);
	});

	it("needs a patient who can act and isn't concentrating on another check (p103)", () => {
		expect(canShareConcentration({})).toEqual({ allowed: true, reason: null });
		expect(canShareConcentration({ noActions: true })).toEqual({ allowed: false, reason: "noActions" });
		expect(canShareConcentration({ concentrating: true })).toEqual({ allowed: false, reason: "busy" });
	});
});
