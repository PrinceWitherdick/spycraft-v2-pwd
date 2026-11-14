import { describe, expect, it } from "vitest";
import {
	extremeTies, grantKeys, grantTarget, isOpenGrant, parseLevels, scaledValue, tieTarget, totalGrants, upgradeOriginGrants
} from "../../module/rules/grants.js";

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

describe("isOpenGrant", () => {
	it("is open when a keyed grant leaves its target to the player", () => {
		expect(isOpenGrant({ type: "attribute", key: "any" })).toBe(true);
		expect(isOpenGrant({ type: "attribute", key: "lowest" })).toBe(true);
		expect(isOpenGrant({ type: "attribute", key: "str" })).toBe(false);
		expect(isOpenGrant({ type: "note", key: "any" })).toBe(false);
	});
});

describe("grantTarget", () => {
	it("uses the key, or the player's choice for an open key", () => {
		expect(grantTarget({ key: "reflex" })).toBe("reflex");
		expect(grantTarget({ key: "any", choice: "bluff" })).toBe("bluff");
		expect(grantTarget({ key: "any", choice: "" })).toBeNull();
	});
});

describe("extremeTies (p19)", () => {
	const scores = { str: 10, dex: 14, con: 8, int: 14, wis: 8, cha: 12 };

	it("finds the lowest and highest, ties in sheet order", () => {
		expect(extremeTies("lowest", scores)).toEqual(["con", "wis"]);
		expect(extremeTies("highest", scores)).toEqual(["dex", "int"]);
		expect(extremeTies("lowest", scores, new Set(["con"]))).toEqual(["wis"]);
	});

	it("lands on the player's choice among the ties, else the first", () => {
		expect(tieTarget(["con", "wis"], "wis")).toBe("wis");
		expect(tieTarget(["con", "wis"], "str")).toBe("con");
		expect(tieTarget([], "str")).toBeNull();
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

	it("puts a lowest/highest adjustment on the right attribute, the player's choice only breaking a tie (p19)", () => {
		const scores = { str: 8, dex: 12, con: 10, int: 16, wis: 10, cha: 10 };
		const grants = [
			{ type: "attribute", key: "lowest", value: 2 },
			{ type: "attribute", key: "highest", value: -2, choice: "dex" }
		];
		// Dex isn't the highest, so the choice doesn't count.
		expect(totalGrants(grants, 1, { scores }).attributes).toEqual({ str: 2, int: -2 });
		// Con, Wis and Cha tie for the lowest: the choice picks among them.
		const tied = { str: 12, dex: 12, con: 10, int: 16, wis: 10, cha: 10 };
		expect(totalGrants([{ type: "attribute", key: "lowest", value: 1, choice: "cha" }], 1, { scores: tied }).attributes).toEqual({ cha: 1 });
		expect(totalGrants([{ type: "attribute", key: "lowest", value: 1 }], 1, { scores: tied }).attributes).toEqual({ con: 1 });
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

describe("totalGrants: creation grants (p20–25)", () => {
	it("keeps origin fortes, contacts, Spending Cash and raised maximum ranks", () => {
		const totals = totalGrants([
			{ type: "forte", key: "drive", value: 1 },
			{ type: "contact", value: 2 },
			{ type: "spendingCash", value: 1, levels: "4/8/12/16/20" },
			{ type: "maxRank", key: "any", choice: "bluff", value: 1 },
			{ type: "maxRank", key: "any", choice: "bluff", value: 0, levels: "4" }
		], 4);
		expect(totals).toMatchObject({ fortes: { drive: 1 }, contacts: 2, spendingCash: 2, maxRank: { bluff: 1 } });
	});

	it("waits for a choice that brings nothing until a later level", () => {
		const later = { type: "maxRank", key: "any", choice: "", value: 0, levels: "4" };
		expect(totalGrants([later], 3).unchosen).toBe(0);
		expect(totalGrants([later], 4).unchosen).toBe(1);
		// A class skill has no amount, so its choice is always due.
		expect(totalGrants([{ type: "classSkill", key: "any", choice: "" }], 1).unchosen).toBe(1);
	});
});

describe("upgradeOriginGrants", () => {
	const note = (text) => ({ type: "note", key: "", choice: "", value: 0, levels: "", text });
	const record = (fields) => ({ key: "", choice: "", value: 0, levels: "", text: "", ...fields });

	it("turns contact, forte and Spending Cash notes into grants", () => {
		expect(upgradeOriginGrants([
			note("2 acquaintance-grade contacts (each +1 grade at Career Levels 6, 12, 18)"),
			note("1 forte in your air vehicle Drive focus"),
			note("+1 Spending Cash (+1 more at Career Levels 4, 8, 12, 16, 20)")
		])).toEqual([
			record({ type: "contact", value: 2 }),
			record({ type: "forte", key: "drive", value: 1, text: "your air vehicle Drive focus" }),
			record({ type: "spendingCash", value: 1, levels: "4/8/12/16/20" })
		]);
	});

	it("keeps which part of the skill a forte must go in", () => {
		const [forte] = upgradeOriginGrants([note("1 forte in Drive (Standard Ground Vehicles)")]);
		expect(forte).toMatchObject({ type: "forte", key: "drive", text: "Drive (Standard Ground Vehicles)" });
		expect(totalGrants([forte], 1).forteLimits).toEqual({ drive: ["Drive (Standard Ground Vehicles)"] });
	});

	it("gives the raised maximum rank one choice now and one at each later breakpoint", () => {
		const grants = upgradeOriginGrants([note(
			"1 skill's maximum rank = career level + 4 (not cumulative with other max-rank boosts); 1 more skill at Career Levels 4, 8, 12, 16, 20"
		)]);
		expect(grants.map(({ type, key, value, levels }) => [type, key, value, levels])).toEqual([
			["maxRank", "any", 1, ""], ["maxRank", "any", 0, "4"], ["maxRank", "any", 0, "8"],
			["maxRank", "any", 0, "12"], ["maxRank", "any", 0, "16"], ["maxRank", "any", 0, "20"]
		]);
	});

	it("keeps other notes and grants, and returns the same list when nothing changes", () => {
		const grants = [note("+20% Spending Cash (rounded up) when sacrificing Reputation"), { type: "speed", value: 5 }];
		expect(upgradeOriginGrants(grants)).toBe(grants);
		const upgraded = upgradeOriginGrants([note("1 acquaintance-grade contact (+1 grade at Career Levels 6, 12, 18)")]);
		expect(upgradeOriginGrants(upgraded)).toBe(upgraded);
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

describe("totalGrants: M105's Career Level and ceiling", () => {
	const burlyWounds = { type: "wounds", key: "", value: 1, levels: "4/8/12/16/20", minLevel: 1 };

	it("gives a Talent's first wound point at Career Level 1, not 0 (p20–22)", () => {
		expect([0, 1, 3, 4].map((level) => totalGrants([burlyWounds], level).wounds)).toEqual([0, 1, 1, 2]);
	});

	it("never takes Test Subject's highest attribute past 20 (p27)", () => {
		const rise = { type: "attribute", key: "highest", value: 2, max: 20 };
		expect(totalGrants([rise], 1, { scores: { str: 19, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }).attributes.str).toBe(1);
		expect(totalGrants([rise], 1, { scores: { str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }).attributes.str).toBe(2);
		expect(totalGrants([rise], 1, { scores: { str: 20, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }).attributes.str).toBe(0);
	});
});
