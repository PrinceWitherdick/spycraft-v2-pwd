/**
 * M59: class options and feats as data. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { boxRef, heldAbilities, rollModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { finishedCode } from "../../../module/rules/codes.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** A character with levels in one class and the options picked, as module/rules/agent.js reads them. */
function abilityRules(name, level, { picks = [], context = {} } = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }), context);
}

/** The option a class ability's rule belongs to, picked. */
const pick = (name, abilityName, option) => [{ ability: abilityKey(abilityName), option }];

describe("class options as data (M59)", () => {
	it("Skill Mastery counts for its one chosen class skill alone: −2 error range and taking 10 without doubling the time (p38 and on; F-199)", () => {
		const picks = [...pick("Hacker", "Mad Skillz", "skillMastery"), { ability: "mad skillz.skillMastery", option: "computers" }];
		const rules = abilityRules("Hacker", 20, { picks });
		const errorOf = (skill) => rollModifiers(rules, "skill", { skill }, { field: "error" });
		expect(errorOf("computers").modifiers.map((entry) => entry.value)).toContain(-2);
		expect(ruleEffects(rules, "check", { skill: "computers" }).effects.take10NoDouble).toBe(true);
		// Never asked: another skill takes nothing, not even a box.
		expect(errorOf("electronics").modifiers.map((entry) => entry.value)).not.toContain(-2);
		expect(errorOf("electronics").offered).toEqual([]);
		expect(ruleEffects(rules, "check", { skill: "electronics" }).effects.take10NoDouble).toBeUndefined();
		// With no skill chosen yet, nothing.
		const unpicked = abilityRules("Hacker", 20, { picks: pick("Hacker", "Mad Skillz", "skillMastery") });
		expect(rollModifiers(unpicked, "skill", { skill: "computers" }, { field: "error" }).modifiers.map((entry) => entry.value)).not.toContain(-2);
		expect(boxRef(rules.find((rule) => rule.id === "skillMastery"))).toBe(rules.find((rule) => rule.id === "skillMastery").ref);
	});

	it("Uncanny Dodge III–V: +4 against devices, half the count lost, never flat-footed (p86)", () => {
		const effects = (level) => effectsOf(abilityRules("Explorer", level), "actor", {});
		const top = effects(20);
		expect(top).toMatchObject({ deviceDefense: 4, halfFluidLoss: true, neverFlatFooted: true });
		expect(effects(1).neverFlatFooted).toBeUndefined();
	});

	it("Big Stick, Spy vs. Spy and Executive Decision raise a pick's Caliber; Procure keeps 2 Reserve items and asks a Caliber higher", () => {
		const picksOf = (name, ability, option, level = 20) => effectsOf(abilityRules(name, level, { picks: option ? pick(name, ability, option) : [] }), "picks", {});
		// Held to the chosen proficiencies (F-288, p51).
		expect(picksOf("Soldier", "Weapon Specialist", "bigStick").caliberUpPicks).toContainEqual({ category: "W", picks: 1, proficiencies: [] });
		expect(picksOf("Snoop", "Spookshow", "spyVsSpy").caliberUpPicks).toContainEqual({ category: "T", picks: 1 });
		expect(picksOf("Politico", "Executive Decision", null).caliberUpPicks).toContainEqual({ category: "R", picks: 1 });
		const procure = abilityRules("Intruder", 20, { picks: pick("Intruder", "Criminal Mind", "procure") });
		// 2 more Reserve picks and/or Common Items, not Common Items alone (F-201, p40).
		expect(effectsOf(procure, "picks", {})).toMatchObject({ extraReserveHeld: 2 });
		expect(effectsOf(procure, "picks", {}).extraReserveItems).toBeUndefined();
		// In a city (p30; M111); asked where the map doesn't say.
		expect(effectsOf(procure, "request", { terrain: "urban" }).requestCaliberUp).toBe(1);
		expect(effectsOf(procure, "request", { terrain: "forest" }).requestCaliberUp).toBeUndefined();
	});

	it("Driven costs the GC 1 more die for a Maneuver or Repair error; Low-Light Vision and Keen Senses reach the map (p45, p82)", () => {
		expect(effectsOf(abilityRules("Wheelman", 20), "check", { skill: "drive", check: "maneuverVehicle" }).errorCost).toBe(1);
		expect(effectsOf(abilityRules("Wheelman", 20), "check", { skill: "drive", check: "race" }).errorCost).toBeUndefined();
		const scout = abilityRules("Scout", 20, { picks: [...pick("Scout", "Huntsman", "lowLightVision"), ...pick("Scout", "Huntsman", "keenSenses")] });
		expect(effectsOf(scout, "actor", {})).toMatchObject({ lowLightVision: true, senseFeet: 20 });
	});

	it("Complex Substitution makes codes 5 harder; Intelligence Analysis halves computer research (p38–39)", () => {
		const hacker = abilityRules("Hacker", 20, { picks: [...pick("Hacker", "Mad Skillz", "complexSubstitution"), ...pick("Hacker", "Mad Skillz", "intelligenceAnalysis")] });
		expect(effectsOf(hacker, "actor", {}).codeDcBonus).toBe(5);
		expect(finishedCode([22, 17, 30], { dcBonus: 5 }).dc).toBe(22);
		const research = { skill: "investigation", check: "research" };
		const offered = ruleEffects(hacker, "check", research).offered.find((entry) => /Intelligence Analysis/.test(entry.text));
		expect(ruleEffects(hacker, "check", research, { ticked: new Set([offered.ref]) }).effects.timeScale).toBe(0.5);
	});
});

describe("feats as data (M59)", () => {
	it("The Look raises appearance; Style Over Caliber's pistol Cheap Shot misses safely (p185, p205)", () => {
		expect(effectsOf(rulesOf(["the-look"]), "actor", {}).appearanceBonus).toBe(1);
		const pistol = { kind: "firearm", proficiency: "handgun", ranged: true, melee: false, qualities: [] };
		expect(effectsOf(rulesOf(["style-over-caliber"]), "attack", { weapon: pistol }).cheapShotSafe).toBe(true);
	});

	it("Bandage counts the healer's level; a Terrain Training asks +2 insight on surprise checks there (p174, p208–209)", () => {
		expect(effectsOf(rulesOf(["bandage"]), "actor", {}).firstAidLevel).toBe(true);
		const urban = rulesOf(["urban-training"]);
		const offered = rollModifiers(urban, "skill", { skill: "sneak", terrain: "urban" }).offered;
		expect(offered.map((entry) => entry.value)).toContain(2);
		expect(rollModifiers(urban, "skill", { skill: "sneak", terrain: "forest" }).offered).toEqual([]);
	});
});
