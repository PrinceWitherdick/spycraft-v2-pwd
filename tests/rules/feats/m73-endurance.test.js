/**
 * M73: rage, fatigue and pushing through. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../../module/rules/agent.js";
import { ROUNDS_PER_MINUTE } from "../../../module/rules/areas.js";
import { combatProfile } from "../../../module/rules/character.js";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { conditionModifiers, expandConditions, steadyModifiers } from "../../../module/rules/conditions.js";
import {
	aftermathRounds, deathRideToll, ouchFormula, returnTime, roundsHeld, strainOf, validAftermath
} from "../../../module/rules/endurance.js";
import { heldAbilities, optionPickKey, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { planInjury } from "../../../module/rules/hits.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");
const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const featDoc = (file) => JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));
const classDoc = (name) => CLASSES.find((doc) => doc.name === name);

/** One class's abilities as rule sources at a class level, with options picked. */
function abilityRules(name, level, picks = []) {
	const doc = classDoc(name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }),
		{ startingDice: 3 });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const actions = (rules) => rules.filter((entry) => entry.kind === "action");

/** A plain base class with easy numbers. */
const table = (length) => Array.from({ length }, () => ({ bab: 0, fortitude: 0, reflex: 0, will: 0, defense: 0, initiative: 0, wealth: 0, gear: "", abilities: "" }));
const OPERATOR = { name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 4, proficiencies: 4, classSkills: ["notice"], table: table(20) };

/** A feat as deriveAgent takes it, from its pack file. */
function feat(file) {
	const doc = featDoc(file);
	return { id: file, name: doc.name, tree: doc.system.tree, requirements: [], waived: true, held: "permanent", grants: doc.system.grants ?? [], rules: doc.system.rules ?? [], choice: "", pick: "" };
}

function agent({ feats = [], conditions = [], attributeDamage, classes = { operator: OPERATOR }, levels = 1, advancement } = {}) {
	const scores = { str: 14, dex: 14, con: 10, int: 10, wis: 10, cha: 10 };
	return deriveAgent({
		attributes: Object.fromEntries(Object.entries(scores).map(([key, base]) => [key, { base, bonus: 0 }])),
		advancement: advancement ?? Array.from({ length: levels }, () => ({ class: "operator", vitality: 5, attribute: "" })),
		classes, grants: [], skills: {}, feats, conditions, attributeDamage,
		wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 }, interestsTaken: 0, xp: 0
	});
}

