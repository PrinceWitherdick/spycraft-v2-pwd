import { describe, expect, it } from "vitest";
import { LAST_SLOT, placeInSlot } from "../../module/rules/hotbar.js";

describe("placeInSlot", () => {
	it("puts the macro in an empty slot", () => {
		expect(placeInSlot({ 3: "mine" }, "kit", 1)).toEqual({ 1: "kit", 3: "mine" });
		expect(placeInSlot(undefined, "kit", 1)).toEqual({ 1: "kit" });
	});

	it("moves a user's macro out of the slot to the first empty one", () => {
		expect(placeInSlot({ 1: "mine", 2: "other" }, "kit", 1)).toEqual({ 1: "kit", 2: "other", 3: "mine" });
	});

	it("skips the slots kept for other macros", () => {
		const full = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [index + 1, `m${index + 1}`]));
		expect(placeInSlot(full, "kit", 1, [LAST_SLOT])).toMatchObject({ 1: "kit", 11: "m1" });
		expect(placeInSlot(full, "kit", 1, [LAST_SLOT])[LAST_SLOT]).toBeUndefined();
		expect(placeInSlot(full, "kit", 1)).toMatchObject({ 1: "kit", 10: "m1" });
	});

	it("moves the macro from wherever it was", () => {
		expect(placeInSlot({ 1: "mine", 4: "kit" }, "kit", 1)).toEqual({ 1: "kit", 2: "mine" });
	});

	it("leaves a full hotbar as it was", () => {
		const full = Object.fromEntries(Array.from({ length: 50 }, (_, index) => [index + 1, `m${index + 1}`]));
		expect(placeInSlot(full, "kit", 1)).toEqual(full);
	});
});
