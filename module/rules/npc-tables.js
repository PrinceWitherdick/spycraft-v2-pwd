/**
 * The NPC statistics tables: Table 7.11 (p446–447), each graded statistic by
 * grade I–X and Threat Level 1–20, and Table 7.13 (p452), the skilled
 * quality's bonuses. Pure data with no Foundry dependency. Page numbers are
 * PDF page indexes (printed page + 2).
 */

import { MAX_THREAT_LEVEL, MIN_THREAT_LEVEL } from "./action-dice.js";

/** Grades as the stat block prints them; grade n is NUMERALS[n - 1]. */
export const NUMERALS = Object.freeze(["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"]);

export const MIN_GRADE = 1;
export const MAX_GRADE = 10;

/**
 * @param {number} grade 1–10; 0 or less reads "None", as NPC Wealth may (p445).
 * @returns {string}
 */
export function gradeNumeral(grade) {
	return NUMERALS[grade - 1] ?? "";
}

/**
 * @param {string} numeral "I" to "X", in any case.
 * @returns {number|null} The grade, or null for anything else.
 */
export function numeralGrade(numeral) {
	const index = NUMERALS.indexOf(String(numeral ?? "").trim().toUpperCase());
	return index < 0 ? null : index + 1;
}

/**
 * One row per grade, 20 Threat Levels each, as printed.
 * @param {string[]} lines
 * @returns {number[][]}
 */
const rows = (lines) => lines.map((line) => line.split(" ").map(Number));

/**
 * @param {string[]} lines "vitality/wounds" pairs.
 * @returns {{vitality: number, wounds: number}[][]}
 */
const pairs = (lines) => lines.map((line) => line.split(" ").map((cell) => {
	const [vitality, wounds] = cell.split("/").map(Number);
	return { vitality, wounds };
}));

/**
 * Table 7.11: NPC Statistics (p446–447). `vitality` holds special NPCs'
 * vitality and wound points. Two cells are misprinted and corrected here,
 * since each breaks its row's steady climb: grade I at Threat Level 12 reads
 * 26 vitality for 36, and grade V at Threat Level 9 reads 10 wounds for 19.
 */
