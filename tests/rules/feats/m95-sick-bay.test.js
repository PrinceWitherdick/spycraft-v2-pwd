/**
 * M95: patch-ups and pathogens. Each rule is read from the packs and held to its page.
 */
import { describe, expect, it } from "vitest";
import { CONTAGIONS } from "../../../module/rules/contagions.js";
import { pickFeatures } from "../../../module/rules/gear-feats.js";
import { fitPossessions, possessionFit } from "../../../module/rules/gear.js";
import { gearKindOf } from "../../../module/rules/gear-kinds.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { COMBAT_ERROR } from "../../../module/rules/medicine.js";
import {
	DISEASE_SAMPLES, averageOf, diseaseSampleOptions, firstAidCareerLevel, hasFirstAidKit, lowestEffect, makerExposure, medicineCombatError
} from "../../../module/rules/sick-bay.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [] }));

describe("M95 the packs: no notes left", () => {
	it("leaves Bandage, Disease Basics and Poison Basics no note, and every rule passes", () => {
		for (const file of ["bandage", "disease-basics", "poison-basics"]) {
			const rules = rulesOf([file]);
			expect(notes(rules), file).toEqual([]);
			expect(problems(rules), file).toEqual([]);
		}
	});
});

describe("M95 Bandage (p174)", () => {
	it("halves Medicine's error range in combat: +1 for First Aid and Stabilize, +3 for Surgery", () => {
		const effects = effectsOf(rulesOf(["bandage"]), "actor", {});
		expect(effects.firstAidLevel).toBe(true);
		expect(effects.medicineCombatHalf).toBe(true);
		expect(COMBAT_ERROR).toEqual({ firstAid: 2, stabilize: 2, surgery: 6 });
		expect(medicineCombatError("firstAid", { inCombat: true, halved: true })).toBe(1);
		expect(medicineCombatError("stabilize", { inCombat: true, halved: true })).toBe(1);
		expect(medicineCombatError("surgery", { inCombat: true, halved: true })).toBe(3);
		expect(medicineCombatError("surgery", { inCombat: true })).toBe(6);
		expect(medicineCombatError("firstAid", { inCombat: false, halved: true })).toBe(0);
	});

	it("adds the healer's career level to the patient's only with a first aid kit", () => {
		expect(firstAidCareerLevel({ patient: 3, healer: 6, bandage: true, kit: true })).toBe(9);
		expect(firstAidCareerLevel({ patient: 3, healer: 6, bandage: true, kit: false })).toBe(3);
		expect(firstAidCareerLevel({ patient: 3, healer: 6, bandage: false, kit: true })).toBe(3);
		expect(firstAidCareerLevel({ healer: 4, bandage: true, kit: true })).toBe(5);
	});

	it("reads a first aid kit from the loadout's kits, and takes an NPC to have one", () => {
		expect(hasFirstAidKit({ "First Aid Kit": 0 })).toBe(true);
		expect(hasFirstAidKit({ "first aid kit": -1 })).toBe(true);
		expect(hasFirstAidKit({ "Surgery Kit": 1 })).toBe(false);
		expect(hasFirstAidKit(undefined)).toBe(false);
		expect(hasFirstAidKit({}, { npc: true })).toBe(true);
	});
});

