/**
 * M114: bodies on the map. Balance's failures and the GC's freeze-up (p108, p116, p120), the tangled swimmer (p120),
 * rappelling (p115), jump kinds (p109), Table 5.3's surfaces (p327), Tumble's movement (p111), Bull Rush past what's in
 * the way (p356), square occupancy by Size (p328, p351), Small characters' weapons (p351), encumbered throws (p220)
 * and lifting and rubble (p219).
 */
import { describe, expect, it } from "vitest";
import {
	BALANCE_FALL_FEET, FREEZE_UP, JUMPS, RAPPEL_DC, balanceFailure, climbFeet, freezeUpOn, steadiedCount, swimSinks
} from "../../module/rules/athletics.js";
import { deviationStep } from "../../module/rules/areas.js";
import { passesBySize, sharesLeftover, squareRoom } from "../../module/rules/combat.js";
import { conditionModifiers, losesDexForRanks } from "../../module/rules/conditions.js";
import { DC_TABLES, readTable } from "../../module/rules/dc-tables.js";
import { ENCUMBRANCE, LIFTING, liftLimits, rubbleMinutes, thrownIncrement } from "../../module/rules/gear.js";
import { bullRushSwap, obstructionSquare } from "../../module/rules/maneuvers.js";
import { surfaceCost, surfaceRoll, tumbleLeft } from "../../module/rules/movement.js";
import { canDraw, handsFilled, handsFree, tooSmallFor } from "../../module/rules/readiness.js";

describe("Balance failures (p108)", () => {
	it("costs the rest of the round, and a critical failure sprawls and calls for a second check", () => {
		expect(balanceFailure("success")).toBe(null);
		expect(balanceFailure("threat")).toBe(null);
		expect(balanceFailure("failure")).toEqual({ restOfRound: true, sprawled: false, secondCheck: false });
		expect(balanceFailure("error")).toEqual({ restOfRound: true, sprawled: false, secondCheck: false });
		expect(balanceFailure("criticalFailure")).toEqual({ restOfRound: true, sprawled: true, secondCheck: true });
		expect(BALANCE_FALL_FEET).toBe(10);
	});
});

describe("freezing up (p108, p116, p120)", () => {
	it("is offered on a critical failure of Balance, Climb or Swim, for 2 action dice", () => {
		expect(FREEZE_UP.dice).toBe(2);
		const critical = { criticalFailure: true };
		expect(freezeUpOn("acrobatics", "balance", critical)).toBe("ledge");
		expect(freezeUpOn("athletics", "climb", critical)).toBe("ledge");
		expect(freezeUpOn("athletics", "swim", critical)).toBe("shore");
		expect(freezeUpOn("athletics", "swim", { criticalFailure: false })).toBe(null);
		expect(freezeUpOn("acrobatics", "tumble", critical)).toBe(null);
	});

	it("drops both Initiative Counts to the lower once steadied", () => {
		expect(steadiedCount(14, 9)).toBe(9);
		expect(steadiedCount(6, 11)).toBe(6);
		expect(steadiedCount(null, 11)).toBe(null);
	});
});

describe("the tangled swimmer (p120)", () => {
	it("drowns on a critical failure, flotation vest or not", () => {
		expect(swimSinks({ success: false, result: 2, criticalFailure: true }, 10)).toBe("drowning");
		expect(swimSinks({ success: false, result: 2, criticalFailure: true }, 10, { afloat: true })).toBe("drowning");
		expect(swimSinks({ success: false, result: 4 }, 10)).toBe("sinks");
		expect(swimSinks({ success: false, result: 8 }, 10)).toBe(null);
	});
});

describe("rappelling (p115)", () => {
	it("is Table 2.19's DC 10 row with a kit, and goes only down at up to the full Speed", () => {
		const reading = readTable(DC_TABLES.climb, [{ group: "surface", row: "rappel" }]);
		expect([reading.dc, reading.kit]).toEqual([RAPPEL_DC, true]);
		expect(climbFeet("success", 30, { rappel: true })).toEqual({ up: 0, down: 30, across: 0 });
		expect(climbFeet("criticalSuccess", 30, { rappel: true })).toEqual({ up: 0, down: 30, across: 0 });
		// Spider Supremacy's twice the Speed down still counts (p198).
		expect(climbFeet("success", 30, { rappel: true, down: 2 })).toEqual({ up: 0, down: 60, across: 0 });
		expect(climbFeet("failure", 30, { rappel: true })).toBe(null);
	});
});

