/**
 * M103: what checks take and cost. Simply Irresistible's halved time was already a rule (p207), so its note goes; the
 * Remote tag's −6 from afar, which Media Personality makes −4 (Advocate's Small Steps, p33, p103); and Friends in Low
 * Places' cut to a Canvass Area's money (Guide, p74–75). Each rule is read from the packs and held to its page, and the
 * notes still left are kept to what the system can't read.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { REMOTE_PENALTY, remotePenalty } from "../../../module/rules/check-tags.js";
import { cutTime, ruleTimes } from "../../../module/rules/check-time.js";
import { checkTime } from "../../../module/rules/checks.js";
import { CHECKS } from "../../../module/rules/checks-table.js";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { DC_TABLES, cardReading, costCutOf, cutCost, readTable } from "../../../module/rules/dc-tables.js";
import { heldAbilities, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");
const classDoc = (name) => CLASSES.find((entry) => entry.name === name);

/** A character with levels in one class and the options picked, as module/rules/agent.js reads them. */
function abilityRules(name, level, { picks = [] } = {}) {
	const doc = classDoc(name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }), {});
}

/** The rules of one class ability, with the option names its rules may carry. */
function abilityDefinition(className, abilityName) {
	const ability = classDoc(className).system.abilities.find((entry) => entry.name === abilityName);
	return { rules: ability.rules, options: (ability.options ?? []).map((option) => option.key) };
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note");

/** The check's time with its rules' effects, as module/actions/check.js passes them (ruleTimes). */
const timed = (time, effects) => checkTime(time, ruleTimes(effects, { take10Time: 2, factor: 1 }));

describe("M103 Simply Irresistible's time (p207)", () => {
	it("halves Impress and Networking checks, rounded down to 1 round at least, so its note is gone", () => {
		const rules = rulesOf(["simply-irresistible"]);
		expect(notes(rules)).toEqual([]);
		for (const rule of rules) expect(ruleProblems(rule), rule.id).toEqual([]);
		for (const skill of ["impress", "networking"]) expect(effectsOf(rules, "check", { skill }).timeScale).toBe(0.5);
		expect(effectsOf(rules, "check", { skill: "bluff" }).timeScale).toBeUndefined();
		const networking = effectsOf(rules, "check", { skill: "networking", check: "endorsement" });
		// Endorsement's hour (p146) becomes 30 minutes; a minute, 5 rounds; a round stays a round.
		expect(timed(CHECKS.find((row) => row.key === "endorsement").time, networking)).toMatchObject({ count: 30, unit: "minute" });
		expect(cutTime({ count: 1, unit: "minute" }, 0.5)).toEqual({ count: 5, unit: "full" });
		expect(cutTime({ count: 3, unit: "full" }, 0.5)).toEqual({ count: 1, unit: "full" });
		expect(cutTime({ count: 1, unit: "full" }, 0.5)).toEqual({ count: 1, unit: "full" });
	});

	it("costs opponents 1 die less to activate its errors on the penalized checks, at least 1 (F-097)", () => {
		const rules = rulesOf(["simply-irresistible"]);
		expect(effectsOf(rules, "check", { skill: "falsify", check: "disguise" }).errorCostCut).toBe(1);
		expect(effectsOf(rules, "check", { skill: "blend", check: "stealth" }).errorCostCut).toBe(1);
		expect(effectsOf(rules, "check", { skill: "blend", conflict: { type: "manhunt", role: "prey" } }).errorCostCut).toBe(1);
		expect(effectsOf(rules, "check", { skill: "impress", check: "influence" }).errorCostCut).toBeUndefined();
		// A prey's Stealth check in a manhunt meets both of its rules, and still costs 1 die less, not 2 (p207).
		expect(effectsOf(rules, "check", { skill: "blend", check: "stealth", conflict: { type: "manhunt", role: "prey" } }).errorCostCut).toBe(1);
	});
});

describe("M103 the Remote tag (p103) and Media Personality (p33)", () => {
	it("costs −6 from afar, or a rule's smaller penalty, never more nor a bonus", () => {
		expect(REMOTE_PENALTY).toBe(-6);
		expect(remotePenalty(undefined)).toBe(-6);
		expect(remotePenalty(-4)).toBe(-4);
		expect(remotePenalty(-8)).toBe(-6);
		expect(remotePenalty(2)).toBe(0);
		expect(remotePenalty("x")).toBe(-6);
	});

	it("is a tag of the social checks that may work through media or go-betweens", () => {
		const remote = CHECKS.filter((row) => row.tags.includes("RMT")).map((row) => `${row.skill}.${row.key}`);
		expect(remote).toEqual(expect.arrayContaining(["impress.persuasion", "networking.endorsement", "networking.mediation"]));
	});

	it("Media Personality is the option's −4, not a note (p33)", () => {
		const { rules, options } = abilityDefinition("Advocate", "Small Steps");
		const media = rules.filter((rule) => rule.option === "mediaPersonality");
		expect(notes(media)).toEqual([]);
		for (const rule of media) expect(ruleProblems(rule, { options }), rule.id).toEqual([]);
		const held = abilityRules("Advocate", 20, { picks: [{ ability: abilityKey("Small Steps"), option: "mediaPersonality" }] });
		expect(effectsOf(held, "check", { skill: "impress", check: "persuasion" }).remotePenalty).toBe(-4);
		expect(remotePenalty(effectsOf(held, "check", { skill: "networking", check: "endorsement" }).remotePenalty)).toBe(-4);
		// Without the option, the tag's own −6.
		const plain = abilityRules("Advocate", 20, { picks: [{ ability: abilityKey("Small Steps"), option: "charm" }] });
		expect(effectsOf(plain, "check", { skill: "impress" }).remotePenalty).toBeUndefined();
	});
});

describe("M103 a cut to a check's money (Friends in Low Places, p74–75)", () => {
	it("rounds down, to the minimum at least, and never above what it was", () => {
		expect(cutCost(500, 0.5, 10)).toBe(250);
		expect(cutCost(125, 0.1, 10)).toBe(12);
		expect(cutCost(30, 0.1)).toBe(3);
		expect(cutCost(20, 0.1, 10)).toBe(10);
		expect(cutCost(5, 0.5, 10)).toBe(5);
		expect(cutCost(500, 1, 10)).toBe(500);
		expect(cutCost(null, 0.5, 10)).toBe(null);
	});

	it("is read from the rule effects only when they cut", () => {
		expect(costCutOf({ costScale: 0.25, costMin: 10 })).toEqual({ scale: 0.25, min: 10 });
		expect(costCutOf({ costScale: 0.5 })).toEqual({ scale: 0.5 });
		expect(costCutOf({ costScale: 1 })).toBe(null);
		expect(costCutOf({})).toBe(null);
		expect(costCutOf(null)).toBe(null);
	});

	it("cuts a Canvass Area's money by stage, $10 at least, and leaves the note behind", () => {
		const scales = [[1, 0.5], [5, 0.25], [9, 0.1]];
		for (const [level, scale] of scales) {
			const effects = effectsOf(abilityRules("Guide", level), "check", { skill: "investigation", check: "canvassArea" });
			expect(effects.costScale, `level ${level}`).toBeCloseTo(scale);
			expect(effects.costMin).toBe(10);
		}
		expect(effectsOf(abilityRules("Guide", 9), "check", { skill: "streetwise", check: "blackMarket" }).costScale).toBeUndefined();
		const { rules } = abilityDefinition("Guide", "Friends in Low Places");
		expect(notes(rules)).toEqual([]);
		for (const rule of rules) expect(ruleProblems(rule), rule.id).toEqual([]);
	});

	it("leaves a table's cost after its factors, and tells the cost before the cut", () => {
		const picks = [{ group: "area", row: "open" }, { group: "information", row: "rumors" }, { group: "risk", row: "none" }];
		const plain = readTable(DC_TABLES.canvassArea, picks);
		expect([plain.cost, plain.fullCost]).toEqual([125, 125]);
		const effects = effectsOf(abilityRules("Guide", 9), "check", { skill: "investigation", check: "canvassArea" });
		const cut = readTable(DC_TABLES.canvassArea, picks, { costCut: costCutOf(effects) });
		expect([cut.cost, cut.fullCost]).toEqual([12, 125]);
		// The extra money spent counts in the cut too: two spends of $125 more, 1/2 of $375.
		const spent = readTable(DC_TABLES.canvassArea, [...picks, { group: "spending", row: "extraMoney", count: 2 }], { costCut: { scale: 0.5, min: 10 } });
		expect(spent.cost).toBe(187);
		// The card reads the cut it was rolled with.
		expect(cardReading({ dcTable: { name: "canvassArea", picks, costCut: { scale: 0.25, min: 10 } } }, "canvassArea").cost).toBe(31);
		// A confined area's $20 at no risk ($5) is under the $10 minimum already: the cut leaves it.
		const small = [{ group: "area", row: "confined" }, { group: "information", row: "rumors" }, { group: "risk", row: "none" }];
		expect(readTable(DC_TABLES.canvassArea, small, { costCut: { scale: 0.5, min: 10 } }).cost).toBe(5);
	});
});

describe("M103 the notes left to the GC", () => {
	it("keeps Faceless', Fire-Team Mastery's, Plausible Deniability's, Cover-Up's and Connected's notes", () => {
		for (const file of ["faceless", "fire-team-mastery"]) expect(notes(rulesOf([file])), file).toHaveLength(1);
		expect(notes(abilityDefinition("Illuminatus", "Plausible Deniability").rules)).toHaveLength(1);
		// Cover-Up plays itself from M126 (module/actions/gc-asked-abilities.js).
		expect(notes(abilityDefinition("Advocate", "Small Steps").rules).map((rule) => rule.id)).toEqual([]);
		expect(notes(abilityDefinition("Explorer", "Connected").rules)).toHaveLength(1);
	});

	it("Faceless lengthens the research checks aimed at the holder 3 times (p197)", () => {
		const rules = rulesOf(["faceless"]);
		for (const check of ["research", "canvassArea"]) {
			expect(ruleEffects(rules, "against", { skill: "investigation", check }).effects.aimedTime).toBe(3);
		}
	});
});
