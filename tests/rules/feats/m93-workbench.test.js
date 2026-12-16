/**
 * M93: the workbench. Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { abilitySource, sourceRules, weaponDescriptor } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { shredCovers } from "../../../module/rules/conflicts.js";
import { shredIdentities } from "../../../module/rules/conflict-play.js";
import { codeProgress } from "../../../module/rules/codes.js";
import { miniatureChanges } from "../../../module/rules/gadgets.js";
import { codeRequestCaliber, powerCutFor, requestFeatures } from "../../../module/rules/gear-feats.js";
import { LIMITED_SOURCES, MISSION_SOURCES } from "../../../module/rules/gear.js";
import {
	ARMOR_TABLE, ASSEMBLED_ERROR, assemblyCaliberMax, assemblyMinutes, assemblyRefusal, assemblyService, assemblyTable, assemblyTableCount, codeWriteLimit, fieldTestOptions, miniatureFits,
	miniatureOversize, securityRating, stripParts, testCut
} from "../../../module/rules/workbench.js";
import { effectsOf, rulesOf, total } from "./feat-data.js";

const PACKS = new URL("../../../packs/src/", import.meta.url);

/** One class ability's rules, as an agent holding it at a stage would have them. */
function abilityRules(cls, name, { numeral = 1, classLevel = 5, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(new URL(`classes/${cls}.json`, PACKS), "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options: [], numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [] }));

describe("M93 the packs: no notes left", () => {
	it("leaves Cryptographer, Micro-Miniaturized and the six class abilities no note, and every rule passes", () => {
		for (const file of ["cryptographer", "micro-miniaturized"]) {
			const rules = rulesOf([file]);
			expect(notes(rules), file).toEqual([]);
			expect(problems(rules), file).toEqual([]);
		}
		for (const [cls, name] of [
			["hacker", "Custom 'Ware"], ["hacker", "Master Key"], ["illuminatus", "Permanent Record"], ["inventor", "Field Test"], ["inventor", "Assembly"],
			["inventor", "Smartgun"], ["inventor", "Edison"]
		]) {
			const rules = abilityRules(cls, name, { classLevel: 10, context: { startingDice: 3 } });
			expect(notes(rules), name).toEqual([]);
			expect(problems(rules), name).toEqual([]);
		}
	});
});

describe("M93 Field Test (Inventor, p77)", () => {
	it("is an Intel Phase action once a mission, with the class level", () => {
		const [rule] = abilityRules("inventor", "Field Test", { classLevel: 4 });
		expect([rule.kind, rule.fieldTest, rule.intelPhase, rule.value, rule.uses]).toEqual(["action", true, true, 4, { per: "mission", max: 1 }]);
	});

	it("puts 1 pick under test at −1, and from Level 7 2 picks at −1 or 1 at −2", () => {
		expect(fieldTestOptions(2)).toEqual([{ key: "one", picks: 1, cut: 1 }]);
		expect(fieldTestOptions(7)).toEqual([{ key: "two", picks: 2, cut: 1 }, { key: "deep", picks: 1, cut: 2 }]);
	});

	it("lasts the mission it was put under test in", () => {
		expect(testCut({ mission: "3", cut: 2 }, "3")).toBe(2);
		expect(testCut({ mission: "3", cut: 2 }, "4")).toBe(0);
		expect(testCut(null, "3")).toBe(0);
	});

	it("takes only picks requested in the Intel Phase", () => {
		expect(LIMITED_SOURCES).toEqual(["mission", "team", "request", "reputation", "bundle"]);
	});
});

describe("M93 Assembly and Edison (Inventor, p77–78)", () => {
	it("is a once-a-session action with the class level", () => {
		const [rule] = abilityRules("inventor", "Assembly", { classLevel: 5 });
		expect([rule.assemble, rule.value, rule.uses]).toEqual([true, 5, { per: "session", max: 1 }]);
	});

	it("reaches 1 table at Level 3 and 1 more at 5, 7 and 9", () => {
		expect([2, 3, 4, 5, 7, 9, 10].map(assemblyTableCount)).toEqual([0, 1, 1, 2, 3, 4, 4]);
	});

	it("builds Medium or smaller picks of Caliber ½ the class level, a Reserve Common Item a Caliber", () => {
		expect(assemblyCaliberMax(5)).toBe(3);
		const builder = { classLevel: 5, items: 2 };
		expect(assemblyRefusal({ caliber: 2, size: "M" }, builder)).toBeNull();
		expect(assemblyRefusal({ caliber: 1, size: "L" }, builder)).toBe("size");
		expect(assemblyRefusal({ caliber: 4, size: "S" }, { classLevel: 5, items: 9 })).toBe("caliber");
		expect(assemblyRefusal({ caliber: 3, size: "" }, builder)).toBe("items");
	});

	it("builds nothing bigger than Medium, nor a service or a place with no Size (F-319, p77, p240)", () => {
		const builder = { classLevel: 10, items: 9 };
		// A light tank is Large, read from a vehicle's "L (2×4)" (itemSize).
		expect(assemblyRefusal({ caliber: 3, size: "L" }, builder)).toBe("size");
		expect(assemblyRefusal({ caliber: 3, size: "", service: true }, builder), "a 5-star hotel").toBe("size");
		expect(assemblyRefusal({ caliber: 3, size: "", service: false }, builder), "armor, with no Size printed").toBeNull();
		const service = (entry) => assemblyService({ type: "gear", ...entry });
		expect(service({ category: "R" }), "a Resource").toBe(true);
		expect(service({ category: "S", pickKind: "lodging" }), "lodging").toBe(true);
		expect(service({ category: "T", resourceKind: "pardon" }), "legal help").toBe(true);
		expect(service({ category: "T", pickKind: "coverIdentity" }), "a cover identity").toBe(true);
		expect(service({ category: "T", pickKind: "poison" }), "a poison is a thing").toBe(false);
		expect(service({ category: "E" }), "software").toBe(false);
		expect(assemblyService({ type: "armor" })).toBe(false);
	});

	it("names Table 4.7's gear tables, not the compendiums' Caliber, supplement or included-items folders (F-320, p225)", () => {
		const supplements = ["Dragon's Fury", "This Is My Rifle"];
		expect(assemblyTable(["Caliber III"], { supplements, fallback: ARMOR_TABLE }), "the armor is one table").toBe("Armor and Protective Gear");
		expect(assemblyTable(["Included Items"], { supplements, fallback: ARMOR_TABLE }), "what comes with other picks").toBeNull();
		expect(assemblyTable(["Dragon's Fury", "Squad Automatic Weapons (SAW)"], { supplements })).toBe("Squad Automatic Weapons");
		expect(assemblyTable(["This Is My Rifle", "Caliber IV"], { supplements }), "left to its category's table").toBeNull();
		expect(assemblyTable(["Heavy Ground Vehicles", "Trailers"], { supplements })).toBe("Heavy Ground Vehicles");
		expect(assemblyTable(["Electronic", "Reputation/Net Worth Only"], { supplements })).toBe("Electronic");
	});

	it("takes the Request DC in minutes, half with Edison (rounded down, at least 1)", () => {
		expect(assemblyMinutes(3)).toBe(30);
		expect(assemblyMinutes(3, { half: true })).toBe(15);
		expect(effectsOf(abilityRules("inventor", "Edison", { classLevel: 10 }), "actor", {}).assemblyHalfTime).toBe(true);
	});

	it("strips for ½ the Caliber in Common Items (at least 1), taking the Request DC in minutes", () => {
		expect(stripParts(1)).toEqual({ items: 1, minutes: 10 });
		expect(stripParts(5)).toEqual({ items: 2, minutes: 50 });
	});

	it("is mission gear outside the Caliber and Tools limits, with +2 error range", () => {
		expect(MISSION_SOURCES).toContain("assembly");
		expect(ASSEMBLED_ERROR).toBe(2);
	});
});

describe("M93 Smartgun (Inventor, p78)", () => {
	const rules = abilityRules("inventor", "Smartgun", { classLevel: 8, context: { careerLevel: 12, bab: 8 } });
	const weapon = (system) => weaponDescriptor({ category: "servicePistol", sizeCategory: "S", ...system }, { name: "Pistol", id: "w1" });

	it("counts the career level as the base attack bonus with a weapon assembled or under test", () => {
		expect(total(rules, "attack", { weapon: weapon({ underTest: 1 }) })).toBe(4);
		expect(total(rules, "attack", { weapon: weapon({ assembled: true }) })).toBe(4);
		expect(total(rules, "attack", { weapon: weapon({}) })).toBe(0);
	});

	it("not with a tactical weapon or one larger than Medium", () => {
		expect(total(rules, "attack", { weapon: weapon({ category: "gpmg", underTest: 1 }) })).toBe(0);
		expect(total(rules, "attack", { weapon: weapon({ sizeCategory: "L", underTest: 1 }) })).toBe(0);
	});
});

describe("M93 Cryptographer (p210) and Master Key (p38)", () => {
	it("writes codes 2 lower: a critical success reaches 2 Challenges past the computer, 10 at most", () => {
		expect(effectsOf(rulesOf(["cryptographer"]), "actor", {}).codeWriteCut).toBe(2);
		expect(codeWriteLimit(3, 2)).toBe(5);
		expect(codeWriteLimit(9, 2)).toBe(10);
		expect(codeWriteLimit(null, 2)).toBeNull();
		const checks = [{ kind: "new", result: 30, tier: "success" }, { kind: "new", result: 30, tier: "criticalSuccess" }];
		expect(codeProgress(checks, { power: 2 }).results).toHaveLength(2);
		expect(codeProgress(checks, { power: codeWriteLimit(2, 2) }).results).toHaveLength(3);
	});

	it("counts only codes lower for a Request; Master Key counts software too", () => {
		const crypto = requestFeatures(effectsOf(rulesOf(["cryptographer"]), "request", {}));
		expect([powerCutFor(crypto, "code"), powerCutFor(crypto, "software")]).toEqual([2, 0]);
		const key = requestFeatures(effectsOf(abilityRules("hacker", "Master Key", { numeral: 2, classLevel: 11 }), "request", {}));
		expect([powerCutFor(key, "code"), powerCutFor(key, "software")]).toEqual([2, 2]);
		expect(codeRequestCaliber("software", 3, powerCutFor(crypto, "software"))).toBe(3);
	});
});

describe("M93 Micro-Miniaturized (p199)", () => {
	it("counts each Mechanism 1 Size smaller", () => {
		expect(effectsOf(rulesOf(["micro-miniaturized"]), "actor", {}).mechanismSizeCut).toBe(1);
	});

	it("fits a miniature gear pick 1 Size bigger than its Housing, or 2 with the feat (p281)", () => {
		expect(miniatureFits("T", "S")).toBe(true);
		expect(miniatureFits("T", "M")).toBe(false);
		expect(miniatureFits("T", "M", 1)).toBe(true);
		expect(miniatureFits("", "M")).toBe(true);
	});

	it("adds Recoil only while the pick is still bigger once counted smaller", () => {
		const changes = miniatureChanges({ key: "gearPickMiniature", housingSize: "T", itemSize: "S" });
		expect(changes.recoil).toBe(5);
		expect(miniatureOversize(changes.housingSize, changes.itemSize, 1)).toBe(0);
		expect(miniatureOversize("T", "M", 1)).toBe(1);
	});
});

describe("M93 Custom 'Ware (Hacker, p37–38)", () => {
	it("loads only in the Intel Phase", () => {
		const [rule] = abilityRules("hacker", "Custom 'Ware", { context: { startingDice: 3 } });
		expect([rule.intelPhase, rule.value, rule.boostItem]).toEqual([true, 3, { kind: "computer", per: "mission" }]);
	});

	it("defends with security software of the computer's Power Rating, or the GC's if higher", () => {
		expect(securityRating(5, 8)).toBe(8);
		expect(securityRating(9, 8)).toBe(9);
		expect(securityRating(5, null)).toBe(5);
		expect(securityRating(null, 12)).toBe(10);
	});
});

describe("M93 Permanent Record (Illuminatus, p76)", () => {
	it("takes the Wisdom modifier (at least 1) more off with a Shred", () => {
		const effects = (wis) => effectsOf(abilityRules("illuminatus", "Permanent Record", { classLevel: 2, context: { mod: { wis } } }), "actor", {});
		expect(effects(3).coverCut).toBe(3);
		expect(effects(0).coverCut).toBe(1);
		expect(shredCovers([4, 6], 1)).toEqual({ covers: [3, 6], blown: 0 });
		expect(shredCovers([4, 6], 1, 2)).toEqual({ covers: [1, 6], blown: 0 });
		expect(shredCovers([2, 6], 1, 2)).toEqual({ covers: [5], blown: 1 });
		expect(shredIdentities([{ id: "a", rating: 2 }, { id: "b", rating: 6 }], 1, 2))
			.toEqual([{ id: "a", from: 2, to: 0, blown: true }, { id: "b", from: 6, to: 5, blown: false }]);
	});
});
