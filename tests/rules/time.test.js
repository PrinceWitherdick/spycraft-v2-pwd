import { describe, expect, it } from "vitest";
import { TIME_UNITS } from "../../module/rules/time.js";

describe("TIME_UNITS", () => {
	it("counts a round as 6 seconds (p314)", () => {
		expect(TIME_UNITS.round).toBe(6);
	});

	it("builds each longer unit from the one below", () => {
		expect(TIME_UNITS.minute).toBe(10 * TIME_UNITS.round);
		expect(TIME_UNITS.hour).toBe(60 * TIME_UNITS.minute);
		expect(TIME_UNITS.day).toBe(24 * TIME_UNITS.hour);
		expect(TIME_UNITS.week).toBe(7 * TIME_UNITS.day);
		expect(TIME_UNITS.month).toBe(30 * TIME_UNITS.day);
		expect(TIME_UNITS.year).toBe(365 * TIME_UNITS.day);
	});

	it("holds just those units, frozen", () => {
		expect(Object.keys(TIME_UNITS)).toEqual(["round", "minute", "hour", "day", "week", "month", "year"]);
		expect(Object.isFrozen(TIME_UNITS)).toBe(true);
	});
});
