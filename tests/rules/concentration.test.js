import { describe, expect, it } from "vitest";
import {
	CONCENTRATION_SITTING, SHARED_CONCENTRATION, canShareConcentration, concentrationDc, concentrationSpan, endsWithFight, interruptionCostsRound,
	interruptionCount, interruptionRound, interrupts, recentDamage, sharesConcentration, weatherDistraction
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

	it("holds no one to a check of one action, which is over as it's made (p103)", () => {
		for (const fight of [true, false]) {
			expect(concentrationSpan({ count: 1, unit: "free" }, { fight })).toBeNull();
			expect(concentrationSpan({ count: 1, unit: "half" }, { fight })).toBeNull();
			expect(concentrationSpan({ count: 1, unit: "full" }, { fight })).toBeNull();
		}
		// A time cut to a few rounds still holds its maker for them.
		expect(concentrationSpan({ count: 3, unit: "full" }, { fight: true })).toEqual({ kind: "rounds", rounds: 3 });
		expect(concentrationSpan({ count: 3, unit: "full" })).toEqual({ kind: "clock", seconds: 18, left: 0 });
	});

	it("counts a fight's minutes in rounds, 10 to the minute (p149's example)", () => {
		expect(concentrationSpan({ count: 1, unit: "minute" }, { fight: true })).toEqual({ kind: "rounds", rounds: 10 });
		expect(concentrationSpan({ count: 5, unit: "minute" }, { fight: true })).toEqual({ kind: "rounds", rounds: 50 });
	});

	it("measures every time out of a fight, and hours in one, on the game clock (p103)", () => {
		expect(concentrationSpan({ count: 1, unit: "minute" })).toEqual({ kind: "clock", seconds: 60, left: 0 });
		// Therapy's 4 hours and Surgery's 8 (p145), in a fight or not: they outlast the fight.
		expect(concentrationSpan({ count: 4, unit: "hour" })).toEqual({ kind: "clock", seconds: 14400, left: 0 });
		expect(concentrationSpan({ count: 4, unit: "hour" }, { fight: true })).toEqual({ kind: "clock", seconds: 14400, left: 0 });
		expect(concentrationSpan({ count: 8, unit: "hour" })).toEqual({ kind: "clock", seconds: CONCENTRATION_SITTING, left: 0 });
	});

	it("holds the maker of a check over 8 hours for a day's 8 hours of it (p103)", () => {
		expect(CONCENTRATION_SITTING).toBe(8 * 3600);
		expect(concentrationSpan({ count: 12, unit: "hour" })).toEqual({ kind: "clock", seconds: 28800, left: 14400 });
		expect(concentrationSpan({ count: 1, unit: "day" }, { fight: true })).toEqual({ kind: "clock", seconds: 28800, left: 57600 });
	});

	it("leaves a time the GC sets open, with no end of its own", () => {
		expect(concentrationSpan({ count: null, unit: "varies" })).toEqual({ kind: "open" });
		expect(concentrationSpan({ count: null, unit: "varies" }, { fight: true })).toEqual({ kind: "open" });
		expect(concentrationSpan(null, { fight: true })).toEqual({ kind: "open" });
	});

	it("ends work held to a fight with the fight, and carries clock-timed work past it", () => {
		expect(endsWithFight({ message: "m", hits: [] })).toBe(true);
		expect(endsWithFight(null)).toBe(true);
		expect(endsWithFight({ clock: true })).toBe(false);
	});

	it("counts consecutive rounds of interruption by the fight's rounds, or the clock's out of one (p149)", () => {
		expect(interruptionRound({ fight: "f1", round: 5, worldTime: 999 })).toEqual({ fight: "f1", round: 5 });
		expect(interruptionRound({ worldTime: 65 })).toEqual({ fight: null, round: 10 });
		const at = (round, fight = "f1") => ({ fight, round });
		expect(interruptionCount(null, at(5))).toBe(0);
		// The book's example: rounds 5, 6 and 7 give +0, +5 and +10.
		expect(interruptionCount({ ...at(5), count: 0 }, at(6))).toBe(1);
		expect(interruptionCount({ ...at(6), count: 1 }, at(7))).toBe(2);
		// A second hit in the round adds none; a round's pause starts over.
		expect(interruptionCount({ ...at(6), count: 1 }, at(6))).toBe(1);
		expect(interruptionCount({ ...at(6), count: 1 }, at(8))).toBe(0);
		// The clock's rounds out of a fight, and never a fight's round against the clock's.
		expect(interruptionCount({ fight: null, round: 10, count: 0 }, interruptionRound({ worldTime: 66 }))).toBe(1);
		expect(interruptionCount({ fight: null, round: 10, count: 0 }, interruptionRound({ worldTime: 60 }))).toBe(0);
		expect(interruptionCount({ fight: null, round: 4, count: 2 }, at(5))).toBe(0);
		expect(interruptionCount({ ...at(4), count: 2 }, at(5, "f2"))).toBe(0);
	});

	it("loses the work one round for each round interrupted, however many times (p103)", () => {
		const at = (round) => ({ fight: "f1", round });
		expect(interruptionCostsRound(null, at(5))).toBe(true);
		expect(interruptionCostsRound({ ...at(5), count: 0 }, at(6))).toBe(true);
		expect(interruptionCostsRound({ ...at(5), count: 0 }, at(5))).toBe(false);
		expect(interruptionCostsRound({ fight: null, round: 5, count: 0 }, at(5))).toBe(true);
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
