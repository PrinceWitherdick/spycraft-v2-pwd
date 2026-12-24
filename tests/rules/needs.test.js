import { describe, expect, it } from "vitest";
import { DAILY_NEEDS, daysWithout, fluidQuarts, hungerDamage, mayShedFatigue, needMet, restfulSleep, savesDue, sleepFatigued } from "../../module/rules/needs.js";

const DAY = 86400;
const HOUR = 3600;

describe("sleep deprivation (p351)", () => {
	it("asks nothing for 24 hours, then fatigues and asks a save each day, harder each time", () => {
		const awake = needMet(0);
		expect(savesDue("sleep", awake, DAY - 1)).toEqual([]);
		expect(sleepFatigued(awake, DAY - 1)).toBe(false);
		expect(savesDue("sleep", awake, DAY)).toEqual([{ dc: 15, days: 1, at: DAY }]);
		expect(sleepFatigued(awake, DAY)).toBe(true);
		expect(savesDue("sleep", { since: 0, saves: 1 }, 2 * DAY + HOUR)).toEqual([{ dc: 16, days: 2, at: 2 * DAY }]);
	});

	it("catches up on every save the clock skipped past", () => {
		expect(savesDue("sleep", needMet(0), 3 * DAY).map((save) => save.dc)).toEqual([15, 16, 17]);
	});

	it("starts over after 4 hours' sleep", () => {
		expect(restfulSleep(4 * HOUR)).toBe(true);
		expect(restfulSleep(3 * HOUR)).toBe(false);
	});
});

describe("starvation and thirst (p351)", () => {
	it("starves from the start of the 4th day without food", () => {
		expect(savesDue("food", needMet(0), 3 * DAY - 1)).toEqual([]);
		expect(savesDue("food", needMet(0), 3 * DAY)).toEqual([{ dc: 10, days: 3, at: 3 * DAY }]);
		expect(savesDue("food", { since: 0, saves: 1 }, 4 * DAY)).toEqual([{ dc: 11, days: 4, at: 4 * DAY }]);
	});

	it("thirsts from the start of each day without fluids", () => {
		expect(savesDue("water", needMet(0), DAY)).toEqual([{ dc: 10, days: 1, at: DAY }]);
	});

	it("deals 1d6 lethal and 1d4 more for each day gone without", () => {
		expect(hungerDamage(3)).toBe("1d6 + 3d4");
		expect(hungerDamage(0)).toBe("1d6");
	});

	it("isn't tracked until the clock starts", () => {
		expect(savesDue("food", { since: null, saves: 0 }, 99 * DAY)).toEqual([]);
		expect(daysWithout({ since: null, saves: 0 }, 99 * DAY)).toBe(0);
	});

	it("keeps the fatigue until the character eats or drinks", () => {
		expect(mayShedFatigue({ food: { fatigued: true } })).toBe(false);
		expect(mayShedFatigue({ food: { fatigued: false }, water: {} })).toBe(true);
	});
});

describe("a day's food and fluids (p351)", () => {
	it("is 1,500 or 2,000 calories, or an MRE", () => {
		expect(DAILY_NEEDS.calories).toEqual({ female: 1500, male: 2000 });
		expect(DAILY_NEEDS.mres).toBe(1);
	});

	it("is a quart of fluids, or 2 in any heat over 90°F", () => {
		expect(fluidQuarts()).toBe(1);
		expect(fluidQuarts(null)).toBe(1);
		expect(fluidQuarts(90)).toBe(1);
		expect(fluidQuarts(91)).toBe(2);
		expect(fluidQuarts(120)).toBe(2);
	});
});
