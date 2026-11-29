/**
 * The roll dialogs' modifier guide (M187; templates/dialogs/parts/modifier-guide.hbs): a read-only table of what modifies
 * a roll, how much, and whether the game counts it, it's typed into the Modifier field, or it's a box under Advanced.
 * Each amount comes from the constant the rules use. Pure functions with no Foundry dependency. Page numbers are PDF
 * pages (printed page + 2).
 */
import {
	AIM_BONUS, BRACE_BONUS, CONVERT_PENALTY, COVER, FLANKING_BONUS, IMPROVISED, MELEE_FIRE, ONE_HAND_PENALTY, RANGE_STEP,
	THROWN_MELEE_PENALTY
} from "./combat.js";
import { FORTE_BONUS, MULTITASKING_ERROR, multitaskingPenalty } from "./checks.js";
import { NO_GEAR_PENALTY } from "./gear.js";
import { MODIFIER_TYPES } from "./modifiers.js";

/** What the guide's third column tells the reader to do. */
export const GUIDE_WHO = Object.freeze(["counted", "type", "advanced"]);

/** The rolls a guide is drawn for. */
export const GUIDE_KINDS = Object.freeze(["check", "knowledge", "save", "attack"]);

/**
 * @typedef {object} GuideRow
 * @property {string} key  Names `spycraft.check.guide.rows.<key>`.
 * @property {"range"|"upTo"|"each"|"varies"} form How `values` print: "−4 to +4", "up to +5", "−2 / −6", or no number.
 * @property {number[]} values
 * @property {number} [error] The error range it adds too.
 * @property {"counted"|"type"|"advanced"} who
 * @property {number} page
 */

/** @returns {GuideRow} */
const row = (key, form, values, who, page, error) => ({ key, form, values, who, page, ...(error ? { error } : {}) });
const range = (type) => [MODIFIER_TYPES[type].min, MODIFIER_TYPES[type].max];

/** The GC's call on the circumstances, one discretionary modifier (p98, p330): typed in, or a GC's request brings it. */
const GC_CALL = (page) => row("gcCall", "range", range("discretionary"), "type", page);
/** Every unnamed modifier stacks (p98). */
const OTHER = row("other", "varies", [], "type", 98);
/** Conditions' penalties (p342–344), counted from the character's statuses. */
const CONDITIONS = row("conditions", "varies", [], "counted", 342);

const GUIDES = Object.freeze({
	check: [
		GC_CALL(98),
		row("gear", "range", range("gear"), "counted", 98),
		row("noGear", "each", [NO_GEAR_PENALTY], "counted", 103),
		row("morale", "range", range("morale"), "counted", 98),
		row("synergy", "upTo", [MODIFIER_TYPES.synergy.max], "counted", 94),
		CONDITIONS,
		row("disposition", "varies", [], "counted", 459),
		row("forte", "each", [FORTE_BONUS], "advanced", 100),
		// −5, less 1 for every 5 Resolve ranks, never better than −2 (p100).
		row("multitasking", "range", [multitaskingPenalty(0), multitaskingPenalty(Infinity)], "advanced", 100, MULTITASKING_ERROR),
		OTHER
	],
	knowledge: [
		GC_CALL(98),
		// The GC picks the one skill that lends synergy (p101).
		row("knowledgeSynergy", "upTo", [MODIFIER_TYPES.synergy.max], "advanced", 101),
		OTHER
	],
	save: [
		GC_CALL(98),
		// Cover's Reflex bonus, by quarters (Table 5.10, p347).
		row("reflexCover", "each", Object.values(COVER).map((cover) => cover.reflex).filter(Boolean), "advanced", 347),
		CONDITIONS,
		OTHER
	],
	attack: [
		row("range", "each", [-RANGE_STEP], "counted", 349),
		row("cover", "each", Object.values(COVER).map((cover) => cover.defense).filter(Boolean), "counted", 347),
		row("aim", "each", [AIM_BONUS], "counted", 356),
		row("brace", "each", [BRACE_BONUS], "counted", 356),
		row("flanking", "each", [FLANKING_BONUS.melee, FLANKING_BONUS.ranged], "counted", 343),
		row("meleeFire", "each", [MELEE_FIRE.penalty], "counted", 330, MELEE_FIRE.error),
		row("oneHand", "each", [ONE_HAND_PENALTY], "advanced", 349),
		row("thrown", "each", Object.values(THROWN_MELEE_PENALTY), "advanced", 303),
		row("convert", "each", [CONVERT_PENALTY], "advanced", 347),
		row("improvised", "each", [IMPROVISED.attack], "advanced", 349, IMPROVISED.error),
		CONDITIONS,
		GC_CALL(330),
		OTHER
	]
});

/**
 * The guide's rows for a roll.
 * @param {"check"|"knowledge"|"save"|"attack"} kind
 * @returns {GuideRow[]} None for a kind it doesn't know.
 */
export function modifierGuide(kind) {
	return (GUIDES[kind] ?? []).map((entry) => ({ ...entry, values: [...entry.values] }));
}
