import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilitySource, rollModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import {
	activeBoost, boostedPower, cipherComputer, codePowerFor, deviceBoost, dossierCut, housingMax, missionFeatures, ownGear, pickFeatures,
	ownedNumbers, possessionSave, requestFeatures, signalOf
} from "../../../module/rules/gear-feats.js";
import { fortuneDice } from "../../../module/rules/bonus-dice.js";
import { deviceNumbers, trapDamage } from "../../../module/rules/security.js";
import { decipherTime } from "../../../module/rules/codes.js";
import { asked, effectsOf, rulesOf, total } from "./feat-data.js";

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

describe("the character's own gear (module/rules/gear-feats.js)", () => {
	it("counts Possessions and mission gear, not found gear or the Lifestyle vehicle", () => {
		expect(ownGear("possession")).toBe(true);
		expect(ownGear("mission")).toBe(true);
		expect(ownGear("origin")).toBe(true);
		expect(ownGear("lifestyle")).toBe(false);
		expect(ownGear("")).toBe(false);
	});

	it("raises a signal's rating, and an Electronic item's increment by 25% rounded up (Electronic Warrior, p199)", () => {
		const effects = effectsOf(rulesOf(["electronic-warrior"]), "actor", {});
		expect(effects).toEqual({ signalBoost: 2, electronicRange: 25 });
		expect(signalOf({ power: 3, increment: 50, source: "mission", category: "E" }, effects)).toEqual({ power: 5, increment: 63 });
		expect(signalOf({ power: 3, increment: 50, source: "possession", category: "S" }, effects)).toEqual({ power: 5, increment: 50 });
		expect(signalOf({ power: 3, increment: 50, source: "", category: "E" }, effects)).toEqual({ power: 3, increment: 50 });
		expect(signalOf({ power: 3, increment: 50, source: "mission", category: "E" }, {})).toEqual({ power: 3, increment: 50 });
	});

	it("raises a Possession's Damage save by 4 and lets the owner take half the damage (Mother Hen, p199; M92)", () => {
		const rules = rulesOf(["mother-hen"]);
		const effects = effectsOf(rules, "actor", {});
		expect(possessionSave(2, "possession", effects)).toBe(6);
		expect(possessionSave(2, "mission", effects)).toBe(2);
		expect(effects.shieldPossessions).toBe(true);
		expect(rules.filter((rule) => rule.kind === "note")).toHaveLength(0);
	});

	it("raises a security device's Power Rating by 2 and a trap's damage by 1 a die (Trap Master, p200)", () => {
		const effects = effectsOf(rulesOf(["trap-master"]), "actor", {});
		expect(deviceBoost(3, effects)).toEqual({ power: 5, perDie: 1 });
		expect(deviceBoost(3, {})).toEqual({ power: 3, perDie: 0 });
		expect(deviceBoost(3, effects, "mission")).toEqual({ power: 5, perDie: 1 });
		expect(deviceBoost(3, effects, "")).toEqual({ power: 3, perDie: 0 });
		expect(trapDamage({ per: 1, add: 0, die: 6 }, 3, 1)).toBe("3d6 + 3");
		expect(trapDamage({ per: 2, add: 0, die: 6 }, 2)).toBe("4d6");
		expect(deviceNumbers("springBlade", 5, { perDie: 1 }).damage).toBe("5d8 + 5");
		expect(deviceNumbers("springBlade", 5).damage).toBe("5d8");
	});

	it("works out an owned item's signal, device and save numbers at once, as printed without effects", () => {
		const effects = effectsOf(rulesOf(["electronic-warrior", "trap-master", "mother-hen"]), "actor", {});
		const item = { power: 3, increment: 50, source: "possession", category: "E" };
		expect(ownedNumbers(item, effects)).toEqual({ signal: { power: 5, increment: 63 }, device: { power: 5, perDie: 1 }, saveBonus: 4 });
		expect(ownedNumbers(item)).toEqual({ signal: { power: 3, increment: 50 }, device: { power: 3, perDie: 0 }, saveBonus: 0 });
		expect(ownedNumbers({ ...item, source: "" }, effects)).toMatchObject({ signal: { power: 3, increment: 50 }, device: { power: 3, perDie: 0 }, saveBonus: 0 });
	});

	it("cracks codes as 2 lower in Power Rating, which shortens Table 2.16's time (Cryptographer, p210)", () => {
		const effects = effectsOf(rulesOf(["cryptographer"]), "actor", {});
		expect(codePowerFor(6, effects)).toBe(4);
		expect(codePowerFor(1, effects)).toBe(0);
		expect(decipherTime(4, codePowerFor(6, effects))).toEqual({ count: 1, unit: "day" });
		expect(effectsOf(rulesOf(["cryptographer"]), "request", {}).codeRequestCut).toBe(2);
	});

	it("codes without a computer at the Int modifier, and 1 higher with one, 10 at most (Living Cipher, p211)", () => {
		const effects = effectsOf(rulesOf(["living-cipher"], { context: { mod: { int: 3 } } }), "actor", {});
		expect(effects.cipherPower).toBe(3);
		expect(cipherComputer(null, effects)).toBe(3);
		expect(cipherComputer(5, effects)).toBe(6);
		expect(cipherComputer(10, effects)).toBe(10);
		expect(cipherComputer(null, effectsOf(rulesOf(["living-cipher"], { context: { mod: { int: -1 } } }), "actor", {}))).toBe(0);
		expect(cipherComputer(null, {})).toBeNull();
		expect(cipherComputer(5, {})).toBe(5);
	});

	it("fits 1 more Mechanism in a Housing (Micro-Miniaturized, p199)", () => {
		const effects = effectsOf(rulesOf(["micro-miniaturized"]), "actor", {});
		expect(housingMax(3, effects)).toBe(4);
		expect(housingMax(null, effects)).toBeNull();
		expect(housingMax(3, {})).toBe(3);
	});

	it("boosts an item's Power Rating for its scene or mission, never past 10 nor lower", () => {
		const now = { scene: "4", mission: "2" };
		const boosts = { perfectCover: { boost: 5, per: "scene", until: "4" }, customWare: { boost: 3, per: "mission", until: "1" } };
		expect(activeBoost(boosts, now)).toBe(5);
		expect(activeBoost({ customWare: { boost: 3, per: "mission", until: "2" } }, now)).toBe(3);
		expect(activeBoost(null, now)).toBe(0);
		expect(boostedPower(4, 5)).toBe(9);
		expect(boostedPower(7, 5)).toBe(10);
		expect(boostedPower(12, 2)).toBe(12);
		expect(boostedPower(null, 3)).toBeNull();
	});
});

