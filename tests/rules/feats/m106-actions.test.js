/**
 * M106: action rules that only counted uses, made into rules existing effects and parts can carry. Bright Idea
 * (Scientist p44, Field Analyst p73), Cunning Plan (p81), Shill (p70), Advanced Skill Mastery's re-roll (p201), Office
 * Gossip (p211) and the Political feats (p206), Executive Decision (p79), Improvisation (p40, p44), Serendipity (p43),
 * the second final attacks (p178, p180, p184, p191), Fight Club (p68), Know It All (p44), Tactical Commander (p72),
 * Showdown (p52), No Fear II (p83), Quick Change and Fake It (p36), and Cheat Death (p83). Each rule is read from the
 * packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { EFFECTS, abilitySource, ruleEffects, rollModifiers, sourceRules, threatCutOffers } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { useKey } from "../../../module/rules/feat-uses.js";
import { lendableFeats } from "../../../module/rules/lent-feats.js";
import { jointActionLimit, jointActionPlan } from "../../../module/rules/initiative.js";
import { freeCheckTime } from "../../../module/rules/check-time.js";
import { cheatDeathDue, freeRequestCalibers, freeRequestSure, grantChoices } from "../../../module/rules/sure-success.js";
import { allowedActions, cardOutcome, changeCard, threatCutsLeft } from "../../../module/rules/check-card.js";
import { finalChoices } from "../../../module/rules/strikes.js";
import { rulesOf } from "./feat-data.js";

const PACKS = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));

/** A class ability's rules, as a character holding it at a class level with the options given would have them. */
function abilityRules(file, name, { options = [], classLevel = 10, numeral = 1, context = {}, cell = {} } = {}) {
	const definition = doc(`classes/${file}`).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral, classLevel, gained: 1, cell, optionCount: {} })], context);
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

describe("M106 the packs: these abilities and feats are rules, not counters", () => {
	it("passes ruleProblems for every rule changed", () => {
		const abilities = [["scientist", "Bright Idea"], ["field-analyst", "Bright Idea"], ["schemer", "Cunning Plan"], ["con-artist", "Shill"],
			["politico", "Executive Decision"], ["intruder", "Criminal Mind"], ["scientist", "Research Project"], ["pointman", "Serendipity"],
			["brawler", "Fight Club"], ["scientist", "Know It All"], ["counter-terrorist", "Tactical Commander"], ["soldier", "Weapon Specialist"],
			["stuntman", "No Fear"], ["faceman", "Quick Change"], ["faceman", "Masks"], ["stuntman", "Cheat Death"]];
		for (const [file, name] of abilities) {
			const { rules, options } = writtenRules(file, name);
			expect(rules.length, name).toBeGreaterThan(0);
			for (const rule of rules) expect(ruleProblems(rule, { options }), `${name} ${rule.id}`).toEqual([]);
		}
		for (const file of ["advanced-skill-mastery", "office-gossip", "political-clout", "political-favors", "political-immunity",
			"hail-of-fire", "flashing-weapon", "warrior-s-grace", "two-weapon-mastery"]) {
			const feat = doc(`feats/${file}`);
			const options = (feat.system.options ?? []).map((option) => option.key);
			for (const rule of feat.system.rules) expect(ruleProblems(rule, { options }), `${file} ${rule.id}`).toEqual([]);
		}
	});

	it("knows every new effect key", () => {
		for (const key of ["gearCheckSure", "jointCommand", "freeStandOff", "checkTimeFree", "cheatDeath", "threatCutOnUse"]) expect(EFFECTS[key], key).toBeTruthy();
	});
});

