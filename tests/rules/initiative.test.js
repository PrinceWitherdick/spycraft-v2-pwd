import { describe, expect, it } from "vitest";
import {
	FLUID_EVENTS,
	compareInitiative,
	delay,
	delayFloor,
	electricalFluid,
	endRound,
	limitFluid,
	massiveFluid,
	press,
	readyCount,
	regroupGain,
	staticCount,
	woundFluid
} from "../../module/rules/initiative.js";

describe("Table 5.2", () => {
	it("prices the actions and events (p326)", () => {
		expect(FLUID_EVENTS.aim.value).toBe(1);
		expect(FLUID_EVENTS.brace.value).toBe(1);
		expect(FLUID_EVENTS.calledShot.value).toBe(-5);
		expect(FLUID_EVENTS.kick.value).toBe(-2);
		expect(FLUID_EVENTS.untrained).toEqual({ value: -4, oncePerWeapon: true });
		expect(FLUID_EVENTS.triumph.value).toBe(10);
		expect(FLUID_EVENTS.criticalInjury.value).toBe(-10);
		expect(FLUID_EVENTS.failedStressSave.value).toBe(-5);
	});

	it("doesn't stack the two wound rows for one injury", () => {
		expect(woundFluid(3, false)).toEqual({ event: "loseWounds", value: -2 });
		expect(woundFluid(3, true)).toEqual({ event: "criticalWounds", value: -5 });
		expect(woundFluid(0, true)).toBeNull();
	});

	it("works out the variable ones", () => {
		expect(regroupGain(3)).toBe(8);
		expect(regroupGain(-1)).toBe(5);
		expect(massiveFluid(1)).toBe(-3);
		expect(massiveFluid(5)).toBe(0);
		expect(electricalFluid(7)).toBe(-3);
	});
});

describe("endRound", () => {
	it("holds a round's modifiers to ±10 (p326)", () => {
		expect(limitFluid([-5, -5, -5])).toBe(-10);
		expect(limitFluid([10, 1])).toBe(10);
		expect(endRound({ count: 20, modifiers: [1, 1, -5] })).toEqual({ count: 17, change: -3, reeling: false, mustPress: false });
		expect(endRound({ count: 20, modifiers: [-20] }).count).toBe(10);
	});

	it("reels a character at 0 or less and lifts the count by 20, at least to 1 (p326)", () => {
		expect(endRound({ count: 6, modifiers: [-10] })).toEqual({ count: 16, change: -10, reeling: true, mustPress: false });
		expect(endRound({ count: 3, modifiers: [-2, -1] })).toMatchObject({ count: 20, reeling: true });
	});

	it("forces a Press at 50 or more", () => {
		expect(endRound({ count: 42, modifiers: [10] })).toMatchObject({ count: 52, mustPress: true });
	});

	it("keeps the static variant between 1 and 20 + the bonus, without Press or reeling (p327)", () => {
		expect(endRound({ count: 22, modifiers: [8], bonus: 4, mode: "static" })).toEqual({ count: 24, change: 2, reeling: false, mustPress: false });
		expect(endRound({ count: 2, modifiers: [-5], bonus: 4, mode: "static" })).toMatchObject({ count: 1, reeling: false });
		expect(staticCount(30, 3)).toBe(23);
	});
});

describe("Press, Delay and Ready", () => {
	it("presses from 25 or more, once a round (p360's example)", () => {
		expect(press({ count: 30 })).toEqual({ allowed: true, count: 10, reason: null });
		expect(press({ count: 24 }).reason).toBe("count");
		expect(press({ count: 30, pressed: true }).reason).toBe("pressed");
		expect(press({ count: 30, mode: "static" }).reason).toBe("static");
	});

	it("delays within the bonus + 10 and not below 5 (p358's example)", () => {
		expect(delayFloor({ count: 22, bonus: 5 })).toBe(7);
		expect(delay({ count: 22, bonus: 5, to: 10 })).toEqual({ allowed: true, count: 10, steps: 12 });
		expect(delay({ count: 22, bonus: 5, to: 6 }).allowed).toBe(false);
		expect(delayFloor({ count: 8, bonus: 5 })).toBe(5);
		// Having delayed 12 steps to 10 already, 3 are left.
		expect(delay({ count: 10, bonus: 5, delayed: 12, to: 7 }).allowed).toBe(true);
		expect(delay({ count: 10, bonus: 5, delayed: 12, to: 6 }).allowed).toBe(false);
	});

	it("drops a readied character only to a lower trigger count (p361)", () => {
		expect(readyCount(22, 14)).toBe(14);
		expect(readyCount(10, 14)).toBe(10);
	});
});

describe("compareInitiative", () => {
	it("orders by count, then Initiative bonus, then roll-off (p325)", () => {
		const list = [
			{ id: "a", count: 15, bonus: 2, rollOff: 5 },
			{ id: "b", count: 18, bonus: 0 },
			{ id: "c", count: 15, bonus: 4 },
			{ id: "d", count: 15, bonus: 2, rollOff: 12 },
			{ id: "e", count: null }
		];
		expect(list.sort(compareInitiative).map((entry) => entry.id)).toEqual(["b", "c", "d", "a", "e"]);
	});

	it("puts those who delayed to a count first at it (p358)", () => {
		const list = [{ id: "a", count: 10, bonus: 6 }, { id: "b", count: 10, bonus: 1, delayed: true }];
		expect(list.sort(compareInitiative).map((entry) => entry.id)).toEqual(["b", "a"]);
	});
});
