import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilitySource, rollModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { combatProfile, defenseParts } from "../../../module/rules/character.js";
import { conditionModifiers, swappedCondition, vulnerableOnlyFlatFooted } from "../../../module/rules/conditions.js";
import { planFatal, planSpecialHit } from "../../../module/rules/hits.js";
import { cutDice, cutTotal, formulaDice } from "../../../module/rules/falling.js";
import { jumpDistance } from "../../../module/rules/athletics.js";
import { passTime } from "../../../module/rules/healing.js";
import { cardFluid } from "../../../module/rules/check-card.js";
import { effectsOf, rulesOf, total } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));

/**
 * A class ability's rules, as a character holding it would have them.
 * @param {string} cls The class's file name.
 * @param {string} name The ability's name.
 * @param {object} [held] The stage, class level, table cell and the formula context.
 * @returns {object[]}
 */
function abilityRules(cls, name, { numeral = 1, classLevel = 1, cell = {}, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(`${CLASSES}${cls}.json`, "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options: [], numeral, classLevel, gained: 1, cell, optionCount: {} })], context);
}

const SCORES = { str: 10, dex: 10, con: 12, int: 10, wis: 12, cha: 10 };

/** An agent or special NPC, unhurt. */
const special = (overrides = {}) => ({
	statuses: [], combat: combatProfile(), scores: SCORES, saves: { fortitude: 2, reflex: 2, will: 2 },
	vitality: 30, wounds: 12, woundsMax: 12, size: "M", stress: 0, subdual: 0, injuries: [], ...overrides
});

const dice = () => ({ random: () => 0, roll: () => 1 });

describe("the pure pieces", () => {
	it("cuts dice a die, never below 1, and counts a formula's dice (Fall Guy, Spider Mastery, p83, p198)", () => {
		expect(cutDice([6, 2, 1], 2)).toEqual([4, 1, 1]);
		expect(cutDice([3], 0)).toEqual([3]);
		expect(cutTotal(12, 3, 2)).toBe(6);
		expect(cutTotal(4, 3, 2)).toBe(3);
		expect(cutTotal(2, 3, 2)).toBe(2);
		expect(formulaDice("2d6 + 1d4 + 3")).toBe(3);
		expect(formulaDice("5")).toBe(0);
	});

	it("carries jumps farther, and past the height limit (Wuxia, p80)", () => {
		expect(jumpDistance("running", { result: 20 }).feet).toBe(15);
		expect(jumpDistance("running", { result: 20, bonus: 50 }).feet).toBe(22);
		expect(jumpDistance("running", { result: 20, bonus: 100 }).feet).toBe(30);
		expect(jumpDistance("running", { result: 20, height: 2 }).feet).toBe(12);
		expect(jumpDistance("running", { result: 20, height: 2, unbounded: true })).toEqual({ feet: 15, max: null });
	});

	it("heals twice as fast with Quick Healer (p177)", () => {
		const base = {
			careerLevel: 4, wis: 10, con: 10, seconds: 2 * 3600, resting: true,
			health: { vitality: { value: 10, max: 40 }, wounds: { value: 8, max: 12 } }, stress: 0, subdual: 0
		};
		expect(passTime(base).vitality).toBe(18);
		expect(passTime({ ...base, healingRate: 2 }).vitality).toBe(26);
	});

	it("keeps the Dex bonus only when flat-footed is all that's wrong (Uncanny Dodge, p86)", () => {
		expect(vulnerableOnlyFlatFooted(["flatFooted"])).toBe(true);
		expect(vulnerableOnlyFlatFooted(["concentrating"])).toBe(true);
		expect(vulnerableOnlyFlatFooted(["flatFooted", "held"])).toBe(false);
		expect(vulnerableOnlyFlatFooted([])).toBe(false);
		const conditions = conditionModifiers(["flatFooted"]);
		expect(defenseParts({ classBonus: 2, dexMod: 3, conditions }).total).toBe(12);
		expect(defenseParts({ classBonus: 2, dexMod: 3, conditions, keepDex: true }).total).toBe(15);
	});

	it("turns half the damage past DR into subdual (Juggernaut, p68)", async () => {
		const plan = await planSpecialHit(special({ lethalToSubdual: true }), { amounts: [11], types: ["lethal"] }, dice());
		expect(plan.update.vitality).toBe(24);
		expect(plan.update.subdual).toBe(5);
		expect(plan.lines.map((line) => line.key)).toContain("spycraft.damage.toSubdual");
	});

	it("turns only as much as the player chooses, up to half (Juggernaut, p68; F-253)", async () => {
		const asked = [];
		const choose = (answer) => (most) => {
			asked.push(most);
			return Promise.resolve(answer);
		};
		const some = await planSpecialHit(special({ lethalToSubdual: true, juggernaut: choose(2) }), { amounts: [11], types: ["lethal"] }, dice());
		expect(asked).toEqual([5]);
		expect(some.update).toMatchObject({ vitality: 21, subdual: 2 });
		const none = await planSpecialHit(special({ lethalToSubdual: true, juggernaut: choose(null) }), { amounts: [11], types: ["lethal"] }, dice());
		expect(none.update.vitality).toBe(19);
		expect(none.update.subdual ?? 0).toBe(0);
		expect(none.lines.map((line) => line.key)).not.toContain("spycraft.damage.toSubdual");
		const over = await planSpecialHit(special({ lethalToSubdual: true, juggernaut: choose(9) }), { amounts: [11], types: ["lethal"] }, dice());
		expect(over.update.subdual).toBe(5);
	});

	it("nauseates for a stun and stays conscious at 0 wounds (Must Complete the Mission, p69)", async () => {
		const effects = effectsOf(abilityRules("cleaner", "Must Complete the Mission"), "actor", {});
		expect(swappedCondition("stunned", effects)).toBe("nauseated");
		expect(swappedCondition("stunned", {})).toBe("stunned");
		const hit = { amounts: [5], types: ["lethal"] };
		const out = await planSpecialHit(special({ vitality: 0, wounds: 5 }), hit, dice());
		expect(out.add.map((entry) => entry.id)).toContain("unconscious");
		const up = await planSpecialHit(special({ vitality: 0, wounds: 5, consciousAtZero: true }), hit, dice());
		expect(up.add.map((entry) => entry.id)).not.toContain("unconscious");
	});

	it("drops a failed fatal attack's target to −9 wounds, dying (Fatal Attack, p69)", () => {
		const plan = planFatal(special());
		expect(plan.update.wounds).toBe(-9);
		expect(plan.add.map((entry) => entry.id)).toContain("dying");
	});

	it("adds a hit's Initiative Count gain to the card's fluid modifiers (Gunplay, p85)", () => {
		const card = (natural) => ({
			natural, bonus: 5, cap: 30, threat: 20, error: 1, dc: 15, take: 0, mode: "active", boostable: true, threatCost: 1,
			boosts: [], threatDice: 0, errorDice: 0, attack: { fluid: [] }, hitFluid: { value: 2, label: "Gunplay" }
		});
		expect(cardFluid(card(12))).toContainEqual({ event: "other", value: 2, label: "Gunplay" });
		expect(cardFluid(card(3))).toEqual([]);
	});

	it("reads a vulnerable target and the attacker's conditions", () => {
		expect(matchWhen({ targetVulnerable: true }, { target: { vulnerable: true } })).toBe(true);
		expect(matchWhen({ targetVulnerable: true }, { target: { vulnerable: false } })).toBe(false);
		expect(matchWhen({ targetVulnerable: true }, {})).toBeUndefined();
		expect(matchWhen({ attackerStatus: "flatFooted" }, { attacker: { statuses: ["flatFooted", "vulnerable"] } })).toBe(true);
		expect(matchWhen({ attackerStatus: "flatFooted" }, { attacker: { statuses: [] } })).toBe(false);
	});

	it("checks a tradeoff's trade", () => {
		expect(ruleProblems({ kind: "tradeoff", trade: "sneak", max: 2, text: "x" })).toEqual([]);
		expect(ruleProblems({ kind: "tradeoff", trade: "dice", max: 2, text: "x" })).toContain("unknown trade dice");
	});
});

describe("the feats", () => {
	it("Crippling Strike worsens a Cheap Shot on a vulnerable target (p196; M65 made it more than a reminder)", () => {
		const rules = rulesOf(["crippling-strike"]);
		expect(ruleEffects(rules, "attack", { trick: "cheapShot", target: { vulnerable: true } }).effects.cheapShotCrippling).toBe(true);
		expect(ruleEffects(rules, "attack", { trick: "cheapShot", target: { vulnerable: false } }).effects.cheapShotCrippling).toBeUndefined();
		expect(ruleEffects(rules, "attack", { trick: "none", target: { vulnerable: true } }).effects.cheapShotCrippling).toBeUndefined();
	});

	it("No Quarter trades sneak attack dice for threat range (p197)", () => {
		const [rule] = rulesOf(["no-quarter"]);
		expect(rule).toMatchObject({ kind: "tradeoff", trade: "sneak" });
	});

	it("Whack keeps a target flat-footed and adds to subdual sneak dice (p198)", () => {
		expect(effectsOf(rulesOf(["whack"]), "attack", {})).toEqual({ keepFlatFooted: true, subdualSneakPerDie: 1 });
	});

	it("Trick Shot holds with a thrown, non-grenade weapon (p185)", () => {
		const rules = rulesOf(["trick-shot"]);
		// The hold takes the damage's place (module/actions/holds.js, M90).
		expect(effectsOf(rules, "attack", { weapon: { kind: "hurled", sub: "TW" } }).shotHold).toBe(true);
		expect(effectsOf(rules, "attack", { weapon: { kind: "hurled", sub: "HG" } }).shotHold).toBeUndefined();
	});

	it("Quick Healer doubles the healing rate (p177)", () => {
		expect(effectsOf(rulesOf(["quick-healer"]), "actor", {}).healingRate).toBe(2);
	});

	it("Spider Basics frees Climb checks of the kit and of Hands-On and Vision (p198)", () => {
		const rules = rulesOf(["spider-basics"]);
		expect(effectsOf(rules, "check", { skill: "athletics", check: "climb" })).toEqual({ dropGear: ["Climbing Kit"], dropTags: ["HDO", "VIS"] });
		expect(effectsOf(rules, "check", { skill: "athletics", check: "swim" })).toEqual({});
	});

	it("Spider Mastery cuts falling damage, and Spider Supremacy asks about a kit's error range (p198)", () => {
		expect(effectsOf(rulesOf(["spider-mastery"]), "actor", {}).fallingCut).toBe(1);
		const offered = rollModifiers(rulesOf(["spider-supremacy"]), "skill", { skill: "athletics", check: "climb" }, { field: "error" }).offered;
		expect(offered.map((entry) => entry.value)).toEqual([-1]);
	});
});

describe("the class abilities", () => {
	it("Cheap Shot maxes unarmed and melee threats, and flat-foots at the second stage (p68)", () => {
		expect(effectsOf(abilityRules("brawler", "Cheap Shot"), "attack", { weapon: { kind: "melee" } }).threatMaxDamage).toBe(true);
		expect(effectsOf(abilityRules("brawler", "Cheap Shot"), "attack", { weapon: { kind: "firearm" } }).threatMaxDamage).toBeUndefined();
		expect(abilityRules("brawler", "Cheap Shot").filter((rule) => rule.kind === "onHit")).toHaveLength(0);
		const second = abilityRules("brawler", "Cheap Shot", { numeral: 2 }).filter((rule) => rule.kind === "onHit");
		expect(second.map((rule) => [rule.on, rule.status])).toEqual([["unactivated", "flatFooted"], ["unactivated", "flatFooted"]]);
	});

	it("Juggernaut and Must Complete the Mission are the character's own (p68–69)", () => {
		expect(effectsOf(abilityRules("brawler", "Juggernaut"), "actor", {}).lethalToSubdual).toBe(true);
		expect(effectsOf(abilityRules("cleaner", "Must Complete the Mission"), "actor", {})).toEqual({ stunNauseates: true, consciousAtZero: true });
	});

	it("Fatal Attack is a trick for every weapon that costs a die against a vulnerable target (p69)", () => {
		const rules = abilityRules("cleaner", "Fatal Attack");
		expect(rules.filter((rule) => rule.kind === "trick").map((rule) => rule.group)).toEqual(["unarmed", "melee", "ranged"]);
		expect(effectsOf(rules, "attack", { trick: "fatalAttack", target: { vulnerable: true } }).diceCost).toBe(1);
		expect(effectsOf(rules, "attack", { trick: "fatalAttack", target: { vulnerable: false } }).diceCost).toBeUndefined();
		expect(rules.find((rule) => rule.kind === "onHit")).toMatchObject({ hurt: true, save: { key: "fortitude", consequence: "fatal" } });
	});

	it("Safe Attack halves a human shield (p71)", () => {
		expect(effectsOf(abilityRules("counter-terrorist", "Safe Attack"), "actor", {}).halveShieldCover).toBe(true);
	});

	it("Fleeting Shadow adds the base Reflex save against a flat-footed attacker (p80)", () => {
		const rules = abilityRules("raptor", "Fleeting Shadow", { context: { base: { reflex: 4 } } });
		// Flat-footed at any time this round, now or earlier (M80, module/actions/guarding.js flatFootedThisRoundOf).
		expect(total(rules, "defense", { attacker: { statuses: ["flatFooted"], flatFootedRound: true } })).toBe(4);
		expect(total(rules, "defense", { attacker: { statuses: [], flatFootedRound: true } })).toBe(4);
		expect(total(rules, "defense", { attacker: { statuses: [], flatFootedRound: false } })).toBe(0);
	});

	it("Wuxia's jumps go 50% farther a stage, unlimited by height (p80)", () => {
		expect(effectsOf(abilityRules("raptor", "Wuxia"), "actor", {})).toEqual({ jumpBonus: 50, jumpUnbounded: true });
		expect(effectsOf(abilityRules("raptor", "Wuxia", { numeral: 2 }), "actor", {}).jumpBonus).toBe(100);
	});

	it("Million Dollar Skill offers a second roll once a round against a vulnerable target (p82)", () => {
		const rules = abilityRules("sniper", "Million Dollar Skill");
		const offered = (weapon, vulnerable) => ruleEffects(rules, "attack", { weapon, target: { vulnerable } }).offered.length;
		expect(offered({ kind: "firearm", hands: 2 }, true)).toBe(1);
		expect(offered({ kind: "hurled", hands: 1 }, true)).toBe(1);
		expect(offered({ kind: "firearm", hands: 1 }, true)).toBe(0);
		expect(offered({ kind: "firearm", hands: 2 }, false)).toBe(0);
		expect(rules.every((rule) => rule.uses?.pool === "millionDollarSkill" && rule.uses.per === "round")).toBe(true);
	});

	it("Watchful, Gunplay and Gun-Fu (p85)", () => {
		expect(effectsOf(abilityRules("transporter", "Watchful"), "actor", {}).watchful).toBe(true);
		const gunplay = abilityRules("triggerman", "Gunplay", { numeral: 1, cell: { bonus: 2 } });
		expect(effectsOf(gunplay, "attack", { weapon: { proficiency: "handgun" } }).hitInitiative).toBe(2);
		expect(effectsOf(gunplay, "attack", { weapon: { proficiency: "rifle" } }).hitInitiative).toBeUndefined();
		expect(effectsOf(abilityRules("triggerman", "Gun-Fu"), "actor", {}).gunFu).toBe(true);
	});

	it("Uncanny Dodge keeps Dex, then can't be flanked (p86)", () => {
		expect(effectsOf(abilityRules("triggerman", "Uncanny Dodge"), "actor", {})).toEqual({ keepDex: true });
		expect(effectsOf(abilityRules("triggerman", "Uncanny Dodge", { numeral: 2 }), "actor", {})).toEqual({ keepDex: true, neverFlanked: true });
	});

	it("Both Guns Blazing offsets Two-Weapon's penalties and a handgun's final attack (p86)", () => {
		const rules = abilityRules("triggerman", "Both Guns Blazing");
		const handgun = { proficiency: "handgun" };
		expect(total(rules, "attack", { marks: ["twoWeapon"], weapon: handgun })).toBe(2);
		expect(total(rules, "attack", { marks: ["twoWeapon", "twoWeaponMore"], weapon: handgun })).toBe(4);
		expect(total(rules, "attack", { marks: ["twoWeapon"], weapon: { proficiency: "edged" } })).toBe(0);
		expect(total(rules, "skill", { marks: ["twoWeapon"], armed: [{ kind: "firearm", proficiency: "handgun" }] })).toBe(2);
		expect(effectsOf(rules, "attack", { weapon: handgun }).noFinalPenalty).toBe(true);
	});

	it("Fall Guy cuts falling and collision damage, Adrenaline Junkie's dice are the starting dice a session (p83)", () => {
		expect(effectsOf(abilityRules("stuntman", "Fall Guy"), "actor", {})).toEqual({ fallingCut: 2, collisionCut: 2 });
		const [die] = abilityRules("stuntman", "Adrenaline Junkie", { context: { startingDice: 3 } });
		expect(die).toMatchObject({ key: "adrenalineDie", uses: { per: "session", max: 3 } });
	});

	it("Smartgun asks, and makes the base attack bonus the career level (p78)", () => {
		const rules = abilityRules("inventor", "Smartgun", { context: { careerLevel: 8, bab: 6 } });
		const { offered } = rollModifiers(rules, "attack", {});
		expect(offered.map((entry) => entry.value)).toEqual([2]);
	});
});
