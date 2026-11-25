import { describe, expect, it } from "vitest";
import { meterShare } from "../../module/rules/meter.js";

describe("meterShare", () => {
	it("is the value's share of the maximum, to three places", () => {
		expect(meterShare(5, 10)).toBe(0.5);
		expect(meterShare(1, 3)).toBe(0.333);
	});

	it("stays between 0 and 1", () => {
		expect(meterShare(-4, 10)).toBe(0);
		expect(meterShare(14, 10)).toBe(1);
	});

	it("draws empty with nothing to fill toward", () => {
		expect(meterShare(3, 0)).toBe(0);
	});
});
