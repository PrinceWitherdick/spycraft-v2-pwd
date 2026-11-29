import { describe, expect, it } from "vitest";
import { FLANKING_BONUS, MELEE_FIRE } from "../../module/rules/combat.js";
import { GUIDE_KINDS, GUIDE_WHO, modifierGuide } from "../../module/rules/modifier-guide.js";
import { MODIFIER_TYPES } from "../../module/rules/modifiers.js";

const FORMS = ["range", "upTo", "each", "varies"];

describe("modifierGuide", () => {
	it.each(GUIDE_KINDS)("gives the %s guide rows, each with a known form, column and page", (kind) => {
		const rows = modifierGuide(kind);
		expect(rows.length).toBeGreaterThan(0);
		for (const row of rows) {
			expect(GUIDE_WHO, row.key).toContain(row.who);
			expect(FORMS, row.key).toContain(row.form);
			expect(Number.isInteger(row.page) && row.page > 0, row.key).toBe(true);
			expect(row.values.every(Number.isFinite), row.key).toBe(true);
			if (row.form === "varies") expect(row.values, row.key).toEqual([]);
			else expect(row.values.length, row.key).toBeGreaterThan(0);
			if (row.form === "range") expect(row.values, row.key).toHaveLength(2);
		}
	});
	it.each(GUIDE_KINDS)("names no row of the %s guide twice", (kind) => {
		const keys = modifierGuide(kind).map((row) => row.key);
		expect(new Set(keys).size).toBe(keys.length);
	});
	it("gives nothing for a roll it doesn't know", () => expect(modifierGuide("initiative")).toEqual([]));
	it("takes the named types' ranges from MODIFIER_TYPES (p98)", () => {
		const check = Object.fromEntries(modifierGuide("check").map((row) => [row.key, row]));
		for (const type of ["gear", "morale"]) expect(check[type].values).toEqual([MODIFIER_TYPES[type].min, MODIFIER_TYPES[type].max]);
		expect(check.gcCall.values).toEqual([MODIFIER_TYPES.discretionary.min, MODIFIER_TYPES.discretionary.max]);
		expect(check.synergy.values).toEqual([MODIFIER_TYPES.synergy.max]);
	});
	it("says most of a check's modifiers are counted for the player", () => {
		const rows = modifierGuide("check");
		expect(rows.filter((row) => row.who === "counted").length).toBeGreaterThan(rows.length / 2);
	});
	it("states the book's numbers for an attack (p303, p330, p343, p347, p349, p356)", () => {
		const attack = Object.fromEntries(modifierGuide("attack").map((row) => [row.key, row]));
		expect(attack.flanking.values).toEqual([FLANKING_BONUS.melee, FLANKING_BONUS.ranged]);
		expect(attack.flanking.values).toEqual([2, 1]);
		expect(attack.meleeFire).toMatchObject({ values: [MELEE_FIRE.penalty], error: MELEE_FIRE.error });
		expect(attack.meleeFire).toMatchObject({ values: [-4], error: 2 });
		expect(attack.thrown.values).toEqual([-2, -6]);
		expect(attack.improvised).toMatchObject({ values: [-2], error: 1 });
		expect(attack.aim.values).toEqual([1]);
		expect(attack.brace.values).toEqual([1]);
		expect(attack.range.values).toEqual([-2]);
		expect(attack.cover.values).toEqual([2, 4, 6, 8]);
		expect(attack.convert.values).toEqual([-4]);
		expect(attack.oneHand.values).toEqual([-4]);
	});
	it("states multi-tasking's −5 and +3 error range (p100)", () => {
		expect(modifierGuide("check").find((row) => row.key === "multitasking")).toMatchObject({ form: "range", values: [-5, -2], error: 3, who: "advanced" });
	});
	it("states cover's Reflex save bonus by quarters (p347)", () => {
		expect(modifierGuide("save").find((row) => row.key === "reflexCover").values).toEqual([1, 2, 3, 4]);
	});
	it("hands out copies, so a caller can't change the guide", () => {
		modifierGuide("check")[0].values.push(99);
		expect(modifierGuide("check")[0].values).not.toContain(99);
	});
});
