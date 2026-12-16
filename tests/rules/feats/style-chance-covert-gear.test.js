import { describe, expect, it } from "vitest";
import { actionDiceFormula } from "../../../module/rules/action-dice.js";
import { reactionTriggered, rollModifiers } from "../../../module/rules/feat-rules.js";
import { stackModifiers } from "../../../module/rules/modifiers.js";
import { checkPrerequisites } from "../../../module/rules/prerequisites.js";
import { derivedModifiers, effectsOf, grantsOf, rulesOf, total } from "./feat-data.js";

describe("Style feats (p203–207)", () => {
	it("The Look's synergies replace Gorgeous', and Simply Irresistible's replace both (p205, p207)", () => {
		const impress = { skill: "impress", check: "influence" };
		expect(total(rulesOf(["gorgeous"]), "skill", impress)).toBe(2);
		expect(total(rulesOf(["gorgeous", "the-look"]), "skill", impress)).toBe(4);
		expect(total(rulesOf(["gorgeous", "the-look", "simply-irresistible"]), "skill", impress)).toBe(6);
		expect(total(rulesOf(["gorgeous", "the-look"]), "skill", { skill: "blend", check: "stealth" })).toBe(-2);
		expect(total(rulesOf(["gorgeous", "the-look"]), "skill", { skill: "blend", check: "stealth" }, "error")).toBe(1);
	});

	it("Too Ugly To Die gives DR 2/— and −4 with Blend and Networking (p207)", () => {
		const rules = rulesOf(["too-ugly-to-die"]);
		expect(derivedModifiers(rules, {})).toMatchObject({ drMelee: 2, drRanged: 2 });
		expect(total(rules, "skill", { skill: "networking", check: "contact" })).toBe(-4);
	});

	it("Not the Face! gives DR equal to Cha only while defending (p206)", () => {
		const rules = rulesOf(["not-the-face"], { context: { mod: { cha: 3 } } });
		expect(derivedModifiers(rules, { statuses: ["totalDefense"] }).drMelee).toBe(3);
		expect(derivedModifiers(rules, { statuses: [] }).drMelee).toBeUndefined();
	});
});

describe("Chance feats (p191–193)", () => {
	it("Lady Luck's Smile explodes the two highest faces (p192)", () => {
		expect(effectsOf(rulesOf(["lady-luck-s-smile"]), "actor", {}).explodeWide).toBe(true);
		expect(actionDiceFormula({ count: 1, die: 6, explode: "wide" })).toContain("1d6x>=5");
	});

	it("The Mark feats add 1 damage and read a tree's prerequisites 3 levels higher (p192)", () => {
		const rules = rulesOf(["mark-of-conflict"]);
		expect(total(rules, "damage", { weapon: { ranged: true } })).toBe(1);
		expect(total(rules, "damage", { weapon: { ranged: false } })).toBe(0);
		expect(rules.find((rule) => rule.key === "prereqBoost").value).toEqual({ tree: "rangedCombat", value: 3 });
	});

	it("All or Nothing's threat and error come from one use (p191)", () => {
		const rules = rulesOf(["all-or-nothing"]).filter((rule) => rule.roll === "skill");
		expect(rules.map((rule) => rule.uses.pool)).toEqual(["allOrNothing", "allOrNothing"]);
	});

	it("Lucky Break fires only on a hit by 1 or less (p192)", () => {
		const rule = rulesOf(["lucky-break"])[0];
		expect(reactionTriggered(rule, { success: true, result: 16 }, 15)).toBe(true);
		expect(reactionTriggered(rule, { success: true, result: 17 }, 15)).toBe(false);
		expect(rule.attack).toBe(false);
	});

	it("The Dice are Hot: no Gambling cap, synergy equal to the dice held, +1 Lifestyle (p191)", () => {
		const rules = rulesOf(["the-dice-are-hot"], { context: { actionDice: 4 } });
		const gambling = { skill: "streetwise", check: "gambling" };
		expect(total(rules, "skill", gambling)).toBe(4);
		// The cap is lifted, not raised: the card says "No cap" (F-135).
		expect(effectsOf(rules, "check", gambling).noCap).toBe(true);
		expect(effectsOf(rules, "check", { skill: "streetwise", check: "contacts" }).noCap).toBeFalsy();
		expect(grantsOf(["the-dice-are-hot"]).map(({ type, value }) => [type, value])).toEqual([["lifestyle", 1]]);
	});
});

describe("Covert feats (p195–198)", () => {
	it("Ambush Basics and Supremacy give 2 sneak attack dice, which meet a prerequisite (p195)", () => {
		const dice = derivedModifiers(rulesOf(["ambush-basics", "ambush-supremacy"]), {}).sneakAttack;
		expect(dice).toBe(2);
		const term = { type: "sneakAttack", value: 2, text: "Sneak attack 2" };
		expect(checkPrerequisites([term], { sneakAttack: dice }).met).toBe(true);
		// The facts count the class abilities' dice too (the Scout's), so short of it is unmet (F-128).
		expect(checkPrerequisites([term], { sneakAttack: 1 }).unmet).toEqual(["Sneak attack 2"]);
	});

	it("Equilibrium Supremacy's dodge is half the Covert feats, rounded up (p196)", () => {
		const rules = rulesOf(["equilibrium-supremacy"], { context: { featCount: { covert: 5 } } });
		expect(derivedModifiers(rules, { statuses: ["fightDefensively"] }).dodge).toBe(3);
	});

	it("Deadly Precision adds a point per sneak attack die (p196)", () => {
		expect(effectsOf(rulesOf(["deadly-precision"]), "attack", {}).sneakPerDie).toBe(1);
	});
});

describe("Gear feats (p199–200)", () => {
	it("Home Sweet Home, Pack Rat and Silver Spoon are grants (p199)", () => {
		expect(grantsOf(["home-sweet-home", "pack-rat", "silver-spoon"]).map(({ type, value }) => [type, value]))
			.toEqual([["lifestyle", 2], ["possessions", 2], ["spendingCash", 2]]);
	});

	it("Signature and Trademark Gear add morale damage with the named weapon, +2 in all (p199)", () => {
		const picks = { "signature-gear": "Colt Python", "trademark-gear": "Colt Python" };
		const rules = rulesOf(["signature-gear", "trademark-gear"], { picks });
		const damage = (name, possession = true) => stackModifiers(rollModifiers(rules, "damage", { weapon: { name, possession } }).modifiers).total;
		// Morale bonuses don't add up: Trademark's +2 stands in for Signature's +1.
		expect(damage("Colt Python .357")).toBe(2);
		expect(damage("Beretta 92")).toBe(0);
		// F-153: only the Possession the feats name, not mission gear of its name.
		expect(damage("Colt Python .357", false)).toBe(0);
	});
});