describe("cover identities and dossiers (Illuminatus, p76)", () => {
	it("strengthens a cover identity for the scene with an action die (Perfect Cover)", () => {
		const [rule] = abilityRules("illuminatus", "Perfect Cover");
		expect(rule).toMatchObject({ kind: "action", dice: 1, time: "free", boostItem: { kind: "coverIdentity", per: "scene", die: true } });
	});

	it("hands teammates linked identities (Usual Suspects)", () => {
		const rules = abilityRules("illuminatus", "Usual Suspects", { classLevel: 3 });
		expect(rules.find((rule) => rule.kind === "action").shareCover).toBe(true);
	});

	it("takes the Wis modifier more off with a dossier, and 1 more from Level 7 (Permanent Record)", () => {
		const at2 = effectsOf(abilityRules("illuminatus", "Permanent Record", { classLevel: 2, context: { mod: { wis: 3 } } }), "actor", {});
		expect(at2).toEqual({ coverCut: 3 });
		expect(dossierCut(2, at2)).toBe(5);
		expect(dossierCut(0, at2)).toBe(0);
		const at7 = effectsOf(abilityRules("illuminatus", "Permanent Record", { classLevel: 7, context: { mod: { wis: -1 } } }), "actor", {});
		expect(at7).toEqual({ coverCut: 1, dossierPower: 1 });
		expect(dossierCut(3, at7)).toBe(5);
	});

	it("asks for a dossier's higher result cap as a Predator from Level 7", () => {
		const context = { skill: "intimidate", conflict: { type: "interrogation", role: "predator" } };
		const cap = (classLevel) => rollModifiers(abilityRules("illuminatus", "Permanent Record", { classLevel }), "skill", context, { field: "cap" }).offered;
		expect(cap(7).map((entry) => entry.value)).toEqual([4]);
		expect(cap(2)).toHaveLength(0);
	});

	it("leaves legal immunity and exposure penalties to M41's code (Circumstantial Evidence, Shadow Cabinet)", () => {
		expect(missionFeatures(effectsOf(abilityRules("illuminatus", "Circumstantial Evidence", { classLevel: 6 }), "actor", {})).coverImmunity).toBe(true);
		expect(missionFeatures(effectsOf(abilityRules("illuminatus", "Shadow Cabinet", { classLevel: 10 }), "actor", {})).exposureHalf).toBe(true);
	});
});

