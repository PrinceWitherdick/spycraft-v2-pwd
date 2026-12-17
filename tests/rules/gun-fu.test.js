/**
 * Gun-Fu's pick-up (Triggerman, p85; F-224): only a dropped firearm within 5 ft. Page numbers are PDF pages (printed
 * page + 2).
 */
import { describe, expect, it } from "vitest";
import { GUN_FU_REACH, pickUpRefusal } from "../../module/rules/gun-fu.js";

describe("Gun-Fu's pick-up (p85)", () => {
	it("reaches 5 ft.", () => {
		expect(GUN_FU_REACH).toBe(5);
	});

	it("takes a dropped firearm within reach", () => {
		expect(pickUpRefusal({ kind: "firearm", dropped: true, feet: 5 })).toBe("");
		expect(pickUpRefusal({ kind: "firearm", dropped: true, feet: 0 })).toBe("");
	});

	it("refuses anything else, however the request names it", () => {
		expect(pickUpRefusal({ kind: "hurled", dropped: true, feet: 5 })).toBe("notFirearm");
		expect(pickUpRefusal({ kind: "melee", dropped: true, feet: 0 })).toBe("notFirearm");
		expect(pickUpRefusal({ kind: "firearm", dropped: false, feet: 5 })).toBe("notDropped");
		expect(pickUpRefusal({ kind: "firearm", dropped: true, feet: 10 })).toBe("tooFar");
		expect(pickUpRefusal({ kind: "firearm", dropped: true, feet: null })).toBe("tooFar");
		expect(pickUpRefusal({ kind: "firearm", dropped: true, feet: undefined })).toBe("tooFar");
	});
});
