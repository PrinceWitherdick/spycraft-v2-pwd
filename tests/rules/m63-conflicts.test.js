import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assembleCheck, cooperativeBonus } from "../../module/rules/checks.js";
import { cardModifiers } from "../../module/rules/check-card.js";
import { sideHelp } from "../../module/rules/conflict-play.js";
import { findStrategy } from "../../module/rules/conflict-strategies.js";
import {
	PACE_ERROR,
	iceManRating,
	offeredAdvantages,
	pacedLength,
	pacedThisRound,
	roundLength,
	strategyModifier
} from "../../module/rules/conflicts.js";
import { abilitySource, rollModifiers, ruleEffects, ruleNotes, sourceRules } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { stackModifiers, synergyRanges } from "../../module/rules/modifiers.js";

/**
 * M63: ambushes, manhunts and quicker checks; the conflict feats. Page numbers are PDF pages.
 */

const PACKS = new URL("../../packs/src/", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, PACKS), "utf8"));

/**
 * A pack feat's rules as sourceRules works them out, with the other feats held named.
 * @param {string} file
 * @param {object} [context] The formula context (featCount…).
 * @param {string[]} [others] Other feats held, for `withoutFeat`.
 * @returns {object[]}
 */
function featRules(file, context = {}, others = []) {
	const doc = read(`feats/${file}.json`);
	const sources = [doc, ...others.map((name) => ({ name, system: { rules: [] } }))]
		.map((entry, index) => ({ ref: `feat:${index}`, name: entry.name, source: "feat", grants: [], rules: entry.system.rules, options: [], context: {} }));
	return sourceRules(sources, context);
}

const manhunt = (role) => ({ conflict: { type: "manhunt", role } });

describe("Defensive and Offensive Driving (p194)", () => {
	const detour = findStrategy("chase", "detour");
	const shortcut = findStrategy("chase", "shortcut");
	const longGone = findStrategy("chase", "longGone");

	it("halves the penalties of the named side's chase Strategies, rounded down", () => {
		expect(strategyModifier(detour, ["prey"])).toBe(-2);
		expect(strategyModifier(longGone, ["prey"])).toBe(-6);
		expect(strategyModifier(shortcut, ["prey"])).toBe(-4);
		expect(strategyModifier(shortcut, ["predator"])).toBe(-2);
		expect(strategyModifier({ conflict: "chase", side: "prey", modifier: -3 }, ["prey"])).toBe(-1);
	});

	it("leaves general Strategies, bonuses and other conflicts alone", () => {
		expect(strategyModifier(findStrategy("chase", "stunt"), ["prey", "predator"])).toBe(-8);
		expect(strategyModifier(findStrategy("chase", "outfox"), ["prey"])).toBe(2);
		expect(strategyModifier(findStrategy("manhunt", "disgrace"), ["prey"])).toBe(-8);
		expect(strategyModifier(null, ["prey"])).toBe(0);
	});

	it("are effects in a chase", () => {
		const effects = (file, type) => ruleEffects(featRules(file), "actor", { conflict: { type, role: "prey" } }).effects;
		expect(effects("defensive-driving", "chase").halveStrategyPenalty).toEqual(["prey"]);
		expect(effects("offensive-driving", "chase").halveStrategyPenalty).toEqual(["predator"]);
		expect(effects("defensive-driving", "manhunt").halveStrategyPenalty).toBeUndefined();
	});
});

describe("Jackrabbit Start and Relentless Pursuit (p194–195)", () => {
	const twist = { advantages: ["stress", "twist"], conflict: "chase", side: "general" };

	it("add the Lead Advantage to every Strategy", () => {
		expect(offeredAdvantages("chase", twist, "prey")).toEqual(["stress", "twist"]);
		expect(offeredAdvantages("chase", twist, "prey", { offersLead: true })).toEqual(["stress", "twist", "lead"]);
		expect(offeredAdvantages("chase", { advantages: ["lead", "pause"] }, "prey", { offersLead: true })).toEqual(["lead", "pause"]);
		expect(offeredAdvantages("chase", null, "prey", { offersLead: true })).toEqual([]);
	});

	it("are effects in chases and manhunts only", () => {
		for (const file of ["jackrabbit-start", "relentless-pursuit"]) {
			expect(ruleEffects(featRules(file), "actor", manhunt("prey")).effects.offersLead).toBe(true);
			expect(ruleEffects(featRules(file), "actor", { conflict: { type: "chase", role: "predator" } }).effects.offersLead).toBe(true);
			expect(ruleEffects(featRules(file), "actor", { conflict: { type: "seduction", role: "prey" } }).effects.offersLead).toBeUndefined();
			expect(ruleNotes(featRules(file), "actor")).toEqual([]);
		}
	});
});