describe("computers (Hacker, p37–38)", () => {
	it("loads a computer once a mission with the starting action dice (Custom 'Ware)", () => {
		const rule = abilityRules("hacker", "Custom 'Ware", { context: { startingDice: 4 } }).find((entry) => entry.kind === "action");
		expect(rule.value).toBe(4);
		expect(rule.uses).toEqual({ per: "mission", max: 1 });
		expect(rule.boostItem).toEqual({ kind: "computer", per: "mission" });
	});

	it("counts codes and software lower by the stage for Request DCs (Master Key)", () => {
		expect(requestFeatures(effectsOf(abilityRules("hacker", "Master Key", { numeral: 3, classLevel: 19 }), "request", {})).codeCut).toBe(3);
	});
});

describe("Requests and gear picks (read by M41)", () => {
	it("reads the Request's gear category (gearCategory)", () => {
		expect(matchWhen({ gearCategory: ["V", "W"] }, { gearCategory: "W" })).toBe(true);
		expect(matchWhen({ gearCategory: ["V", "W"] }, { gearCategory: "E" })).toBe(false);
		expect(matchWhen({ gearCategory: "V" }, {})).toBeUndefined();
	});

	it("adds the class level to Requests in the categories named, more from Level 7 (Priority Request, p68, p72)", () => {
		const bonus = (cls, classLevel, gearCategory) => requestFeatures(ruleEffects(abilityRules(cls, "Priority Request", { classLevel }), "request", { gearCategory }).effects).bonus;
		expect(bonus("cleaner", 4, "W")).toBe(4);
		expect(bonus("cleaner", 4, "G")).toBe(0);
		expect(bonus("cleaner", 8, "G")).toBe(8);
		expect(bonus("field-analyst", 3, "R")).toBe(3);
		expect(bonus("field-analyst", 3, "V")).toBe(0);
		expect(bonus("field-analyst", 7, "V")).toBe(7);
	});

	it("rolls the dice spent into a Request (Halls of Power), and opens Caliber V (Total Control)", () => {
		expect(requestFeatures(effectsOf(abilityRules("politico", "Halls of Power"), "request", {})).rollDice).toBe(true);
		expect(requestFeatures(effectsOf(rulesOf(["total-control"]), "request", {})).caliberV).toBe(true);
		expect(pickFeatures(effectsOf(rulesOf(["total-control"]), "picks", {})).teamCaliberRise).toBe(true);
	});

	it("gives an extra pick in the category chosen (Extra Gear) and favored gear (Favored Gear, p199)", () => {
		const extra = pickFeatures(effectsOf(rulesOf(["extra-gear"], { choices: { "extra-gear": "security" } }), "picks", {}));
		expect(extra.extraPicks).toEqual(["S"]);
		const favored = pickFeatures(effectsOf(rulesOf(["favored-gear"]), "picks", {}), 7);
		expect(favored).toMatchObject({ favored: 1, favoredCaliber: 3 });
	});

	it("chooses picks as if the Caliber were 1 higher, by category (p39, p52, p74, p80)", () => {
		const up = (cls, name, classLevel = 1) => pickFeatures(effectsOf(abilityRules(cls, name, { classLevel }), "picks", {})).caliberUp;
		expect(up("grunt", "Heavily Armed", 5)).toEqual([{ category: "W", picks: 1 }]);
		expect(up("grunt", "Heavily Armed", 9)).toEqual([{ category: "W", picks: 1 }, { category: "W", picks: 1 }]);
		expect(up("intruder", "Gear Prep")).toEqual([{ category: "", picks: 1 }]);
		expect(up("raptor", "Cutting Edge", 3)).toEqual([{ category: "G", picks: 1 }]);
		expect(up("wheelman", "Custom Ride")).toEqual([{ category: "V", picks: 1 }]);
	});

	it("rewards a mission's end (Career Agent, p210) and funds the team (War Chest, p79)", () => {
		expect(missionFeatures(effectsOf(rulesOf(["career-agent"]), "actor", {})).missionReward).toBe(1);
		const chest = (classLevel) => missionFeatures(effectsOf(abilityRules("politico", "War Chest", { classLevel, context: { mod: { cha: 3 } } }), "actor", {})).warChest;
		expect(chest(3)).toEqual({ dice: 3, team: false });
		expect(chest(7)).toEqual({ dice: 3, team: true });
	});

	it("adds the team's starting dice, 3 at most (Improved Fortune, p43)", () => {
		const at = (classLevel) => effectsOf(abilityRules("pointman", "Improved Fortune", { classLevel }), "actor", {});
		expect(at(10).teamStartingDice).toBe(1);
		expect(at(20).teamStartingDice).toBe(2);
		// Counted as module/actions/action-dice.js startSession does, through fortuneDice.
		const dice = (...levels) => fortuneDice(levels.map((level) => ({ count: at(level).teamStartingDice, die: 8 })));
		expect(dice(20, 10, 10)).toEqual([{ die: 8, count: 3 }]);
		expect(dice()).toEqual([]);
	});
});

