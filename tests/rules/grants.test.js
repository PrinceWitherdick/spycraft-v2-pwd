import { describe, expect, it } from "vitest";
import { extremeAttribute, grantKeys, grantTarget, parseLevels, scaledValue, totalGrants } from "../../module/rules/grants.js";

describe("parseLevels", () => {
	it("reads breakpoints however they're separated", () => {
		expect(parseLevels("4/8/12/16/20")).toEqual([4, 8, 12, 16, 20]);
		expect(parseLevels("6, 12, 18")).toEqual([6, 12, 18]);
		expect(parseLevels("")).toEqual([]);
	});

	it("knows the every-level form", () => {
		expect(parseLevels("each")).toBe("each");
		expect(parseLevels(" Each ")).toBe("each");
	});
});

describe("scaledValue (Table 1.2, p21)", () => {
	const insight = { value: 1, levels: "4/8/12/16/20" };

	it.each([[1, 1], [3, 1], [4, 2], [11, 3], [20, 6]])("an insight bonus at Career Level %i is +%i", (level, bonus) => {
		expect(scaledValue(insight, level)).toBe(bonus);
	});

	it("adds 1 per level after the first for 'each'", () => {
		// e.g. 4 extra skill points at Level 1, then 1 more each level (p20).
		const points = { value: 4, levels: "each" };
		expect(scaledValue(points, 1)).toBe(4);
		expect(scaledValue(points, 5)).toBe(8);
		expect(scaledValue(points, 0)).toBe(4);
	});

	it("leaves a flat grant alone", () => {
		expect(scaledValue({ value: 5, levels: "" }, 20)).toBe(5);
	});
});

describe("grantTarget", () => {
	it("uses the key, or the player's choice for an open key", () => {
		expect(grantTarget({ key: "reflex" })).toBe("reflex");
		expect(grantTarget({ key: "any", choice: "bluff" })).toBe("bluff");
		expect(grantTarget({ key: "any", choice: "" })).toBeNull();
	});
});

describe("extremeAttribute (p19)", () => {
	const scores = { str: 10, dex: 14, con: 8, int: 14, wis: 8, cha: 12 };

	it("finds the lowest and highest, first in order on a tie", () => {
		expect(extremeAttribute("lowest", scores)).toBe("con");
		expect(extremeAttribute("highest", scores)).toBe("dex");
	});
});

describe("totalGrants", () => {
	// Shaped like a Talent: an attribute swap, a class skill with a higher cap,
	// a scaling save bonus and a scaling threat range.
	const talent = [
		{ type: "attribute", key: "dex", value: 2 },
		{ type: "attribute", key: "str", value: -2 },
		{ type: "classSkill", key: "acrobatics" },
		{ type: "resultCap", key: "acrobatics", value: 5 },
		{ type: "insight", key: "reflex", value: 1, levels: "4/8/12/16/20" },
		{ type: "threat", key: "any", choice: "impress", value: 1, levels: "5/10/15/20" },
		{ type: "speed", value: 5 }
	];

	it("adds up attributes, skills and flat bonuses at a Career Level", () => {
		const totals = totalGrants(talent, 8);
		expect(totals.attributes).toEqual({ dex: 2, str: -2 });
		expect([...totals.classSkills]).toEqual(["acrobatics"]);
		expect(totals.resultCap).toEqual({ acrobatics: 5 });
		expect(totals.insight).toEqual({ reflex: 3 });
		expect(totals.threat).toEqual({ impress: 2 });
		expect(totals.speed).toBe(5);
		expect(totals.unchosen).toBe(0);
	});

	it("keeps only the best insight bonus for each target (p98)", () => {
		const totals = totalGrants([
			{ type: "insight", key: "will", value: 1, levels: "" },
			{ type: "insight", key: "will", value: 2, levels: "" }
		], 1);
		expect(totals.insight.will).toBe(2);
	});

	it("counts choices still to be made", () => {
		const totals = totalGrants([
			{ type: "attribute", key: "any", value: 2 },
			{ type: "classSkill", key: "any" }
		], 1);
		expect(totals.unchosen).toBe(2);
		expect(totals.attributes).toEqual({});
	});

	it("puts a lowest/highest adjustment on the right attribute unless the player chose", () => {
		const scores = { str: 8, dex: 12, con: 10, int: 16, wis: 10, cha: 10 };
		const grants = [
			{ type: "attribute", key: "lowest", value: 2 },
			{ type: "attribute", key: "highest", value: -2, choice: "dex" }
		];
		expect(totalGrants(grants, 1, { scores }).attributes).toEqual({ str: 2, dex: -2 });
	});

	it("pools focuses meant for any focus skill", () => {
		const totals = totalGrants([
			{ type: "focus", key: "any", value: 1 },
			{ type: "focus", key: "science", value: 1 }
		], 1);
		expect(totals.focuses).toEqual({ any: 1, science: 1 });
		expect(totals.unchosen).toBe(0);
	});

	it("lists feats and notes by name", () => {
		const totals = totalGrants([
			{ type: "feat", text: "Any Gear feat" },
			{ type: "note", text: "Once per session, re-roll a check" },
			{ type: "note", text: "" }
		], 1);
		expect(totals.feats).toEqual(["Any Gear feat"]);
		expect(totals.notes).toEqual(["Once per session, re-roll a check"]);
	});
});

describe("grantKeys", () => {
	it("offers the open keys each kind allows", () => {
		expect(grantKeys("attribute")).toEqual(expect.arrayContaining(["str", "any", "lowest", "highest"]));
		expect(grantKeys("threat")).toContain("any");
		expect(grantKeys("threat")).not.toContain("lowest");
	});

	it("offers none for a grant without keys", () => {
		expect(grantKeys("speed")).toEqual([]);
		expect(grantKeys("note")).toEqual([]);
	});
});
