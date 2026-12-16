/**
 * M80: guarding others, Defense and cover. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { cardOutcome, changeCard, coverHitIgnoredOf } from "../../../module/rules/check-card.js";
import { OWN_PICKS, derivedModifiers, heldAbilities, optionPickKey, ownPickCount, rollModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	CARGO_REACH, FOIBLES, TAKE_HIT_REACH, cargoCoverFrom, cargoNear, cargoRaise, cargoSized, cargoWithin, coupAllowed, coverHitIgnored, flatFootedThisRound, ignoredCoverOf, ignoringCoverSteps,
	resistedAttributeDamage, takeHitDc, takeHitOffered, thinkAgainOffered, weaponDrAgainst
} from "../../../module/rules/guarding.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level, with options picked as {ability, option}. */
function abilityRules(name, level, picks = [], context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ...context });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const named = (rules, name) => rules.filter((rule) => rule.name === name);
/** What is wrong with any of the rules (the pack tests check each feat and ability whole). */
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [rule.option].filter(Boolean) }));
const sum = (modifiers) => modifiers.reduce((total, modifier) => total + (Number(modifier.value) || 0), 0);
const certain = (rules, roll, context, field = "bonus") => sum(rollModifiers(rules, roll, context, { field }).modifiers);

const SPECIALIST = abilityKey("Weapon Specialist");
const option = (key) => ({ ability: SPECIALIST, option: key });
const proficiency = (key) => ({ ability: optionPickKey(SPECIALIST, OWN_PICKS), option: key });
const weapon = (proficiencyKey, ranged = false) => ({ proficiency: proficiencyKey, ranged, melee: !ranged, kind: ranged ? "firearm" : "melee" });

describe("M80 Weapon Specialist: options with the weapons of the proficiencies picked (p51–52)", () => {
	const specialist = (picks, level = 6) => named(abilityRules("Soldier", level, picks), "Weapon Specialist");

	it("asks for 1 proficiency, and 1 more for each Another proficiency option", () => {
		const doc = CLASSES.find((entry) => entry.name === "Soldier").system.abilities.find((entry) => entry.name === "Weapon Specialist");
		expect(ownPickCount(doc, ["foibles"])).toBe(1);
		expect(ownPickCount(doc, ["foibles", "proficiency", "noWorries", "proficiency"])).toBe(3);
		expect(ownPickCount({ picks: { count: 0 } }, ["proficiency"])).toBe(0);
	});

	it("leaves no note, and holds only valid rules", () => {
		const rules = specialist([option("foibles"), option("proficiency"), proficiency("handgun"), proficiency("rifle")], 9);
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
	});

	it("Foibles: +1 Defense and DR 1/— against a weapon of the proficiencies picked", () => {
		const rules = specialist([option("foibles"), proficiency("handgun")]);
		expect(certain(rules, "defense", { weapon: weapon("handgun", true) })).toBe(FOIBLES.dodge);
		expect(certain(rules, "defense", { weapon: weapon("rifle", true) })).toBe(0);
		const entries = effectsOf(rules, "actor", {}).weaponDr;
		expect(entries).toEqual([{ proficiencies: ["handgun"], dr: 1 }]);
		expect(weaponDrAgainst(entries, { proficiency: "handgun" })).toBe(FOIBLES.dr);
		expect(weaponDrAgainst(entries, { proficiency: "edged" })).toBe(0);
		expect(weaponDrAgainst(entries, null)).toBe(0);
	});

	it("only the proficiencies an Another proficiency pick allows count", () => {
		// Two picked but only one allowed: the second is ignored until the option is chosen.
		const one = specialist([option("foibles"), proficiency("handgun"), proficiency("rifle")]);
		expect(effectsOf(one, "actor", {}).weaponDr).toEqual([{ proficiencies: ["handgun"], dr: 1 }]);
		const two = specialist([option("foibles"), option("proficiency"), proficiency("handgun"), proficiency("rifle")], 9);
		expect(certain(two, "defense", { weapon: weapon("rifle", true) })).toBe(1);
	});

	it("Killer Instinct: +1d4 with a melee weapon of the picks, a ranged one only within CQB Range", () => {
		const rules = specialist([option("killerInstinct"), proficiency("handgun"), option("proficiency"), proficiency("edged")], 9);
		const dice = (context) => rollModifiers(rules, "damage", context).modifiers.map((entry) => entry.value);
		expect(dice({ weapon: weapon("edged") })).toEqual(["1d4"]);
		expect(dice({ weapon: weapon("handgun", true), band: "cqb" })).toEqual(["1d4"]);
		expect(dice({ weapon: weapon("handgun", true), band: "long" })).toEqual([]);
		expect(dice({ weapon: weapon("rifle", true), band: "cqb" })).toEqual([]);
	});

	it("Most Deadly and No Worries need no box with a weapon of the picks", () => {
		const rules = specialist([option("mostDeadly"), option("noWorries"), option("proficiency"), proficiency("handgun")], 9);
		expect(effectsOf(rules, "attack", { weapon: weapon("handgun", true) }).critCost).toBe(-1);
		expect(effectsOf(rules, "attack", { weapon: weapon("rifle", true) }).critCost).toBeUndefined();
		expect(certain(rules, "attack", { weapon: weapon("handgun", true) }, "error")).toBe(-2);
		expect(certain(rules, "attack", { weapon: weapon("rifle", true) }, "error")).toBe(0);
	});

	it("without a proficiency picked, no option applies", () => {
		const rules = specialist([option("foibles"), option("noWorries")]);
		expect(certain(rules, "defense", { weapon: weapon("handgun", true) })).toBe(0);
		expect(certain(rules, "attack", { weapon: weapon("handgun", true) }, "error")).toBe(0);
	});
});

