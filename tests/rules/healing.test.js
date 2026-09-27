import { describe, expect, it } from "vitest";
import { HEALING_SECONDS, passTime, restHealing, stressConditionRow, stressStatuses, wearOff, wearOffRow } from "../../module/rules/healing.js";

const MINUTE = HEALING_SECONDS.minute;
const HOUR = HEALING_SECONDS.hour;
const DAY = HEALING_SECONDS.day;

describe("stress and subdual wearing off (Tables 5.8–5.9, p341–342)", () => {
	it("reads the stress condition's row", () => {
		expect(stressConditionRow([])).toBe(-1);
		expect(stressConditionRow(["shaken1", "shaken2"])).toBe(1);
		expect(stressConditionRow(["drained"])).toBe(4);
	});

	it("wears off at the condition's row, or else the highest threshold exceeded", () => {
		expect(wearOffRow(0)).toBe(0);
		expect(wearOffRow(3)).toBe(2);
		expect(wearOffRow(1, 3)).toBe(3);
	});

	it("heals subdual 1 point a minute past the first threshold, as the book's example does", () => {
		// Con 10, 18 subdual: past 1 × Con, so a point a minute.
		expect(wearOff({ total: 18, score: 10, seconds: 5 * MINUTE, track: "subdual" })).toEqual({ total: 13, healed: 5, held: -1 });
	});

	it("follows the rate down as stress passes back below each threshold", () => {
		// Wis 12, 28 stress and shaken II: a point every 10 minutes down to 24, then shaken I and a point a minute.
		const result = wearOff({ total: 28, score: 12, seconds: HOUR, track: "stress", held: 1 });
		expect(result.total).toBe(4);
		expect(result.held).toBe(-1);
		expect(wearOff({ total: 28, score: 12, seconds: 40 * MINUTE, track: "stress", held: 1 })).toEqual({ total: 24, healed: 4, held: 0 });
	});

	it("doesn't count part of an interval, and a doubled rate halves each one", () => {
		expect(wearOff({ total: 5, score: 12, seconds: 59, track: "stress" }).total).toBe(5);
		expect(wearOff({ total: 5, score: 12, seconds: MINUTE, track: "stress", rate: 2 }).total).toBe(3);
	});

	it("names the statuses left", () => {
		expect(stressStatuses(-1)).toEqual([]);
		expect(stressStatuses(0)).toEqual(["shaken1"]);
		expect(stressStatuses(4)).toEqual(["drained"]);
	});
});

describe("natural healing (p335)", () => {
	it("regains 1 vitality per Career Level an hour and 1 wound a day", () => {
		expect(restHealing({ seconds: 3 * HOUR, careerLevel: 2 })).toEqual({ vitality: 6, wounds: 0 });
		expect(restHealing({ seconds: DAY, careerLevel: 2 })).toEqual({ vitality: 48, wounds: 1 });
	});

	it("doubles the first day after Treatment, and everything with fast healing", () => {
		expect(restHealing({ seconds: 2 * HOUR, careerLevel: 1, treated: true })).toEqual({ vitality: 4, wounds: 0 });
		expect(restHealing({ seconds: 2 * DAY, careerLevel: 1, treated: true })).toEqual({ vitality: 72, wounds: 3 });
		expect(restHealing({ seconds: HOUR, careerLevel: 3, rate: 2 })).toEqual({ vitality: 6, wounds: 0 });
	});
});

describe("passing time (p335, p341–342)", () => {
	const base = {
		careerLevel: 4, wis: 10, con: 10,
		health: { vitality: { value: 10, max: 40 }, wounds: { value: 8, max: 12 } },
		stress: 12, subdual: 5
	};

	it("heals vitality and wounds only while resting, up to their maximums", () => {
		const busy = passTime({ ...base, seconds: 2 * HOUR, resting: false });
		expect(busy.vitality).toBe(10);
		expect(busy.healed.vitality).toBe(0);
		const rested = passTime({ ...base, seconds: 2 * DAY, resting: true });
		expect(rested.vitality).toBe(40);
		expect(rested.wounds).toBe(10);
		expect(rested.healed).toMatchObject({ vitality: 30, wounds: 2 });
	});

	it("lets stress and subdual wear off either way, stress twice as fast with an Interest for an hour or more", () => {
		const plain = passTime({ ...base, seconds: 5 * MINUTE, resting: false });
		expect(plain.stress).toBe(7);
		expect(plain.subdual).toBe(0);
		const short = passTime({ ...base, seconds: 5 * MINUTE, resting: false, interest: true });
		expect(short.stress).toBe(7);
		const long = passTime({ ...base, stress: 200, wis: 100, seconds: HOUR, resting: false, interest: true });
		expect(long.healed.stress).toBe(120);
	});

	it("takes wounds below 0 back up", () => {
		const result = passTime({ ...base, health: { vitality: { value: 0, max: 40 }, wounds: { value: -2, max: 12 } }, seconds: DAY, resting: true });
		expect(result.wounds).toBe(-1);
	});
});
