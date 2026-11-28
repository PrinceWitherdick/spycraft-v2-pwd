import { describe, expect, it } from "vitest";
import { DRIVE_FOCUS_KINDS, FOCUS_KINDS, FOCUS_OPTIONS } from "../../module/config.js";
import { focusKindOrder } from "../../module/rules/focus-kinds.js";

describe("focusKindOrder", () => {
	it("sets Drive's twelve focuses out as ground, air and water, four each, in the book's order (p126)", () => {
		const order = focusKindOrder(FOCUS_OPTIONS.drive, FOCUS_KINDS.drive);
		expect(order.map((entry) => entry.name)).toEqual(Object.values(DRIVE_FOCUS_KINDS).flat());
		expect(order.filter((entry) => entry.first).map((entry) => entry.kind)).toEqual(["ground", "air", "water"]);
		for (const kind of ["ground", "air", "water"]) expect(order.filter((entry) => entry.kind === kind)).toHaveLength(4);
	});

	it("puts a focus of no kind last, under other", () => {
		const order = focusKindOrder(["Hovercraft", "Ships", "Personal Aircraft"], DRIVE_FOCUS_KINDS);
		expect(order).toEqual([
			{ name: "Personal Aircraft", kind: "air", first: true },
			{ name: "Ships", kind: "water", first: true },
			{ name: "Hovercraft", kind: "other", first: true }
		]);
	});

	it("leaves a skill with no kinds as it was", () => {
		expect(focusKindOrder(["Chemistry", "Genetics"], undefined)).toEqual([
			{ name: "Chemistry", kind: null, first: false },
			{ name: "Genetics", kind: null, first: false }
		]);
	});
});