describe("M80 Fleeting Shadow: an attacker flat-footed at any time this round (p80)", () => {
	it("leaves no note", () => {
		expect(notes(named(abilityRules("Raptor", 10), "Fleeting Shadow"))).toEqual([]);
	});

	it("counts flat-footed now, or stopped being so this round", () => {
		expect(flatFootedThisRound({ now: true, lastRound: null, round: null })).toBe(true);
		expect(flatFootedThisRound({ now: false, lastRound: 3, round: 3 })).toBe(true);
		expect(flatFootedThisRound({ now: false, lastRound: 2, round: 3 })).toBe(false);
		expect(flatFootedThisRound({ now: false, lastRound: 3, round: null })).toBe(false);
	});
});

describe("M80 the Transporter's cargo (p85)", () => {
	const transporter = (level) => abilityRules("Transporter", level);

	it("keeps no note: the cargo's matching cover identity became a rule in M86", () => {
		expect(notes(transporter(10))).toEqual([]);
		expect(problems(transporter(10))).toEqual([]);
	});

	it("names the cargo with its action, and guards it from Level 1; Defense from Level 9", () => {
		const action = transporter(1).find((rule) => rule.kind === "action" && rule.key === "protectThePackage");
		expect(action.cargo).toBe(true);
		expect(action.uses).toEqual({ per: "session", max: 1 });
		expect(effectsOf(transporter(1), "actor", {})).toMatchObject({ cargoGuard: true });
		expect(effectsOf(transporter(8), "actor", {}).cargoDefense).toBeUndefined();
		expect(effectsOf(transporter(9), "actor", {}).cargoDefense).toBe(true);
	});

	it("raises the cargo's number to the Transporter's within 15 ft., before cover", () => {
		expect(CARGO_REACH).toBe(15);
		expect(cargoNear(15)).toBe(true);
		expect(cargoNear(20)).toBe(false);
		// An item cargo the Transporter carries is with them; the map decides the rest, unknown where it can't (F-127).
		expect(cargoWithin({ carried: true })).toBe(true);
		expect(cargoWithin({ feet: 10 })).toBe(true);
		expect(cargoWithin({ feet: 20 })).toBe(false);
		expect(cargoWithin({ feet: null })).toBeUndefined();
		expect(cargoNear(null)).toBe(false);
		expect(cargoRaise(12, 17, true)).toBe(5);
		expect(cargoRaise(18, 17, true)).toBe(0);
		expect(cargoRaise(12, 17, false)).toBe(0);
		expect(cargoRaise(12, null, true)).toBe(0);
	});

	it("Take the Hit: melee and unarmed from Level 2, ranged from Level 7", () => {
		expect(effectsOf(transporter(2), "actor", {}).takeHit).toBe(1);
		expect(effectsOf(transporter(7), "actor", {}).takeHit).toBe(2);
		expect(TAKE_HIT_REACH).toBe(5);
		const base = { hit: true, ranged: false, stage: 1, feet: 5 };
		expect(takeHitOffered(base)).toBe(true);
		expect(takeHitOffered({ ...base, ranged: true })).toBe(false);
		expect(takeHitOffered({ ...base, ranged: true, stage: 2 })).toBe(true);
		expect(takeHitOffered({ ...base, hit: false })).toBe(false);
		expect(takeHitOffered({ ...base, feet: 10 })).toBe(false);
		expect(takeHitOffered({ ...base, damaged: true })).toBe(false);
		expect(takeHitOffered({ ...base, self: true })).toBe(false);
	});

	it("Take the Hit's DC: half the attack result rounded up, or the whole result against a ranged hit", () => {
		expect(takeHitDc(25, false)).toBe(13);
		expect(takeHitDc(24, false)).toBe(12);
		expect(takeHitDc(25, true)).toBe(25);
	});

	it("You Better Think Again: a Stand Off from Level 7 while the cargo is within 15 ft.", () => {
		expect(effectsOf(transporter(6), "actor", {}).thinkAgain).toBeUndefined();
		expect(effectsOf(transporter(7), "actor", {}).thinkAgain).toBe(true);
		expect(thinkAgainOffered({ held: true, feet: 10 })).toBe(true);
		expect(thinkAgainOffered({ held: true, feet: 20 })).toBe(false);
		expect(thinkAgainOffered({ held: false, feet: 10 })).toBe(false);
		expect(thinkAgainOffered({ held: true, feet: 10, involved: true })).toBe(false);
	});

	it("Take the Hit moves the attack card's target to the Transporter, once, before the damage", () => {
		const state = {
			natural: 14, bonus: 6, cap: null, threat: 20, error: 1, dc: 15, take: 0, mode: "active", boostable: true, threatCost: 1,
			boosts: [], threatDice: 0, errorDice: 0, attack: { target: { uuid: "cargo", name: "Cargo", cover: 2, adjacent: true } }
		};
		const moved = changeCard(state, { type: "takeHit", target: { uuid: "guard", name: "Guard" } });
		expect(moved.attack.target).toEqual({ uuid: "guard", name: "Guard", cover: 0, adjacent: true });
		expect(moved.attack.tookHit).toEqual({ uuid: "cargo", name: "Cargo" });
		expect(changeCard(moved, { type: "takeHit", target: { uuid: "other", name: "Other" } })).toBeNull();
		expect(changeCard({ ...state, attack: { ...state.attack, damageMessage: "m" } }, { type: "takeHit", target: { uuid: "guard", name: "G" } })).toBeNull();
	});
});

