import { describe, expect, it } from "vitest";
import { applyInterests, interestsLeft, sharedClaim, sharedInterests } from "../../module/rules/interests.js";

describe("Interests in play (p55)", () => {
	it("gives +1 per related Interest", () => {
		expect(applyInterests({ count: 1, used: 0, limit: 3 })).toEqual({ count: 1, bonus: 1, used: 1, short: false });
	});

	it("never adds more than +2 to a check", () => {
		expect(applyInterests({ count: 3, used: 0, limit: 5 })).toEqual({ count: 2, bonus: 2, used: 2, short: true });
	});

	it("stops at the starting action dice each session", () => {
		expect(applyInterests({ count: 2, used: 3, limit: 4 })).toEqual({ count: 1, bonus: 1, used: 4, short: true });
		expect(applyInterests({ count: 1, used: 4, limit: 4 }).bonus).toBe(0);
		expect(interestsLeft(5, 4)).toBe(0);
	});

	it("takes nothing when none are claimed", () => {
		expect(applyInterests({ count: 0, used: 1, limit: 3 })).toEqual({ count: 0, bonus: 0, used: 1, short: false });
	});
});

describe("shared Interests (p55)", () => {
	it("match whatever the case or spacing", () => {
		expect(sharedInterests(["Jazz", "Fly  fishing", "Chess"], ["fly fishing", "JAZZ"])).toEqual(["Jazz", "Fly  fishing"]);
		expect(sharedInterests(new Set(["Opera"]), undefined)).toEqual([]);
	});

	it("help only Disposition checks, and no more than are shared", () => {
		expect(sharedClaim({ count: 2, shared: 1, tags: ["DSP"] })).toBe(1);
		expect(sharedClaim({ count: 2, shared: 3, tags: ["DSP", "LNG"] })).toBe(2);
		expect(sharedClaim({ count: 2, shared: 2, tags: ["LNG"] })).toBe(0);
	});
});
