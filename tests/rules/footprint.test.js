import { describe, expect, it } from "vitest";
import { SIZE_SQUARES, footprintChange, sizeSquares } from "../../module/rules/combat.js";

// Table 5.13: Size, the Squares column (p351; "Squares", p349).
describe("a character's footprint by Size", () => {
	it("gives Large and bigger their basic footprint (Table 5.13, p351)", () => {
		expect(SIZE_SQUARES).toEqual({ L: 3, H: 6, G: 12, C: 25, E: 50, V: 51 });
		expect(sizeSquares("L")).toEqual({ width: 3, height: 3 });
		expect(sizeSquares("H")).toEqual({ width: 6, height: 6 });
		expect(sizeSquares("V")).toEqual({ width: 51, height: 51 });
	});

	it("stands Medium and smaller in 1 square, the smaller sharing it", () => {
		for (const size of ["N", "F", "D", "T", "S", "M", "", undefined, "?"]) expect(sizeSquares(size)).toEqual({ width: 1, height: 1 });
	});

	it("resizes a token still at its old Size's footprint", () => {
		expect(footprintChange({ size: "L", width: 1, height: 1 })).toEqual({ width: 3, height: 3 });
		expect(footprintChange({ size: "H", sizedFor: "L", width: 3, height: 3 })).toEqual({ width: 6, height: 6 });
		expect(footprintChange({ size: "M", sizedFor: "L", width: 3, height: 3 })).toEqual({ width: 1, height: 1 });
	});

	it("leaves alone a token resized by hand, or already right (p349: real footprints vary)", () => {
		expect(footprintChange({ size: "H", sizedFor: "L", width: 2, height: 3 })).toBeNull();
		expect(footprintChange({ size: "L", sizedFor: "M", width: 2, height: 2 })).toBeNull();
		expect(footprintChange({ size: "S", sizedFor: "M", width: 1, height: 1 })).toBeNull();
		expect(footprintChange({ size: "M", sizedFor: "S", width: 1, height: 1 })).toBeNull();
	});
});