describe("M73 rage, fatigue and pushing through", () => {
	it("counts the rounds a status was held by its combat, else by the clock", () => {
		expect(roundsHeld({ start: { combat: "c1", round: 2 }, combat: { id: "c1", round: 8 }, worldTime: 0 })).toBe(6);
		// A status that started in another fight counts by the clock: 30 seconds is 5 rounds.
		expect(roundsHeld({ start: { combat: "c0", round: 2, time: 100 }, combat: { id: "c1", round: 8 }, worldTime: 130 })).toBe(5);
		expect(roundsHeld({ start: { time: 100 }, worldTime: 100 })).toBe(1);
		expect(aftermathRounds({ status: "exhausted", per: ROUNDS_PER_MINUTE }, 6)).toBe(60);
		expect(aftermathRounds({ status: "exhausted", per: 2 }, 10)).toBe(20);
		expect(validAftermath({ status: "exhausted", per: 10 })).toBe(true);
		expect(validAftermath({ status: "stunned", per: 10 })).toBe(false);
	});

	it("a berserker rage leaves a minute of exhaustion a round, ended early with a half action (Berserker Basics, p185)", () => {
		const basics = rulesOf(["berserker-basics"]);
		const [rage, calm] = actions(basics);
		expect(rage.after).toEqual({ status: "exhausted", per: ROUNDS_PER_MINUTE });
		expect(calm).toMatchObject({ key: "calm", time: "half", ends: "enraged", when: { mark: "berserk" } });
		expect(notes(basics)).toEqual([]);
		// Mastery's longer rage leaves the same; the half action still calms it.
		const both = rulesOf(["berserker-basics", "berserker-mastery"]);
		expect(actions(both).map((rule) => [rule.key, rule.time, rule.after?.status])).toEqual([["calm", "half", undefined], ["rage", "free", "exhausted"]]);
	});

	it("with Berserker Supremacy a free action ends it, and fatigue follows instead (p186)", () => {
		const all = rulesOf(["berserker-basics", "berserker-mastery", "berserker-supremacy"]);
		expect(actions(all).map((rule) => [rule.key, rule.time, rule.after?.status])).toEqual([["rage", "free", "fatigued"], ["calm", "free", undefined]]);
		expect(notes(all)).toEqual([]);
	});

	it("Mental Leap raises Dex, Int or Wis by the starting dice for 10 rounds, then exhausts twice as long (p80–81)", () => {
		const rules = abilityRules("Schemer", 1);
		const [leap, end] = actions(rules);
		expect(leap).toMatchObject({ key: "mentalLeap", time: "free", value: 3, boost: { attributes: ["dex", "int", "wis"], status: "mentalLeap", rounds: 10 } });
		expect(leap.after).toEqual({ status: "exhausted", per: 2 });
		expect(leap.uses.max).toBe(1);
		expect(end).toMatchObject({ key: "endLeap", time: "free", ends: "mentalLeap", ownCount: true });
		expect(notes(rules.filter((rule) => rule.name === "Mental Leap"))).toEqual([]);
		// The second and third uses come at Levels 5 and 9.
		expect(actions(abilityRules("Schemer", 9))[0].uses.max).toBe(3);
	});

	it("a held raise counts as a temporary change to the score", () => {
		const raised = agent({ conditions: ["mentalLeap"] });
		expect(raised.attributes.int.value).toBe(10);
		const boosted = deriveAgent({
			attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 10, bonus: 0 }])),
			advancement: [{ class: "operator", vitality: 5, attribute: "" }], classes: { operator: OPERATOR }, grants: [], skills: {}, feats: [],
			conditions: ["mentalLeap"], conditionAdds: [{ attributes: { int: 3 } }], wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 }, interestsTaken: 0, xp: 0
		});
		expect(boosted.attributes.int.value).toBe(13);
		expect(boosted.attributes.int.permanent).toBe(10);
	});

	it("checks the new action fields", () => {
		const base = { kind: "action", key: "x", text: "X" };
		expect(ruleProblems({ ...base, status: "enraged", after: { status: "exhausted", per: 10 } })).toEqual([]);
		expect(ruleProblems({ ...base, after: { status: "exhausted", per: 10 } })).not.toEqual([]);
		expect(ruleProblems({ ...base, status: "enraged", after: { status: "dazed", per: 1 } })).not.toEqual([]);
		expect(ruleProblems({ ...base, ends: ["a"] })).not.toEqual([]);
		expect(ruleProblems({ ...base, boost: { status: "mentalLeap", rounds: 10, attributes: ["int"] }, value: 2 })).toEqual([]);
		expect(ruleProblems({ ...base, boost: { status: "mentalLeap", rounds: 10, attributes: [] }, value: 2 })).not.toEqual([]);
	});
});

