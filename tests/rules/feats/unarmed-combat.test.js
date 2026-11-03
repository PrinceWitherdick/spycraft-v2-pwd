import { describe, expect, it } from "vitest";
import { useKey, usesLeft, spendUses } from "../../../module/rules/feat-uses.js";
import { derivedModifiers, effectsOf, rulesOf, total } from "./feat-data.js";

const fist = { kind: "unarmed", melee: true, ranged: false, qualities: [] };

describe("Unarmed Combat feats (p185–191)", () => {
	it("One-Two doubles at 4 over, Clothesline's takedown is 4 harder, Knock Out and Brush act on the hit (p187, p191)", () => {
		expect(effectsOf(rulesOf(["brawling-supremacy"]), "attack", { weapon: fist, trick: "oneTwo" }).doubleDamageAt).toBe(4);
		const wrestling = rulesOf(["wrestling-moves"]);
		expect(effectsOf(wrestling, "attack", { weapon: fist, trick: "clothesline" })).toMatchObject({ addQualities: ["TKD"], takedownDcBonus: 4 });
		expect(rulesOf(["boxing-moves"]).find((rule) => rule.kind === "onHit" && rule.knockOut)?.when).toEqual({ trick: "knockOut" });
		expect(rulesOf(["wrestling-basics"]).find((rule) => rule.kind === "onHit")?.initiativeLoss).toBe("damage");
	});

	it("Sword Basics' Impale adds 1 damage for every 2 points over (p182)", () => {
		const sword = { kind: "melee", sub: "SW", hands: 1, melee: true, ranged: false, qualities: [] };
		expect(effectsOf(rulesOf(["sword-basics"]), "attack", { weapon: sword, trick: "impale" }).damagePerMargin).toBe(2);
	});

	it("Berserker Mastery's rage replaces Basics', +5 in place of +3, and both draw on one count (p185)", () => {
		const basics = rulesOf(["berserker-basics"]);
		// The rage, and calming down from it (M73).
		expect(basics.filter((rule) => rule.kind === "action").map((rule) => rule.key)).toEqual(["rage", "calm"]);
		expect(derivedModifiers(basics, { statuses: ["enraged"], marks: ["berserk"] }).str).toBe(3);
		const both = rulesOf(["berserker-basics", "berserker-mastery"]);
		const rages = both.filter((rule) => rule.kind === "action" && rule.key === "rage");
		expect(rages.map((rule) => [rule.time, rule.rounds])).toEqual([["free", "3d4+3"]]);
		expect(derivedModifiers(both, { statuses: ["enraged"], marks: ["berserk"] }).str).toBe(5);
		expect(useKey(rages[0])).toBe("pool:berserkerRage");
	});

	it("Martial Arts deals 1d6 at 19–20; Master's Art 2d6 at 17–20 (p188–189)", () => {
		const martial = rulesOf(["martial-arts"], { choices: { "martial-arts": "wis" }, context: { mod: { wis: 3, str: 1 } } });
		expect(effectsOf(martial, "attack", { weapon: fist }).unarmedDamage).toBe("1d6");
		expect(total(martial, "attack", { weapon: fist }, "threat")).toBe(1);
		// Wisdom takes Strength's place: +3 instead of +1.
		expect(total(martial, "attack", { weapon: fist })).toBe(2);
		const master = rulesOf(["martial-arts", "master-s-art"], {
			choices: { "martial-arts": "wis", "master-s-art": "wis" }, context: { mod: { wis: 3, str: 1 } }
		});
		expect(effectsOf(master, "attack", { weapon: fist }).unarmedDamage).toBe("2d6");
		expect(total(master, "attack", { weapon: fist }, "threat")).toBe(3);
		// Now on top of Strength.
		expect(total(master, "attack", { weapon: fist })).toBe(3);
	});

	it("Martial Arts with Strength moves Defense and Initiative off Dexterity (p188)", () => {
		const rules = rulesOf(["martial-arts"], { choices: { "martial-arts": "str" }, context: { mod: { str: 4, dex: 1 } } });
		expect(derivedModifiers(rules, {})).toMatchObject({ defense: 3, initiative: 3 });
	});

	it("Rabbit Punch's nausea comes only on a threat (p187)", () => {
		const onHit = rulesOf(["dirty-fighting-moves"]).filter((rule) => rule.kind === "onHit");
		expect(onHit.find((rule) => rule.status === "nauseated").on).toBe("threat");
		expect(onHit.find((rule) => rule.save?.condition === "blinded").save.rounds).toBe("1d4");
	});

	it("Guard Stance cuts the threat range of hurled, melee and unarmed attacks against you (p190)", () => {
		const rules = rulesOf(["vital-points-basics"]);
		expect(total(rules, "defense", { stance: "guardStance", weapon: { kind: "melee" } }, "threat")).toBe(2);
		expect(total(rules, "defense", { stance: "guardStance", weapon: { kind: "firearm" } }, "threat")).toBe(0);
	});

	it("Atemi deals 1d6 subdual in place of unarmed damage (p190)", () => {
		const effects = effectsOf(rulesOf(["vital-points-basics"]), "attack", { weapon: fist, trick: "atemi" });
		expect(effects).toMatchObject({ baseDamage: "1d6", damageTypes: ["subdual"] });
	});

	it("Grapple tricks name the standing they need (p186–191)", () => {
		const rules = rulesOf(["submission-moves", "wrestling-moves", "dirty-fighting-supremacy"]).filter((rule) => rule.group === "grapple");
		expect(Object.fromEntries(rules.map((rule) => [rule.key, rule.needs]))).toEqual({
			boneGrind: "opponentHeld", jointLock: "opponentHeld", reversal: "selfPinned", fling: "holding", workTheHead: "opponentPinned"
		});
	});

	it("Pooled uses are spent and counted together", () => {
		const a = { ref: "feat:a/rage", uses: { per: "session", max: 2, pool: "rage" } };
		const b = { ref: "feat:b/rage", uses: { per: "session", max: 2, pool: "rage" } };
		const records = spendUses([], a, { session: "1" });
		expect(usesLeft(b, records, { session: "1" })).toBe(1);
	});
});
