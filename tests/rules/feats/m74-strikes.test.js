/**
 * M74: final attacks and special strikes. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { contagion } from "../../../module/rules/contagions.js";
import { likelyWhen, matchWhen } from "../../../module/rules/feat-conditions.js";
import { heldAbilities, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { spendUses, spentRecords, usesLeft } from "../../../module/rules/feat-uses.js";
import {
	finalChoices, fullRoundMarksKept, offHandWeapons, poisonImmune, reachGap, splitAttacks, strikeProblems, usedOnThisScene, withTargetUsed
} from "../../../module/rules/strikes.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level. */
function abilityRules(name, level) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const actionOf = (rules, key) => rules.find((entry) => entry.kind === "action" && entry.key === key);
const inFight = (round) => ({ session: "1", scene: "1", combat: "c1", round: `c1:${round}` });

describe("M74 final attacks as the count begins (p178–190)", () => {
	it("Darting Weapon, Follow-Up Shot and Two-Hit Combo make their final attack from the button, on the character's count", () => {
		for (const [file, key, kinds] of [["darting-weapon", "dartingWeapon", ["melee", "hurled"]], ["follow-up-shot", "followUpShot", ["firearm"]],
			["two-hit-combo", "twoHitCombo", ["unarmed"]]]) {
			const rules = rulesOf([file]);
			expect(actionOf(rules, key)).toMatchObject({ finalAttack: true, finalKinds: kinds, ownCount: true, duration: "fullRound", mark: key });
			// Their −2 rides on the mark, the final attack included.
			expect(rules.filter((rule) => rule.when?.mark === key).map((rule) => [rule.roll, rule.value])).toEqual([["attack", -2], ["skill", -2]]);
			expect(notes(rules)).toEqual([]);
		}
	});

	it("offers only the weapons a final attack names, and unarmed only when it names that", () => {
		const ready = [{ id: "k", kind: "melee" }, { id: "g", kind: "firearm" }, { id: "s", kind: "hurled" }];
		expect(finalChoices(ready, ["melee", "hurled"])).toEqual({ weapons: [ready[0], ready[2]], unarmed: false });
		expect(finalChoices(ready, ["firearm"]).weapons).toEqual([ready[1]]);
		expect(finalChoices(ready, ["unarmed"])).toEqual({ weapons: [], unarmed: true });
	});

	it("ends a mark for 1 full round as the count comes round in a later round", () => {
		const marks = [{ key: "dartingWeapon", round: 3 }, { key: "berserk", round: null }, { key: "old" }];
		expect(fullRoundMarksKept(marks, 3)).toBeNull();
		expect(fullRoundMarksKept(marks, 4)).toEqual([{ key: "berserk", round: null }, { key: "old" }]);
		expect(fullRoundMarksKept(undefined, 4)).toBeNull();
	});

	it("Two-Weapon Basics attacks with whichever of two 1-handed weapons was used less this round (p178)", () => {
		const rules = rulesOf(["two-weapon-basics"]);
		expect(actionOf(rules, "twoWeapon")).toMatchObject({ finalAttack: true, otherWeapon: true, ownCount: true, duration: "fullRound" });
		expect(effectsOf(rules, "actor", {}).handsOnPenalty).toBe(-2);
		expect(notes(rules)).toEqual([]);
		const knife = { id: "k", hands: 1, kind: "melee" };
		const pistol = { id: "p", hands: 1, kind: "firearm" };
		const rifle = { id: "r", hands: 2, kind: "firearm" };
		expect(offHandWeapons([knife, pistol], ["k", "k", "p"])).toEqual([pistol]);
		expect(offHandWeapons([knife, pistol], [])).toEqual([knife, pistol]);
		// A 2-handed weapon or a single 1-handed one doesn't count.
		expect(offHandWeapons([knife, rifle], [])).toEqual([]);
		expect(offHandWeapons([{ id: "", hands: 1, kind: "unarmed" }, knife], [])).toEqual([]);
	});
});

