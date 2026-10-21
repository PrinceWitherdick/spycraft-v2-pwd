import { describe, expect, it } from "vitest";
import { FORAGING, forageRate, forageRecord, foragingOutcome, starving } from "../../module/rules/foraging.js";

describe("Foraging (p168)", () => {
	it("feeds the party a day, two on a threat and a week on a critical success", () => {
		expect(foragingOutcome("success")).toEqual({ fedDays: 1, travel: 1 });
		expect(foragingOutcome("threat").fedDays).toBe(2);
		expect(foragingOutcome("criticalSuccess").fedDays).toBe(7);
	});

	it("leaves them hungry on a failure, and slows the travel after an error or critical failure", () => {
		expect(foragingOutcome("failure")).toEqual({ fedDays: 0, travel: 1 });
		expect(foragingOutcome("error").travel).toBe(0.5);
		expect(foragingOutcome("criticalFailure").travel).toBe(0.25);
	});

	it("counts hungry days running, and starts starving at the third", () => {
		const one = forageRecord(null, { day: 10, tier: "failure" });
		const two = forageRecord(one, { day: 11, tier: "error" });
		const three = forageRecord(two, { day: 12, tier: "failure" });
		expect([one.streak, two.streak, three.streak]).toEqual([1, 2, 3]);
		expect(starving(two)).toBe(false);
		expect(starving(three)).toBe(true);
		// A day skipped, or a day fed, starts the count again.
		expect(forageRecord(two, { day: 13, tier: "failure" }).streak).toBe(1);
		expect(forageRecord(two, { day: 12, tier: "success" }).streak).toBe(0);
	});

	it("halves the healing rate on a hungry day nothing else fed", () => {
		const hungry = forageRecord(null, { day: 5, tier: "failure" });
		expect(forageRate(hungry, 5)).toBe(FORAGING.hungryRate);
		expect(forageRate(hungry, 6)).toBe(1);
		const fed = forageRecord(null, { day: 5, tier: "criticalSuccess" });
		expect(fed.fedThrough).toBe(11);
		// A week's food still holds on a later failure.
		expect(forageRate(forageRecord(fed, { day: 8, tier: "failure" }), 8)).toBe(1);
		expect(forageRate(null, 5)).toBe(1);
	});

	it("doesn't count hungry days while an earlier success still feeds them", () => {
		let record = forageRecord(null, { day: 1, tier: "criticalSuccess" });
		for (const day of [2, 3, 4]) record = forageRecord(record, { day, tier: "failure" });
		expect(record.streak).toBe(0);
		expect(starving(record)).toBe(false);
		expect(record.fedThrough).toBe(7);
		// The count starts once the food runs out.
		const after = forageRecord(forageRecord(record, { day: 8, tier: "failure" }), { day: 9, tier: "failure" });
		expect(after.streak).toBe(2);
	});
});
