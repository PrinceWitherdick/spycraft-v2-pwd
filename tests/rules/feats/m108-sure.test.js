/**
 * M108: sure successes and class-ability Strategies. The skipCheck effect (Master Cracker p38, Master Tracker p46,
 * That's Impossible! p54, Insane Stunt p83), the class abilities' Strategies spending their uses (cards p481, p482, p484,
 * p486, p489; The Getaway p85), Crusade (p33) and Master Thief (p40), Convincing (p36), Defensive and Offensive Driving
 * (p194), Baby It (p193) and One Hand on the Wheel (p195). Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { EFFECTS, abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { SUCCEED_OVER, convincingDue, declareOpposed, skipCheckReaches, skippedResult } from "../../../module/rules/sure-success.js";
import { allowedActions, cardOutcome, changeCard } from "../../../module/rules/check-card.js";
import { MOVE_CONFLICTS, abilityUsesLeft, checkStrategy, heldAbilities, strategyUse, strategyUseKeys, strategyUseRule, termMet } from "../../../module/rules/conflicts.js";
import { STRATEGIES, findStrategy } from "../../../module/rules/conflict-strategies.js";
import { describeTerm, strategyCardData } from "../../../module/rules/conflict-view.js";
import { babiedDue, harmOf, harmWith } from "../../../module/rules/vehicle-damage.js";
import { rulesOf } from "./feat-data.js";

const PACKS = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));

/** A class ability's rules, as a character holding it at a class level with the options given would have them. */
function abilityRules(file, name, { options = [], classLevel = 10, context = {}, cell = {} } = {}) {
	const definition = doc(`classes/${file}`).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral: 1, classLevel, gained: 1, cell, optionCount: {} })], context);
}

/** Every rule of an ability, unresolved, with its ability's option keys. */
function writtenRules(file, name) {
	const definition = doc(`classes/${file}`).system.abilities.find((ability) => ability.name === name);
	return { rules: definition.rules ?? [], options: (definition.options ?? []).map((option) => option.key) };
}

