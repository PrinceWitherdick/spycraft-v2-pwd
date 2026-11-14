import { describe, expect, it } from "vitest";
import { derivedModifiers, effectsOf, rulesOf, total } from "./feat-data.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { armedWith, lentQualities, withLentQualities } from "../../../module/rules/feat-rules.js";

const weapon = (sub, extra = {}) => ({ kind: "melee", sub, hands: 1, melee: true, ranged: false, qualities: [], ...extra });
const axe = weapon("AX");
const rapier = weapon("SW", { qualities: ["FIN", "KEN"] });
const broadsword = weapon("SW");
const greatSword = weapon("SW", { hands: 2 });

describe("Melee Combat feats (p178–182)", () => {
	it("Axe Basics: AP (2) with an axe, and Chop! adds +3, +3 and takedown (p178)", () => {
		const rules = rulesOf(["axe-basics"]);
		expect(effectsOf(rules, "attack", { weapon: axe, trick: "none" }).addQualities).toEqual(["AP (2)"]);
		expect(effectsOf(rules, "attack", { weapon: axe, trick: "chop" }).addQualities).toEqual(["AP (2)", "TKD"]);
		expect(total(rules, "attack", { weapon: axe, trick: "chop" })).toBe(3);
		expect(total(rules, "damage", { weapon: axe, trick: "chop" })).toBe(3);
		expect(rules.find((rule) => rule.key === "chop").time).toBe("full");
	});

	it("Menacing Stance adds 2 stress to every melee attack (p178)", () => {
		const rules = rulesOf(["axe-basics"]);
		expect(effectsOf(rules, "attack", { weapon: axe, stance: "menacingStance" }).followUpDamage).toEqual({ formula: "2", types: ["stress"] });
		expect(effectsOf(rules, "attack", { weapon: axe, stance: "" }).followUpDamage).toBeUndefined();
	});

	it("Fencing Basics needs a 1-handed finesse sword; Sword Basics' Impale is for one without (p180, p182)", () => {
		const rules = rulesOf(["fencing-basics"]);
		expect(total(rules, "attack", { weapon: rapier, action: "disarm" })).toBe(2);
		expect(total(rules, "attack", { weapon: broadsword, action: "disarm" })).toBe(0);
		expect(rules.find((rule) => rule.key === "sideStance").speedMax).toBe(20);
		expect(derivedModifiers(rules, { stance: "sideStance" }).defense).toBe(-1);
	});

	it("Finesse Basics lends a 1-handed melee weapon finesse, which Fencing Basics sees and Sword Basics' sweep doesn't (p180, p182; M105)", () => {
		const finesse = rulesOf(["finesse-basics"]);
		expect(lentQualities(finesse, broadsword)).toEqual(["FIN"]);
		expect(lentQualities(finesse, rapier)).toEqual([]);
		expect(lentQualities(finesse, greatSword)).toEqual([]);
		const lent = withLentQualities(broadsword, finesse);
		expect(lent.qualities).toEqual(["FIN"]);
		const fencing = rulesOf(["fencing-basics"]);
		expect(total(fencing, "attack", { weapon: lent, action: "disarm" })).toBe(2);
		const sweep = rulesOf(["sword-basics"]).find((rule) => rule.id === "sweep");
		expect(matchWhen(sweep.when, { weapon: broadsword })).toBe(true);
		expect(matchWhen(sweep.when, { weapon: lent })).toBe(false);
		// A weapon held ready counts it too, for Fencing Basics' Feint (armedWith).
		const sword = { id: "s", name: "Sword", system: { category: "edged", subCategory: "SW", hands: 1, ready: "drawn", carried: true, qualityList: [] } };
		expect(armedWith([sword], { rules: finesse })[0]?.qualities ?? []).toContain("FIN");
	});

	it("Great Sword Basics' Defense needs a 2-handed sword carried and a melee attacker (p181)", () => {
		const rules = rulesOf(["great-sword-basics"]);
		expect(total(rules, "defense", { armed: [greatSword], weapon: { melee: true } })).toBe(2);
		expect(total(rules, "defense", { armed: [greatSword], weapon: { melee: false } })).toBe(0);
		expect(total(rules, "defense", { armed: [broadsword], weapon: { melee: true } })).toBe(0);
	});

	it("Cleave Mastery widens the threat range only against standard characters (p179)", () => {
		const rules = rulesOf(["cleave-mastery"]);
		expect(total(rules, "attack", { weapon: axe, target: { special: false } }, "threat")).toBe(1);
		expect(total(rules, "attack", { weapon: axe, target: { special: true } }, "threat")).toBe(0);
	});

	it("Finesse Mastery and Supremacy add up to +2 threat, and Supremacy cheapens criticals (p180)", () => {
		const rules = rulesOf(["finesse-mastery", "finesse-supremacy"]);
		expect(total(rules, "attack", { weapon: axe }, "threat")).toBe(2);
		expect(effectsOf(rules, "attack", { weapon: axe }).critCost).toBe(-1);
	});

	it("Dueling Mastery's +1 Defense needs a melee weapon carried (p180)", () => {
		const rules = rulesOf(["dueling-mastery"]);
		expect(derivedModifiers(rules, { armed: [axe] }).defense).toBe(1);
		expect(derivedModifiers(rules, { armed: [] }).defense).toBeUndefined();
	});
});
