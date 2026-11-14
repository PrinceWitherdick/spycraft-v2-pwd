/**
 * M70: climbing, footing and the outdoors, the pure parts.
 */
import { describe, expect, it } from "vitest";
import { CLIMB_SPEED, climbFeet, jumpDistance, overlandRates, overlandTravel, tumbleOutcome } from "../../module/rules/athletics.js";
import { breathSaveDc } from "../../module/rules/areas.js";
import { conditionModifiers, withClimbingFeats } from "../../module/rules/conditions.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { fallCatch, fallFor } from "../../module/rules/falling.js";
import { blendedSpeed, movementAction, standardReachFor, terrainSpeedBonus } from "../../module/rules/movement.js";

describe("climbing distance (p115–116, p198)", () => {
	it("moves ¼ the Speed, rounded down, or ½ on a critical success; nothing on a failure", () => {
		expect(CLIMB_SPEED).toEqual({ success: 0.25, critical: 0.5, rappel: 1 });
		expect(climbFeet("success", 30)).toEqual({ up: 7, down: 7, across: 7 });
		expect(climbFeet("threat", 30)).toEqual({ up: 7, down: 7, across: 7 });
		expect(climbFeet("criticalSuccess", 30)).toEqual({ up: 15, down: 15, across: 15 });
		expect(climbFeet("failure", 30)).toBeNull();
		expect(climbFeet(null, 30)).toBeNull();
	});

	it("Spider Mastery climbs up at ½ and down at the full Speed; Supremacy at the full Speed and twice it", () => {
		expect(climbFeet("success", 30, { up: 0.5, down: 1 })).toEqual({ up: 15, down: 30, across: 7 });
		expect(climbFeet("success", 30, { up: 1, down: 2 })).toEqual({ up: 30, down: 60, across: 7 });
		// A critical success's ½ beats nothing, and never lowers a feat's.
		expect(climbFeet("criticalSuccess", 30, { up: 0.5, down: 1 })).toEqual({ up: 15, down: 30, across: 15 });
	});
});

describe("jumps and tumbles (p109–111, p194, p196)", () => {
	it("Dash's running jumps go 25% farther, rounded up; standing jumps don't", () => {
		expect(jumpDistance("running", { result: 20 })).toEqual({ feet: 15, max: null });
		expect(jumpDistance("running", { result: 20, running: 25 })).toEqual({ feet: 19, max: null });
		expect(jumpDistance("runningHigh", { result: 22, running: 25 }).feet).toBe(Math.ceil(jumpDistance("runningHigh", { result: 22 }).feet * 1.25));
		expect(jumpDistance("standing", { result: 20, running: 25 })).toEqual(jumpDistance("standing", { result: 20 }));
		expect(jumpDistance("running", { result: 5, running: 25 })).toBeNull();
	});

	it("still stops at the height limit, after the 25%", () => {
		expect(jumpDistance("running", { result: 40, running: 25, height: 6 })).toEqual({ feet: 36, max: 36 });
	});

	it("Equilibrium Mastery tumbles at the full Speed on any success", () => {
		expect(tumbleOutcome("success", 30, { full: true }).feet).toBe(30);
		expect(tumbleOutcome("threat", 30, { full: true }).feet).toBe(30);
		expect(tumbleOutcome("success", 30).feet).toBe(20);
		expect(tumbleOutcome("failure", 30, { full: true })).toEqual(tumbleOutcome("failure", 30));
	});
});

describe("falls (p108, p116, p196, p198)", () => {
	it("a surface of DC 30 or more can't be caught, unless Spider Mastery's 40 reaches it", () => {
		expect(fallCatch(25, 18)).toEqual({ dc: 35, fell: true });
		expect(fallCatch(30, 20)).toEqual({ dc: null, fell: true });
		expect(fallCatch(30, 20, { upTo: 40 })).toEqual({ dc: 40, fell: true });
		expect(fallCatch(40, 30, { upTo: 40 })).toEqual({ dc: 50, fell: true });
		expect(fallCatch(45, 30, { upTo: 40 })).toEqual({ dc: null, fell: true });
		expect(fallCatch(30, 27, { upTo: 40 })).toEqual({ dc: null, fell: false });
	});

	it("Equilibrium Basics counts a fall 20 ft. shorter, never below 0", () => {
		expect(fallFor(30, 20)).toBe(10);
		expect(fallFor(15, 20)).toBe(0);
		expect(fallFor(30)).toBe(30);
	});
});

describe("held breath (p351, p208)", () => {
	it("Aquatic Training adds rounds before the saves start", () => {
		expect(breathSaveDc({ rounds: 20, con: 10, previous: 0 })).toBeNull();
		expect(breathSaveDc({ rounds: 21, con: 10, previous: 0 })).toBe(10);
		expect(breathSaveDc({ rounds: 27, con: 10, previous: 0, extra: 7 })).toBeNull();
		expect(breathSaveDc({ rounds: 28, con: 10, previous: 2, extra: 7 })).toBe(12);
	});
});

