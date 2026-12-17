/**
 * M111: ask boxes the system can now answer, and abilities held to their time and place. Absolute Certainty (Advocate,
 * p32), Game Hunter (Scout, p45), A Sucker Born Every Minute and Long Con (Con Artist, p70), Old School (p211), Side
 * Stance and Snake Strike (p180, p177), Coiled Stance (p187), Closed Stance (p186), Garrote Basics (p180), Intense Stance
 * (Whip Basics, p182), Superior Documentation (p211), Unfair Advantage (p203), Local Hero (p209), the city's abilities
 * (p30: Behind the Scenes p32, Procure p40) and the Intel Phase's (p400, p425; the abilities on p37, p50, p72, p79, p80,
 * p83, p211). Page numbers are PDF pages (printed page + 2). Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assembleCheck } from "../../../module/rules/checks.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { CONDITION_KEYS, CONDITION_READERS, matchWhen } from "../../../module/rules/feat-conditions.js";
import { EFFECTS, expandSourceRules, heldAbilities, rollModifiers, ruleBaseName, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	CERTAINTY_SKILL, HOME_TURF_OPPOSED, OLD_SCHOOL, certaintyWin, feintState, feintsAfterAttack, idleRoundReady, isKept, keptIn,
	networkingOpposes, originInsightRaise, raisedInsight, reflexBelow, sharedNames, sharesTraining, withFeint, withKept,
	withSeduced, withinThreat
} from "../../../module/rules/opponent-facts.js";
import { rulesOf } from "./feat-data.js";

/**
 * Whether an action rule's text says it's taken in the Intel Phase (p400, p425), so it must carry `intelPhase`.
 * @param {{kind?: string, text?: string}} rule
 * @returns {boolean}
 */
const saysIntelPhase = (rule) => rule?.kind === "action" && /^In the Intel Phase\b/.test(String(rule.text ?? ""));

const PACKS = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));
const CLASSES = readdirSync(`${PACKS}classes`).map((file) => JSON.parse(readFileSync(`${PACKS}classes/${file}`, "utf8"))).filter((entry) => entry.type === "class");