describe("Bright Idea (p44, p73) and Cunning Plan (p81)", () => {
	it("rolls an Int- or Wis-based check twice, asked, for the table's uses", () => {
		for (const file of ["scientist", "field-analyst"]) {
			const rules = abilityRules(file, "Bright Idea", { cell: { uses: 4 } });
			const offered = ruleEffects(rules, "check", { skill: "analysis", attribute: "int" }).offered;
			expect(offered.map((entry) => entry.rule.key), file).toEqual(["rollTwice"]);
			expect(offered[0].rule.uses).toEqual({ per: "session", max: 4 });
			expect(ruleEffects(rules, "check", { skill: "athletics", attribute: "str" }).offered).toEqual([]);
			const ticked = ruleEffects(rules, "check", { skill: "search", attribute: "wis" }, { ticked: new Set([offered[0].ref]) });
			expect(ticked.effects.rollTwice).toBe(true);
		}
	});

	it("cuts one check's or attack's error range by the Int modifier, never above 0, from one pool a scene", () => {
		const rules = abilityRules("schemer", "Cunning Plan", { cell: { uses: 2 }, context: { mod: { int: 3 } } });
		const skill = rollModifiers(rules, "skill", { skill: "bluff" }, { field: "error" });
		const attack = rollModifiers(rules, "attack", {}, { field: "error" });
		expect(skill.offered.map((entry) => entry.value)).toEqual([-3]);
		expect(attack.offered.map((entry) => entry.value)).toEqual([-3]);
		expect(useKey(skill.offered[0].rule)).toBe(useKey(attack.offered[0].rule));
		expect(skill.offered[0].rule.uses).toMatchObject({ per: "scene", max: 2 });
		const low = abilityRules("schemer", "Cunning Plan", { context: { mod: { int: -1 } } });
		expect(Number(rollModifiers(low, "skill", { skill: "bluff" }, { field: "error" }).offered[0].value) || 0).toBe(0);
	});
});

describe("Shill (p70)", () => {
	const rule = abilityRules("con-artist", "Shill", { context: { startingDice: 3 } }).find((entry) => entry.key === "threatCutOnUse");

	it("fits a cooperative Cha-based check, as leader or helper, for the starting dice a session", () => {
		expect(rule.uses).toEqual({ per: "session", max: 3 });
		expect(matchWhen(rule.when, { attribute: "cha", groupRole: "leader" })).toBe(true);
		expect(matchWhen(rule.when, { attribute: "cha", groupRole: "helper" })).toBe(true);
		expect(matchWhen(rule.when, { attribute: "cha", groupRole: "" })).toBe(false);
		expect(matchWhen(rule.when, { attribute: "int", groupRole: "leader" })).toBe(false);
	});

	it("is offered on a fitting check with a use left, its circumstances settled by the check, never by a ticked box", () => {
		const leader = { attribute: "cha", groupRole: "leader", roll: "skill" };
		expect(threatCutOffers([rule], leader)).toEqual([{ ref: rule.ref, name: "Shill", value: 1 }]);
		expect(threatCutOffers([rule], leader, { usesLeft: () => 0 }), "no use left").toEqual([]);
		expect(threatCutOffers([rule], { ...leader, groupRole: "" })).toEqual([]);
		expect(threatCutOffers([{ ...rule, when: { ask: true } }], leader, { ticked: new Set([rule.ref]) }), "a ticked box doesn't count").toEqual([]);
	});

	it("is offered on a success's first activation, cuts the price by 1 to no less than 0, and is taken once", () => {
		const cuts = threatCutOffers([{ ...rule, ref: "a/shill" }], { attribute: "cha", groupRole: "helper", roll: "skill" });
		expect(cuts).toEqual([{ ref: "a/shill", name: "Shill", value: 1 }]);
		const won = card({ natural: 20, dc: 15, threatCost: 1, threatCuts: cuts });
		expect(threatCutsLeft(won, cardOutcome(won))).toEqual(cuts);
		expect(threatCutsLeft(card({ natural: 20, dc: 40, threatCuts: cuts }), cardOutcome(card({ natural: 20, dc: 40, threatCuts: cuts })))).toEqual([]);
		const taken = changeCard(won, { type: "threat", dice: 0, cut: "a/shill" });
		expect(taken).toMatchObject({ threatActivated: true, threatDice: 0, threatCut: "Shill" });
		expect(changeCard(won, { type: "threat", dice: 0 })).toBeNull();
		expect(changeCard(won, { type: "threat", dice: 0, cut: "other" })).toBeNull();
		expect(threatCutsLeft(taken, cardOutcome(taken))).toEqual([]);
		const dear = card({ natural: 20, dc: 15, threatCost: 3, threatCuts: cuts });
		expect(changeCard(dear, { type: "threat", dice: 1, cut: "a/shill" })).toBeNull();
		expect(changeCard(dear, { type: "threat", dice: 2, cut: "a/shill" }).threatDice).toBe(2);
	});
});

