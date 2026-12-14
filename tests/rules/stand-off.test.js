import { describe, expect, it } from "vitest";
import {
	STAND_OFF,
	beAttacked,
	canStandOff,
	cracks,
	sideRoller,
	standOffDc,
	standOffOver,
	standOffStress
} from "../../module/rules/stand-off.js";
import { FLUID_EVENTS } from "../../module/rules/initiative.js";

describe("entering a stand off (p361)", () => {
	it("costs 1 action die and 5 Initiative for a Reflex save against 10 + BAB", () => {
		expect(STAND_OFF.dice).toBe(1);
		expect(FLUID_EVENTS.standOff.value).toBe(-5);
		expect(standOffDc(6)).toBe(16);
	});

	it("is open to special characters attacked from melee or CQB Range", () => {
		expect(canStandOff({ special: true, dice: 1, distance: 30 })).toBe(true);
		expect(canStandOff({ special: true, dice: 1, distance: 35 })).toBe(false);
		expect(canStandOff({ special: true, dice: 1, distance: 50, cqb: 60 })).toBe(true);
		expect(canStandOff({ special: false, dice: 3, distance: 5 })).toBe(false);
		expect(canStandOff({ special: true, dice: 0, distance: 5 })).toBe(false);
	});

	it("is a free action, so not open to a character who can take no actions (p340, p363; F-034)", () => {
		expect(canStandOff({ special: true, dice: 1, distance: 5, unable: true })).toBe(false);
	});
});

describe("each round (p362)", () => {
	it("makes a Resolve (Wis) contest with the Vision tag, groups using their best bonus", () => {
		expect(STAND_OFF.skill).toBe("resolve");
		expect(STAND_OFF.tags).toEqual(["VIS"]);
		expect(sideRoller([{ id: "a", bonus: 3 }, { id: "b", bonus: 7 }])?.id).toBe("b");
	});

	it("deals the losers 1d6 + the winner's Wis modifier in stress, at least 1", () => {
		expect(standOffStress(4, 2)).toBe(6);
		expect(standOffStress(1, -2)).toBe(1);
	});

	it("cracks a participant whose stress passes a threshold", () => {
		expect(cracks(8, 12, 12)).toBe(false);
		expect(cracks(8, 13, 12)).toBe(true);
	});

	it("drops a cracked special character who's attacked to −1 wounds, and kills a standard one", () => {
		expect(beAttacked("special")).toEqual({ wounds: -1, status: "dying" });
		expect(beAttacked("standard").status).toBe("dead");
	});

	it("ends when only one side is left", () => {
		expect(standOffOver([{ members: [{}] }, { members: [{ out: true }] }])).toBe(true);
		expect(standOffOver([{ members: [{}] }, { members: [{ out: true }, {}] }])).toBe(false);
	});
});