export const NPC_TABLE = Object.freeze({
	initiative: rows([
		"0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0",
		"0 0 0 0 1 1 1 1 1 1 2 2 2 2 2 2 3 3 3 3",
		"0 0 1 1 1 2 2 2 3 3 3 4 4 4 5 5 5 6 6 6",
		"1 1 2 2 3 3 4 4 4 5 5 6 6 7 7 8 8 8 9 9",
		"1 1 2 2 3 4 4 5 5 6 7 7 8 8 9 10 10 11 11 12",
		"1 2 3 3 4 5 6 6 7 8 9 9 10 11 12 12 13 14 15 15",
		"2 3 4 5 5 6 7 8 9 10 10 11 12 13 14 15 15 16 17 18",
		"2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21",
		"2 3 4 5 6 8 9 10 11 12 13 15 16 17 18 19 20 22 23 24",
		"3 4 6 7 8 9 11 12 13 14 16 17 18 19 21 22 23 24 26 27"
	]),
	attack: rows([
		"-1 -1 0 0 0 1 1 1 2 2 2 3 3 3 4 4 4 5 5 5",
		"-1 0 0 0 1 1 2 2 2 3 3 4 4 4 5 5 6 6 6 7",
		"0 1 1 2 2 3 3 4 4 5 5 6 6 7 7 8 8 9 9 10",
		"0 1 1 2 3 3 4 4 5 6 6 7 7 8 9 9 10 10 11 12",
		"0 1 2 3 3 4 5 6 6 7 8 9 9 10 11 12 12 13 14 15",
		"1 1 2 3 4 5 6 7 8 8 9 10 11 12 13 14 15 15 16 17",
		"1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20",
		"1 2 3 4 5 6 7 9 10 11 12 13 14 15 17 18 19 20 21 22",
		"2 3 4 5 7 8 9 10 11 13 14 15 16 17 19 20 21 22 23 25",
		"2 3 5 6 7 9 10 11 13 14 15 17 18 19 21 22 23 25 26 27"
	]),
	defense: rows([
		"-1 -1 -1 0 0 0 0 1 1 1 2 2 2 2 3 3 3 4 4 4",
		"0 0 1 1 1 2 2 2 3 3 3 4 4 4 5 5 5 6 6 6",
		"0 1 1 2 2 2 3 3 4 4 4 5 5 6 6 6 7 7 8 8",
		"1 1 2 2 3 3 4 4 5 5 6 6 7 7 8 8 9 9 10 10",
		"1 1 2 2 3 4 4 5 5 6 7 7 8 8 9 10 10 11 11 12",
		"2 2 3 4 4 5 5 6 7 7 8 8 9 10 10 11 11 12 13 14",
		"2 3 3 4 5 6 6 7 8 9 9 10 11 12 12 13 14 15 15 16",
		"3 4 4 5 6 7 8 8 9 10 11 12 12 13 14 15 16 16 17 18",
		"3 4 5 6 7 7 8 9 10 11 12 13 14 14 15 16 17 18 19 20",
		"4 5 6 7 8 9 10 11 12 13 13 14 15 16 17 18 19 20 21 22"
	]),
	resilience: rows([
		"0 0 0 0 1 1 1 1 1 1 2 2 2 2 2 2 3 3 3 3",
		"0 0 0 1 1 1 2 2 2 2 3 3 3 4 4 4 4 5 5 5",
		"0 0 1 1 1 2 2 2 3 3 3 4 4 4 5 5 5 6 6 6",
		"1 1 1 2 2 2 3 3 4 4 4 5 5 5 6 6 7 7 7 8",
		"1 2 2 2 3 3 4 4 4 5 5 6 6 6 7 7 8 8 8 9",
		"1 2 2 3 3 4 4 5 5 6 6 7 7 8 8 9 9 10 10 11",
		"2 3 3 4 4 5 5 6 6 7 7 8 8 9 9 10 10 11 11 12",
		"2 3 3 4 4 5 6 6 7 7 8 9 9 10 10 11 12 12 13 13",
		"2 3 3 4 5 5 6 7 7 8 9 9 10 11 11 12 13 13 14 15",
		"3 4 5 6 6 7 8 9 9 10 11 12 12 13 14 15 15 16 17 18"
	]),
	damageSave: rows([
		"3 3 3 3 3 3 4 4 4 4 4 4 4 5 5 5 5 5 5 5",
		"4 4 4 4 4 5 5 5 5 5 6 6 6 6 6 7 7 7 7 7",
		"5 5 5 5 5 6 6 6 6 6 7 7 7 7 7 8 8 8 8 8",
		"6 6 7 7 7 7 7 8 8 8 8 8 9 9 9 9 9 10 10 10",
		"7 7 7 8 8 8 8 9 9 9 10 10 10 10 11 11 11 12 12 12",
		"8 8 8 9 9 9 9 10 10 10 11 11 11 11 12 12 12 13 13 13",
		"9 9 10 10 10 11 11 11 12 12 12 13 13 13 14 14 14 15 15 15",
		"10 10 11 11 11 12 12 13 13 13 14 14 15 15 15 16 16 17 17 17",
		"11 12 12 12 13 13 14 14 14 15 15 16 16 16 17 17 18 18 18 19",
		"12 13 13 13 14 14 15 15 15 16 16 17 17 17 18 18 19 19 19 20"
	]),
	vitality: pairs([
		"3/13 6/13 9/13 12/13 15/13 18/13 21/14 24/14 27/14 30/14 33/14 36/14 39/14 42/15 45/15 48/15 51/15 54/15 57/15 60/15",
		"4/14 7/14 11/14 14/14 18/14 21/15 25/15 28/15 32/15 35/15 39/16 42/16 46/16 49/16 53/16 56/17 60/17 63/17 67/17 70/17",
		"4/15 8/15 12/15 16/15 20/15 24/16 28/16 32/16 36/16 40/16 44/17 48/17 52/17 56/17 60/17 64/18 68/18 72/18 76/18 80/18",
		"5/16 9/16 14/17 18/17 23/17 27/17 32/17 36/18 41/18 45/18 50/18 54/18 59/19 63/19 68/19 72/19 77/19 81/20 86/20 90/20",
		"5/17 10/17 15/17 20/18 25/18 30/18 35/18 40/19 45/19 50/19 55/20 60/20 65/20 70/20 75/21 80/21 85/21 90/22 95/22 100/22",
		"6/18 11/18 17/18 22/19 28/19 33/19 39/19 44/20 50/20 55/20 61/21 66/21 72/21 77/21 83/22 88/22 94/22 99/23 105/23 110/23",
		"6/19 12/19 18/20 24/20 30/20 36/21 42/21 48/21 54/22 60/22 66/22 72/23 78/23 84/23 90/24 96/24 102/24 108/25 114/25 120/25",
		"7/20 13/20 20/21 26/21 33/21 39/22 46/22 52/23 59/23 65/23 72/24 78/24 85/25 91/25 98/25 104/26 111/26 117/27 124/27 130/27",
		"7/21 14/22 21/22 28/22 35/23 42/23 49/24 56/24 63/24 70/25 77/25 84/26 91/26 98/26 105/27 112/27 119/28 126/28 133/28 140/29",
		"8/22 15/23 23/23 30/23 38/24 45/24 53/25 60/25 68/25 75/26 83/26 90/27 98/27 105/27 113/28 120/28 128/29 135/29 143/29 150/30"
	]),
	competence: rows([
		"0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0",
		"0 0 0 0 1 1 1 1 1 1 1 1 1 1 1 1 2 2 2 2",
		"1 1 1 1 1 2 2 2 2 2 2 2 2 2 2 3 3 3 3 3",
		"1 1 1 2 2 2 2 2 3 3 3 3 4 4 4 4 4 5 5 5",
		"2 2 2 2 3 3 3 3 4 4 4 4 5 5 5 5 6 6 6 6",
		"2 2 3 3 3 4 4 4 5 5 5 6 6 6 7 7 7 8 8 8",
		"3 3 4 4 4 5 5 5 6 6 6 7 7 7 8 8 8 9 9 9",
		"3 3 4 4 5 5 5 6 6 7 7 7 8 8 9 9 9 10 10 11",
		"4 4 5 5 6 6 6 7 7 8 8 8 9 9 10 10 10 11 11 12",
		"4 5 5 6 6 7 7 8 8 9 9 10 10 11 11 12 12 13 13 14"
	])
});

