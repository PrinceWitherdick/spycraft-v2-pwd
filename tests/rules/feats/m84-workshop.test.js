/**
 * M84: fixing, building and taking things apart. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { allowedActions, cardOutcome, changeCard } from "../../../module/rules/check-card.js";
import { projectInvestment } from "../../../module/rules/check-fields.js";
import { CHECKS } from "../../../module/rules/checks-table.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { heldAbilities, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { TIME_UNITS } from "../../../module/rules/time.js";
import {
	FALSE_START_TIMING, WEAPON_FOCUS_DC, WHACK_OVER, WHACK_SKILLS, falseStartCost, falseStartDue, falseStartPoint, focusedWorkDc, timeComplexity,
	timeSeconds, weaponProficiency, whackDue, whackLevels, whackedOutcome
} from "../../../module/rules/workshop.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level. */
function abilityRules(name, level, context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ...context });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const named = (rules, name) => rules.filter((rule) => rule.name === name);
const problems = (rules) => rules.flatMap((entry) => ruleProblems(entry, { options: [entry.option].filter(Boolean) }));
/** A check card's state: a natural roll, a bonus and a DC, with the usual ranges. */
const card = (natural, bonus, dc, more = {}) => ({ natural, bonus, dc, cap: null, threat: 20, error: 1, take: 0, mode: "active", boostable: true,
	threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, skill: "mechanics", ...more });
const owner = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };

describe("M84 Manual Adjustment: a whack reverses a failed Mechanics check (p52–53)", () => {
	it("covers Mechanics from Level 2, Electronics from Level 11 and Security from Level 19, at the class level + 20", () => {
		const at = (level, skill) => whackLevels(named(abilityRules("Wheelman", level), "Manual Adjustment"), skill);
		expect(at(1, "mechanics"), "not before Level 2").toBe(0);
		expect(at(2, "mechanics")).toBe(2);
		expect(at(10, "electronics")).toBe(0);
		expect(at(11, "electronics")).toBe(11);
		expect(at(18, "security")).toBe(0);
		expect(at(19, "security")).toBe(19);
		expect(at(19, "drive"), "no other skill").toBe(0);
		expect(WHACK_OVER).toBe(20);
		expect(WHACK_SKILLS).toEqual({ mechanics: 2, electronics: 11, security: 19 });
	});

	it("adds the class levels of every class granting it, and stops when its uses are spent (p53)", () => {
		const wheelman = named(abilityRules("Wheelman", 4), "Manual Adjustment");
		const crossCopy = wheelman.map((rule) => ({ ...rule, ref: `cross/${rule.ref}`, value: 2 }));
		expect(whackLevels([...wheelman, ...crossCopy], "mechanics")).toBe(6);
		expect(whackLevels(wheelman, "mechanics", () => 0), "no use left").toBe(0);
	});

	it("counts each granting class's levels once, on Electronics and Security too (p53)", () => {
		const wheelman = named(abilityRules("Wheelman", 19), "Manual Adjustment");
		expect(wheelman).toHaveLength(3);
		expect(whackLevels(wheelman, "security"), "one class, though three of its rules cover skills").toBe(19);
		// A cross-class copy counts as Level 2 (p42), so it covers only Mechanics, but its level still adds to the rest.
		const crossCopy = named(abilityRules("Wheelman", 2), "Manual Adjustment").map((rule) => ({ ...rule, ref: `cross/${rule.ref}` }));
		expect(crossCopy).toHaveLength(1);
		expect(whackLevels([...wheelman, ...crossCopy], "mechanics")).toBe(21);
		expect(whackLevels([...wheelman, ...crossCopy], "electronics")).toBe(21);
		expect(whackLevels([...wheelman, ...crossCopy], "security")).toBe(21);
		expect(whackLevels(crossCopy, "electronics"), "a cross-class pick alone never reaches Electronics").toBe(0);
	});

	it("is never a box in the roll's dialog: its uses are spent by the card's button", () => {
		const rules = named(abilityRules("Wheelman", 4), "Manual Adjustment");
		expect(ruleEffects(rules, "check", { skill: "mechanics" }).offered).toEqual([]);
	});

	it("is a session's uses equal to the starting dice, one count for all three skills, with no notes left", () => {
		const rules = named(abilityRules("Wheelman", 19), "Manual Adjustment");
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
		expect(rules.map((rule) => rule.uses)).toEqual(Array(3).fill({ per: "session", max: 3, pool: "manualAdjustment" }));
	});

	it("the Pointman's and Schemer's cross-class copies are the Wheelman's (p42, p81)", () => {
		const wheelman = CLASSES.find((doc) => doc.name === "Wheelman").system.abilities.find((entry) => entry.name === "Manual Adjustment").rules;
		for (const name of ["Pointman", "Schemer"]) {
			const cross = CLASSES.find((doc) => doc.name === name).system.abilities.find((entry) => entry.name === "Cross-Class Ability");
			const copy = cross.crossClass.find((entry) => entry.name === "Manual Adjustment");
			expect(copy.rules, name).toEqual(wheelman);
		}
	});

	it("only on a failed check that may be retried, against a DC no higher than the limit, once", () => {
		const failed = card(5, 10, 22, { manualAdjustment: 22, retryable: true });
		expect(whackDue(failed, cardOutcome(failed))).toBe(true);
		expect(whackDue({ ...failed, dc: 23 }, cardOutcome({ ...failed, dc: 23 })), "a DC over the class level + 20").toBe(false);
		expect(whackDue({ ...failed, retryable: false }, cardOutcome(failed)), "a check that can't be retried").toBe(false);
		expect(whackDue({ ...failed, dc: null }, cardOutcome({ ...failed, dc: null })), "no DC yet").toBe(false);
		const passed = card(15, 10, 22, { manualAdjustment: 22, retryable: true });
		expect(whackDue(passed, cardOutcome(passed)), "a success needs none").toBe(false);
		const whacked = changeCard(failed, { type: "whack" });
		expect(whacked.whacked).toBe(true);
		expect(changeCard(whacked, { type: "whack" }), "once").toBe(null);
		expect(whackDue({ ...failed, attack: {} }, cardOutcome(failed)), "never an attack").toBe(false);
		expect(whackDue({ ...failed, save: {} }, cardOutcome(failed)), "never a save").toBe(false);
		const repair = { ...failed, apply: { kind: "repair", by: "owner" } };
		expect(whackDue(repair, cardOutcome(repair)), "before the failure is applied").toBe(true);
		const applied = { ...failed, apply: { kind: "repair", by: "owner", applied: true } };
		expect(whackDue(applied, cardOutcome(applied)), "not once the failure is carried out").toBe(false);
	});

	it("succeeds at the lowest grade, its result the DC, with no error left to activate (p53)", () => {
		const failed = card(5, 10, 22, { manualAdjustment: 22, retryable: true });
		const outcome = cardOutcome(changeCard(failed, { type: "whack" }));
		expect(outcome).toMatchObject({ success: true, rescued: true, whacked: true, result: 22, rolled: 15, threat: false, error: false });
		expect(outcome.canActivateError).toBe(false);
		expect(whackedOutcome({ result: 9, success: false, error: true }, 20)).toMatchObject({ result: 20, error: false, rolled: 9 });
	});

	it("may follow an error, but not one activated as a critical failure (p53)", () => {
		const erred = card(1, 10, 20, { manualAdjustment: 22, retryable: true });
		expect(cardOutcome(erred).error).toBe(true);
		expect(whackDue(erred, cardOutcome(erred))).toBe(true);
		const activated = changeCard(erred, { type: "error", dice: 1 });
		expect(cardOutcome(activated).criticalFailure).toBe(true);
		expect(whackDue(activated, cardOutcome(activated))).toBe(false);
		expect(changeCard(activated, { type: "whack" })).toBe(null);
		// Once whacked, the GC has no error left to activate.
		expect(changeCard(changeCard(erred, { type: "whack" }), { type: "error", dice: 1 })).toBe(null);
	});

	it("is the roller's button, and a player may ask the GC to record it", () => {
		const failed = card(5, 10, 22, { manualAdjustment: 22, retryable: true });
		expect(allowedActions(cardOutcome(failed), owner, failed)).toContain("whack");
		expect(allowedActions(cardOutcome(failed), { ...owner, ownsRoller: false, isGM: true }, failed)).not.toContain("whack");
		expect(allowedActions(cardOutcome(failed), { ...owner, seesCard: false }, failed), "not on a blind roll's ???").not.toContain("whack");
	});

	it("every Mechanics, Electronics and Security check that may be retried is one it covers (Table 2.9)", () => {
		const covered = CHECKS.filter((row) => row.skill in WHACK_SKILLS);
		expect(covered.length).toBeGreaterThan(5);
		for (const row of covered.filter((entry) => entry.retry)) expect(typeof row.key, `${row.skill}.${row.key}`).toBe("string");
	});
});

