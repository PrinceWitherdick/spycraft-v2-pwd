import { describe, expect, it } from "vitest";
import { APPRAISE_FAILED, appraiseDice, appraiseEstimate } from "../../module/rules/appraise.js";

describe("Appraise's estimate (p112, Table 2.14)", () => {
	it("rolls 1d10% off on a success, 1d6% on a threat, nothing on a critical success", () => {
		expect(appraiseDice("success", "rare")).toEqual({ off: "1d10" });
		expect(appraiseDice("threat", "rare")).toEqual({ off: "1d6" });
		expect(appraiseDice("criticalSuccess", "rare")).toEqual({});
		expect(appraiseEstimate({ tier: "criticalSuccess", value: 5000 })).toBe(5000);
		expect(appraiseEstimate({ tier: "success", value: 5000, rolled: { off: 7, up: true } })).toBe(5350);
		expect(appraiseEstimate({ tier: "threat", value: 5000, rolled: { off: 4, up: false } })).toBe(4800);
	});

	it("misses by the table's percentage on a failure, twice as far on an error, 3d4 times on a critical failure", () => {
		expect(appraiseDice("failure", "uncommon")).toEqual({ percent: APPRAISE_FAILED.uncommon });
		expect(appraiseDice("criticalFailure", "obscure")).toEqual({ percent: APPRAISE_FAILED.obscure, times: "3d4" });
		expect(appraiseEstimate({ tier: "failure", value: 1000, rolled: { percent: 130 } })).toBe(1300);
		expect(appraiseEstimate({ tier: "error", value: 1000, rolled: { percent: 130 } })).toBe(1600);
		expect(appraiseEstimate({ tier: "criticalFailure", value: 1000, rolled: { percent: 70, times: 5 } })).toBe(0);
		expect(appraiseEstimate({ tier: "criticalFailure", value: 1000, rolled: { percent: 120, times: 6 } })).toBe(2200);
	});
});