/** Table 7.13: NPC Skill Bonuses (p452), the skilled quality's bonus by grade and Threat Level. */
export const SKILL_TABLE = Object.freeze(rows([
	"1 1 2 2 3 3 4 4 5 5 6 6 7 7 8 8 9 9 10 10",
	"2 3 3 4 4 5 5 6 6 7 7 8 8 9 9 10 10 11 11 12",
	"2 3 4 4 5 6 6 7 8 8 9 10 10 11 12 12 13 14 14 15",
	"3 3 4 5 6 6 7 8 9 9 10 11 12 12 13 14 15 15 16 17",
	"3 4 5 6 7 8 8 9 10 11 12 13 14 15 16 16 17 18 19 20",
	"4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23",
	"4 5 6 7 8 10 11 12 13 14 15 16 17 19 20 21 22 23 24 25",
	"5 6 7 9 10 11 12 13 14 15 17 18 19 20 21 22 23 25 26 27",
	"5 6 7 9 10 11 13 14 15 17 18 19 21 22 23 25 26 27 29 30",
	"6 8 9 10 12 13 14 16 17 18 20 21 22 24 25 26 28 29 30 32"
]));

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 */
const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(value) || 0)));

/**
 * A graded statistic's bonus (Table 7.11, p446).
 * @param {"initiative"|"attack"|"defense"|"resilience"|"damageSave"|"competence"} stat
 * @param {number} grade 1–10.
 * @param {number} threatLevel 1–20.
 * @returns {number}
 */
export function gradeBonus(stat, grade, threatLevel) {
	return NPC_TABLE[stat][clamp(grade, MIN_GRADE, MAX_GRADE) - 1][clamp(threatLevel, MIN_THREAT_LEVEL, MAX_THREAT_LEVEL) - 1];
}

/**
 * A special NPC's vitality and wound points (Table 7.11, p447).
 * @param {number} grade 1–10.
 * @param {number} threatLevel 1–20.
 * @returns {{vitality: number, wounds: number}}
 */
export function gradeHealth(grade, threatLevel) {
	return { ...NPC_TABLE.vitality[clamp(grade, MIN_GRADE, MAX_GRADE) - 1][clamp(threatLevel, MIN_THREAT_LEVEL, MAX_THREAT_LEVEL) - 1] };
}

/**
 * The skilled quality's bonus (Table 7.13, p452).
 * @param {number} grade 1–10.
 * @param {number} threatLevel 1–20.
 * @returns {number}
 */
export function skillGradeBonus(grade, threatLevel) {
	return SKILL_TABLE[clamp(grade, MIN_GRADE, MAX_GRADE) - 1][clamp(threatLevel, MIN_THREAT_LEVEL, MAX_THREAT_LEVEL) - 1];
}

/** Tier I–V shifts the Threat Level an NPC is built at by these steps; Tier III is the norm (p454). */
export const TIER_OFFSETS = Object.freeze({ 1: -4, 2: -2, 3: 0, 4: 2, 5: 4 });

export const DEFAULT_TIER = 3;

/** The commander quality builds one minion of a squad as if the Threat Level were 2 higher (p449). */
export const COMMANDER_OFFSET = 2;

/**
 * The Threat Level an NPC's statistics are read at: the mission's, shifted
 * by its Tier and the commander quality, kept within 1–20 (p449, p454).
 * @param {number} threatLevel The mission's.
 * @param {object} [options]
 * @param {number} [options.tier=3]
 * @param {boolean} [options.commander=false]
 * @returns {number}
 */
export function npcThreatLevel(threatLevel, { tier = DEFAULT_TIER, commander = false } = {}) {
	const shifted = threatLevel + (TIER_OFFSETS[tier] ?? 0) + (commander ? COMMANDER_OFFSET : 0);
	return clamp(shifted, MIN_THREAT_LEVEL, MAX_THREAT_LEVEL);
}
