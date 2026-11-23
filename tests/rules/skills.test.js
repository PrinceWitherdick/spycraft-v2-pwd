import { describe, expect, it } from "vitest";
import {
	bonusWith,
	distributeRanks,
	levelSpending,
	professionPoseApplies,
	professionPoseInPlay,
	professionPoseModifier,
	ranksHeld,
	setRanksAt,
	spendSkillPoints,
	spreadRanks
} from "../../module/rules/skills.js";

// Two invented levels: Level 1 with 8 points and Notice as a class skill, Level 2 with 3 and Analysis.
const LEVELS = [
	{ budget: 8, classSkills: ["notice"] },
	{ budget: 3, classSkills: ["analysis"] }
];

describe("ranks bought level by level (p66, p89)", () => {
	it("counts the ranks from the levels the agent has", () => {
		expect(ranksHeld({ notice: [2, 1, 4], bluff: [] }, 2)).toEqual({ notice: 3, bluff: 0 });
	});

	it("holds no ranks at Level 0, keeping Level 1's for when it's taken (p29)", () => {
		expect(ranksHeld({ notice: [2, 1] }, 0)).toEqual({ notice: 0 });
		const waiting = spendSkillPoints({ levels: [], bought: { notice: [2, 1] } });
		expect(waiting).toMatchObject({ budget: 0, spent: 0, stale: 1, waiting: 2 });
	});

	it("prices each level's ranks by its own class skills", () => {
		const result = spendSkillPoints({ levels: LEVELS, bought: { notice: [2, 1], analysis: [1, 1] } });
		// Level 1: Notice 2 + Analysis 1 × 2. Level 2: Notice 1 × 2 + Analysis 1.
		expect(result.levels).toEqual([{ budget: 8, spent: 4, remaining: 4 }, { budget: 3, spent: 3, remaining: 0 }]);
		expect(result).toMatchObject({ budget: 11, spent: 7, overspent: [], overMax: [], stale: 0 });
	});

	it("reports levels that overspend, even with points left elsewhere", () => {
		expect(spendSkillPoints({ levels: LEVELS, bought: { notice: [0, 2] } }).overspent).toEqual([2]);
	});

	it("checks the rank limit at the level the ranks were bought", () => {
		// Level 1 allows 4 ranks and Level 2 allows 5.
		expect(spendSkillPoints({ levels: LEVELS, bought: { notice: [5] } }).overMax).toEqual(["notice"]);
		expect(spendSkillPoints({ levels: LEVELS, bought: { notice: [4, 1] } }).overMax).toEqual([]);
		expect(spendSkillPoints({ levels: LEVELS, bought: { notice: [4, 2] } }).overMax).toEqual(["notice"]);
	});

	it("sets out one level's spending for a respec", () => {
		const bought = { notice: [2, 1], analysis: [1, 1], bluff: [] };
		const second = levelSpending({ levels: LEVELS, bought, index: 1 });
		// Level 2: Notice 1 × 2 (cross-class there) + Analysis 1 × 1.
		expect(second).toMatchObject({ budget: 3, spent: 3, remaining: 0 });
		expect(second.skills.notice).toEqual({ before: 2, here: 1, after: 3, cost: 2, classSkill: false, max: 5, over: false });
		expect(second.skills.analysis).toMatchObject({ before: 1, here: 1, cost: 1, classSkill: true });
		expect(second.skills.bluff).toMatchObject({ before: 0, here: 0, after: 0, cost: 2 });
		const first = levelSpending({ levels: LEVELS, bought: { notice: [5] }, index: 0 });
		expect(first).toMatchObject({ spent: 5, remaining: 3 });
		expect(first.skills.notice).toMatchObject({ max: 4, over: true });
	});

	it("raises a level's rank limit where the origin does (p24–25)", () => {
		const levels = [{ budget: 8, classSkills: ["notice"], maxBonus: { notice: 2 } }];
		expect(levelSpending({ levels, bought: { notice: [5] }, index: 0 }).skills.notice).toMatchObject({ max: 6, over: false });
	});

	it("sets one level's ranks, without trailing zeros", () => {
		expect(setRanksAt([2], 2, 1)).toEqual([2, 0, 1]);
		expect(setRanksAt([2, 0, 1], 2, 0)).toEqual([2]);
		expect(setRanksAt([], 0, -3)).toEqual([]);
	});

	it("spreads older flat ranks as early as the limit allows", () => {
		expect(spreadRanks(6, 3)).toEqual([4, 1, 1]);
		expect(spreadRanks(3, 3)).toEqual([3]);
		// More than any level allows: the rest waits at the last level, where it shows as over.
		expect(spreadRanks(9, 2)).toEqual([4, 5]);
		expect(spreadRanks(2, 0)).toEqual([2]);
	});

	it("buys totals again as cheaply as the levels allow", () => {
		const bought = distributeRanks({ totals: { notice: 4, analysis: 3, bluff: 1 }, levels: LEVELS });
		// Analysis is a class skill only at Level 2, so it goes there first; Bluff fits into Level 1's leftovers.
		expect(bought).toEqual({ notice: [4], analysis: [0, 3], bluff: [1] });
		const spent = spendSkillPoints({ levels: LEVELS, bought });
		expect(spent.overspent).toEqual([]);
		expect(spent.levels.map((level) => level.spent)).toEqual([6, 3]);
	});

	it("leaves what fits nowhere at the last level", () => {
		expect(distributeRanks({ totals: { bluff: 7 }, levels: LEVELS })).toEqual({ bluff: [4, 3] });
	});
});

