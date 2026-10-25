import { describe, expect, it } from "vitest";
import {
	MANEUVER_CHECKS,
	jumpDistance,
	jumpMishap,
	maneuverMishap,
	maneuverSpins,
	skydiveDeviationDice,
	skydiveLanding,
	smashOutcome,
	smashable,
	swimSinks,
	tumbleOutcome
} from "../../module/rules/athletics.js";
import { applyDue, cardOutcome } from "../../module/rules/check-card.js";
import { LINGERING_GROUPS, lingeringEffects } from "../../module/rules/check-tags.js";

describe("Jump (p109–110)", () => {
	it("a threat adds the jump's least distance; a critical success leaps the most the height allows", () => {
		// A running jump at 27 against DC 10: 5 + 17 ft.
		expect(jumpDistance("running", { result: 27, dc: 10 }).feet).toBe(22);
		expect(jumpDistance("running", { result: 27, dc: 10, tier: "threat" }).feet).toBe(27);
		// A 6-ft. jumper's running jump goes no farther than 36 ft., but a critical success goes all of it.
		expect(jumpDistance("running", { result: 12, dc: 10, height: 6 }).feet).toBe(7);
		expect(jumpDistance("running", { result: 12, dc: 10, height: 6, tier: "criticalSuccess" }).feet).toBe(36);
		expect(jumpDistance("running", { result: 50, dc: 10, height: 6, tier: "criticalSuccess" }).feet).toBe(45);
	});

	it("a failure skids for 1 subdual, an error is flat-footed too, a critical failure falls or lands badly", () => {
		expect(jumpMishap("success")).toBe(null);
		expect(jumpMishap("failure")).toEqual({ subdual: 1, falls: false });
		expect(jumpMishap("error")).toEqual({ subdual: 1, falls: false });
		expect(jumpMishap("criticalFailure", { gap: true }).falls).toBe(true);
		expect(jumpMishap("criticalFailure")).toEqual({ subdual: "1d4+1", falls: false });
	});

	it("offers its Apply only when the check fails", () => {
		const card = (natural) => ({
			natural, bonus: 0, cap: 30, threat: 20, error: 1, dc: 10, take: 0, mode: "active", boostable: true, threatCost: 1,
			boosts: [], threatDice: 0, errorDice: 0, apply: { kind: "jump", onFailure: true }
		});
		expect(applyDue(card(15), cardOutcome(card(15)))).toBe(false);
		expect(applyDue(card(5), cardOutcome(card(5)))).toBe(true);
	});
});

describe("Skydiving (p110–111, Table 2.12)", () => {
	it("deviates by the dive's d20s, less those given up, at least 1", () => {
		expect(skydiveDeviationDice("standard")).toBe(8);
		expect(skydiveDeviationDice("tier4", 0)).toBe(2);
		expect(skydiveDeviationDice("tier1", 9)).toBe(1);
	});

	it("lands softly on a success, hard by the 5s short on a failure", () => {
		expect(skydiveLanding("success", { result: 20, dc: 15, feet: 3500 })).toEqual({ subdual: "1d6", lethal: null, stress: 3, sprawled: false, deviation: 1 });
		expect(skydiveLanding("threat", { result: 20, dc: 15, feet: 3500 }).deviation).toBe(0.5);
		expect(skydiveLanding("criticalSuccess", { result: 30, dc: 15, feet: 3500 })).toMatchObject({ stress: 0, lethal: null, deviation: 0 });
		// 11 short is three 5s (or fraction).
		expect(skydiveLanding("failure", { result: 9, dc: 20, feet: 800 })).toMatchObject({ lethal: "3d6", stress: 8, sprawled: false });
		expect(skydiveLanding("error", { result: 15, dc: 20, feet: 800 })).toMatchObject({ lethal: "1d6", sprawled: true, deviation: 2 });
		expect(skydiveLanding("criticalFailure", { result: 15, dc: 20, feet: 800 })).toMatchObject({ lethal: "2d6", sprawled: true, deviation: 3 });
	});
});