describe("M84 Weapon Focus: Build, Modify and Repair checks on its weapons are 10 easier (p178)", () => {
	it("records the proficiency picked, with no note left", () => {
		const rules = rulesOf(["weapon-focus"], { picks: { "weapon-focus": "handgun" } });
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", {}).weaponWorkFocus).toEqual(["handgun"]);
		const two = [...rules, ...rulesOf(["weapon-focus"], { picks: { "weapon-focus": "rifle" } })];
		expect(effectsOf(two, "actor", {}).weaponWorkFocus, "taken again for another proficiency").toEqual(["handgun", "rifle"]);
	});

	it("takes 10 off, never under DC 5, and only on a weapon the proficiency covers", () => {
		expect(WEAPON_FOCUS_DC).toEqual({ cut: 10, min: 5 });
		expect(focusedWorkDc(25, "handgun", ["handgun"])).toEqual({ dc: 15, focused: true });
		expect(focusedWorkDc(12, "handgun", ["handgun"])).toEqual({ dc: 5, focused: true });
		expect(focusedWorkDc(4, "handgun", ["handgun"]), "a DC already under 5 stays").toEqual({ dc: 4, focused: true });
		expect(focusedWorkDc(25, "rifle", ["handgun"])).toEqual({ dc: 25, focused: false });
		expect(focusedWorkDc(null, "handgun", ["handgun"])).toEqual({ dc: null, focused: false });
	});

	it("reads a weapon's proficiency off its category (Table 4.77, p301)", () => {
		expect(weaponProficiency({ type: "weapon", system: { category: "backupPistol" } })).toBe("handgun");
		expect(weaponProficiency({ type: "weapon", system: { category: "edged" } })).toBe("edged");
		expect(weaponProficiency({ type: "gear", system: { category: "edged" } }), "not a weapon").toBe(null);
		expect(weaponProficiency({ type: "weapon", system: { category: "nothing" } })).toBe(null);
	});

	it("reads a vehicle weapon's proficiency off its type (p299–300)", () => {
		const vehicle = (subCategory) => weaponProficiency({ type: "weapon", system: { category: "vehicle", subCategory } });
		expect(vehicle("cannon")).toBe("vehicleWeapon");
		expect(vehicle("bomb")).toBe("indirectFire");
		expect(vehicle("torpedo")).toBe("guided");
		expect(vehicle("missileLauncher")).toBe("guided");
		expect(vehicle(""), "no type recorded").toBe("vehicleWeapon");
	});
});

describe("M84 Breakdown: a Disable check's time at the Complexity 10 lower (p78)", () => {
	it("the Inventor's Level 4 ability moves the time's Complexity by −10 and the error range by −2, on Disable only", () => {
		const rules = named(abilityRules("Inventor", 4), "Breakdown");
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
		expect(effectsOf(rules, "check", { skill: "mechanics", check: "disable" }).timeComplexity).toBe(-10);
		expect(effectsOf(rules, "check", { skill: "mechanics", check: "repair" }).timeComplexity).toBeUndefined();
		expect(named(abilityRules("Inventor", 3), "Breakdown"), "not before Level 4").toEqual([]);
	});

	it("reads Table 2.8's Low column at the lower Complexity, never below 0 (p104)", () => {
		expect(timeComplexity(25, -10)).toBe(15);
		expect(timeComplexity(5, -10)).toBe(0);
		expect(timeComplexity(30)).toBe(30);
		expect(timeComplexity(null, -10)).toBe(null);
		expect(projectInvestment({ dc: 25, level: "low" }).time).toEqual({ formula: "2d4", unit: "round" });
		expect(projectInvestment({ dc: timeComplexity(25, -10), level: "low" }).time).toEqual({ formula: "1", unit: "round" });
		expect(projectInvestment({ dc: 50, level: "low" }).time).toEqual({ formula: "3d4", unit: "minute" });
		expect(projectInvestment({ dc: timeComplexity(50, -10), level: "low" }).time).toEqual({ formula: "1d4", unit: "minute" });
	});
});