describe("Inventor and Snoop (p48, p77)", () => {
	it("asks for the Utility Belt's bonus by stage, and adds Reserve Common Items by class level", () => {
		const rules = abilityRules("inventor", "Utility Belt", { classLevel: 5, cell: { bonus: 2 } });
		expect(asked(rules, "skill", { skill: "mechanics" })).toEqual(["Using a Common Item a successful Gear check turned up"]);
		expect(total(rules, "skill", { skill: "mechanics" })).toBe(0);
		expect(rules.find((rule) => rule.kind === "modifier").value).toBe(2);
		expect(pickFeatures(effectsOf(rules, "picks", {})).reserveItems).toBe(5);
	});

	it("puts picks under test in the Intel Phase, once a mission (Field Test; M93 marks the items)", () => {
		const [rule] = abilityRules("inventor", "Field Test", { classLevel: 7 });
		expect([rule.kind, rule.fieldTest, rule.intelPhase, rule.value]).toEqual(["action", true, true, 7]);
		expect(rule.uses).toEqual({ per: "mission", max: 1 });
	});

	it("takes the Caliber V keyhole for each mission (Eye in the Sky)", () => {
		const [rule] = abilityRules("snoop", "Eye in the Sky", { classLevel: 14 });
		expect(rule.freePick).toEqual({ pack: "gear", name: "Reconnaissance, keyhole", caliber: 5 });
		expect(rule.uses).toEqual({ per: "mission", max: 1 });
	});
});

describe("rule checks", () => {
	it("wants a boosted item's kind and period", () => {
		const action = { kind: "action", key: "x", text: "x", boostItem: { kind: "computer", per: "mission" } };
		expect(ruleProblems(action)).toEqual([]);
		expect(ruleProblems({ ...action, boostItem: { kind: "car", per: "mission" } })).toEqual(["a boosted item needs a kind and a period"]);
		expect(ruleProblems({ ...action, boostItem: { kind: "computer", per: "round" } })).toEqual(["a boosted item needs a kind and a period"]);
	});
});