describe("Maneuver checks outside chases (p110, p117, p127–128, p169–170)", () => {
	it("covers the five Maneuver checks", () => {
		expect(Object.keys(MANEUVER_CHECKS).sort()).toEqual([
			"acrobatics.maneuverPersonalVehicle", "athletics.maneuverFoot", "drive.maneuverVehicle", "survival.maneuverAnimal", "tactics.maneuverCrewedVehicle"
		]);
	});

	it("sends a vehicle off course, sprawls a runner, and keeps a crewed vehicle on its heading", () => {
		expect(maneuverMishap("vehicle", "success", { dc: 20 })).toBe(null);
		expect(maneuverMishap("vehicle", "failure", { dc: 20 })).toEqual({ sprawled: false, deviates: true, straight: false, strain: null, harm: null });
		expect(maneuverMishap("foot", "failure", { dc: 20 }).sprawled).toBe(true);
		expect(maneuverMishap("crewed", "failure", { dc: 20 }).straight).toBe(true);
		expect(maneuverMishap("animal", "failure", { dc: 20 }).deviates).toBe(true);
	});

	it("strains for the DC − 10 on an error, the DC + 5 a die to +20 on a critical failure", () => {
		expect(maneuverMishap("vehicle", "error", { dc: 25 }).strain).toBe(15);
		expect(maneuverMishap("vehicle", "criticalFailure", { dc: 25, errorDice: 2 }).strain).toBe(35);
		expect(maneuverMishap("vehicle", "criticalFailure", { dc: 25, errorDice: 9 }).strain).toBe(45);
		expect(maneuverMishap("foot", "error", { dc: 25 }).harm).toEqual({ subdual: "1d6" });
		expect(maneuverMishap("foot", "criticalFailure", { dc: 25, errorDice: 1 }).harm).toEqual({ subdual: "1d6", lethal: "1d6" });
		expect(maneuverMishap("vehicle", "error", { dc: 25 }).harm).toBe(null);
	});

	it("spins in place on the three directions opposite the facing (p346)", () => {
		expect([1, 2, 3, 4, 5, 6, 7, 8].filter(maneuverSpins)).toEqual([4, 5, 6]);
	});
});

describe("Tumble, Swim and Smash (p111, p118–120)", () => {
	it("tumbles Speed − 10, − 5 on a threat, the full Speed on a critical success", () => {
		expect(tumbleOutcome("success", 30).feet).toBe(20);
		expect(tumbleOutcome("threat", 30).feet).toBe(25);
		expect(tumbleOutcome("criticalSuccess", 30).feet).toBe(30);
		expect(tumbleOutcome("failure", 30)).toEqual({ feet: null, sprawled: false, finalAttacks: false });
		expect(tumbleOutcome("error", 30).sprawled).toBe(true);
		expect(tumbleOutcome("criticalFailure", 30)).toEqual({ feet: null, sprawled: true, finalAttacks: true });
	});

	it("sinks a swimmer who fails by 5 or more, and carries Swim's threats and errors in the same water", () => {
		expect(swimSinks({ success: false, result: 10 }, 15)).toBe("sinks");
		expect(swimSinks({ success: false, result: 11 }, 15)).toBeNull();
		expect(swimSinks({ success: true, result: 20 }, 15)).toBeNull();
		// A flotation vest keeps its wearer up (p286).
		expect(swimSinks({ success: false, result: 10 }, 15, { afloat: true })).toBe("afloat");
		expect(swimSinks({ success: false, result: 11 }, 15, { afloat: true })).toBeNull();
		expect(LINGERING_GROUPS.swim.scope).toBe("water");
		expect(lingeringEffects(LINGERING_GROUPS.swim, ["error", "failure"]).dc).toBe(5);
	});

	it("smashes with the result as damage, doubled on a threat, and hurts the smasher on an error", () => {
		expect(smashOutcome("success", 14)).toEqual({ damage: 14, autoFail: false, harm: null, barred: false });
		expect(smashOutcome("threat", 14).damage).toBe(28);
		expect(smashOutcome("criticalSuccess", 14).autoFail).toBe(true);
		expect(smashOutcome("error", 14)).toEqual({ damage: null, autoFail: false, harm: { subdual: "1d4" }, barred: false });
		expect(smashOutcome("criticalFailure", 14)).toMatchObject({ harm: { subdual: "1d4", lethal: "1d4" }, barred: true });
		expect(smashable(12, 12)).toBe(true);
		expect(smashable(13, 12)).toBe(false);
	});
});
