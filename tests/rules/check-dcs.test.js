import { describe, expect, it } from "vitest";
import {
	FORECAST,
	HOTWIRE,
	MAX_POWER_RATING,
	detectSearchDc,
	hotwireOutcome,
	installationOutcome,
	trainingTerms
} from "../../module/rules/check-dcs.js";
import { LINGERING_GROUPS, lingeringEffects } from "../../module/rules/check-tags.js";

describe("DCs from the target (p139, p159–160, p167–168, p447)", () => {
	it("sets Detect Search at 15, +5 for each square or character beyond the first", () => {
		expect([1, 2, 4].map(detectSearchDc)).toEqual([15, 20, 30]);
		expect(detectSearchDc(0)).toBe(15);
	});

	it("forecasts at DC 20, a critical failure costing Survival 2 error range for 24 hours", () => {
		expect(FORECAST).toEqual({ dc: 20, criticalError: 2, criticalHours: 24 });
	});

	it("makes a damaged ignition 10 harder and a base minute to hotwire", () => {
		expect(HOTWIRE).toEqual({ damagedDc: 10, damagedMinutes: 1 });
	});

	it("starts the vehicle on a success, damages the ignition on an error and bars the hotwirer on a critical failure", () => {
		expect(hotwireOutcome("threat")).toEqual({ started: true, damaged: false, barred: false, alarm: false });
		expect(hotwireOutcome("failure")).toEqual({ started: false, damaged: null, barred: false, alarm: false });
		expect(hotwireOutcome("error")).toEqual({ started: false, damaged: true, barred: false, alarm: true });
		expect(hotwireOutcome("criticalFailure")).toEqual({ started: false, damaged: null, barred: true, alarm: true });
	});

	it("installs on a success, raises the Power Rating on a critical success, and costs or breaks on a failure", () => {
		expect(installationOutcome("success")).toEqual({ installed: true, power: 0, extraCost: 0, fault: 0 });
		expect(installationOutcome("criticalSuccess").power).toBe(1);
		expect(installationOutcome("failure").installed).toBe(false);
		// An error costs half again the money invested, rounded up.
		expect(installationOutcome("error", { invested: 1001 }).extraCost).toBe(501);
		// A critical failure's fault is the GC's dice, up to +4.
		expect(installationOutcome("criticalFailure", { errorDice: 2 }).fault).toBe(2);
		expect(installationOutcome("criticalFailure", { errorDice: 9 }).fault).toBe(4);
		expect(MAX_POWER_RATING).toBe(10);
	});


	it("takes a wild animal 4 weeks and +2 error range, a domesticated one 2, halved on a critical success", () => {
		expect(trainingTerms({ wild: true })).toEqual({ error: 2, weeks: 4 });
		expect(trainingTerms({ wild: false })).toEqual({ error: 0, weeks: 2 });
		expect(trainingTerms({ wild: true, tier: "criticalSuccess" }).weeks).toBe(2);
		expect(trainingTerms({ wild: false, tier: "criticalSuccess" }).weeks).toBe(1);
	});

	it("bars Detect Search for the scene after a critical failure, and keeps Animal Training's threats and errors per animal for the mission", () => {
		expect(lingeringEffects(LINGERING_GROUPS.detectSearch, ["criticalFailure"]).barred).toBe(true);
		expect(LINGERING_GROUPS.animalTraining).toMatchObject({ scope: "target", period: "mission" });
		expect(lingeringEffects(LINGERING_GROUPS.animalTraining, ["error", "failure"]).error).toBe(2);
	});
});