describe("Advanced Skill Mastery (p201), Office Gossip (p211), the Political feats (p206) and Executive Decision (p79)", () => {
	it("re-rolls a failed check with the chosen feat's skills once a session", () => {
		const rules = rulesOf(["advanced-skill-mastery"], { choices: { "advanced-skill-mastery": "scholar" } });
		const reroll = rules.filter((rule) => rule.key === "reroll");
		expect(reroll).toHaveLength(1);
		expect(matchWhen(reroll[0].when, { skill: "science" })).toBe(true);
		expect(reroll[0].value).toEqual({ dice: 0, failedOnly: true });
	});

	it("makes free Requests: Office Gossip's per Tradecraft feat, the Political feats' sure and at once in their category", () => {
		const gossip = rulesOf(["office-gossip"], { context: { featCount: { tradecraft: 3 } } }).find((rule) => rule.key === "freeRequest");
		expect(gossip).toMatchObject({ value: [], uses: { per: "mission", max: 3 } });
		expect(freeRequestSure(gossip)).toBe(false);
		const categories = { "political-clout": ["S"], "political-favors": ["R"], "political-immunity": ["R"] };
		for (const [file, letters] of Object.entries(categories)) {
			const rule = rulesOf([file]).find((entry) => entry.key === "freeRequest");
			expect(rule, file).toMatchObject({ value: letters, always: true, noDelay: true, uses: { per: "mission", max: 1 } });
			expect(freeRequestSure(rule)).toBe(true);
		}
	});

	it("the Political feats name their item: an invitation, an extradition and a legal immunity at Power Rating 6 (F-183, p206)", () => {
		const grant = (file) => rulesOf([file]).find((entry) => entry.key === "freeRequest").grant;
		expect(grant("political-favors")).toEqual({ make: "extradition", power: 6 });
		const catalog = [
			{ name: "Invitation, local gathering", caliber: 2, system: { powerRating: "" } },
			{ name: "Invitation, regional gathering", caliber: 4, system: { powerRating: "" } },
			{ name: "Legal help, immunity", caliber: 1, system: { powerRating: "1–3" } },
			{ name: "Legal help, immunity", caliber: 4, system: { powerRating: "6" } },
			{ name: "Legal help, pardon", caliber: 4, system: { powerRating: "6" } },
			{ name: "Dragon Skin vest", caliber: 4, system: {} }
		];
		expect(grantChoices(catalog, grant("political-clout")).map((entry) => entry.caliber), "the invitations, at any Caliber").toEqual([2, 4]);
		expect(grantChoices(catalog, grant("political-immunity")), "the Power Rating 6 immunity alone").toEqual([catalog[3]]);
		expect(grantChoices(catalog, { names: ["Legal help, immunity"], power: 2 }), "a range holds its power").toEqual([catalog[2]]);
		expect(grantChoices(catalog, {}), "a grant naming nothing brings nothing").toEqual([]);
	});

	it("Executive Decision's Request succeeds at any Caliber the Request reaches", () => {
		const rule = abilityRules("politico", "Executive Decision", { cell: { uses: 1 } }).find((entry) => entry.key === "freeRequest");
		expect(rule).toMatchObject({ always: true, ignoreCaliber: true, uses: { per: "mission", max: 1 } });
		expect(freeRequestSure(rule)).toBe(true);
		expect(freeRequestSure({ max: 30 })).toBe(true);
		expect(freeRequestSure({ max: null })).toBe(false);
		expect(freeRequestCalibers([1, 2], [1, 2, 3, 4], true)).toEqual([1, 2, 3, 4]);
		expect(freeRequestCalibers([1, 2], [1, 2, 3, 4], false)).toEqual([1, 2]);
	});
});

describe("Improvisation (p40, p44) and Serendipity (p43)", () => {
	it("makes a Gear check sure, a box, for the starting dice a mission", () => {
		for (const [file, name] of [["intruder", "Criminal Mind"], ["scientist", "Research Project"]]) {
			const rules = abilityRules(file, name, { options: ["improvisation"], context: { startingDice: 4 } });
			const offered = ruleEffects(rules, ["fieldGear", "gearCheck"], {}).offered.filter((entry) => entry.rule.key === "gearCheckSure");
			expect(offered, file).toHaveLength(1);
			expect(offered[0].rule.uses).toEqual({ per: "mission", max: 4 });
		}
	});

	it("asks the GC for a lucky break, refused for 4 action dice", () => {
		const rule = abilityRules("pointman", "Serendipity", { cell: { uses: 1 } }).find((entry) => entry.kind === "action");
		expect(rule).toMatchObject({ hint: 4, hintAs: "luckyBreak" });
	});
});