describe("a raised synergy maximum (Always Get Your Man, Escape and Evasion Training, p208)", () => {
	it("keeps synergy within ±5 unless raised", () => {
		expect(stackModifiers([{ type: "synergy", value: 7 }]).total).toBe(5);
		expect(stackModifiers([{ type: "synergy", value: 7 }], synergyRanges(8)).total).toBe(7);
		expect(stackModifiers([{ type: "synergy", value: 9 }], synergyRanges(8)).total).toBe(8);
		expect(synergyRanges(5)).toEqual({});
		expect(synergyRanges(undefined)).toEqual({});
	});

	it("lets helpers' synergy reach it", () => {
		const helpers = Array.from({ length: 7 }, () => ({ success: true }));
		expect(cooperativeBonus(helpers).synergy).toBe(5);
		expect(cooperativeBonus(helpers, 7).synergy).toBe(7);
		expect(sideHelp({ leaderResult: 30, helpers, max: 6 }).synergy).toBe(6);
		const state = { bonus: 10, modifiers: [{ label: "ranks", value: 10, applied: true }], cooperative: { synergy: 7, unnamed: 0 }, synergyMax: 7 };
		expect(cardModifiers(state).bonus).toBe(17);
		expect(cardModifiers({ ...state, synergyMax: undefined }).bonus).toBe(15);
	});

	it("raises it in assembleCheck", () => {
		const check = (synergyMax) => assembleCheck({
			skill: { ranks: 4, resultCap: 30 }, attributeMod: 0, choices: { extraSynergy: 7, synergyMax }
		}).bonus;
		expect(check(undefined)).toBe(9);
		expect(check(7)).toBe(11);
	});

	it("is 5 + the Terrain feats held, for the feat's role in a manhunt", () => {
		const rules = featRules("always-get-your-man", { featCount: { terrain: 3 } });
		expect(ruleEffects(rules, "check", manhunt("predator")).effects.synergyMax).toBe(8);
		expect(ruleEffects(rules, "check", manhunt("prey")).effects.synergyMax).toBeUndefined();
		expect(ruleEffects(featRules("always-get-your-man"), "check", manhunt("predator")).effects.synergyMax).toBe(5);
		const evasion = featRules("escape-and-evasion-training", { featCount: { terrain: 2 } });
		expect(ruleEffects(evasion, "check", manhunt("prey")).effects.synergyMax).toBe(7);
		expect(ruleNotes(evasion, "actor")).toEqual([]);
	});
});

describe("Gorgeous, The Look and Simply Irresistible as a manhunt's Prey (p205, p207)", () => {
	const blend = { skill: "blend", check: null, ...manhunt("prey") };
	const sum = (rules, field, context = blend) => rollModifiers(rules, "skill", context, { field }).modifiers.reduce((total, m) => total + m.value, 0);

	it("penalize Blend checks as the Prey", () => {
		expect(sum(featRules("gorgeous"), "bonus")).toBe(-1);
		expect(sum(featRules("the-look"), "bonus")).toBe(-2);
		expect(sum(featRules("the-look"), "error")).toBe(1);
		expect(sum(featRules("simply-irresistible"), "bonus")).toBe(-4);
		expect(sum(featRules("simply-irresistible"), "error")).toBe(1);
	});

	it("only as the Prey", () => {
		expect(sum(featRules("simply-irresistible"), "bonus", { ...blend, conflict: { type: "manhunt", role: "predator" } })).toBe(0);
		expect(sum(featRules("simply-irresistible"), "bonus", { ...blend, conflict: null })).toBe(0);
	});

	it("each replaces the one before it", () => {
		expect(sum(featRules("gorgeous", {}, ["The Look"]), "bonus")).toBe(0);
		expect(sum(featRules("the-look", {}, ["Simply Irresistible"]), "error")).toBe(0);
	});

	it("leave only Simply Irresistible's half time as a note", () => {
		expect(ruleNotes(featRules("gorgeous"), "actor")).toEqual([]);
		expect(ruleNotes(featRules("the-look"), "actor")).toEqual([]);
		expect(ruleNotes(featRules("simply-irresistible"), "actor").map((rule) => rule.text).join(" ")).not.toMatch(/Prey|die less/);
	});
});