describe("M95 a contagion's maker (p154, p157)", () => {
	it("averages dice formulas", () => {
		expect(averageOf("1")).toBe(1);
		expect(averageOf("1d8")).toBe(4.5);
		expect(averageOf("2d6")).toBe(7);
		expect(averageOf("1d6 + 2")).toBe(5.5);
	});

	it("takes the secondary phase's lowest damage, the first listed on a tie", () => {
		const anthrax = lowestEffect(CONTAGIONS["disease.anthrax"].secondary.effect);
		expect(anthrax.attributes).toEqual([{ attribute: "con", amount: "1d8", permanent: "none" }]);
		expect(anthrax.lethal).toBeNull();
		expect(lowestEffect(CONTAGIONS["basic.lethalPoison"].secondary.effect)).toMatchObject({ attributes: [], lethal: "2d6" });
		// Permanent damage stays permanent (Table 4.70's ††).
		expect(lowestEffect(CONTAGIONS["basic.radiationPoison"].secondary.effect).attributes).toEqual([{ attribute: "con", amount: "1d2", permanent: "all" }]);
		// An invented contagion's lethal effects are joined into one formula: the lowest of them.
		expect(lowestEffect({ attributes: [{ attribute: "str", amount: "1d8", permanent: "none" }], condition: null, conditions: [], lethal: "2d6 + 1d4" }))
			.toEqual({ attributes: [], condition: null, conditions: [], lethal: "1d4" });
	});

	it("brings the lowest-grade condition when the phase deals no damage", () => {
		expect(lowestEffect(CONTAGIONS["basic.knockoutPoison"].secondary.effect).condition).toMatchObject({ id: "unconscious" });
		const invented = { attributes: [], condition: null, lethal: null, conditions: [{ id: "stunned", duration: "1d6", unit: "round" }, { id: "fatigued", duration: null, unit: null }] };
		expect(lowestEffect(invented).condition).toEqual({ id: "fatigued", duration: null, unit: null });
		expect(lowestEffect({ attributes: [], condition: null, conditions: [], lethal: null })).toBeNull();
		expect(lowestEffect(null)).toBeNull();
	});

	it("exposes the maker of a disease or poison on an error, unless Disease or Poison Basics keeps them safe", () => {
		expect(makerExposure({ type: "known", kind: "disease" })).toBe("exposed");
		expect(makerExposure({ type: "contagion", kind: "poison", safe: ["disease"] })).toBe("exposed");
		expect(makerExposure({ type: "contagion", kind: "poison", safe: ["poison"] })).toBe("safe");
		expect(makerExposure({ type: "structure", kind: undefined })).toBeNull();
		expect(effectsOf(rulesOf(["disease-basics"]), "actor", {}).labSafe).toEqual(["disease"]);
		expect(effectsOf(rulesOf(["poison-basics"]), "actor", {}).labSafe).toEqual(["poison"]);
		expect(effectsOf(rulesOf(["disease-basics", "poison-basics"]), "actor", {}).labSafe).toEqual(["disease", "poison"]);
	});
});

describe("M95 Disease Basics' sample (p210, Table 3.2)", () => {
	it("opens each row's diseases from its career level", () => {
		expect(diseaseSampleOptions(1)).toEqual(["disease.chickenpox", "disease.cold", "disease.eColi", "disease.minorInfection"]);
		expect(diseaseSampleOptions(4)).toContain("disease.influenza");
		expect(diseaseSampleOptions(6)).not.toContain("disease.pneumonia");
		expect(diseaseSampleOptions(19)).toHaveLength(12);
		expect(diseaseSampleOptions(0)).toEqual([]);
		for (const row of DISEASE_SAMPLES) for (const key of row.keys) expect(CONTAGIONS[`disease.${key}`], key).toBeDefined();
	});

	it("gives a disease sample Possession pick and the action that takes one", () => {
		const rules = rulesOf(["disease-basics"]);
		expect(pickFeatures(effectsOf(rules, "picks", {}), 7).kindPossessions).toEqual([{ count: 1, caliber: 3, kind: "diseaseSample" }]);
		expect(rules.find((rule) => rule.kind === "action")).toMatchObject({ key: "diseaseSample", diseaseSample: true });
	});

	it("fits a sample into that pick, and nothing else into it", () => {
		const sample = possessionFit({ caliber: 1, itemKind: gearKindOf("", "Disease sample, influenza").itemKind });
		expect(fitPossessions([{ count: 1, caliber: 3, kind: "diseaseSample" }], [sample])).toMatchObject({ unplaced: 0, slots: [{ used: 1 }] });
		expect(fitPossessions([{ count: 1, caliber: 3, kind: "diseaseSample" }], [possessionFit({ caliber: 1, itemKind: "bug" })]).unplaced).toBe(1);
	});
});