describe("the second final attacks (p178, p180, p184, p191)", () => {
	it("take a final attack of the base feat's kind while its mark holds, on the character's count", () => {
		const bases = { "hail-of-fire": ["followUpShot", ["firearm"]], "flashing-weapon": ["dartingWeapon", ["melee", "hurled"]],
			"warrior-s-grace": ["twoHitCombo", ["unarmed"]], "two-weapon-mastery": ["twoWeapon", null] };
		for (const [file, [mark, kinds]] of Object.entries(bases)) {
			const action = doc(`feats/${file}`).system.rules.find((rule) => rule.kind === "action");
			expect(action, file).toMatchObject({ finalAttack: true, ownCount: true, when: { mark } });
			if (kinds) expect(action.finalKinds).toEqual(kinds);
			else expect(action.otherWeapon).toBe(true);
			expect(matchWhen(action.when, { marks: [mark] })).toBe(true);
			expect(matchWhen(action.when, { marks: [] })).toBe(false);
		}
		expect(finalChoices([{ id: "g", kind: "firearm" }], ["firearm"]).weapons).toHaveLength(1);
	});
});

describe("Fight Club (p68), Know It All (p44) and Tactical Commander (p72)", () => {
	it("lends 1 Melee or Unarmed Combat feat for the combat", () => {
		const rule = abilityRules("brawler", "Fight Club").find((entry) => entry.kind === "action");
		expect(rule).toMatchObject({ max: 1, lend: { tree: ["meleeCombat", "unarmedCombat"], per: "combat" }, uses: { per: "combat", max: 1 } });
		const feats = [{ id: "a", name: "Brawl", tree: "unarmedCombat" }, { id: "b", name: "Fencing Basics", tree: "meleeCombat" },
			{ id: "c", name: "Point Blank", tree: "rangedCombat" }, { id: "d", name: "Brawl", tree: "unarmedCombat" }];
		expect(lendableFeats(feats, rule.lend.tree).map((feat) => feat.id)).toEqual(["a", "b"]);
		expect(lendableFeats(feats, "rangedCombat").map((feat) => feat.id)).toEqual(["c"]);
	});

	it("takes 2 temporary Advanced Skill feats", () => {
		const rule = abilityRules("scientist", "Know It All", { cell: { uses: 1 } }).find((entry) => entry.kind === "action");
		expect(rule.temporaryFeat).toEqual({ tree: "advancedSkill", count: 2 });
	});

	it("leads a Joint Action with any number of teammates and no Tactics check, once a combat", () => {
		const rule = abilityRules("counter-terrorist", "Tactical Commander").find((entry) => entry.key === "jointCommand");
		expect(rule.uses).toEqual({ per: "combat", max: 1 });
		expect(jointActionPlan({ members: 5, cha: 1 })).toEqual({ limit: jointActionLimit(1), check: true, allowed: false });
		expect(jointActionPlan({ members: 2, cha: 1 })).toMatchObject({ check: true, allowed: true });
		expect(jointActionPlan({ members: 5, cha: 1, command: true })).toEqual({ limit: Infinity, check: false, allowed: true });
	});
});