describe("posing as a profession (professionPoseModifier, p148)", () => {
	it("gives the Profession bonus less the check's own, with a rank", () => {
		expect(professionPoseModifier("bluff", "deception", { professionRanks: 3, professionBonus: 9, ownBonus: 4 })).toBe(5);
		expect(professionPoseModifier("senseMotive", "detectLie", { professionRanks: 1, professionBonus: 2, ownBonus: 6 })).toBe(-4);
	});

	it("covers only the posing and spotting checks, and needs a rank", () => {
		expect(professionPoseModifier("bluff", "cheat", { professionRanks: 3, professionBonus: 9, ownBonus: 4 })).toBeNull();
		expect(professionPoseModifier("falsify", "disguise", { professionRanks: 0, professionBonus: 9, ownBonus: 4 })).toBeNull();
	});

	it("tells whether the pose applies (professionPoseApplies)", () => {
		expect(professionPoseApplies("notice", "awareness", 1)).toBe(true);
		expect(professionPoseApplies("notice", "awareness", 0)).toBe(false);
		expect(professionPoseApplies("bluff", "cheat", 5)).toBe(false);
	});
});

describe("bonusWith", () => {
	const bonuses = [{ attribute: "int", total: 7 }, { attribute: "wis", total: 9 }, { attribute: "cha", total: -1 }];

	it("is the attribute's bonus, or the best without one", () => {
		expect(bonusWith(bonuses, "int")).toBe(7);
		expect(bonusWith(bonuses, "cha")).toBe(-1);
		expect(bonusWith(bonuses)).toBe(9);
		expect(bonusWith(bonuses, "str")).toBe(9);
	});

	it("is null without any bonus", () => {
		expect(bonusWith([], "int")).toBeNull();
		expect(bonusWith(undefined)).toBeNull();
		expect(bonusWith([{ attribute: "int", total: "x" }], "int")).toBeNull();
	});
});

describe("Profession in place of a check only in or against a disguise (p148; M141)", () => {
	it("always lets the Disguise check that makes the disguise take it", () => {
		expect(professionPoseInPlay("falsify.disguise")).toBe(true);
	});

	it("lets Deception take it only while the character wears a disguise or cover identity", () => {
		expect(professionPoseInPlay("bluff.deception", { wearing: true })).toBe(true);
		expect(professionPoseInPlay("bluff.deception", { facing: true })).toBe(false);
	});

	it("lets the spotting checks take it only against someone in one", () => {
		for (const key of ["notice.awareness", "search.perception", "senseMotive.detectLie"]) {
			expect(professionPoseInPlay(key, { facing: true })).toBe(true);
			expect(professionPoseInPlay(key, { wearing: true })).toBe(false);
		}
		expect(professionPoseInPlay("athletics.climb", { wearing: true, facing: true })).toBe(false);
	});
});