describe("moving (p46, p174, p196)", () => {
	it("Combat Mobility's Standard Move reaches twice the Speed under Total Defense only", () => {
		expect(standardReachFor({ totalDefenseMove: 2 }, ["totalDefense"])).toBe(2);
		expect(standardReachFor({ totalDefenseMove: 2 }, [])).toBe(1);
		expect(standardReachFor({}, ["totalDefense"])).toBe(1);
		expect(movementAction({ feet: 60, speed: 30, standardReach: 2 }).action).toBe("standardMove");
		expect(movementAction({ feet: 60, speed: 30 }).action).toBe("twoMoves");
		expect(movementAction({ feet: 65, speed: 30, standardReach: 2 }).action).toBe("run");
	});

	it("Silent Rush adds its Speed only in a terrain a Terrain feat covers", () => {
		const effects = { terrainSpeed: 10, terrainCovers: ["forest", "jungle"] };
		expect(terrainSpeedBonus(effects, "forest")).toBe(10);
		expect(terrainSpeedBonus(effects, "urban")).toBe(0);
		expect(terrainSpeedBonus(effects, "")).toBe(0);
		expect(terrainSpeedBonus({ terrainCovers: ["forest"] }, "forest")).toBe(0);
	});

	it("Silent Rush's Speed holds only for the squares moved through covered terrain (p46)", () => {
		expect(blendedSpeed(30, [10, 10, 10, 10])).toBe(40);
		expect(blendedSpeed(30, [0, 0, 0])).toBe(30);
		// Half the squares at 40 ft. and half at 30 ft.: 2 / (1/40 + 1/30).
		expect(blendedSpeed(30, [10, 0])).toBeCloseTo(34.286, 3);
		// 30 ft. through covered terrain and 10 ft. out of it: 6 squares at 40 ft. and 2 at 30 ft.
		expect(blendedSpeed(30, [10, 10, 10, 10, 10, 10, 0, 0])).toBeCloseTo(8 / (6 / 40 + 2 / 30), 3);
		expect(blendedSpeed(30, [])).toBe(30);
		expect(blendedSpeed(0, [0])).toBe(0);
	});
});

describe("overland travel (Table 2.22, p75, p117, p208–209)", () => {
	it("a Terrain feat counts the Speed 10 ft. higher in its own terrain", () => {
		expect(overlandTravel(30, { terrains: ["arctic"] })).toEqual([{ terrain: "arctic", column: "arctic", speed: 40, mph: 2.4, perDay: 16 }]);
		expect(overlandTravel(30, { terrains: ["desert", "plains"] }).map((entry) => entry.perDay)).toEqual([24, 24]);
		// Urban and aquatic terrain have no column.
		expect(overlandTravel(30, { terrains: ["urban", "aquatic"] })).toEqual([]);
	});

	it("Overland Shortcut reads every terrain a grade less rugged; plains and desert go at the base rate", () => {
		const eased = Object.fromEntries(overlandTravel(30, { ease: true }).map((entry) => [entry.terrain, entry]));
		expect(eased.plains).toMatchObject({ column: "base", ...overlandRates(30).base });
		expect(eased.forest).toMatchObject({ column: "plains", ...overlandRates(30).plains });
		expect(eased.swamp).toMatchObject({ column: "arctic", ...overlandRates(30).arctic });
		const both = Object.fromEntries(overlandTravel(30, { ease: true, terrains: ["mountain"] }).map((entry) => [entry.terrain, entry]));
		expect(both.mountain).toMatchObject({ column: "arctic", speed: 40, ...overlandRates(40).arctic });
	});
});

describe("Spider Basics and the climbing status (p115, p198)", () => {
	it("takes climbing's +2 off what attackers gain, and leaves the rest", () => {
		const climbing = conditionModifiers(["climbing", "blinded"]);
		const spared = withClimbingFeats(climbing, { climbUnhindered: true });
		expect(spared.attackers.all).toBe(climbing.attackers.all - 2);
		expect(withClimbingFeats(climbing, {})).toBe(climbing);
		const ground = conditionModifiers(["blinded"]);
		expect(withClimbingFeats(ground, { climbUnhindered: true })).toBe(ground);
	});
});

describe("the notTerrain condition (p209)", () => {
	it("holds in any other terrain, fails in the named one, and is asked when the map doesn't say", () => {
		expect(matchWhen({ notTerrain: "urban" }, { terrain: "jungle" })).toBe(true);
		expect(matchWhen({ notTerrain: "urban" }, { terrain: "urban" })).toBe(false);
		expect(matchWhen({ notTerrain: "urban" }, {})).toBeUndefined();
	});
});