describe("M74 uses a round beside a longer period", () => {
	it("Contempt's free final attack is once a round, its uses per combat the starting dice, on a standard character (p176)", () => {
		const [rule] = rulesOf(["contempt"], { context: { startingDice: 3 } }).filter((entry) => entry.kind === "action");
		expect(rule).toMatchObject({ finalAttack: true, when: { targetSpecial: false }, uses: { per: "combat", max: 3, round: 1 } });
		expect(matchWhen(rule.when, { target: { special: true } })).toBe(false);
		expect(matchWhen(rule.when, { target: { special: false } })).toBe(true);
		const once = spendUses([], rule, inFight(1));
		expect(usesLeft(rule, once, inFight(1))).toBe(0);
		// A new round lets one more go; the combat has 2 left.
		expect(usesLeft(rule, once, inFight(2))).toBe(1);
		expect(usesLeft(rule, once, inFight(1), { period: true })).toBe(2);
		const twice = spendUses(once, rule, inFight(2));
		expect(usesLeft(rule, twice, inFight(3))).toBe(1);
		// Giving a use back gives back the round's too.
		expect(usesLeft(rule, spendUses(twice, rule, inFight(2), -1), inFight(2), { period: true })).toBe(2);
		expect(usesLeft(rule, spendUses(twice, rule, inFight(2), -1), inFight(2))).toBe(1);
		// A card records both, so deleting it gives both back.
		expect(spentRecords(rule, inFight(2))).toEqual([{ ref: rule.ref, per: "combat", epoch: "c1" }, { ref: rule.ref, per: "round", epoch: "c1:2" }]);
		expect(spentRecords(rule, { session: "1", combat: "", round: "" })).toEqual([{ ref: rule.ref, per: "combat", epoch: "" }]);
	});

	it("outside a fight only the period's limit counts", () => {
		const rule = { ref: "r", uses: { per: "session", max: 2, round: 1 } };
		const out = { session: "1", round: "" };
		expect(usesLeft(rule, spendUses([], rule, out), out)).toBe(1);
	});

	it("Surge of Speed and Tempo's extra uses share one a round (p83, p177)", () => {
		const [surge] = rulesOf(["surge-of-speed"], { context: { startingDice: 3 } }).filter((entry) => entry.kind === "action");
		const tempo = actionOf(abilityRules("Tactician", 4), "tempoSurge");
		expect(surge).toMatchObject({ surge: true, extraHalf: true, uses: { per: "session", round: 1, roundPool: "surgeOfSpeed" } });
		expect(tempo).toMatchObject({ surge: true, extraHalf: true, uses: { per: "session", max: 4, round: 1, roundPool: "surgeOfSpeed" } });
		const records = spendUses([], surge, inFight(1));
		expect(usesLeft(tempo, records, inFight(1))).toBe(0);
		expect(usesLeft(tempo, records, inFight(2))).toBe(1);
		expect(usesLeft(tempo, records, inFight(2), { period: true })).toBe(4);
		expect(usesLeft(surge, records, inFight(2), { period: true })).toBe(2);
		expect(spentRecords(tempo, inFight(1))[1]).toEqual({ ref: "pool:surgeOfSpeed", per: "round", epoch: "c1:1" });
	});

	it("Surge of Speed is a free action, so it's taken on the character's own count (p325, p177, p83)", () => {
		const [surge] = rulesOf(["surge-of-speed"], { context: { startingDice: 3 } }).filter((entry) => entry.kind === "action");
		const tempo = actionOf(abilityRules("Tactician", 4), "tempoSurge");
		expect(surge).toMatchObject({ time: "free", ownCount: true });
		expect(tempo).toMatchObject({ time: "free", ownCount: true });
		for (const rule of [surge, tempo]) expect(ruleProblems(rule), rule.key).toEqual([]);
	});

	it("Tempo gives a teammate a half action from Level 5, and a final attack from Level 9 (p83)", () => {
		const effects = (level) => ruleEffects(abilityRules("Tactician", level), "actor", {}).effects;
		expect(effects(4)).not.toHaveProperty("surgeTeammate");
		expect(effects(5)).toMatchObject({ surgeTeammate: true });
		expect(effects(5)).not.toHaveProperty("surgeFinal");
		expect(effects(9)).toMatchObject({ surgeTeammate: true, surgeFinal: true });
		const tempo = CLASSES.find((doc) => doc.name === "Tactician").system.abilities.find((ability) => ability.name === "Tempo");
		expect(notes(tempo.rules)).toEqual([]);
	});
});

