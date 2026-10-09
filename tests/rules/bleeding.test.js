import { describe, expect, it } from "vitest";
import { BLEED, MOVEMENT_STATUSES, afterMovementAction, bleedDamage, exerted, ranThisMove, squaresMoved } from "../../module/rules/bleeding.js";

describe("bleeding (p342)", () => {
	it("costs 1 subdual after a still round", () => {
		expect(bleedDamage({})).toEqual({ formula: "1", type: "subdual" });
		expect(bleedDamage({ attacked: false, moved: 0 })).toBe(BLEED.still);
	});

	it("costs 1d4 lethal after an attack", () => {
		expect(bleedDamage({ attacked: true })).toEqual({ formula: "1d4", type: "lethal" });
	});

	it("counts movement past the bonus 5-ft. step (p328) as a move action", () => {
		expect(exerted({ moved: 1 })).toBe(false);
		expect(exerted({ moved: 2 })).toBe(true);
		expect(bleedDamage({ moved: 6 })).toBe(BLEED.exerted);
	});

	it("counts Crouch, Drop Prone and Stand Up as movement actions (p358, p362)", () => {
		expect(MOVEMENT_STATUSES.gained).toEqual(["crouched", "prone"]);
		expect(MOVEMENT_STATUSES.lost).toContain("sprawled");
		expect(exerted({ moved: afterMovementAction(0) })).toBe(true);
		expect(afterMovementAction(5)).toBe(5);
	});
});

describe("squaresMoved", () => {
	it("takes the grid's count of spaces", () => {
		expect(squaresMoved({ spaces: 3, distance: 15, gridDistance: 5 })).toBe(3);
	});

	it("rounds a gridless distance up to whole squares", () => {
		expect(squaresMoved({ distance: 7, gridDistance: 5 })).toBe(2);
		expect(squaresMoved({ distance: 0, gridDistance: 5 })).toBe(0);
		expect(squaresMoved({})).toBe(0);
	});
});

describe("ranThisMove (p361)", () => {
	it.each([
		[{ travelled: 0, feet: 60, speed: 30 }, false],
		[{ travelled: 30, feet: 35, speed: 30 }, true],
		[{ travelled: 0, feet: 65, speed: 30 }, true],
		[{ travelled: 50, feet: 5, speed: 30 }, false],
		[{ travelled: 0, feet: 100, speed: 0 }, false]
	])("%o is a Run: %s", (move, expected) => {
		expect(ranThisMove(move)).toBe(expected);
	});
});