describe("jump kinds (p109)", () => {
	it("adds a backward jump's error range, and −4 between moving surfaces", () => {
		const backward = readTable(DC_TABLES.jump, [{ group: "kind", row: "backward" }, { group: "conditions", row: "movingSurfaces" }]);
		expect([backward.error, backward.modifier, backward.dc]).toEqual([JUMPS.backward.error, -4, null]);
		const running = readTable(DC_TABLES.jump, [{ group: "kind", row: "running" }]);
		expect([running.error, running.modifier]).toEqual([0, 0]);
		expect(DC_TABLES.jump.groups[0].rows.map((row) => row.key)).toEqual(Object.keys(JUMPS));
	});
});

describe("Table 5.3's surfaces (p327)", () => {
	it("rolls razor wire's Reflex save and the windows' Tumble checks at DC 15", () => {
		expect(surfaceRoll("wire")).toEqual({ kind: "save", save: "reflex", dc: 15, harm: { lethal: "1d6" } });
		expect(surfaceRoll("windowSmall")).toEqual({ kind: "tumble", dc: 15, refund: 5, harm: null });
		expect(surfaceRoll("windowSmallClosed")).toEqual({ kind: "tumble", dc: 15, refund: 5, harm: { lethal: "1d2" } });
		expect(surfaceRoll("windowLargeClosed")).toEqual({ kind: "tumble", dc: 15, refund: 0, harm: { lethal: "1d2" } });
		expect(surfaceRoll("windowLarge")).toBe(null);
		// Ice calls for a Balance check the mover opens from the note (M142).
		expect(surfaceRoll("ice")).toEqual({ kind: "check", skill: "acrobatics", check: "balance" });
	});

	it("charges a closed window as the open one", () => {
		expect(surfaceCost(["windowSmallClosed"])).toEqual({ extra: 5, slowed: true, effects: ["windowSmallClosed"], surfaces: ["windowSmallClosed"] });
		expect(surfaceCost(["windowLargeClosed"])).toEqual({ extra: 0, slowed: false, effects: ["windowLargeClosed"], surfaces: ["windowLargeClosed"] });
	});
});

describe("Tumble's movement (p111)", () => {
	it("keeps its feet for the round it was made in", () => {
		const flag = { feet: 20, round: 3, combat: "c1" };
		expect(tumbleLeft(flag, { combat: "c1", round: 3 })).toBe(20);
		expect(tumbleLeft(flag, { combat: "c1", round: 4 })).toBe(0);
		expect(tumbleLeft(flag, { combat: "c2", round: 3 })).toBe(0);
		expect(tumbleLeft(null, { combat: "c1", round: 3 })).toBe(0);
	});

	it("takes the Dex bonus to Defense after a failure", () => {
		const mods = conditionModifiers(["tumbleFailed"]);
		expect(mods.loseDex).toBe(true);
		expect(losesDexForRanks(mods, () => 20)).toBe(true);
		expect(losesDexForRanks(conditionModifiers([]), () => 0)).toBe(false);
	});

	it("leaves a frozen character unable to move or attack", () => {
		const mods = conditionModifiers(["frozen"]);
		expect(mods.immobile).toBe(true);
		expect(mods.attackLimits).toEqual([{ only: [], reason: "frozen" }]);
	});
});

describe("Bull Rush past what's in the way (p356)", () => {
	it("makes a mounted or driving Bull Rush with the Maneuver check's skill, without the Armor Check Penalty", () => {
		const rows = { "drive.maneuverVehicle": { attributes: ["dex"] }, "survival.maneuverAnimal": { attributes: ["cha"] } };
		const find = (skill, check) => rows[`${skill}.${check}`] ?? null;
		expect(bullRushSwap({ skill: "drive", check: "maneuverVehicle" }, find)).toEqual({ skill: "drive", attribute: "dex", tags: [] });
		expect(bullRushSwap({ skill: "survival", check: "maneuverAnimal" }, find)).toEqual({ skill: "survival", attribute: "cha", tags: [] });
		expect(bullRushSwap(null, find)).toBe(null);
	});

	it("sprawls an obstructing character in a random free square beside them, rolling again onto a taken one", () => {
		const stepFor = (roll) => deviationStep(roll, 0);
		// Pushed east: 1 carries on east, which is the push's path and taken, so the 3 (south) counts.
		const blocked = new Set(["6,5"]);
		expect(obstructionSquare({ x: 5, y: 5 }, [1, 3], { stepFor, blocked })).toEqual({ x: 5, y: 6 });
		expect(obstructionSquare({ x: 5, y: 5 }, [1], { stepFor, blocked })).toBe(null);
	});
});