describe("Showdown (p52), No Fear II (p83), Quick Change and Fake It (p36)", () => {
	it("Showdown's free Stand Off needs a weapon of the chosen proficiencies ready", () => {
		const { rules } = writtenRules("soldier", "Weapon Specialist");
		const rule = rules.find((entry) => entry.id === "showdown");
		expect(rule).toMatchObject({ kind: "effect", key: "freeStandOff", option: "showdown", uses: { per: "session", max: "@startingDice" } });
		expect(rule.when.armed).toEqual({ proficiency: "@abilityPicks" });
	});

	it("No Fear II resists stress by the class level for Wis modifier + 1 rounds, at least 1, from Level 7", () => {
		const rules = abilityRules("stuntman", "No Fear", { numeral: 2, classLevel: 8, context: { mod: { wis: 2 } } });
		const action = rules.find((entry) => entry.kind === "action");
		expect(action).toMatchObject({ status: "noFear", rounds: 3 });
		expect(abilityRules("stuntman", "No Fear", { numeral: 2, context: { mod: { wis: -3 } } }).find((entry) => entry.kind === "action").rounds).toBe(1);
		const resist = rules.find((entry) => entry.id === "noFearResistance");
		expect(resist).toMatchObject({ target: "stressResistance", value: 8 });
		expect(matchWhen(resist.when, { statuses: ["noFear"] })).toBe(true);
		expect(abilityRules("stuntman", "No Fear", { numeral: 1 }).some((entry) => entry.kind === "action")).toBe(false);
	});

	it("Quick Change makes a disguise or hide a free action with no kit, one use for both", () => {
		const rules = abilityRules("faceman", "Quick Change", { cell: { uses: 2 } });
		const offered = ruleEffects(rules, "check", { skill: "falsify", check: "disguise" }).offered;
		expect(offered).toHaveLength(1);
		const ticked = ruleEffects(rules, "check", { skill: "falsify", check: "disguise" }, { ticked: new Set([offered[0].ref]) });
		expect(ticked.effects.checkTimeFree).toBe(true);
		expect(ticked.effects.dropGear).toEqual(["Disguise Kit"]);
		expect(new Set(ticked.applied.map(useKey)).size).toBe(1);
		expect(ruleEffects(rules, "check", { skill: "bluff", check: "deception" }).offered).toEqual([]);
		expect(freeCheckTime({ count: 1, unit: "full", multiplier: 1 }, true)).toEqual({ count: 1, unit: "free", multiplier: 1, free: true });
		expect(freeCheckTime({ count: 3, unit: "minute", multiplier: 1 }, false)).toEqual({ count: 3, unit: "minute", multiplier: 1 });
		expect(freeCheckTime(null, true)).toBeNull();
	});

	it("Fake It's 10 minutes give +20 with Bluff/Deception, asked", () => {
		const rules = abilityRules("faceman", "Masks", { options: ["fakeIt"], context: { startingDice: 3 } });
		expect(rules.find((entry) => entry.id === "fakeIt")).toMatchObject({ status: "fakeIt", rounds: 100, uses: { per: "session", max: 3 } });
		const bonus = rollModifiers(rules, "skill", { skill: "bluff", check: "deception", statuses: ["fakeIt"] });
		expect(bonus.offered.map((entry) => entry.value)).toEqual([20]);
		expect(rollModifiers(rules, "skill", { skill: "bluff", check: "deception", statuses: [] }).offered).toEqual([]);
	});
});

describe("Cheat Death (p83)", () => {
	it("turns a failed check or save against a DC into the DC + 1, once, for the roller", () => {
		const failed = card({ natural: 5, dc: 25, cheatDeath: true });
		expect(cheatDeathDue(failed, cardOutcome(failed))).toBe(true);
		expect(allowedActions(cardOutcome(failed), OWNER, failed)).toContain("cheatDeath");
		expect(allowedActions(cardOutcome(failed), { ...OWNER, ownsRoller: false }, failed)).not.toContain("cheatDeath");
		const cheated = changeCard(failed, { type: "cheatDeath" });
		expect(cardOutcome(cheated)).toMatchObject({ success: true, result: 26 });
		expect(cheatDeathDue(cheated, cardOutcome(cheated))).toBe(false);
		expect(changeCard(cheated, { type: "cheatDeath" })).toBeNull();
		const saved = card({ natural: 5, dc: 18, cheatDeath: true, save: { kind: "fortitude" } });
		expect(cardOutcome(changeCard(saved, { type: "cheatDeath" }))).toMatchObject({ success: true, result: 19 });
	});

	it("isn't offered on a success, without a DC, on an attack, or without a use", () => {
		for (const state of [card({ natural: 18, dc: 10, cheatDeath: true }), card({ natural: 5, cheatDeath: true }),
			card({ natural: 5, dc: 25, cheatDeath: true, attack: {} }), card({ natural: 5, dc: 25 })]) {
			expect(cheatDeathDue(state, cardOutcome(state))).toBe(false);
		}
		const rule = abilityRules("stuntman", "Cheat Death").find((entry) => entry.key === "cheatDeath");
		expect(rule.uses).toEqual({ per: "session", max: 1 });
	});
});