describe("M80 Horde Basics: personal cover ignores the attacks that hit it (p176)", () => {
	it("leaves no note, and marks its cover", () => {
		const horde = rulesOf(["horde-basics"]);
		expect(notes(horde)).toEqual([]);
		expect(effectsOf(horde, "actor", { odds: 3 }).sideCover.every((entry) => entry.ignores)).toBe(true);
	});

	it("reads the ignoring cover a side gives, and Portable Cover's scenery cover apart", () => {
		expect(ignoringCoverSteps([{ steps: 1, feet: 0, ignores: true }, { steps: 2, within: 10, feet: 5 }])).toBe(1);
		expect(ignoringCoverSteps([{ steps: 2, feet: 40, ignores: true }])).toBe(2);
		expect(ignoringCoverSteps([{ steps: 2, within: 10, feet: 20, ignores: true }])).toBe(0);
	});

	it("ignores a hit on the cover only when Horde Basics' cover is all of it", () => {
		expect(coverHitIgnored(1, 1)).toBe(true);
		expect(coverHitIgnored(2, 1)).toBe(false);
		expect(coverHitIgnored(1, 0)).toBe(false);
		expect(coverHitIgnored(0, 2)).toBe(false);
		// Total cover isn't a side's: an attack must get through it first.
		expect(coverHitIgnored(4, 4)).toBe(false);
	});

	it("counts the ignoring cover only when it's the only cover there; beside other cover the GC rolls (p347)", () => {
		expect(ignoredCoverOf({ ignored: 2 })).toBe(2);
		// Lesser personal cover isn't the best in the square, so it isn't what's hit.
		expect(ignoredCoverOf({ ignored: 2, personal: 1 })).toBe(2);
		// A hostage or Portable Cover as good, or any wall or vehicle between: the GC rolls which cover was hit.
		expect(ignoredCoverOf({ ignored: 2, personal: 2 })).toBe(0);
		expect(ignoredCoverOf({ ignored: 1, scenery: 1 })).toBe(0);
		expect(ignoredCoverOf({ ignored: 2, scenery: 1 })).toBe(0);
		expect(ignoredCoverOf({ ignored: 0 })).toBe(0);
	});

	it("rolls no damage from a card whose hit lands on that cover", () => {
		const covered = {
			// Defense 15 behind ¼ cover (+2): DC 17, and a 15 hits the cover.
			natural: 10, bonus: 5, cap: null, threat: 20, error: 1, dc: 17, take: 0, mode: "active", boostable: true, threatCost: 1,
			boosts: [], threatDice: 0, errorDice: 0, attack: { target: { uuid: "t", name: "T", cover: 2, coverIgnored: true } }
		};
		expect(cardOutcome(covered).success).toBe(false);
		expect(coverHitIgnoredOf(covered)).toBe(true);
		expect(changeCard(covered, { type: "damage", message: "m" })).toBeNull();
		const plain = { ...covered, attack: { target: { uuid: "t", name: "T", cover: 2 } } };
		expect(changeCard(plain, { type: "damage", message: "m" })).not.toBeNull();
	});
});

