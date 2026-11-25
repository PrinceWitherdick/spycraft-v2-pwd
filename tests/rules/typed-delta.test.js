import { describe, expect, it } from "vitest";
import { applyDelta } from "../../module/rules/typed-delta.js";

describe("applyDelta", () => {
	it("takes a signed number as a change", () => {
		expect(applyDelta(20, "-7")).toBe(13);
		expect(applyDelta(20, "+5")).toBe(25);
		expect(applyDelta(20, " − 3 ")).toBe(17);
	});

	it("takes a plain number as the value", () => {
		expect(applyDelta(20, "12")).toBe(12);
		expect(applyDelta(20, 12)).toBe(12);
		expect(applyDelta(20, "0")).toBe(0);
	});

	it("sets a negative value with =", () => {
		expect(applyDelta(4, "=-3")).toBe(-3);
		expect(applyDelta(4, "= 6")).toBe(6);
	});

	it("goes below 0 unless the track can't", () => {
		expect(applyDelta(2, "-7")).toBe(-5);
		expect(applyDelta(2, "-7", { min: 0 })).toBe(0);
		expect(applyDelta(2, "=-3", { min: 0 })).toBe(0);
	});

	it("leaves the value alone for anything else", () => {
		for (const junk of ["", "abc", "5-", "--3", "+", "1.5", "=", null, undefined, Number.NaN]) expect(applyDelta(20, junk), String(junk)).toBe(20);
	});
});
