import { describe, expect, it } from "vitest";
import { resolveCheck } from "../../../module/rules/checks.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { derivedModifiers, effectsOf, grantsOf, rulesOf, total } from "./feat-data.js";

describe("Advanced Skill feats (p201–203)", () => {
	it("Advanced Skill Mastery's option covers its Basic Skill feat's 2 skills, Knowledge included (p201)", () => {
		const rules = rulesOf(["advanced-skill-mastery"], { choices: { "advanced-skill-mastery": "actor" } });
		expect(total(rules, "knowledge", { topic: ["bluff"], synergy: "bluff" })).toBe(3);
		// Once a session, a failed check with those skills, not an error (M106).
		const reroll = rules.filter((rule) => rule.key === "reroll");
		expect(reroll).toHaveLength(1);
		expect(reroll[0].uses).toEqual({ per: "session", max: 1 });
		expect(reroll[0].value).toEqual({ dice: 0, failedOnly: true });
		expect(matchWhen(reroll[0].when, { skill: "impress" })).toBe(true);
		expect(matchWhen(reroll[0].when, { skill: "notice" })).toBe(false);
		const grants = grantsOf(["advanced-skill-mastery"], { choices: { "advanced-skill-mastery": "actor" } });
		expect(grants.map(({ type, key, value }) => `${type}:${key}:${value}`).sort())
			.toEqual(["insight:bluff:3", "insight:impress:3", "threat:bluff:1", "threat:impress:1"]);
	});

	it("Photographic Memory: +2 insight and 19–20 on Knowledge checks (p202)", () => {
		const rules = rulesOf(["photographic-memory"]);
		expect(total(rules, "knowledge", {})).toBe(2);
		expect(total(rules, "knowledge", {}, "threat")).toBe(1);
	});

	it("Well-Rounded raises the cap only with a skill of 0 ranks (p203)", () => {
		const rules = rulesOf(["well-rounded"]);
		expect(total(rules, "skill", { ranks: 0 }, "cap")).toBe(5);
		expect(total(rules, "skill", { ranks: 4 }, "cap")).toBe(0);
	});

	it("Practice Makes Perfect counts a low roll as 10, but never an error, and never makes a threat (p202)", () => {
		const check = { bonus: 5, cap: null, threat: 20, error: 1, naturalFloor: 10 };
		expect(resolveCheck({ ...check, natural: 4 }).result).toBe(15);
		expect(resolveCheck({ ...check, natural: 1 }).error).toBe(true);
		expect(resolveCheck({ ...check, natural: 1 }).result).toBe(6);
		const rules = rulesOf(["practice-makes-perfect"], { choices: { "practice-makes-perfect": "observer" } });
		expect(effectsOf(rules, "check", { skill: "notice" }).naturalFloor).toBe(10);
		expect(effectsOf(rules, "check", { skill: "bluff" }).naturalFloor).toBeUndefined();
	});

	it("Unlocked Potential makes the picked skill a class skill, 3 ranks higher (p203)", () => {
		const grants = grantsOf(["unlocked-potential"]);
		expect(grants.map(({ type, value }) => [type, value])).toEqual([["classSkill", 0], ["maxRank", 3]]);
	});
});

describe("Tradecraft feats (p210–211)", () => {
	it("Breaking Points opens every Predator Strategy and moves the Lead 1 lower (p210)", () => {
		const rules = rulesOf(["breaking-points"]);
		expect(effectsOf(rules, "actor", { conflict: { type: "interrogation", role: "predator" } })).toMatchObject({ leadShift: -1, anyStrategy: true });
		expect(effectsOf(rules, "actor", { conflict: { type: "interrogation", role: "prey" } })).toEqual({});
		expect(effectsOf(rules, "actor", { conflict: { type: "chase", role: "predator" } })).toEqual({});
	});

	it("Career Agent's +1 insight to every save (p210)", () => {
		expect(grantsOf(["career-agent"]).map(({ key, value }) => [key, value])).toEqual([["fortitude", 1], ["reflex", 1], ["will", 1]]);
	});
});

describe("Chase feats (p193–195)", () => {
	it("Daredevil counts chase ratings 2 higher, only in a chase (p194)", () => {
		const rule = rulesOf(["daredevil"]).find((entry) => entry.key === "strategyRatings");
		expect(matchWhen(rule.when, { conflict: { type: "chase", role: "prey" } })).toBe(true);
		expect(matchWhen(rule.when, { conflict: { type: "seduction", role: "prey" } })).toBe(false);
	});

	it("Jackrabbit Start and Relentless Pursuit move a chase or manhunt's Lead by 2 (p194–195)", () => {
		expect(effectsOf(rulesOf(["jackrabbit-start"]), "actor", { conflict: { type: "manhunt", role: "prey" } }).leadShift).toBe(2);
		expect(effectsOf(rulesOf(["relentless-pursuit"]), "actor", { conflict: { type: "chase", role: "predator" } }).leadShift).toBe(-2);
		expect(effectsOf(rulesOf(["relentless-pursuit"]), "actor", { conflict: { type: "chase", role: "prey" } }).leadShift).toBeUndefined();
	});

	it("Sprint adds 10 ft. of Speed and Dash a longer Run (p194–195)", () => {
		expect(derivedModifiers(rulesOf(["sprint"]), {}).speed).toBe(10);
		expect(effectsOf(rulesOf(["dash"]), "actor", {}).runScale).toBe(1.25);
	});
});

describe("Terrain feats (p208–209)", () => {
	it("a terrain training asks about the terrain until the map can tell (p208)", () => {
		const rules = rulesOf(["arctic-training"]);
		expect(total(rules, "skill", { skill: "survival", terrain: "arctic" })).toBe(2);
		expect(total(rules, "skill", { skill: "survival", terrain: "desert" })).toBe(0);
		expect(derivedModifiers(rules, {}).coldResistance).toBe(5);
	});
});