describe("Guts (p176)", () => {
	const guts = rulesOf(["guts"]);

	it("rolls the Table of Ouch on 1d10, shrugs off fatigue and comes back in a dramatic scene", () => {
		expect(effectsOf(guts, "actor", {})).toEqual({ shrugFatigue: true, ouchDie: 10, gutsReturn: true });
		expect(notes(guts)).toEqual([]);
		expect(ouchFormula(30)).toBe("1d20 + 30");
		expect(ouchFormula(30, 10)).toBe("1d10 + 30");
		expect(returnTime(600, 7)).toBe(642);
	});

	it("the Ouch roll uses the target's die", async () => {
		const formulas = [];
		const dice = { random: () => 0, roll: (formula) => {
			formulas.push(formula);
			return 1;
		} };
		const target = {
			statuses: [], combat: combatProfile(), scores: { str: 10, dex: 10, con: 12, int: 10, wis: 12, cha: 10 }, saves: { fortitude: 2, reflex: 2, will: 2 },
			vitality: 30, wounds: 12, woundsMax: 12, size: "M", stress: 0, subdual: 0, injuries: []
		};
		await planInjury(target, { injury: 30 }, dice);
		await planInjury({ ...target, ouchDie: 10 }, { injury: 30 }, dice);
		expect(formulas.filter((formula) => formula.includes("+ 30"))).toEqual(["1d20 + 30", "1d10 + 30"]);
	});

	it("fatigued takes nothing off the scores, though it still bars running", () => {
		const plain = conditionModifiers(["fatigued"]);
		expect(plain.attributes).toEqual({ str: -2, dex: -2 });
		const shrugged = conditionModifiers(["fatigued"], [], { shrugFatigue: true });
		expect(shrugged.attributes).toEqual({});
		expect(shrugged.noRun).toBe(true);
		expect(agent({ conditions: ["fatigued"] }).attributes.str.value).toBe(12);
		const tough = agent({ conditions: ["fatigued"], feats: [feat("guts")] });
		expect(tough.attributes.str.value).toBe(14);
		expect(tough.conditionEffects.noRun).toBe(true);
		// Exhaustion isn't fatigue.
		expect(agent({ conditions: ["exhausted"], feats: [feat("guts")] }).attributes.str.value).toBe(8);
	});
});

describe("Must Complete the Mission (Cleaner, p69)", () => {
	it("dying doesn't knock the Cleaner out", () => {
		expect(expandConditions(["dying"])).toEqual(new Set(["dying", "unconscious", "helpless", "vulnerable"]));
		expect(expandConditions(["dying"], { awake: true })).toEqual(new Set(["dying"]));
		// One knocked out some other way still is.
		expect(expandConditions(["dying", "unconscious"], { awake: true }).has("unconscious")).toBe(true);
		expect(conditionModifiers(["dying"]).noActions).toBe(true);
		expect(conditionModifiers(["dying"], [], { awake: true }).noActions).toBe(false);
		expect(notes(abilityRules("Cleaner", 8).filter((rule) => rule.name === "Must Complete the Mission"))).toEqual([]);
	});

	it("an agent who holds it stays able to act while dying", () => {
		const doc = classDoc("Cleaner");
		const cleaner = { name: "Cleaner", tier: doc.system.tier, vitalityDie: doc.system.vitalityDie, skillPoints: doc.system.skillPoints,
			proficiencies: doc.system.proficiencies, classSkills: doc.system.classSkills, table: doc.system.table, abilities: doc.system.abilities, picks: [] };
		const advancement = Array.from({ length: 8 }, () => ({ class: "cleaner", vitality: 5, attribute: "" }));
		const derived = agent({ classes: { cleaner }, advancement, conditions: ["dying"] });
		expect(derived.conditionEffects.noActions).toBe(false);
		expect(derived.conditionEffects.active).not.toContain("unconscious");
		const early = agent({ classes: { cleaner }, advancement: advancement.slice(0, 7), conditions: ["dying"] });
		expect(early.conditionEffects.noActions).toBe(true);
	});
});

