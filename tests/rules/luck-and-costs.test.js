import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { BOOST_CAP_MAX, allowedActions, boostedCap, cardOutcome, changeCard, rerollsLeft } from "../../module/rules/check-card.js";
import { canTake } from "../../module/rules/checks.js";
import { CRITICAL_MISSES, STRAY_MISSES, criticalMissOptions } from "../../module/rules/combat.js";
import { BLACK_CAT_ERROR, CONDITIONS, SCENE_END_STATUSES, conditionModifiers } from "../../module/rules/conditions.js";
import { boxRef, rerollOffers, ruleEffects, sourceRules, splitRules, weaponDescriptor } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { requestFeatures } from "../../module/rules/gear-feats.js";

/** M68: luck, action-die costs, taking 10 and re-rolls. */

const pack = (dir, file) => JSON.parse(fs.readFileSync(`packs/src/${dir}/${file}.json`, "utf8"));

/** A feat's rules as an agent holding it has them, its options chosen (sourceRules). */
const featRules = (file, { options = [], context = {} } = {}) => {
	const doc = pack("feats", file);
	return sourceRules([{ ref: `feat:${file}`, name: doc.name, source: "feat", grants: [], rules: doc.system.rules, options, context: {} }], context);
};

/** A class ability's rules at a stage of it (its numeral). */
const abilityRules = (file, name, numeral = 1) => {
	const ability = pack("classes", file).system.abilities.find((entry) => entry.name === name);
	return sourceRules([{ ref: `ability:${file}:${name}`, name, source: "ability", grants: [], rules: ability.rules, options: [], context: { numeral } }]);
};

const effectsOf = (rules, scope, context, ticked = new Set()) => ruleEffects(rules, scope, context, { ticked }).effects;

