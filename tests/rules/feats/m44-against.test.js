import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilitySource, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { readDetection, stashedSize } from "../../../module/rules/detection.js";
import { cappedSteps, moveDisposition, newMissionDisposition, softenedShift } from "../../../module/rules/disposition.js";
import { asked, effectsOf, rulesOf, total } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));

/**
 * A class ability's rules, as a character holding it would have them.
 * @param {string} cls The class's file name.
 * @param {string} name The ability's name.
 * @param {object} [held] The stage, class level and options picked, and the formula context.
 * @returns {object[]}
 */
function abilityRules(cls, name, { numeral = 1, classLevel = 1, options = [], context = {} } = {}) {
	const doc = JSON.parse(readFileSync(`${CLASSES}${cls}.json`, "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options, numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

/** A check aimed at the rules' holder, as module/actions/feat-rules.js againstRules reads it. */
const aimed = (skill, check = "", extra = {}) => ({ skill, check, knowledge: false, statuses: [], ...extra });

describe("synergy from a named skill (p197, p206–207)", () => {
	const ranks = { sneak: 12, cultures: 25, manipulate: 7, blend: 30 };

	it("lends 1 per 5 ranks, at most 5, to the feat's checks only", () => {
		expect(total(rulesOf(["faceless"], { context: { ranks } }), "skill", { skill: "blend" })).toBe(2);
		expect(total(rulesOf(["faceless"], { context: { ranks } }), "skill", { skill: "sneak" })).toBe(0);
		expect(total(rulesOf(["polyglot"], { context: { ranks } }), "skill", { skill: "networking" })).toBe(5);
		expect(total(rulesOf(["silver-tongue"], { context: { ranks } }), "skill", { skill: "bluff" })).toBe(1);
		expect(total(rulesOf(["traceless"], { context: { ranks } }), "skill", { skill: "falsify" })).toBe(5);
		expect(rulesOf(["faceless"], { context: { ranks } }).find((rule) => rule.id === "synergy").type).toBe("synergy");
	});

	it("asks whether a Hide evades a sensor or a living opponent (Ghost Basics)", () => {
		expect(asked(rulesOf(["ghost-basics"], { context: { ranks } }), "skill", { skill: "sneak", check: "hide" }))
			.toEqual(["Evading a security sensor", "Hiding from a living opponent"]);
	});
});

describe("checks aimed at the character (against)", () => {
	it("widens Sense Motive's error range by the Cha modifier (Silver Tongue, p207)", () => {
		const rules = rulesOf(["silver-tongue"], { context: { mod: { cha: 3 } } });
		expect(total(rules, "against", aimed("senseMotive", "detectLie"), "error")).toBe(3);
		expect(total(rules, "against", aimed("notice", "awareness"), "error")).toBe(0);
	});

	it("widens Analysis and Investigation by the Covert feats (Zeroed), and hampers finding you (Traceless, p198)", () => {
		const context = { featCount: { covert: 4 } };
		expect(total(rulesOf(["zeroed"], { context }), "against", aimed("investigation", "research"), "error")).toBe(4);
		expect(total(rulesOf(["traceless"], { context }), "against", aimed("search", "perception"))).toBe(-4);
		expect(total(rulesOf(["traceless"], { context }), "against", aimed("analysis", "forensics"))).toBe(0);
	});

	it("triples the time of research into you (Faceless, p197)", () => {
		expect(effectsOf(rulesOf(["faceless"]), "against", aimed("investigation", "research")).aimedTime).toBe(3);
		expect(effectsOf(rulesOf(["faceless"]), "against", aimed("notice", "awareness")).aimedTime).toBeUndefined();
	});

	it("widens Notice and Search by half the class level, rounded up (Face in the Crowd, p68)", () => {
		const rules = abilityRules("cleaner", "Face in the Crowd", { classLevel: 5 });
		expect(total(rules, "against", aimed("notice", "awareness"), "error")).toBe(3);
		expect(total(rules, "against", aimed("bluff", "deception"), "error")).toBe(0);
	});

	it("widens research by 2, 3 or 4 by stage, Knowledge checks too (Plausible Deniability, p76)", () => {
		expect(total(abilityRules("illuminatus", "Plausible Deniability", { numeral: 1 }), "against", aimed("analysis", "forensics"), "error")).toBe(2);
		expect(total(abilityRules("illuminatus", "Plausible Deniability", { numeral: 3 }), "against", aimed("", "", { knowledge: true }), "error")).toBe(4);
		expect(total(abilityRules("illuminatus", "Plausible Deniability", { numeral: 2 }), "against", aimed("notice", "awareness"), "error")).toBe(0);
	});

	it("cuts the threat range and makes the check passive (100 Moves Ahead, p69)", () => {
		const rules = abilityRules("con-artist", "100 Moves Ahead", { classLevel: 10 });
		expect(total(rules, "against", aimed("senseMotive", "detectLie"), "threat")).toBe(-2);
		expect(effectsOf(rules, "against", aimed("investigation", "research")).aimedPassive).toBe(true);
		expect(effectsOf(rules, "against", aimed("search", "perception")).aimedPassive).toBeUndefined();
	});

	it("reads a Knowledge check only from the knowledge flag", () => {
		expect(matchWhen({ knowledge: true }, { knowledge: true })).toBe(true);
		expect(matchWhen({ knowledge: true }, { knowledge: false })).toBe(false);
		expect(matchWhen({ skill: ["analysis"] }, { skill: "", knowledge: true })).toBe(false);
	});
});

describe("Ph.D. (p43, p86): one rule for each skill picked", () => {
	it("gives Knowledge checks about a Ph.D. skill half its ranks as synergy", () => {
		const rules = abilityRules("scientist", "Ph.D.", { options: ["science", "medicine"], context: { ranks: { science: 13, medicine: 8 } } });
		expect(rules.map((rule) => rule.ref)).toEqual(["ability:scientist:Ph.D./knowledge:science", "ability:scientist:Ph.D./knowledge:medicine"]);
		expect(total(rules, "knowledge", { synergy: "science" })).toBe(6);
		expect(total(rules, "knowledge", { synergy: "medicine" })).toBe(4);
		expect(asked(rules, "knowledge", { synergy: "" })).toHaveLength(2);
		expect(rules.every((rule) => ruleProblems(rule).length === 0)).toBe(true);
	});

	it("counts nothing with no skill picked", () => {
		expect(abilityRules("virtuoso", "Ph.D.", { options: [] })).toEqual([]);
	});
});

describe("hiding (p121, p195, p197)", () => {
	const picks = [{ group: "movement", row: "running" }, { group: "actions", row: "voice" }, { group: "distraction", row: "moderate" }];

	it("halves balancing, moving and speaking, rounded down (Mingling Mastery)", () => {
		const changes = effectsOf(rulesOf(["mingling-mastery"]), "check", { skill: "blend", check: "stealth", feats: [] }).tableRows;
		const reading = readDetection("blend.stealth", picks, { changes });
		expect(reading.modifier).toBe(-4 + -2);
		expect(reading.error).toBe(1 + 0);
	});

	it("gives way to Mingling Supremacy, which takes them away and halves team and terrain", () => {
		const rules = rulesOf(["mingling-mastery", "mingling-supremacy"]);
		const changes = effectsOf(rules, "check", { skill: "blend", check: "stealth" }).tableRows;
		expect(changes).toHaveLength(10);
		const reading = readDetection("blend.stealth", [...picks, { group: "terrain", row: "barren" }, { group: "team", row: "group" }], { changes });
		expect(reading.modifier).toBe(-4 + -2);
		expect(reading.error).toBe(1 + 0);
	});

	it("makes running cost −4 on a Hide and a distracted observer take −4 more (Ghost Mastery)", () => {
		const changes = effectsOf(rulesOf(["ghost-mastery"]), "check", { skill: "sneak", check: "hide", feats: ["Ghost Mastery"] }).tableRows;
		const reading = readDetection("sneak.hide", picks, { changes });
		expect(reading.modifier).toBe(-4 + -4);
		expect(reading.error).toBe(3 + 1);
		expect(reading.observer.modifier).toBe(-4 + -4);
	});

	it("takes away full Speed's penalty on a Hide (Ghost Basics), not on Stealth", () => {
		const rules = rulesOf(["ghost-basics"]);
		expect(effectsOf(rules, "check", { skill: "blend", check: "stealth" }).tableRows).toBeUndefined();
		const changes = effectsOf(rules, "check", { skill: "sneak", check: "hide" }).tableRows;
		expect(readDetection("sneak.hide", [{ group: "movement", row: "fullSpeed" }], { changes }).modifier).toBe(0);
	});

	it("leaves rows no change names alone, and the other detection table", () => {
		const running = [{ group: "movement", row: "running" }];
		const scaled = (changes) => readDetection("sneak.hide", running, { changes }).modifier;
		expect(scaled([])).toBe(-8);
		expect(scaled([{ table: "characterDetection", group: "movement", row: "other", scale: 0 }])).toBe(-8);
		expect(scaled([{ table: "itemDetection", group: "movement", row: "running", scale: 0 }])).toBe(-8);
		expect(scaled([{ table: "characterDetection", group: "movement", scale: 0 }])).toBe(0);
	});

	it("drops the Flat-Footed and Disposition tags and melts into crowds (Mingling feats)", () => {
		const context = { skill: "blend", check: "stealth" };
		expect(effectsOf(rulesOf(["mingling-basics", "mingling-mastery"]), "check", context).dropTags).toEqual(["FLT", "DSP"]);
		expect(effectsOf(rulesOf(["mingling-basics"]), "check", context).crowdSynergy).toBe(true);
		expect(effectsOf(rulesOf(["mingling-mastery", "mingling-supremacy"]), "check", context).crowdInvisible).toBe(50);
	});

	it("asks for the cover or the home turf that makes the hidden invisible", () => {
		expect(asked(rulesOf(["ghost-supremacy"]), "skill", { skill: "sneak", check: "hide" }, "check")).toEqual(["½ scenery cover or better against every observer"]);
		expect(asked(abilityRules("guide", "Master of Camouflage", { classLevel: 10 }), "skill", { skill: "blend", check: "stealth" }, "check"))
			.toEqual(["On your home turf, or in a terrain of your Terrain feats"]);
	});

	it("counts an item stashed on the character 2 Sizes smaller (Concealed Carry)", () => {
		expect(effectsOf(rulesOf(["concealed-carry"]), "check", { skill: "sleightOfHand", check: "stashItemPerson" }).stashSizeSteps).toBe(2);
		expect(stashedSize("S", 2)).toBe("D");
		expect(stashedSize("F", 2)).toBe("N");
		expect(stashedSize("M", 0)).toBe("M");
	});
});

describe("social rules", () => {
	it("cuts the language cap to −5 with Impress/Persuasion (Silver Tongue, p207)", () => {
		expect(effectsOf(rulesOf(["silver-tongue"]), "check", { skill: "impress", check: "persuasion" }).languageCap).toBe(-5);
		expect(effectsOf(rulesOf(["silver-tongue"]), "check", { skill: "impress", check: "influence" }).languageCap).toBeUndefined();
	});

	it("softens worsening shifts, and makes them last the mission at the second stage (No Hard Feelings, p69, p78)", () => {
		const early = effectsOf(abilityRules("con-artist", "No Hard Feelings", { classLevel: 3 }), "actor", {});
		expect(early).toEqual({ worseningCut: 1 });
		const later = effectsOf(abilityRules("politico", "No Hard Feelings", { classLevel: 8 }), "actor", {});
		expect(later).toEqual({ worseningCut: 1, worseningUndone: true });
		expect(softenedShift({ steps: -2 }, { cut: 1 })).toEqual({ steps: -1, lasts: null });
		expect(softenedShift({ steps: -1 }, { cut: 1, undone: true })).toEqual({ steps: 0, lasts: null });
		expect(softenedShift({ steps: -2, lasts: null }, { cut: 1, undone: true })).toEqual({ steps: -1, lasts: "mission" });
		expect(softenedShift({ steps: -2, lasts: "scene" }, { undone: true })).toEqual({ steps: -2, lasts: "scene" });
		expect(softenedShift({ steps: 2 }, { cut: 1, undone: true })).toEqual({ steps: 2, lasts: null });
	});

	it("undoes a softened worsening as the mission ends", () => {
		const moved = moveDisposition({ grade: "friendly" }, { steps: -1, lasts: "mission" }).entry;
		expect(moved.grade).toBe("intrigued");
		expect(newMissionDisposition(moved).grade).toBe("friendly");
	});

	it("holds an improvement to its best grade (Doublespeak, p35)", () => {
		expect(cappedSteps("friendly", 1, "supportive")).toBe(1);
		expect(cappedSteps("supportive", 1, "supportive")).toBe(0);
		expect(cappedSteps("helpful", 1, "supportive")).toBe(0);
		expect(cappedSteps("supportive", -1, "supportive")).toBe(-1);
		expect(cappedSteps("neutral", 2, null)).toBe(2);
	});

	it("writes Doublespeak as a free action for 1 action die, either way, for the scene, toward the team", () => {
		const [rule] = abilityRules("faceman", "Doublespeak");
		expect(rule).toMatchObject({ kind: "action", time: "free", dice: 1, shift: 1, shiftLasts: "scene", shiftTeam: true, shiftEither: true, shiftCap: "supportive" });
		expect(ruleProblems(rule)).toEqual([]);
		expect(ruleProblems({ ...rule, shiftCap: "smitten" })).toEqual(["unknown grade smitten"]);
		expect(ruleProblems({ ...rule, shiftLasts: "round" })).toEqual(["odd shift duration round"]);
	});
});

describe("Night Training (p209)", () => {
	it("asks whether an Ambush was planned at night", () => {
		expect(asked(rulesOf(["night-training"]), "skill", { skill: "tactics", check: "ambush" })).toEqual(["Planned at night or in darkness"]);
	});
});