describe("fatigue, attribute damage and stress", () => {
	it("works out what a steady roll adds back", () => {
		const strain = strainOf(conditionModifiers(["fatigued"]), { dex: { temporary: 2, permanent: 1 } });
		expect(strain.temporary).toMatchObject({ str: 2, dex: 4, int: 0 });
		expect(strain.permanent).toMatchObject({ dex: 1, str: 0 });
		expect(strainOf(conditionModifiers(["fatigued"]), {}, { shrugFatigue: true }).temporary.str).toBe(0);
	});

	it("keeps each score's modifier without fatigue and attribute damage beside the usual one", () => {
		const derived = agent({ conditions: ["fatigued", "exhausted"], attributeDamage: { dex: { temporary: 2, permanent: 2 } } });
		// 14 − 2 (fatigued) − 6 (exhausted) − 2 − 2 = 2.
		expect(derived.attributes.dex.value).toBe(2);
		expect(derived.attributes.dex.mod).toBe(-4);
		// Exhaustion still counts: 14 − 6 = 8.
		expect(derived.attributes.dex.steadyMod).toBe(-1);
		expect(agent().attributes.dex.steadyMod).toBe(2);
	});

	it("leaves stress's shaken numerals out of a steady roll", () => {
		const mods = conditionModifiers(["shaken4", "blinded"]);
		expect(mods.skillAttributes.wis).toBe(-4);
		expect(mods.attack).toBe(-4);
		const steady = steadyModifiers(mods);
		expect(steady.skillAttributes.wis).toBe(0);
		expect(steady.attack).toBe(0);
		expect(steady.saves.will).toBe(0);
		// The rest stays: blinded's Vision penalty, and what can't be done.
		expect(steady.tags.VIS).toBe(-8);
		expect(steady.diceSurcharge).toBe(Infinity);
		const calm = conditionModifiers(["blinded"]);
		expect(steadyModifiers(calm)).toBe(calm);
	});

	it("Hard-Wired: 3 Hacker class skills picked under the option ignore them (p39)", () => {
		const madSkillz = abilityKey("Mad Skillz");
		const option = classDoc("Hacker").system.abilities.find((ability) => ability.name === "Mad Skillz").options.find((entry) => entry.key === "hardWired");
		expect(option.picks).toEqual({ count: 3, kind: "classSkill" });
		const picked = abilityRules("Hacker", 6, [
			{ ability: madSkillz, option: "hardWired" },
			...["computers", "electronics", "security"].map((skill) => ({ ability: optionPickKey(madSkillz, "hardWired"), option: skill }))
		]);
		expect(effectsOf(picked, "check", { skill: "computers" }).steadyCheck).toBe(true);
		expect(effectsOf(picked, "check", { skill: "security" }).steadyCheck).toBe(true);
		expect(effectsOf(picked, "check", { skill: "notice" }).steadyCheck).toBeUndefined();
		// Nothing until the skills are picked.
		const unpicked = abilityRules("Hacker", 6, [{ ability: madSkillz, option: "hardWired" }]);
		expect(effectsOf(unpicked, "check", { skill: "computers" }).steadyCheck).toBeUndefined();
		expect(notes(picked).some((text) => text.startsWith("Hard-Wired"))).toBe(false);
	});

	it("Tunnel Vision: ranged attacks with a 2-handed firearm or a hurled weapon ignore them (p82)", () => {
		const doc = classDoc("Sniper");
		const ability = doc.system.abilities.find((entry) => entry.options?.some((option) => option.key === "tunnelVision"));
		const rules = abilityRules("Sniper", 4, [{ ability: abilityKey(ability.name), option: "tunnelVision" }]);
		const rifle = { kind: "firearm", hands: 2, ranged: true };
		expect(effectsOf(rules, "attack", { weapon: rifle }).steadyAttack).toBe(true);
		expect(effectsOf(rules, "attack", { weapon: { ...rifle, hands: 1 } }).steadyAttack).toBeUndefined();
		expect(effectsOf(rules, "attack", { weapon: { kind: "hurled", hands: 1, ranged: true } }).steadyAttack).toBe(true);
		expect(effectsOf(rules, "attack", { weapon: { kind: "melee", hands: 2 } }).steadyAttack).toBeUndefined();
	});
});

describe("Death Ride (p194)", () => {
	it("takes its toll once the ride stops", () => {
		const health = { vitality: 0, wounds: -4, woundsMax: 12 };
		expect(deathRideToll(health, ["fatigued"])).toEqual(["dying"]);
		expect(deathRideToll({ ...health, wounds: 0 }, [])).toEqual(["unconscious"]);
		expect(deathRideToll({ ...health, wounds: -12 }, [])).toEqual(["dead"]);
		expect(deathRideToll({ ...health, wounds: 4 }, [])).toEqual([]);
		expect(deathRideToll(health, ["dying"])).toEqual([]);
		expect(deathRideToll({ ...health, wounds: 0 }, [], { consciousAtZero: true }), "Must Complete the Mission (p69)").toEqual([]);
		expect(notes(rulesOf(["death-ride"]))).toEqual([]);
	});
});
