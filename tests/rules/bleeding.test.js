import { describe, expect, it } from "vitest";
import { BLEED, bleedDamage, exerted, squaresMoved } from "../../module/rules/bleeding.js";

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
