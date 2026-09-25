import { describe, expect, it } from "vitest";
import {
	NPC_TABLE,
	SKILL_TABLE,
	gradeBonus,
	gradeHealth,
	gradeNumeral,
	npcThreatLevel,
	numeralGrade,
	skillGradeBonus
} from "../../module/rules/npc-tables.js";

describe("Table 7.11 (p446–447)", () => {
	it("has 10 grades of 20 Threat Levels for every statistic", () => {
		for (const [stat, rows] of Object.entries(NPC_TABLE)) {
			expect(rows, stat).toHaveLength(10);
			for (const row of rows) expect(row, stat).toHaveLength(20);
		}
	});

	it("never falls as the Threat Level rises", () => {
		for (const [stat, rows] of Object.entries(NPC_TABLE)) {
			for (const [grade, row] of rows.entries()) {
				const values = stat === "vitality" ? row.map((cell) => cell.vitality) : row;
				for (let level = 1; level < 20; level++) expect(values[level], `${stat} ${grade + 1} TL${level + 1}`).toBeGreaterThanOrEqual(values[level - 1]);
				if (stat === "vitality") {
					for (let level = 1; level < 20; level++) expect(row[level].wounds, `wounds ${grade + 1} TL${level + 1}`).toBeGreaterThanOrEqual(row[level - 1].wounds);
				}
			}
		}
	});

	it("reads sample cells", () => {
		expect(gradeBonus("initiative", 10, 20)).toBe(27);
		expect(gradeBonus("attack", 1, 1)).toBe(-1);
		expect(gradeBonus("defense", 6, 10)).toBe(7);
		expect(gradeBonus("resilience", 5, 5)).toBe(3);
		expect(gradeBonus("damageSave", 1, 1)).toBe(3);
		expect(gradeBonus("competence", 8, 20)).toBe(11);
		expect(gradeHealth(4, 3)).toEqual({ vitality: 14, wounds: 17 });
		expect(gradeHealth(10, 20)).toEqual({ vitality: 150, wounds: 30 });
	});

	it("corrects the two misprinted vitality cells", () => {
		expect(gradeHealth(1, 12).vitality).toBe(36);
		expect(gradeHealth(5, 9).wounds).toBe(19);
	});

	it("holds grades and Threat Levels to their ranges", () => {
		expect(gradeBonus("attack", 0, 0)).toBe(gradeBonus("attack", 1, 1));
		expect(gradeBonus("attack", 11, 25)).toBe(gradeBonus("attack", 10, 20));
	});
});

describe("Table 7.13 (p452)", () => {
	it("has 10 grades of 20 Threat Levels, rising with both", () => {
		expect(SKILL_TABLE).toHaveLength(10);
		for (const row of SKILL_TABLE) expect(row).toHaveLength(20);
		expect(skillGradeBonus(1, 1)).toBe(1);
		expect(skillGradeBonus(7, 6)).toBe(10);
		expect(skillGradeBonus(10, 20)).toBe(32);
	});
});

describe("grades and Tiers", () => {
	it("reads and writes Roman numerals", () => {
		expect(gradeNumeral(4)).toBe("IV");
		expect(gradeNumeral(0)).toBe("");
		expect(numeralGrade("viii")).toBe(8);
		expect(numeralGrade("None")).toBeNull();
	});

	it("shifts the Threat Level by Tier and commander, within 1–20 (p449, p454)", () => {
		expect(npcThreatLevel(10)).toBe(10);
		expect(npcThreatLevel(10, { tier: 1 })).toBe(6);
		expect(npcThreatLevel(10, { tier: 2 })).toBe(8);
		expect(npcThreatLevel(10, { tier: 4 })).toBe(12);
		expect(npcThreatLevel(10, { tier: 5, commander: true })).toBe(16);
		expect(npcThreatLevel(2, { tier: 1 })).toBe(1);
		expect(npcThreatLevel(19, { tier: 5 })).toBe(20);
	});
});