/** A card for an active skill check. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: 15, take: 0, mode: "active", skill: "notice",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

describe("die costs from the roller's rules (p71, p199, p202, p209)", () => {
	it("makes Grand Skill Mastery's skills' threats 1 die cheaper, only for its choice", () => {
		const rules = featRules("grand-skill-mastery", { options: ["observer"] });
		expect(effectsOf(rules, "check", { skill: "notice" }).threatCostCut).toBe(1);
		expect(effectsOf(rules, "check", { skill: "search" }).threatCostCut).toBe(1);
		expect(effectsOf(rules, "check", { skill: "sneak" }).threatCostCut).toBeUndefined();
		expect(rules.some((rule) => rule.kind === "note")).toBe(false);
	});

	it("makes Practice Makes Perfect's skills' errors cost opponents 1 die more", () => {
		const rules = featRules("practice-makes-perfect", { options: ["burglar"] });
		expect(effectsOf(rules, "check", { skill: "sneak" }).errorCost).toBe(1);
		expect(effectsOf(rules, "check", { skill: "notice" }).errorCost).toBeUndefined();
	});

	it("asks Home Turf's cap and cheaper criticals in one box", () => {
		const rules = featRules("home-turf");
		const { offered } = splitRules(rules, (rule) => rule.key === "threatCostCut" || rule.field === "cap", { skill: "streetwise" });
		expect(new Set(offered.map((entry) => entry.ref)).size).toBe(1);
		const ticked = new Set([offered[0].ref]);
		expect(effectsOf(rules, "check", { skill: "streetwise" }, ticked).threatCostCut).toBe(1);
		expect(effectsOf(rules, "check", { skill: "streetwise" }).threatCostCut).toBeUndefined();
		expect(effectsOf(rules, "check", { skill: "bluff" }, ticked).threatCostCut).toBeUndefined();
	});

	it("counts Clean and Polished on attacks with a Possession it still covers, and asks on checks (M92)", () => {
		const rules = featRules("clean-and-polished");
		const weapon = (system) => weaponDescriptor({ category: "handgun", ...system }, { name: "Colt", id: "w1" });
		expect(effectsOf(rules, "attack", { weapon: weapon({ pick: { source: "possession" } }) }).missCost).toBe(1);
		expect(effectsOf(rules, "attack", { weapon: weapon({ pick: { source: "possession" }, unpolished: true }) }).missCost).toBeUndefined();
		expect(effectsOf(rules, "attack", { weapon: weapon({ pick: { source: "mission" } }) }).missCost).toBeUndefined();
		expect(effectsOf(rules, "attack", { weapon: null }).missCost).toBeUndefined();
		const ref = boxRef(rules.find((rule) => rule.key === "errorCost"));
		expect(effectsOf(rules, "check", { skill: "mechanics" }, new Set([ref])).errorCost).toBe(1);
	});

	it("puts Safe Attack's 2 dice on the critical misses that hit someone else", () => {
		expect(effectsOf(abilityRules("counter-terrorist", "Safe Attack"), "attack", {}).strayCost).toBe(2);
		expect(STRAY_MISSES.every((key) => Object.values(CRITICAL_MISSES).flat().some((row) => row.key === key))).toBe(true);
		const keys = (dice, stray) => criticalMissOptions("firearm", dice, 3, 1, stray).map((row) => row.key);
		// Without it, 2 dice reach the jam and hitting someone adjacent; with it, only the jam.
		expect(keys(2, 0)).toEqual(["jam", "hitsAdjacent"]);
		expect(keys(2, 2)).toEqual(["jam"]);
		expect(keys(4, 0)).toEqual(["hitsNearby", "chamberExplosion"]);
		expect(keys(4, 2)).toEqual(["chamberExplosion"]);
		// 2 more dice buy them back.
		expect(keys(6, 2)).toEqual(["hitsNearby", "chamberExplosion"]);
		expect(keys(4, 2)).toEqual(criticalMissOptions("firearm", 4, 3, 1, 2).map((row) => row.key));
	});

	it("leaves the rows as they were without a stray cost", () => {
		for (const kind of Object.keys(CRITICAL_MISSES)) {
			for (const dice of [1, 2, 3, 4, 5]) {
				expect(criticalMissOptions(kind, dice, 3, 1, 0)).toEqual(criticalMissOptions(kind, dice, 3));
			}
		}
	});
});

describe("Black Cat and Tough Luck (p191, p193)", () => {
	it("curses up to the Chance feats held, once a scene", () => {
		const [curse] = featRules("black-cat", { context: { featCount: { chance: 3 } } });
		expect(curse).toMatchObject({ kind: "action", curse: 3, uses: { per: "scene", max: 1 } });
		expect(ruleProblems({ ...curse, curse: "@featCount.chance" })).toEqual([]);
		expect(ruleProblems({ ...curse, curse: [] })).toEqual(["a curse names how many it targets"]);
	});

	it("gives 2 more error range with every check until the scene ends", () => {
		expect(CONDITIONS.blackCat.notCondition).toBe(true);
		expect(SCENE_END_STATUSES).toContain("blackCat");
		expect(conditionModifiers(["blackCat"]).error).toBe(BLACK_CAT_ERROR);
		expect(conditionModifiers([]).error).toBe(0);
	});

	it("carries Tough Luck's dearer threats in the status's own numbers", () => {
		expect(effectsOf(featRules("tough-luck"), "actor", {}).curseThreatCost).toBe(1);
		expect(conditionModifiers(["blackCat"], [{ threatCost: 1 }]).threatCost).toBe(1);
		expect(conditionModifiers(["blackCat"]).threatCost).toBe(0);
	});
});

describe("All or Nothing's errors (p191)", () => {
	it("asks its ranges and its error in one box a roll", () => {
		const rules = featRules("all-or-nothing");
		const refs = new Set(rules.map(boxRef));
		expect(refs.size).toBe(1);
		const ticked = new Set(refs);
		expect(effectsOf(rules, "check", {}, ticked).anyError).toBe(true);
		expect(effectsOf(rules, "attack", {}, ticked).anyAttackError).toBe(true);
		expect(effectsOf(rules, "check", {}).anyError).toBeUndefined();
		// One session's use, shared by every rule in the box.
		expect(new Set(rules.map((rule) => rule.uses?.pool)).size).toBe(1);
	});

	it("lets an error on a success be activated, failing the check", () => {
		const lucky = card({ natural: 3, error: 6, bonus: 20 });
		expect(cardOutcome(lucky)).toMatchObject({ success: true, error: false, canActivateError: false });
		const risky = card({ natural: 3, error: 6, bonus: 20, anyError: true });
		expect(cardOutcome(risky)).toMatchObject({ success: true, error: true, canActivateError: true });
		const failed = changeCard(risky, { type: "error", dice: 1 });
		expect(cardOutcome(failed)).toMatchObject({ success: false, criticalFailure: true });
	});

	it("does nothing for a roll outside the error range, or one taken as 10", () => {
		expect(cardOutcome(card({ natural: 7, error: 6, bonus: 20, anyError: true })).error).toBe(false);
		expect(cardOutcome(card({ natural: 10, error: 10, bonus: 20, take: 10, anyError: true })).error).toBe(false);
	});
});

describe("Well-Rounded's boosted cap (p203)", () => {
	it("raises the cap 10 a boost, to 60", () => {
		const rules = featRules("well-rounded");
		expect(effectsOf(rules, "check", {}).boostCap).toBe(10);
		expect(boostedCap(card({ boostCap: 10 }))).toBe(30);
		expect(boostedCap(card({ boostCap: 10, boosts: [3] }))).toBe(40);
		expect(boostedCap(card({ boostCap: 10, boosts: [3, 4] }))).toBe(50);
		expect(boostedCap(card({ boostCap: 10, boosts: [3, 4, 2, 1] }))).toBe(BOOST_CAP_MAX);
		expect(boostedCap(card({ cap: 70, boostCap: 10, boosts: [3] }))).toBe(70);
		expect(boostedCap(card({ cap: null, boostCap: 10, boosts: [3] }))).toBeNull();
		expect(boostedCap(card({ boosts: [3] }))).toBe(30);
	});

	it("counts the raw roll up to the lifted cap", () => {
		const state = card({ natural: 15, bonus: 30, cap: 30, boostCap: 10, boosts: [2], dc: 60 });
		expect(cardOutcome(state).result).toBe(42);
		expect(cardOutcome({ ...state, boostCap: undefined }).result).toBe(32);
	});
});

describe("taking 10 and 20 (p39, p52, p200, p202–203, p211)", () => {
	it("takes 10 on a Bribe whatever its error range with Well-Funded", () => {
		const effects = effectsOf(featRules("well-funded"), "check", { skill: "bureaucracy", check: "bribe" });
		expect(effects.mayTake).toEqual([10]);
		const take = (error, take10Error) => canTake({ take: 10, allowed: true, error, take10Error }).allowed;
		expect(take(4, 0)).toBe(false);
		expect(take(4, effects.take10Error)).toBe(true);
		expect(effectsOf(featRules("well-funded"), "check", { skill: "bureaucracy", check: "research" }).take10Error).toBeUndefined();
		// Taking 20 keeps its own limit.
		expect(canTake({ take: 20, allowed: true, error: 4, take10Error: 20 }).allowed).toBe(false);
	});

	it("takes 10 on Request checks with Office Gossip", () => {
		expect(requestFeatures(effectsOf(featRules("office-gossip"), "request", {})).take10).toBe(true);
	});

	it("makes Knowledge checks active with Photographic Memory, and asks Card Shark about gambling", () => {
		const memory = effectsOf(featRules("photographic-memory"), "knowledge", { knowledge: true });
		expect(memory).toMatchObject({ knowledgeActive: true, knowledgeTake: true });
		const shark = featRules("card-shark");
		expect(effectsOf(shark, "knowledge", { knowledge: true }).knowledgeActive).toBeUndefined();
		const ref = shark.find((rule) => rule.key === "knowledgeActive").ref;
		expect(effectsOf(shark, "knowledge", { knowledge: true }, new Set([ref])).knowledgeActive).toBe(true);
	});

	it("takes 10 on Reflex saves with Evasion's third stage, at Level 19, only", () => {
		expect(effectsOf(abilityRules("intruder", "Evasion", 3), "save", { save: "reflex" }).saveTake10).toBe(true);
		expect(effectsOf(abilityRules("intruder", "Evasion", 3), "save", { save: "will" }).saveTake10).toBeUndefined();
		expect(effectsOf(abilityRules("intruder", "Evasion", 2), "save", { save: "reflex" }).saveTake10).toBeUndefined();
	});

	it("offers One in a Million on a Fortitude save, from the same session's use", () => {
		const rules = abilityRules("soldier", "One in a Million");
		const save = rules.find((rule) => rule.key === "saveNatural20");
		expect(save.uses.pool).toBe("oneInAMillion");
		expect(effectsOf(rules, "save", { save: "fortitude" }, new Set([save.ref])).saveNatural20).toBe(true);
		expect(effectsOf(rules, "save", { save: "reflex" }, new Set([save.ref])).saveNatural20).toBeUndefined();
	});
});

describe("re-rolls (Perfect Skill Mastery, p202; Meticulous, p87)", () => {
	const psm = () => featRules("perfect-skill-mastery", { options: ["observer"] });
	const meticulous = () => abilityRules("virtuoso", "Meticulous");

	it("offers Perfect Skill Mastery's with its skills, 3 a session, for no dice", () => {
		const offers = rerollOffers(psm(), { skill: "notice" });
		expect(offers).toEqual([{ ref: expect.any(String), name: "Perfect Skill Mastery", dice: 0, failedOnly: true }]);
		expect(rerollOffers(psm(), { skill: "bluff" })).toEqual([]);
		expect(rerollOffers(psm(), { skill: "notice" }, { usesLeft: () => 0 })).toEqual([]);
		expect(psm().find((rule) => rule.key === "reroll").uses).toMatchObject({ per: "session", max: 3 });
		for (const rule of psm()) expect(ruleProblems(rule, { options: ["observer"] })).toEqual([]);
	});

	it("offers Meticulous' for 1 die with the key skill alone (M98)", () => {
		const rules = meticulous();
		const fields = [{ skill: "science", focuses: ["Engineering", "Architect"] }];
		expect(rerollOffers(rules, { skill: "science", focus: "Chemistry", fields })).toEqual([]);
		expect(rerollOffers(rules, { skill: "profession", focus: "Architect", fields })).toEqual([]);
		expect(rerollOffers(rules, { skill: "science", focus: "Engineering", fields }))
			.toEqual([{ ref: expect.any(String), name: "Meticulous", dice: 1, failedOnly: false }]);
		// Asked, and offered once ticked, while the focus isn't known.
		const ref = boxRef(rules.find((rule) => rule.key === "reroll"));
		expect(rerollOffers(rules, { skill: "science", fields })).toEqual([]);
		expect(rerollOffers(rules, { skill: "science", fields }, { ticked: new Set([ref]) })).toHaveLength(1);
	});

	it("re-rolls a failure once, clearing what was spent on the first roll", () => {
		const entry = { ref: "feat:psm/observerReroll", name: "Perfect Skill Mastery", dice: 0, failedOnly: true };
		const failed = card({ natural: 4, dc: 20, rerolls: [entry], boosts: [3] });
		expect(rerollsLeft(failed)).toEqual([entry]);
		expect(allowedActions(cardOutcome(failed), { ownsRoller: true, seesCard: true }, failed)).toContain("reroll");
		expect(allowedActions(cardOutcome(failed), { isGM: true, seesCard: true }, failed)).not.toContain("reroll");
		const after = changeCard(failed, { type: "reroll", ref: entry.ref, natural: 18 });
		expect(after).toMatchObject({ natural: 18, boosts: [], threatDice: 0, errorDice: 0, rerolled: { natural: 4, name: "Perfect Skill Mastery" } });
		expect(cardOutcome(after).success).toBe(true);
		expect(rerollsLeft(after)).toEqual([]);
		expect(changeCard(after, { type: "reroll", ref: entry.ref, natural: 2 })).toBeNull();
	});

	it("keeps Perfect Skill Mastery's to a failure that isn't an error", () => {
		const entry = { ref: "a", name: "Perfect Skill Mastery", dice: 0, failedOnly: true };
		expect(rerollsLeft(card({ natural: 15, dc: 20, rerolls: [entry] }))).toEqual([]);
		expect(rerollsLeft(card({ natural: 1, dc: 20, rerolls: [entry] }))).toEqual([]);
		expect(rerollsLeft(card({ natural: 4, dc: null, rerolls: [entry] }))).toEqual([]);
		expect(rerollsLeft(card({ natural: 4, dc: 20, rerolls: [entry] }))).toEqual([entry]);
	});

	it("lets Meticulous re-roll even an activated error", () => {
		const entry = { ref: "b", name: "Meticulous", dice: 1, failedOnly: false };
		const erred = changeCard(card({ natural: 1, dc: 20, rerolls: [entry] }), { type: "error", dice: 1, by: "GC" });
		expect(cardOutcome(erred).criticalFailure).toBe(true);
		const after = changeCard(erred, { type: "reroll", ref: "b", natural: 16 });
		expect(after.errorBy).toBeUndefined();
		expect(cardOutcome(after)).toMatchObject({ criticalFailure: false, success: true });
		// And a success, which it may hope to better.
		expect(rerollsLeft(card({ natural: 15, dc: 10, rerolls: [entry] }))).toEqual([entry]);
	});

	it("never re-rolls a check taken as 10, a save, an attack or a settled result", () => {
		const entry = { ref: "b", name: "Meticulous", dice: 1, failedOnly: false };
		for (const extra of [{ take: 10 }, { save: { key: "will" } }, { attack: {} }, { knowledge: true }, { apply: { applied: true } }, { contact: { settled: true } }]) {
			expect(rerollsLeft(card({ natural: 4, rerolls: [entry], ...extra }))).toEqual([]);
		}
		expect(changeCard(card({ natural: 4, rerolls: [entry] }), { type: "reroll", ref: "b", natural: 21 })).toBeNull();
		expect(changeCard(card({ natural: 4, rerolls: [entry] }), { type: "reroll", ref: "zzz", natural: 9 })).toBeNull();
	});
});

describe("M68's notes", () => {
	it("leaves only the parts the system can't tell", () => {
		const notes = (file) => pack("feats", file).system.rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
		for (const file of ["grand-skill-mastery", "practice-makes-perfect", "perfect-skill-mastery", "black-cat", "tough-luck", "all-or-nothing",
			"office-gossip", "well-funded", "photographic-memory"]) {
			expect(notes(file), file).toEqual([]);
		}
		// M89 made Home Turf's better cover a rise (module/rules/cover-feats.js).
		expect(notes("home-turf")).toEqual([]);
		// M70 made Card Shark's synergy a modifier.
		expect(notes("card-shark")).toEqual([]);
	});
});