describe("square occupancy by Size (p328, Table 5.13 p351)", () => {
	it("fits one Medium, 2 Small, 4 Tiny, 8 Diminutive, 16 Fine, or any number of Nuisance", () => {
		expect(squareRoom(["M"])).toBe(true);
		expect(squareRoom(["M", "M"])).toBe(false);
		expect(squareRoom(["S", "S"])).toBe(true);
		expect(squareRoom(["S", "S", "S"])).toBe(false);
		expect(squareRoom(Array(4).fill("T"))).toBe(true);
		expect(squareRoom(Array(5).fill("T"))).toBe(false);
		expect(squareRoom(Array(8).fill("D"))).toBe(true);
		expect(squareRoom(Array(16).fill("F"))).toBe(true);
		expect(squareRoom(Array(17).fill("F"))).toBe(false);
		expect(squareRoom(["M", ...Array(40).fill("N")])).toBe(true);
		expect(squareRoom(["L", "S"])).toBe(false);
	});

	it("lets a Tiny or smaller mover, or one 3 Sizes apart, pass through", () => {
		expect(passesBySize("T", "M")).toBe(true);
		expect(passesBySize("S", "M")).toBe(false);
		expect(passesBySize("M", "D")).toBe(true);
		expect(passesBySize("M", "H")).toBe(false);
		expect(passesBySize("M", "G")).toBe(true);
	});

	it("passes a killed small character's leftover damage on, Small and smaller", () => {
		expect(["N", "F", "D", "T", "S"].every(sharesLeftover)).toBe(true);
		expect(sharesLeftover("M")).toBe(false);
	});
});

describe("Small characters' weapons (Table 5.13 †, p351)", () => {
	it("can't draw a 2-handed weapon, and use a 1-handed one in both hands", () => {
		const rifle = { hands: 2 };
		const pistol = { hands: 1 };
		expect(tooSmallFor(rifle, "S")).toBe(true);
		expect(tooSmallFor(rifle, "M")).toBe(false);
		expect(canDraw(rifle, [], "S")).toBe(false);
		expect(canDraw(pistol, [], "S")).toBe(true);
		expect(handsFilled(pistol, "S")).toBe(2);
		expect(handsFree([pistol], "S")).toBe(0);
		expect(canDraw(pistol, [pistol], "S")).toBe(false);
		expect(handsFilled(pistol, "M")).toBe(1);
		expect(canDraw(rifle, [], "M")).toBe(true);
	});
});

describe("encumbered throws (Table 4.4, p220)", () => {
	it("takes 5, 10 and 20 ft. off a thrown weapon's increment, never under 5 ft., and none for the overloaded", () => {
		expect(Object.fromEntries(Object.entries(ENCUMBRANCE).map(([load, row]) => [load, row.throwRange])))
			.toEqual({ light: 0, medium: -5, heavy: -10, extreme: -20, overloaded: null });
		expect(thrownIncrement(20, "light")).toBe(20);
		expect(thrownIncrement(20, "medium")).toBe(15);
		expect(thrownIncrement(20, "heavy")).toBe(10);
		expect(thrownIncrement(20, "extreme")).toBe(5);
		expect(thrownIncrement(10, "extreme")).toBe(5);
		expect(thrownIncrement(20, "overloaded")).toBe(null);
		expect(thrownIncrement(null, "heavy")).toBe(null);
	});
});

describe("lifting, dragging and rubble (p219)", () => {
	it("doubles a push in good conditions, halves it in poor ones, and clears 5 × the heavy load a minute", () => {
		expect(liftLimits(150)).toEqual({ overHead: 150, offGround: 300, pushDrag: 750, pushDragGood: 1500, pushDragPoor: 375, rubble: 750, rubbleShovel: 1500 });
		expect(LIFTING.squareRubble).toBe(2000);
		// A square's ton of debris: 2,000 lbs. at 750 a minute is 3 minutes by hand, 2 with a shovel.
		expect(rubbleMinutes(150)).toBe(3);
		expect(rubbleMinutes(150, { shovel: true })).toBe(2);
		expect(rubbleMinutes(0)).toBe(null);
	});
});