describe("M80 Armor Mastery: +1 Defense and no Coup de Grace short of helpless, in the chosen types only (p174)", () => {
	const feats = ["Armor Basics", "Armor Mastery"];
	const held = rulesOf(["armor-basics", "armor-mastery"], { choices: { "armor-basics": "partial", "armor-mastery": "moderate" } });
	const defense = (rules, armor, names = feats) => derivedModifiers(rules, { armor, feats: names }).defense ?? 0;

	it("leaves no note", () => {
		expect(notes(held)).toEqual([]);
		expect(problems(held)).toEqual([]);
	});

	it("gives +1 Defense in the Basics type and the Mastery type, not another (rules fix)", () => {
		expect(defense(held, "P")).toBe(1);
		expect(defense(held, "M")).toBe(1);
		expect(defense(held, "F")).toBe(0);
		expect(defense(held, "none")).toBe(0);
		// Armor Basics alone gives no Defense.
		expect(defense(rulesOf(["armor-basics"], { choices: { "armor-basics": "partial" } }), "P", ["Armor Basics"])).toBe(0);
	});

	it("bars a Coup de Grace short of helpless in those types", () => {
		const coup = (armor) => effectsOf(held, "actor", { armor, feats }).coupNeedsHelpless;
		expect(coup("P")).toBe(true);
		expect(coup("M")).toBe(true);
		expect(coup("F")).toBeUndefined();
		expect(coupAllowed({ helpless: false, trick: true, guarded: true })).toBe(false);
		expect(coupAllowed({ helpless: false, trick: true, guarded: false })).toBe(true);
		expect(coupAllowed({ helpless: true, trick: false, guarded: true })).toBe(true);
		expect(coupAllowed({ helpless: false, trick: false, guarded: false })).toBe(false);
	});

	it("Armor Supremacy gives both in every type, once", () => {
		const all = ["Armor Basics", "Armor Mastery", "Armor Supremacy"];
		const rules = rulesOf(["armor-basics", "armor-mastery", "armor-supremacy"], { choices: { "armor-basics": "partial", "armor-mastery": "moderate" } });
		for (const armor of ["P", "M", "F"]) {
			expect(defense(rules, armor, all)).toBe(1);
			expect(effectsOf(rules, "actor", { armor, feats: all }).coupNeedsHelpless).toBe(true);
		}
	});
});

describe("M80 \"Not the Face!\": Charisma damage resisted under Total Defense or Fighting Defensively (p206)", () => {
	const rules = rulesOf(["not-the-face"], { context: { mod: { cha: 3 } } });

	it("leaves no note", () => {
		expect(notes(rules)).toEqual([]);
	});

	it("resists the Cha modifier's worth while defending", () => {
		expect(effectsOf(rules, "actor", { statuses: ["totalDefense"] }).chaDamageDr).toBe(3);
		expect(effectsOf(rules, "actor", { statuses: ["fightDefensively"] }).chaDamageDr).toBe(3);
		expect(effectsOf(rules, "actor", { statuses: [] }).chaDamageDr).toBeUndefined();
		expect(resistedAttributeDamage(4, 3)).toBe(1);
		expect(resistedAttributeDamage(2, 3)).toBe(0);
	});

	it("keeps its DR against melee and unarmed damage", () => {
		expect(derivedModifiers(rules, { statuses: ["totalDefense"] }).drMelee).toBe(3);
		expect(ruleEffects(rules, "actor", { statuses: [] }).effects.chaDamageDr).toBeUndefined();
	});
});

describe("Protect the Package's cargo (p85; F-297, F-299)", () => {
	it("may be an item of Medium size or smaller", () => {
		expect(cargoSized("M")).toBe(true);
		expect(cargoSized("T")).toBe(true);
		expect(cargoSized("")).toBe(true);
		expect(cargoSized("L")).toBe(false);
	});

	it("gains a match only of the cover identities received since it was named, and none of a blown one", () => {
		const held = [{ uuid: "a", blown: false }, { uuid: "b", blown: false }, { uuid: "c", blown: true }];
		expect(cargoCoverFrom(held, ["a"])).toEqual(["b"]);
		expect(cargoCoverFrom(held, ["a", "b", "c"])).toEqual([]);
		expect(cargoCoverFrom(held, undefined)).toEqual(["a", "b"]);
	});
});