/** A card for an active check. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

const OWNER = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };
const OPPONENT = { isGM: false, ownsRoller: false, hasOpponent: true, seesCard: true };

describe("M108 the packs: these abilities and feats are rules, not counters", () => {
	it("passes ruleProblems for every rule changed", () => {
		const abilities = [["hacker", "Master Cracker"], ["scout", "Master Tracker"], ["wheelman", "That's Impossible!"], ["stuntman", "Insane Stunt"],
			["transporter", "The Getaway"], ["advocate", "Crusade"], ["intruder", "Criminal Mind"], ["faceman", "Masks"]];
		for (const [file, name] of abilities) {
			const { rules, options } = writtenRules(file, name);
			expect(rules.length, name).toBeGreaterThan(0);
			for (const rule of rules) expect(ruleProblems(rule, { options }), `${file} ${rule.id}`).toEqual([]);
		}
		for (const file of ["baby-it", "defensive-driving", "offensive-driving", "one-hand-on-the-wheel"]) {
			for (const rule of doc(`feats/${file}`).system.rules) expect(ruleProblems(rule, {}), `${file} ${rule.id}`).toEqual([]);
		}
		for (const key of ["skipCheck", "getawayAdvantages", "convincing", "babyIt"]) expect(EFFECTS[key], key).toBeTruthy();
	});

	it("keeps the rules' ids, so the uses already spent still count", () => {
		const ids = [["hacker", "Master Cracker", "masterCracker"], ["scout", "Master Tracker", "masterTracker"], ["wheelman", "That's Impossible!", "thatsImpossible"],
			["stuntman", "Insane Stunt", "insaneStunt"], ["transporter", "The Getaway", "getaway"], ["advocate", "Crusade", "crusade"],
			["intruder", "Criminal Mind", "masterThief"], ["faceman", "Masks", "convincing"]];
		for (const [file, name, id] of ids) expect(writtenRules(file, name).rules.some((rule) => rule.id === id), `${file} ${id}`).toBe(true);
		expect(doc("feats/baby-it").system.rules[0].id).toBe("ignore");
	});
});

describe("M108 skipCheck: a check that succeeds with no roll (p38, p46, p54, p83)", () => {
	it("reaches a DC up to the class level + 20, and needs a DC", () => {
		expect(SUCCEED_OVER).toBe(20);
		expect(skipCheckReaches(30, 10 + SUCCEED_OVER)).toBe(true);
		expect(skipCheckReaches(31, 10 + SUCCEED_OVER)).toBe(false);
		expect(skipCheckReaches(null, 30)).toBe(false);
		expect(skipCheckReaches(15, 0)).toBe(false);
		expect(skippedResult(25)).toMatchObject({ result: 25, success: true, threat: false, error: false, skipped: true });
		expect(skippedResult(null)).toBeNull();
	});

	it("posts a success whose result is the DC, which can't be boosted, err or threaten", () => {
		const skipped = card({ natural: null, dc: 28, skipped: "Master Cracker" });
		const outcome = cardOutcome(skipped);
		expect(outcome).toMatchObject({ success: true, result: 28, threat: false, error: false, canBoost: false, canActivateThreat: false, canActivateError: false });
		expect(allowedActions(outcome, OWNER, skipped)).not.toContain("boost");
	});

	it("asks on the ability's own checks, with the class level as its value", () => {
		const asked = (file, name, context) => ruleEffects(abilityRules(file, name, { cell: { uses: 1 } }), "check", context).offered.length;
		expect(asked("hacker", "Master Cracker", { skill: "analysis", check: "decipher" })).toBe(1);
		expect(asked("hacker", "Master Cracker", { skill: "computers", check: "hack" })).toBe(0);
		expect(asked("scout", "Master Tracker", { skill: "sneak", check: "hide" })).toBe(1);
		// "When operating any vehicle or mount" (p54): the vehicles' and mounts' Maneuver checks, not one on foot.
		for (const [skill, check] of [["drive", "maneuverVehicle"], ["survival", "maneuverAnimal"], ["tactics", "maneuverCrewedVehicle"]]) {
			expect(asked("wheelman", "That's Impossible!", { skill, check }), check).toBe(1);
		}
		expect(asked("wheelman", "That's Impossible!", { skill: "athletics", check: "maneuverFoot" })).toBe(0);
		// "On foot or driving a personal vehicle" (p83).
		expect(asked("stuntman", "Insane Stunt", { skill: "athletics", check: "maneuverFoot" })).toBe(1);
		expect(asked("stuntman", "Insane Stunt", { skill: "acrobatics", check: "maneuverPersonalVehicle" })).toBe(1);
		expect(asked("stuntman", "Insane Stunt", { skill: "drive", check: "maneuverVehicle" })).toBe(0);
		const rules = abilityRules("wheelman", "That's Impossible!", { classLevel: 12, cell: { uses: 2 } });
		const offered = ruleEffects(rules, "check", { skill: "drive", check: "maneuverVehicle" }).offered;
		const ticked = ruleEffects(rules, "check", { skill: "drive", check: "maneuverVehicle" }, { ticked: new Set([offered[0].ref]) });
		expect(ticked.effects.skipCheck).toBe(12);
		expect(ticked.applied[0].uses).toMatchObject({ per: "session", max: 2 });
	});
});

describe("M108 the class abilities' Strategies spend their uses (p481, p482, p484, p486, p489)", () => {
	const impossible = findStrategy("chase", "thatsImpossible");
	const term = impossible.requires[0];

	it("opens That's Impossible! to Insane Stunt, and to The Getaway as Prey alone (p83, p85)", () => {
		expect(termMet(term, { abilities: ["insane stunt"], role: "predator" })).toBe(true);
		expect(termMet(term, { abilities: ["the getaway"], role: "prey" })).toBe(true);
		expect(termMet(term, { abilities: ["the getaway"], role: "predator" })).toBe(false);
		expect(heldAbilities(term, { abilities: ["the getaway", "that's impossible"], role: "predator" })).toEqual(["that's impossible"]);
		expect(termMet(term, { abilities: null })).toBeNull();
	});

	it("opens it to Insane Stunt on foot or driving a personal vehicle alone (p83; F-238)", () => {
		expect(termMet(term, { abilities: ["insane stunt"], role: "prey", mode: "foot" })).toBe(true);
		expect(termMet(term, { abilities: ["insane stunt"], role: "prey", mode: "personal" })).toBe(true);
		expect(termMet(term, { abilities: ["insane stunt"], role: "prey", mode: "vehicle" })).toBe(false);
		expect(termMet(term, { abilities: ["insane stunt"], role: "prey", mode: "crewed" })).toBe(false);
		expect(termMet(term, { abilities: ["insane stunt", "the getaway"], role: "prey", mode: "vehicle" }), "The Getaway still opens it in a sedan").toBe(true);
		expect(termMet(term, { abilities: ["insane stunt"], role: "prey", mode: null }), "an unknown mode rules nothing out").toBe(true);
		const words = describeTerm(term, (key, data) => (data ? `${key}(${Object.values(data).join("; ")})` : key));
		expect(words).toContain("spycraft.conflict.requires.onlyIn(Insane Stunt; spycraft.conflict.requires.modes.foot");
	});

	it("spends Insane Stunt's and The Getaway's use as the Strategy is chosen, That's Impossible!'s as it wins (p83, p85, p369; F-300)", () => {
		const facts = (abilities, ruleUses) => ({ abilities, role: "prey", mode: "personal", ruleUses });
		expect(strategyUse(impossible, facts(["the getaway"], { getaway: 1 }))).toEqual({ rule: "getaway", on: "choice" });
		expect(strategyUse(impossible, facts(["insane stunt"], { insaneStunt: 1 }))).toEqual({ rule: "insaneStunt", on: "choice" });
		expect(strategyUse(impossible, facts(["that's impossible"], { thatsImpossible: 1 }))).toEqual({ rule: "thatsImpossible", on: "win" });
		expect(strategyUse(impossible, facts(["the getaway"], { getaway: 0 }))).toBeNull();
	});

	it("closes the Strategy once none of the uses is left, saying so", () => {
		const facts = (left) => ({ lead: 5, abilities: ["that's impossible"], role: "prey", ruleUses: { thatsImpossible: left } });
		expect(checkStrategy(impossible, facts(1)).met).toBe(true);
		const spent = checkStrategy(impossible, facts(0));
		expect(spent.met).toBe(false);
		const shown = strategyCardData(impossible, spent);
		expect(shown.blocked).toBe(true);
		expect(describeTerm(shown.reason, (key) => key)).toBe("spycraft.conflict.noUsesLeft");
		// Uses that can't be told (an NPC's ability) leave it open.
		expect(checkStrategy(impossible, { ...facts(0), ruleUses: null }).met).toBe(true);
		expect(abilityUsesLeft(term, { abilities: ["that's impossible", "insane stunt"], ruleUses: { thatsImpossible: 0, insaneStunt: 2 } })).toBe(2);
	});

	it("spends the first held ability with a use left", () => {
		const facts = { abilities: ["that's impossible", "the getaway"], role: "prey", ruleUses: { thatsImpossible: 0, getaway: 1 } };
		expect(strategyUseRule(impossible, facts)).toBe("getaway");
		expect(strategyUseRule(impossible, { ...facts, ruleUses: { thatsImpossible: 1, getaway: 1 } })).toBe("thatsImpossible");
		expect(strategyUseRule(impossible, { ...facts, ruleUses: { thatsImpossible: 0, getaway: 0 } })).toBeNull();
		expect(strategyUseRule(findStrategy("chase", "ram"), facts)).toBeNull();
		expect(strategyUseKeys(STRATEGIES).sort()).toEqual(["baldFacedLie", "bigBrother", "getaway", "globalSearch", "insaneStunt", "masterCracker",
			"masterTracker", "thatsImpossible"]);
	});

	it("gives The Getaway's wins 2 more Advantages, 3 at Level 8 (p85)", () => {
		const more = (uses) => abilityRules("transporter", "The Getaway", { cell: { uses } }).find((rule) => rule.key === "getawayAdvantages");
		expect(more(1).value).toBe(2);
		expect(more(2).value).toBe(3);
		expect(more(2).uses).toMatchObject({ per: "session", max: 2 });
	});
});

describe("M108 Crusade and Master Thief: an opposed result set to the other's + 1 (p33, p40)", () => {
	it("asks on an opposed check with the class's skills, Master Thief with 4 ranks or more", () => {
		const [crusade] = writtenRules("advocate", "Crusade").rules;
		expect(crusade.key).toBe("declareResult");
		expect(matchWhen(crusade.when, { skill: "bluff", opposed: true })).toBe(undefined);
		expect(matchWhen(crusade.when, { skill: "bluff", opposed: false })).toBe(false);
		// Any Advocate class skill for the character, those By Any Means adds among them (p32–33; F-259).
		const advocate = { advocate: ["bluff", "resolve", "sneak"] };
		expect(matchWhen(crusade.when, { skill: "bluff", opposed: true, classSkills: advocate })).toBe(undefined);
		expect(matchWhen(crusade.when, { skill: "sneak", opposed: true, classSkills: advocate })).toBe(undefined);
		expect(matchWhen(crusade.when, { skill: "athletics", opposed: true, classSkills: advocate })).toBe(false);
		expect(matchWhen(crusade.when, { skill: "bluff", opposed: false, classSkills: advocate })).toBe(false);
		const thief = writtenRules("intruder", "Criminal Mind").rules.find((rule) => rule.id === "masterThief");
		expect(thief.option).toBe("masterThief");
		expect(matchWhen(thief.when, { skill: "sneak", opposed: true, ranks: 4 })).toBe(undefined);
		expect(matchWhen(thief.when, { skill: "sneak", opposed: true, ranks: 3 })).toBe(false);
		expect(matchWhen({ minRanks: 4 }, { ranks: 9 })).toBe(true);
		expect(matchWhen({ minRanks: 4 }, {})).toBe(undefined);
	});

	it("settles a contest as a conflict round: the setter takes the other's result + 1, with no critical", () => {
		const set = declareOpposed({ a: { result: 30, critical: true, declared: true }, b: { result: 22, threat: true } });
		expect(set.declared).toBe("a");
		expect(set.rolls.a).toMatchObject({ result: 23, critical: false, threat: false });
		expect(set.rolls.b.result).toBe(22);
	});
});

describe("M108 Convincing: an opponent's success rolled again (p36)", () => {
	it("is offered to another agent's owner on a success that isn't critical", () => {
		const won = card({ natural: 15, dc: 15 });
		expect(convincingDue(won, cardOutcome(won))).toBe(true);
		expect(allowedActions(cardOutcome(won), OPPONENT, won)).toContain("forceReroll");
		expect(allowedActions(cardOutcome(won), OWNER, won)).not.toContain("forceReroll");
		for (const state of [card({ natural: 2, dc: 15 }), card({ natural: 20, dc: 15, threatDice: 1, threatActivated: true }), card({ natural: 15, dc: 15, take: 10 }),
			card({ natural: 15, dc: 15, attack: {} }), card({ natural: null, dc: 15, skipped: true })]) {
			expect(convincingDue(state, cardOutcome(state))).toBe(false);
		}
	});

	it("rolls the d20 again once, and what was spent on the old roll goes", () => {
		const won = card({ natural: 15, dc: 15, boosts: [3] });
		const forced = changeCard(won, { type: "forceReroll", natural: 4, by: "Convincing" });
		expect(forced).toMatchObject({ natural: 4, boosts: [], forcedReroll: { natural: 15, by: "Convincing" } });
		expect(cardOutcome(forced).success).toBe(false);
		expect(changeCard(forced, { type: "forceReroll", natural: 19 })).toBeNull();
		expect(changeCard(won, { type: "forceReroll", natural: 21 })).toBeNull();
	});

	it("is a session's use on the Faceman's Masks pick and its cross-class copies", () => {
		const rule = writtenRules("faceman", "Masks").rules.find((entry) => entry.id === "convincing");
		expect(rule).toMatchObject({ kind: "effect", key: "convincing", option: "convincing", uses: { per: "session", max: 1 } });
		// The Pointman's and Schemer's cross-class Masks are copies (npm run cross-class).
		for (const file of ["pointman", "schemer"]) {
			const copy = doc(`classes/${file}`).system.abilities.flatMap((ability) => ability.crossClass ?? []).find((entry) => entry.name === "Masks");
			expect(copy.rules.find((entry) => entry.id === "convincing"), file).toEqual(rule);
		}
	});
});

describe("M108 Defensive and Offensive Driving, Baby It and One Hand on the Wheel (p193–195)", () => {
	it("moves a Crisis once a chase", () => {
		expect(MOVE_CONFLICTS.giveCrisis).toEqual(["chase"]);
		expect(MOVE_CONFLICTS.skipCrisis).toEqual(["chase"]);
		expect(doc("feats/defensive-driving").system.rules[0]).toMatchObject({ conflictMove: "giveCrisis", uses: { per: "conflict", max: 1 } });
		expect(doc("feats/offensive-driving").system.rules[0]).toMatchObject({ conflictMove: "skipCrisis", uses: { per: "conflict", max: 1 } });
	});

	it("holds a critical hit's harm off until a later scene, then puts it back on top of what's been taken since", () => {
		const added = { acceleration: 1, turning: 0, engine: 2, rotors: false };
		expect(harmWith({ acceleration: 1, engine: 0 }, added)).toEqual({ ...harmOf({}), acceleration: 2, engine: 2 });
		expect(harmWith({}, { rotors: true }).rotors).toBe(true);
		const held = [{ message: "a", scene: 3 }, { message: "b", scene: 4 }];
		expect(babiedDue(held, 4)).toEqual({ due: [held[0]], kept: [held[1]] });
		expect(babiedDue(undefined, 4)).toEqual({ due: [], kept: [] });
		expect(rulesOf(["baby-it"]).find((rule) => rule.key === "babyIt").uses).toMatchObject({ per: "scene", max: 1 });
	});

	it("makes a Maneuver check a free action as many times a scene as the Chase feats held (p195)", () => {
		const rules = rulesOf(["one-hand-on-the-wheel"], { context: { featCount: { chase: 3 } } });
		const offered = ruleEffects(rules, "check", { skill: "drive", check: "maneuverVehicle" }).offered;
		expect(offered).toHaveLength(1);
		expect(offered[0].rule.uses).toMatchObject({ per: "scene", max: 3 });
		expect(ruleEffects(rules, "check", { skill: "drive", check: "maneuverVehicle" }, { ticked: new Set([offered[0].ref]) }).effects.checkTimeFree).toBe(true);
		expect(ruleEffects(rules, "check", { skill: "notice", check: "awareness" }).offered).toEqual([]);
	});
});