describe("M84 False Start: stopping a failed check and beginning again (p202)", () => {
	it("each Basic Skill feat's option covers its two skills, beside its 15× take 20, with no note left", () => {
		const rules = rulesOf(["false-start"], { choices: { "false-start": "speed-demon" } });
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "check", { skill: "mechanics" })).toMatchObject({ falseStart: true, take20Time: 15 });
		expect(effectsOf(rules, "check", { skill: "drive" }).falseStart).toBe(true);
		expect(effectsOf(rules, "check", { skill: "computers" }).falseStart).toBeUndefined();
		const doc = JSON.parse(readFileSync(fileURLToPath(new URL("../../../packs/src/feats/false-start.json", import.meta.url)), "utf8"));
		const options = doc.system.rules.filter((rule) => rule.key === "falseStart").map((rule) => rule.option);
		expect(options).toEqual(doc.system.rules.filter((rule) => rule.key === "take20Time").map((rule) => rule.option));
		expect(options).toHaveLength(15);
	});

	it("restarts as Table 3.1 says, only past 1 round and up to a year", () => {
		expect(FALSE_START_TIMING).toHaveLength(7);
		expect(falseStartPoint({ count: 1, unit: "full" }), "1 round").toBe(null);
		expect(falseStartPoint({ count: 2, unit: "full" })).toBe("round");
		expect(falseStartPoint({ count: 1, unit: "minute" })).toBe("round");
		expect(falseStartPoint({ count: 2, unit: "minute" })).toBe("minute");
		expect(falseStartPoint({ count: 10, unit: "minute" })).toBe("minute");
		expect(falseStartPoint({ count: 11, unit: "minute" })).toBe("tenMinutes");
		expect(falseStartPoint({ count: 1, unit: "hour" })).toBe("tenMinutes");
		expect(falseStartPoint({ count: 2, unit: "hour" })).toBe("hour");
		expect(falseStartPoint({ count: 1, unit: "day" })).toBe("hour");
		expect(falseStartPoint({ count: 2, unit: "day" })).toBe("day");
		expect(falseStartPoint({ count: 1, unit: "week" })).toBe("day");
		expect(falseStartPoint({ count: 2, unit: "week" })).toBe("week");
		expect(falseStartPoint({ count: 1, unit: "month" })).toBe("week");
		expect(falseStartPoint({ count: 2, unit: "month" })).toBe("month");
		expect(falseStartPoint({ count: 13, unit: "month" }), "over a year").toBe(null);
		expect(falseStartPoint({ count: null, unit: "hour" }), "a time that varies").toBe(null);
		expect(timeSeconds({ count: 3, unit: "minute" })).toBe(3 * TIME_UNITS.minute);
	});

	it("spends half the money, rounded down", () => {
		expect(falseStartCost(25)).toBe(12);
		expect(falseStartCost(0)).toBe(0);
	});

	it("is offered on a failed unopposed check only", () => {
		const failed = card(5, 2, 20, { falseStart: true, time: { count: 1, unit: "hour", multiplier: 1 } });
		expect(falseStartDue(failed, cardOutcome(failed))).toBe(true);
		const passed = card(18, 2, 20, { falseStart: true, time: { count: 1, unit: "hour", multiplier: 1 } });
		expect(falseStartDue(passed, cardOutcome(passed))).toBe(false);
		for (const more of [{ opposed: true }, { contest: { message: "x" } }, { conflict: { id: "x" } }, { complexTask: { kind: "challenge" } }, { falseStart: false }]) {
			const state = { ...failed, ...more };
			expect(falseStartDue(state, cardOutcome(state)), JSON.stringify(more)).toBe(false);
		}
		const quick = { ...failed, time: { count: 1, unit: "full", multiplier: 1 } };
		expect(falseStartDue(quick, cardOutcome(quick)), "1 round").toBe(false);
	});
});