describe("Breaking Points and Hold Out pace a round (p210–211)", () => {
	const interrogation = (paced, round = 2) => ({
		type: "interrogation", round, setup: { situation: "imprisoned" }, sides: {}, paced
	});

	it("halve or double the round's length, this round only", () => {
		expect(pacedLength(600, interrogation({ a: { round: 2, pace: "halve" } }))).toBe(300);
		expect(pacedLength(600, interrogation({ b: { round: 2, pace: "double" } }))).toBe(1200);
		expect(pacedLength(600, interrogation({ a: { round: 2, pace: "halve" }, b: { round: 2, pace: "double" } }))).toBe(600);
		expect(pacedLength(600, interrogation({ a: { round: 1, pace: "halve" } }))).toBe(600);
		expect(pacedLength(1, interrogation({ a: { round: 2, pace: "halve" } }))).toBe(1);
	});

	it("reach the round's length", () => {
		const conflict = { ...interrogation({ a: { round: 2, pace: "halve" } }), haste: 0 };
		const plain = roundLength({ ...conflict, paced: {} }, { predatorStrategy: "goodCop" });
		expect(plain).toBeGreaterThan(0);
		expect(roundLength(conflict, { predatorStrategy: "goodCop" })).toBe(Math.floor(plain / 2));
	});

	it("add 1 error range to the pacing side's check", () => {
		expect(PACE_ERROR).toBe(1);
		const conflict = interrogation({ a: { round: 2, pace: "halve" } });
		expect(pacedThisRound(conflict, "a")).toBe(true);
		expect(pacedThisRound(conflict, "b")).toBe(false);
		expect(pacedThisRound({ ...conflict, round: 3 }, "a")).toBe(false);
	});

	it("are moves from the sheet", () => {
		// Each in its feat's role alone (p210–211).
		for (const [file, pace, role] of [["breaking-points", "halve", "predator"], ["hold-out", "double", "prey"]]) {
			const action = read(`feats/${file}.json`).system.rules.find((rule) => rule.conflictMove === "pace");
			expect(action).toMatchObject({ kind: "action", pace, conflictRole: role });
			expect(ruleProblems(action)).toEqual([]);
			expect(ruleNotes(featRules(file), "actor")).toEqual([]);
		}
	});
});

describe("Ice Man (p39)", () => {
	it("raises the chosen rating by 2, to at most 10", () => {
		expect(iceManRating(5, "computer", "computer")).toBe(7);
		expect(iceManRating(9, "security", "security")).toBe(10);
		expect(iceManRating(10, "security", "security")).toBe(10);
		expect(iceManRating(12, "security", "security")).toBe(12);
		expect(iceManRating(5, "computer", "security")).toBe(5);
		expect(iceManRating(null, "computer", "computer")).toBeNull();
	});

	it("counts in a hacking round's length", () => {
		const conflict = (iceMan) => ({
			type: "hacking", lead: 5, round: 1, predator: "a",
			setup: { access: "external", iceMan }, sides: { a: { stats: { computer: 6 } }, b: { stats: { computer: 4 } } }
		});
		expect(roundLength(conflict("computer"), { iceMan: "computer" })).toBe(roundLength({ ...conflict(null), sides: { a: { stats: { computer: 6 } }, b: { stats: { computer: 6 } } } }));
	});

	it("is the Hacker's Mad Skillz option, as a hacking Prey", () => {
		const doc = read("classes/hacker.json");
		const definition = doc.system.abilities.find((ability) => ability.name === "Mad Skillz");
		const rules = sourceRules([abilitySource("ability:hacker:madSkillz", definition, { options: ["iceMan"], numeral: 1, classLevel: 6 })]);
		expect(ruleEffects(rules, "actor", { conflict: { type: "hacking", role: "prey" } }).effects.iceMan).toBe(true);
		expect(ruleEffects(rules, "actor", { conflict: { type: "hacking", role: "predator" } }).effects.iceMan).toBeUndefined();
		expect(ruleNotes(rules, "actor").some((rule) => /Ice Man/.test(rule.text))).toBe(false);
	});
});

describe("Daredevil (p194)", () => {
	it("leaves the Stunt Strategy to its requirement", () => {
		expect(findStrategy("chase", "stunt").requires).toContainEqual({ feat: "Daredevil" });
		expect(ruleNotes(featRules("daredevil"), "actor")).toEqual([]);
	});
});