describe("M74 special strikes", () => {
	it("Hurricane Kick's 5 kicks split among the opponents, the first taking at least 1 (p188)", () => {
		const rules = rulesOf(["kicking-supremacy"]);
		expect(rules.find((rule) => rule.key === "hurricaneKick")).toMatchObject({ attacks: 5, split: true, time: "full" });
		expect(notes(rules)).toEqual([]);
		expect(splitAttacks(5, [])).toEqual([5]);
		expect(splitAttacks(5, [2, 1])).toEqual([2, 2, 1]);
		expect(splitAttacks(5, [4])).toEqual([1, 4]);
		expect(splitAttacks(5, [5])).toBeNull();
		expect(splitAttacks(5, ["x", -2, 1.7])).toEqual([4, 0, 0, 1]);
	});

	it("Dueling Basics reaches 5 ft. past Reach once a round, a miss leaving the attacker flat-footed (p180)", () => {
		const rule = rulesOf(["dueling-basics"]).find((entry) => entry.key === "reachStretch");
		expect(rule).toMatchObject({ value: 5, uses: { per: "round", max: 1 } });
		expect(reachGap(10, 5)).toBe(5);
		expect(reachGap(5, 5)).toBe(0);
		expect(reachGap(0, 5)).toBe(0);
		expect(reachGap(undefined, 5)).toBeUndefined();
		const melee = { weapon: { kind: "melee" } };
		// Asked, its box ticked to start with where the target stands 5 ft. past Reach (F-122).
		expect(matchWhen(rule.when, { ...melee, target: { reachGap: 5 } })).toBeUndefined();
		expect(likelyWhen(rule.when, { ...melee, target: { reachGap: 5 } })).toBe(true);
		expect(likelyWhen(rule.when, { ...melee, target: { reachGap: 0 } })).toBe(false);
		expect(matchWhen(rule.when, { ...melee, target: { reachGap: 0 } })).toBe(false);
		expect(matchWhen(rule.when, { ...melee, target: { reachGap: 10 } })).toBe(false);
		expect(matchWhen(rule.when, { weapon: { kind: "firearm" }, target: { reachGap: 5 } })).toBe(false);
		expect(notes(rulesOf(["dueling-basics"]))).toEqual([]);
	});

	it("Black Palm's hit may spend a die on its exotic poison, once at a time (p190)", () => {
		const rules = rulesOf(["vital-points-supremacy"]);
		expect(rules.find((rule) => rule.kind === "reaction")).toMatchObject({
			trigger: "hit", attack: false, poison: "exotic.blackPalm", dice: 1, when: { trick: "blackPalm" }
		});
		expect(notes(rules)).toEqual([]);
		const poison = contagion("exotic.blackPalm");
		expect(poison.primary).toMatchObject({ dc: 20, onset: { formula: "0", unit: "round" } });
		expect(poison.primary.effect.attributes).toEqual([{ attribute: "con", amount: "1d2", permanent: "none" }]);
		expect(poison.secondary).toMatchObject({ dc: 20, onset: { formula: "12", unit: "hour" } });
		expect(poison.secondary.effect.conditions).toEqual([{ id: "drained", duration: null, unit: null }]);
		expect(poison).toMatchObject({ strikesOnce: true, attribute: "con", contagious: false });
		expect(poisonImmune({ running: true, marked: false })).toBe(true);
		expect(poisonImmune({ running: false, marked: true, attributeDamage: 1 })).toBe(true);
		expect(poisonImmune({ running: false, marked: true, drained: 1 })).toBe(true);
		expect(poisonImmune({ running: false, marked: true })).toBe(false);
		expect(poisonImmune({ running: false, marked: false, attributeDamage: 2 })).toBe(false);
		// What they had as it struck isn't its damage: a drained level from elsewhere leaves them open to it.
		expect(poisonImmune({ running: false, marked: true, drained: 1, before: { drained: 1, attributeDamage: 0 } })).toBe(false);
		expect(poisonImmune({ running: false, marked: true, drained: 2, before: { drained: 1 } })).toBe(true);
		expect(poisonImmune({ running: false, marked: true, attributeDamage: 3, before: { attributeDamage: 3 } })).toBe(false);
	});

	it("Vitalize heals a teammate it hits in place of hurting, once a scene each (p189)", () => {
		const rules = rulesOf(["spirit-moves"]);
		expect(rules.find((rule) => rule.key === "vitalize")).toMatchObject({ allies: true, noDamage: true });
		expect(rules.find((rule) => rule.heal)).toMatchObject({ trigger: "hit", attack: false, heal: { wounds: 1, vitality: "1d6" }, oncePerTarget: "scene" });
		const used = withTargetUsed(null, "4", "Actor.a");
		expect(usedOnThisScene(used, "4", "Actor.a")).toBe(true);
		expect(usedOnThisScene(used, "4", "Actor.b")).toBe(false);
		expect(usedOnThisScene(used, "5", "Actor.a")).toBe(false);
		expect(withTargetUsed(used, "4", "Actor.b").targets).toEqual(["Actor.a", "Actor.b"]);
		expect(withTargetUsed(used, "5", "Actor.b")).toEqual({ scene: "5", targets: ["Actor.b"] });
	});

	it("Shatter Weapon answers an adjacent attacker under Total Defense with a Smash, once a round (p189)", () => {
		const rules = rulesOf(["spirit-moves"]);
		expect(rules.find((rule) => rule.smash)).toMatchObject({
			side: "target", trigger: "attack", attack: false, when: { status: "totalDefense", adjacent: true }, uses: { per: "round", max: 1 }
		});
		expect(notes(rules)).toEqual([]);
	});

	it("holds the new fields to their rule kinds", () => {
		expect(strikeProblems({ kind: "action", finalKinds: ["melee"] })).toHaveLength(1);
		expect(strikeProblems({ kind: "action", finalAttack: true, finalKinds: ["sword"] })).toHaveLength(1);
		expect(strikeProblems({ kind: "trick", split: true, attacks: 1 })).toHaveLength(1);
		expect(strikeProblems({ kind: "reaction", attack: false, poison: "basic.nothing" })).toEqual(["unknown poison basic.nothing"]);
		expect(strikeProblems({ kind: "reaction", heal: { stress: 1 } })).toHaveLength(2);
		expect(ruleProblems({ kind: "action", key: "a", text: "A", uses: { per: "round", max: 1, round: 1 } })).toContain(
			"uses.round caps a longer period's uses, a whole number a round");
	});
});