/** One class's abilities as rule sources at a class level. */
function abilityRules(name, level, context = {}) {
	const cls = CLASSES.find((entry) => entry.name === name);
	const held = { id: "c", name: cls.name, level, table: cls.system.table, abilities: abilityLevels(cls.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [held], sources: { c: cls.system.abilities }, legacy: legacyAbilities([held]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ...context });
}

/** A class ability's written rules. */
const abilityOf = (file, name) => doc(`classes/${file}`).system.abilities.find((entry) => entry.name === name);
const ruleOf = (path, id) => doc(path).system.rules.find((rule) => rule.id === id);
const bonusOf = (rules, roll, context, field = "bonus") => rollModifiers(rules, roll, context, { field }).modifiers.reduce((sum, entry) => sum + Number(entry.value), 0);
const offeredOf = (rules, roll, context, field = "bonus") => rollModifiers(rules, roll, context, { field }).offered.map((entry) => entry.rule.id);

describe("M111 the facts kept about others (module/rules/opponent-facts.js)", () => {
	it("keeps characters for a period, dropping earlier periods' and repeats", () => {
		const kept = withKept(withKept([{ uuid: "old", epoch: "1" }], "2", "a"), "2", "b");
		expect(kept).toEqual([{ uuid: "a", epoch: "2" }, { uuid: "b", epoch: "2" }]);
		expect(withKept(kept, "2", "a")).toEqual([{ uuid: "b", epoch: "2" }, { uuid: "a", epoch: "2" }]);
		expect(isKept(kept, 2, "a")).toBe(true);
		expect(isKept(kept, "3", "a")).toBe(false);
		expect(isKept(kept, "2", "")).toBe(false);
		expect(keptIn("junk", "1")).toEqual([]);
	});

	it("counts only an opposed Resolve check won against someone else for Absolute Certainty (p32)", () => {
		expect(CERTAINTY_SKILL).toBe("resolve");
		expect(certaintyWin({ skill: "resolve", winner: "a", loser: "b" })).toBe(true);
		expect(certaintyWin({ skill: "notice", winner: "a", loser: "b" })).toBe(false);
		expect(certaintyWin({ skill: "resolve", winner: "a", loser: null })).toBe(false);
		expect(certaintyWin({ skill: "resolve", winner: "a", loser: "a" })).toBe(false);
	});

	it("keeps the seduced for good (Long Con, p70)", () => {
		expect(withSeduced(["a", "b"], "a")).toEqual(["b", "a"]);
		expect(withSeduced(undefined, "c")).toEqual(["c"]);
	});

	it("keeps a won Feint for the next attack, and Snake Strike's for its round (p177, p180)", () => {
		const kept = withFeint([{ uuid: "x", combat: "old", round: 1 }], { uuid: "t", combat: "c", round: 2, snake: true });
		expect(kept).toEqual([{ uuid: "t", combat: "c", round: 2, snake: true }]);
		expect(feintState(kept, { uuid: "t", combat: "c", round: 2 })).toEqual({ feinted: true, snake: true });
		// Snake Strike's die is lost as the round ends; Side Stance's waits for the next attack.
		expect(feintState(kept, { uuid: "t", combat: "c", round: 3 })).toEqual({ feinted: true, snake: false });
		const after = feintsAfterAttack(kept, "t");
		expect(feintState(after, { uuid: "t", combat: "c", round: 2 })).toEqual({ feinted: false, snake: true });
		expect(feintState(kept, { uuid: "t", combat: "other", round: 2 })).toEqual({ feinted: false, snake: false });
		expect(feintState(kept, { uuid: "t", combat: "", round: 2 })).toEqual({ feinted: false, snake: false });
	});

	it("compares Reflex save bonuses for Coiled Stance (p187)", () => {
		expect(reflexBelow(2, 5)).toBe(true);
		expect(reflexBelow(5, 5)).toBe(false);
		expect(reflexBelow(undefined, 5)).toBeUndefined();
	});

	it("shares 1 class ability or 3 feats, at the mission's Threat Level or below (Old School, p211)", () => {
		expect(OLD_SCHOOL).toEqual({ abilities: 1, feats: 3 });
		expect(sharedNames(["Quick Draw", " point blank "], ["point blank", "Other"])).toBe(1);
		expect(sharesTraining({ abilities: ["Networks"], feats: [] }, { abilities: ["networks"], feats: [] })).toBe(true);
		expect(sharesTraining({ feats: ["A", "B", "C"] }, { feats: ["a", "b", "c", "d"] })).toBe(true);
		expect(sharesTraining({ feats: ["A", "B"] }, { feats: ["A", "B"] })).toBe(false);
		expect(withinThreat(5, 5)).toBe(true);
		expect(withinThreat(6, 5)).toBe(false);
		expect(withinThreat(undefined, 5)).toBeUndefined();
	});

	it("shares a class ability whatever was chosen for it (Old School, p211)", () => {
		// A rule is named with its source's choice ("Weapon Specialist (Handguns)"), so Old School reads its base name.
		const source = (ref, chosen) => ({
			ref, name: "Weapon Specialist", source: "ability", grants: [], rules: [{ id: "r", kind: "effect", key: "x", value: 1 }], options: [], context: {},
			...(chosen ? { chosen } : {})
		});
		const names = (src) => expandSourceRules([src]).flatMap((entry) => entry.rules).map(ruleBaseName);
		const agent = names(source("ability:a:weaponSpecialist", "Handguns"));
		expect(agent).toEqual(["Weapon Specialist"]);
		expect(sharesTraining({ abilities: agent, feats: [] }, { abilities: names(source("ability:b:weaponSpecialist", "")), feats: [] })).toBe(true);
		expect(sharesTraining({ abilities: agent, feats: [] }, { abilities: names(source("ability:c:weaponSpecialist", "Rifles")), feats: [] })).toBe(true);
	});

	it("readies Intense Stance after a round in it with no attack check (p182)", () => {
		expect(idleRoundReady(false)).toBe(true);
		expect(idleRoundReady(true)).toBe(false);
	});

	it("raises each insight bonus by 1, leaving penalties and other types (Unfair Advantage, p203)", () => {
		const raised = raisedInsight([{ type: "insight", value: 2 }, { type: "insight", value: -1 }, { type: "morale", value: 2 }, { value: 1 }], 1);
		expect(raised.map((entry) => entry.value)).toEqual([3, -1, 2, 1]);
		expect(raisedInsight([{ type: "insight", value: 2 }], 0)[0].value).toBe(2);
		expect(originInsightRaise(2, 1)).toBe(1);
		expect(originInsightRaise(0, 1)).toBe(0);
	});

	it("adds the raise once to a check's best insight bonus, insight never stacking (p203)", () => {
		const check = (insightUp) => assembleCheck({
			skill: { ranks: 4, insight: 0, resultCap: 30 }, attributeMod: 1,
			choices: { featModifiers: [{ label: "feat", name: "A", type: "insight", value: 2 }, { label: "feat", name: "B", type: "insight", value: 3 }], insightUp }
		});
		expect(check(0).bonus).toBe(8);
		expect(check(1).bonus).toBe(9);
	});

	it("lets Networking oppose the five checks on home turf (Local Hero, p209)", () => {
		expect(HOME_TURF_OPPOSED).toEqual(["investigation", "notice", "sneak", "streetwise", "survival"]);
		expect(networkingOpposes("notice")).toBe(true);
		expect(networkingOpposes("search")).toBe(false);
		expect(networkingOpposes("sneak", ["sneak"])).toBe(true);
	});

	it("reads an action rule's text for the Intel Phase", () => {
		expect(saysIntelPhase({ kind: "action", text: "In the Intel Phase, pick a feat" })).toBe(true);
		expect(saysIntelPhase({ kind: "action", text: "In the Intel Phase: load a computer" })).toBe(true);
		expect(saysIntelPhase({ kind: "effect", text: "In the Intel Phase, pick a feat" })).toBe(false);
		expect(saysIntelPhase({ kind: "action", text: "Skill training, even outside the Intel Phase" })).toBe(false);
	});
});

describe("M111 the conditions (module/rules/feat-conditions.js)", () => {
	const NEW = ["targetType", "targetBeaten", "targetMarked", "targetSeduced", "targetFeinted", "targetReflexBelow", "sharedSquare", "sharesTraining",
		"targetWithinThreat", "coverIdentity"];

	it("are all known conditions", () => {
		for (const key of NEW) expect(CONDITION_KEYS, key).toContain(key);
	});

	it("ask with no target, and answer with one", () => {
		const facts = {
			targetType: ["animal", { type: "animal" }, { type: "character" }],
			targetBeaten: [true, { beaten: true }, { beaten: false }],
			targetMarked: [true, { conMarked: true }, { conMarked: false }],
			targetSeduced: [true, { seduced: true }, { seduced: false }],
			targetFeinted: [true, { feinted: true }, { feinted: false, snakeFeinted: true }],
			targetReflexBelow: [true, { reflexBelow: true }, { reflexBelow: false }],
			sharedSquare: [true, { sharedSquare: true }, { sharedSquare: false }],
			sharesTraining: [true, { sharesTraining: true }, { sharesTraining: false }],
			targetWithinThreat: [true, { withinThreat: true }, { withinThreat: false }]
		};
		for (const [key, [expected, yes, no]] of Object.entries(facts)) {
			expect(CONDITION_READERS[key](expected, {}), `${key} without a target`).toBeUndefined();
			expect(CONDITION_READERS[key](expected, { target: yes }), key).toBe(true);
			expect(CONDITION_READERS[key](expected, { target: no }), key).toBe(false);
		}
		expect(CONDITION_READERS.targetFeinted("snake", { target: { feinted: false, snakeFeinted: true } })).toBe(true);
		expect(CONDITION_READERS.targetFeinted("snake", { target: { feinted: true, snakeFeinted: false } })).toBe(false);
	});

	it("read the roller's cover identity", () => {
		expect(CONDITION_READERS.coverIdentity(true, {})).toBeUndefined();
		expect(CONDITION_READERS.coverIdentity(true, { coverIdentity: true })).toBe(true);
		expect(CONDITION_READERS.coverIdentity(true, { coverIdentity: false })).toBe(false);
	});

	it("register insightUp and homeTurfOppose as effects", () => {
		expect(EFFECTS.insightUp).toEqual({ scope: "actor", merge: "max" });
		expect(EFFECTS.homeTurfOppose).toEqual({ scope: "check", merge: "set" });
	});

	it("refuses an idleMark off a stance", () => {
		expect(ruleProblems({ kind: "stance", key: "s", text: "S", idleMark: "ready" })).toEqual([]);
		expect(ruleProblems({ kind: "action", key: "a", text: "A", idleMark: "ready" })).toContain("idleMark is a stance's mark key");
		expect(ruleProblems({ kind: "stance", key: "s", text: "S", idleMark: 3 })).toContain("idleMark is a stance's mark key");
	});
});

describe("M111 the packs", () => {
	it("bumps the changed feats' rules versions", () => {
		for (const [file, least] of [["old-school", 3], ["fencing-basics", 3], ["snake-strike", 5], ["boxing-basics", 5], ["garrote-basics", 4], ["whip-basics", 3],
			["superior-documentation", 4], ["unfair-advantage", 3], ["local-hero", 4], ["total-control", 6]]) {
			expect(doc(`feats/${file}`).system.rulesVersion, file).toBeGreaterThanOrEqual(least);
		}
	});

	it("gives Absolute Certainty's +2 morale on an opposed check against someone beaten on Resolve this scene (p32)", () => {
		const rules = abilityRules("Advocate", 1);
		expect(bonusOf(rules, "skill", { opposed: true, target: { beaten: true } })).toBe(2);
		expect(offeredOf(rules, "skill", { opposed: true, target: { beaten: false } })).toEqual([]);
		// A target beaten, but not known to be opposed: asked. No target: asked.
		expect(offeredOf(rules, "skill", { target: { beaten: true } })).toEqual(["certainty"]);
		expect(offeredOf(rules, "skill", { opposed: true })).toEqual(["certainty"]);
		expect(abilityOf("advocate", "Absolute Certainty").rules.find((rule) => rule.id === "certainty").type).toBe("morale");
	});

	it("gives Game Hunter +3 threat range against an animal only (p45)", () => {
		// An option of Huntsman's, read as written.
		const rules = doc("classes/scout").system.abilities.flatMap((entry) => entry.rules ?? []).filter((rule) => rule.id === "gameHunter");
		expect(rules.length).toBe(1);
		expect(rules[0].when).toEqual({ targetType: "animal" });
		expect(rules[0].value).toBe(3);
		expect(matchWhen(rules[0].when, { target: { type: "animal" } })).toBe(true);
		expect(matchWhen(rules[0].when, { target: { type: "character" } })).toBe(false);
	});

	it("cuts the Con Artist's error range against the Marked, and raises threat from Level 7 (p70)", () => {
		const context = { skill: "bluff", target: { conMarked: true } };
		expect(bonusOf(abilityRules("Con Artist", 2), "skill", context, "error")).toBe(-1);
		expect(bonusOf(abilityRules("Con Artist", 2), "skill", context, "threat")).toBe(0);
		expect(bonusOf(abilityRules("Con Artist", 7), "skill", context, "threat")).toBe(1);
		expect(bonusOf(abilityRules("Con Artist", 7), "skill", { skill: "manipulate", target: { conMarked: false } }, "error")).toBe(0);
		expect(bonusOf(abilityRules("Con Artist", 7), "skill", { skill: "impress", target: { conMarked: true } }, "error")).toBe(0);
		expect(offeredOf(abilityRules("Con Artist", 7), "skill", { skill: "bluff" }, "error")).toEqual(["error"]);
	});

	it("cuts a Complex Task's Challenges and a conflict's Lead against the seduced by the Wis bonus, at least 1, from Level 8 (p70)", () => {
		const longCon = abilityOf("con-artist", "Long Con");
		expect(longCon.rules.filter((rule) => rule.kind === "note")).toEqual([]);
		const at = (level, wis) => abilityRules("Con Artist", level, { mod: { str: 0, dex: 0, con: 0, int: 0, wis, cha: 2 } });
		const start = { attribute: "cha", complexTask: "start", target: { seduced: true } };
		expect(ruleEffects(at(8, 3), "check", start).effects.taskChallenges).toBe(-3);
		expect(ruleEffects(at(8, 0), "check", start).effects.taskChallenges).toBe(-1);
		expect(ruleEffects(at(7, 3), "check", start).effects.taskChallenges).toBeUndefined();
		expect(ruleEffects(at(8, 3), "check", { ...start, target: { seduced: false } }).effects.taskChallenges).toBeUndefined();
		// Never a box in a task's own check.
		expect(ruleEffects(at(8, 3), "check", { attribute: "cha", complexTask: "challenge" }).offered.map((entry) => entry.rule.id)).not.toContain("seducedTask");
		const lead = (role, seduced) => ruleEffects(at(8, 2), "actor", { conflict: { type: "seduction", role }, target: { seduced } }).effects.leadShift;
		expect(lead("predator", true)).toBe(-2);
		expect(lead("predator", false)).toBeUndefined();
		// The book says the Lead decreases, whichever side the Con Artist is on.
		expect(lead("prey", true)).toBe(-2);
	});

	it("gives Old School +4 on Charisma-based checks against a fellow at the mission's Threat Level (p211)", () => {
		const rules = rulesOf(["old-school"]);
		expect(bonusOf(rules, "skill", { attribute: "cha", target: { sharesTraining: true, withinThreat: true } })).toBe(4);
		expect(bonusOf(rules, "skill", { attribute: "cha", target: { sharesTraining: true, withinThreat: false } })).toBe(0);
		expect(bonusOf(rules, "skill", { attribute: "cha", target: { sharesTraining: false, withinThreat: true } })).toBe(0);
		expect(offeredOf(rules, "skill", { attribute: "cha" })).toEqual(["cha"]);
		expect(offeredOf(rules, "skill", { attribute: "wis" })).toEqual([]);
	});

	it("gives Side Stance its sneak attack die on a Feinted opponent, and Snake Strike's once its weapon is known (p177, p180; M151)", () => {
		const side = rulesOf(["fencing-basics"]);
		expect(ruleEffects(side, "attack", { stance: "sideStance", target: { feinted: true } }).effects.sneakDice).toBe(1);
		expect(ruleEffects(side, "attack", { stance: "sideStance", target: { feinted: false } }).effects.sneakDice).toBeUndefined();
		expect(ruleEffects(side, "attack", { stance: "", target: { feinted: true } }).effects.sneakDice).toBeUndefined();
		const snake = rulesOf(["snake-strike"]);
		expect(ruleEffects(snake, "attack", { target: { snakeFeinted: false } }).offered.map((entry) => entry.rule.id)).not.toContain("sneak");
		// M151: the attack reads the Feint's drawn weapon (module/rules/known-boxes.js snakeDie); asked only while it can't.
		expect(ruleEffects(snake, "attack", { target: { snakeFeinted: true } }).effects.sneakDice).toBe(1);
		expect(ruleEffects(snake, "attack", { target: {} }).offered.map((entry) => entry.rule.id)).toContain("sneak");
	});

	it("reads Coiled Stance's Reflex, Closed Stance's square and Garrote Basics' garrote (p180, p186, p187)", () => {
		const coiled = rulesOf(["brawling-basics"]);
		const unarmed = { stance: "coiledStance", weapon: { kind: "unarmed" } };
		expect(bonusOf(coiled, "attack", { ...unarmed, target: { reflexBelow: true } })).toBe(2);
		expect(bonusOf(coiled, "attack", { ...unarmed, target: { reflexBelow: false } })).toBe(0);
		const closed = rulesOf(["boxing-basics"]);
		expect(bonusOf(closed, "damage", { stance: "closedStance", weapon: { kind: "unarmed" }, target: { sharedSquare: true } })).toBe(2);
		expect(bonusOf(closed, "damage", { stance: "closedStance", weapon: { kind: "unarmed" }, target: { sharedSquare: false } })).toBe(0);
		const garrote = rulesOf(["garrote-basics"]);
		expect(bonusOf(garrote, "skill", { action: "grapple", armed: [{ name: "Garrote", kind: "melee" }] }, "threat")).toBe(2);
		expect(bonusOf(garrote, "skill", { action: "grapple", armed: [{ name: "Knife", kind: "melee" }] }, "threat")).toBe(0);
		expect(bonusOf(garrote, "skill", { action: "grapple", armed: [] }, "threat")).toBe(0);
	});

	it("gives Intense Stance +2 melee attack and damage while its idle round's mark holds (p182)", () => {
		expect(ruleOf("feats/whip-basics", "intenseStance").idleMark).toBe("intenseReady");
		const rules = rulesOf(["whip-basics"]);
		const ready = { stance: "intenseStance", weapon: { melee: true }, marks: ["intenseReady"] };
		expect(bonusOf(rules, "attack", ready)).toBe(2);
		expect(bonusOf(rules, "damage", ready)).toBe(2);
		expect(bonusOf(rules, "attack", { ...ready, marks: [] })).toBe(0);
		expect(offeredOf(rules, "attack", { ...ready, marks: [] })).toEqual([]);
	});

	it("gives Superior Documentation's +1 gear bonus to Bluff only while using a cover identity (p211)", () => {
		const rules = rulesOf(["superior-documentation"]);
		expect(bonusOf(rules, "skill", { skill: "bluff", coverIdentity: true })).toBe(1);
		expect(bonusOf(rules, "skill", { skill: "bluff", coverIdentity: false })).toBe(0);
		expect(rollModifiers(rules, "skill", { skill: "bluff", coverIdentity: true }).modifiers[0].type).toBe("gear");
	});

	it("makes Unfair Advantage an effect, asking nothing (p203)", () => {
		const rules = rulesOf(["unfair-advantage"]);
		expect(rules.map((rule) => [rule.id, rule.kind, rule.key])).toEqual([["insight", "effect", "insightUp"]]);
		expect(ruleEffects(rules, "actor", {}).effects.insightUp).toBe(1);
		expect(offeredOf(rules, "skill", {})).toEqual([]);
	});

	it("gives Local Hero Home Turf's mark, its Request bonus and Networking's opposition on home turf (p209)", () => {
		const rules = rulesOf(["local-hero"], { context: { featCount: { terrain: 2 } } });
		expect(rules.find((rule) => rule.kind === "action")).toMatchObject({ key: "homeTurf", mark: "homeTurf", duration: "scene" });
		expect(rules.filter((rule) => rule.kind === "note")).toEqual([]);
		expect(ruleEffects(rules, "request", { marks: ["homeTurf"] }).effects.categoryRequestBonus).toBe(2);
		expect(ruleEffects(rules, "check", { marks: ["homeTurf"] }).effects.homeTurfOppose).toEqual(HOME_TURF_OPPOSED);
		// Without the mark, the Request bonus is asked and the opposition isn't offered at all by a contest.
		expect(ruleEffects(rules, "request", { marks: [] }).offered.map((entry) => entry.rule.id)).toEqual(["request"]);
		expect(ruleEffects(rules, "check", { marks: [] }).effects.homeTurfOppose).toBeUndefined();
	});

	it("holds Behind the Scenes and Procure to a city (p30, p32, p40)", () => {
		const behind = abilityOf("advocate", "Behind the Scenes").rules.find((rule) => rule.id === "behindTheScenes");
		expect(behind.when).toEqual({ terrain: "urban" });
		const procure = abilityOf("intruder", "Criminal Mind").rules.filter((rule) => ["procureRequest", "procureDelivery"].includes(rule.id));
		expect(procure.map((rule) => [rule.when, rule.box])).toEqual([[{ terrain: "urban" }, "procure"], [{ terrain: "urban" }, "procure"]]);
		// Cover-Up is an action held to a city too, since M126.
		const coverUp = doc("classes/advocate").system.abilities.flatMap((entry) => entry.rules ?? []).find((rule) => rule.id === "coverUp");
		expect([coverUp.kind, coverUp.when]).toEqual(["action", { terrain: "urban" }]);
	});

	it("holds the temporary feats, War Chest, Security Detail and Total Control to the Intel Phase (p37, p50, p72, p79, p80, p83, p211)", () => {
		for (const file of ["faceman", "snoop", "counter-terrorist", "raptor", "tactician"]) {
			const pick = doc(`classes/${file}`).system.abilities.flatMap((entry) => entry.rules ?? []).find((rule) => rule.key === "temporaryFeat");
			expect(pick, file).toMatchObject({ intelPhase: true });
			expect(pick.text.startsWith("In the Intel Phase"), file).toBe(true);
		}
		const politico = doc("classes/politico").system.abilities.flatMap((entry) => entry.rules ?? []).filter((rule) => rule.kind === "action");
		expect(politico.find((rule) => rule.key === "warChest").intelPhase).toBe(true);
		expect(politico.find((rule) => rule.key === "securityDetail").intelPhase).toBe(true);
		expect(ruleOf("feats/total-control", "rise").intelPhase).toBe(true);
	});

	it("flags every action rule whose text begins \"In the Intel Phase\", in every pack that holds rules", () => {
		const missing = [];
		const walk = (value, where) => {
			if (Array.isArray(value)) return value.forEach((entry) => walk(entry, where));
			if (!value || typeof value !== "object") return;
			if (saysIntelPhase(value) && value.intelPhase !== true) missing.push(`${where}: ${value.text}`);
			for (const entry of Object.values(value)) walk(entry, where);
		};
		for (const dir of ["classes", "feats", "specialties", "talents", "agents", "npcs"]) {
			let files;
			try {
				files = readdirSync(`${PACKS}${dir}`);
			} catch {
				continue;
			}
			for (const file of files) walk(JSON.parse(readFileSync(`${PACKS}${dir}/${file}`, "utf8")), `${dir}/${file}`);
		}
		expect(missing).toEqual([]);
	});
});
