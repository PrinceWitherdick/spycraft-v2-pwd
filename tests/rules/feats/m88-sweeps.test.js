/**
 * M88: one action against everyone around you. Quake Strike (Brawler, p68), Fan Service's sweep (p205), the Raptor's
 * cyclone attack (p80) and the Virtuoso's Bamboozle (p87), read from the packs and held to their pages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blastDamage, blastRings } from "../../../module/rules/areas.js";
import { abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	CYCLONE_BARRED, CYCLONE_KINDS, LECTURE_CONDITION, LECTURE_SAVE, SWEEP_TIME, cycloneAttack, cycloneSpares, lectureOf, sweepSizeModifier,
	sweepSprawls, sweepWorthAsking
} from "../../../module/rules/sweeps.js";
import { rulesOf } from "./feat-data.js";

const PACKS = new URL("../../../packs/src/", import.meta.url);
const { FRIENDLY, HOSTILE, NEUTRAL, SECRET } = { FRIENDLY: 1, HOSTILE: -1, NEUTRAL: 0, SECRET: -2 };

/** One class ability's rules, as an agent holding it at a stage would have them. */
function abilityRules(cls, name, { options = [], numeral = 1, classLevel = 5, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(new URL(`classes/${cls}.json`, PACKS), "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options, numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

/** A feat's document and rules. */
function featRules(file) {
	const doc = JSON.parse(readFileSync(new URL(`feats/${file}.json`, PACKS), "utf8"));
	return { doc, rules: rulesOf([file]) };
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [rule.option].filter(Boolean) }));
const action = (rules, key) => rules.find((rule) => rule.kind === "action" && rule.key === key);

describe("M88 Quake Strike (Brawler, p68)", () => {
	it("is a full-action sweep of Trips that sprawls on a critical, with no note left", () => {
		const rules = abilityRules("brawler", "Ploy", { options: ["quakeStrike"] });
		const quake = action(rules, "quakeStrike");
		expect(quake.time).toBe(SWEEP_TIME);
		expect(quake.sweep).toEqual({ maneuver: "trip", sprawlOnCrit: true });
		expect(quake.label).toBe("Quake Strike");
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
	});

	it("is the option's alone: a Brawler who chose another holds no sweep", () => {
		expect(action(abilityRules("brawler", "Ploy", { options: ["smackDown"] }), "quakeStrike")).toBeUndefined();
	});

	it("sprawls the Brawler on their critical failure or the opponent's critical success, and only then", () => {
		expect(sweepSprawls({ criticalFailure: true }, { critical: false })).toBe(true);
		expect(sweepSprawls({ criticalFailure: false }, { critical: true })).toBe(true);
		expect(sweepSprawls({ critical: true }, { criticalFailure: true }), "the Brawler's critical, the opponent's failure").toBe(false);
		expect(sweepSprawls({}, {})).toBe(false);
		expect(sweepSprawls(null, undefined)).toBe(false);
	});

	it("puts the Size difference on each opponent's side, since the Brawler rolls once (p363)", () => {
		expect(sweepSizeModifier("M", "M")).toBe(0);
		expect(sweepSizeModifier("L", "M"), "a bigger Brawler: the opponent's −4").toBe(-4);
		expect(sweepSizeModifier("M", "L"), "a bigger opponent's +4").toBe(4);
		expect(sweepSizeModifier("H", "M")).toBe(-8);
	});
});

describe("M88 Fan Service (p205)", () => {
	it("makes Diversions and Feints against all in range, beside its Impress swap, with no note left", () => {
		const { doc, rules } = featRules("fan-service");
		expect(doc.system.source).toBe("Spycraft 2.0 Rulebook p205");
		const effects = ruleEffects(rules, ["actor"], {}).effects;
		expect([...effects.sweepFor].sort()).toEqual(["diversion", "feint"]);
		expect([...effects.impressFor].sort()).toEqual(["diversion", "feint"]);
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
	});

	it("is asked only with more than one opponent: all of them or only 1", () => {
		expect(sweepWorthAsking(0)).toBe(false);
		expect(sweepWorthAsking(1)).toBe(false);
		expect(sweepWorthAsking(2)).toBe(true);
	});
});

describe("M88 Cyclone (Raptor, p80)", () => {
	it("is a full action whose stage is the ability's numeral, with no note left", () => {
		for (const numeral of [1, 2]) {
			const rules = abilityRules("raptor", "Cyclone", { numeral, classLevel: numeral === 1 ? 4 : 8 });
			const cyclone = action(rules, "cyclone");
			expect(cyclone.time).toBe(SWEEP_TIME);
			expect(cyclone.cyclone).toEqual({ stage: numeral });
			expect(notes(rules)).toEqual([]);
			expect(problems(rules)).toEqual([]);
		}
	});

	it("Cyclone I: the weapon's damage in a 1-square blast, full at Ground Zero only", () => {
		expect(cycloneAttack(1)).toEqual({ increment: 1, fullRings: 1, maximize: false, qualities: [] });
		expect(cycloneAttack(0)).toBeNull();
	});

	it("Cyclone II: takedown, and maximum damage in the first and second increments, dropping off past them", () => {
		const second = cycloneAttack(2);
		expect(second).toEqual({ increment: 1, fullRings: 2, maximize: true, qualities: ["TKD"] });
		// 16 damage: Ground Zero and the ring around it take it all, then halves.
		expect([0, 1, 2, 3].map((ring) => blastDamage(16, ring, second.fullRings))).toEqual([16, 16, 8, 4]);
		expect(blastRings(16, 2)).toBe(5);
		expect(cycloneAttack(3), "no third stage").toEqual(second);
	});

	it("leaves an ordinary blast's drop-off as it was (p345)", () => {
		expect([0, 1, 2, 3].map((ring) => blastDamage(16, ring))).toEqual([16, 8, 4, 2]);
		expect([0, 1, 2].map((ring) => blastDamage(16, ring, 1))).toEqual([16, 8, 4]);
		expect(blastRings(16)).toBe(4);
		expect(blastDamage(16, -1, 2)).toBe(0);
	});

	it("spares the Raptor's side, catching opponents and bystanders", () => {
		expect(cycloneSpares(FRIENDLY, FRIENDLY)).toBe(true);
		expect(cycloneSpares(HOSTILE, FRIENDLY)).toBe(false);
		expect(cycloneSpares(NEUTRAL, FRIENDLY), "a bystander").toBe(false);
		expect(cycloneSpares(SECRET, HOSTILE), "a hostile Raptor's secret ally").toBe(true);
		expect(cycloneSpares(NEUTRAL, NEUTRAL), "a neutral Raptor has no side").toBe(false);
	});

	it("is barred while bound or held, and made with a melee or hurled weapon", () => {
		expect(CYCLONE_BARRED).toEqual(["bound", "held"]);
		expect(CYCLONE_KINDS).toEqual(["melee", "hurled"]);
	});

	it("a rule's cyclone needs a stage, and every M88 action is a full action", () => {
		expect(ruleProblems({ id: "c", kind: "action", key: "c", text: "x", time: "full", cyclone: {} })).toContain("a cyclone needs a stage");
		expect(ruleProblems({ id: "c", kind: "action", key: "c", text: "x", time: "half", cyclone: { stage: 1 } }))
			.toContain("a sweep, a cyclone or a lecture is a full action");
		expect(ruleProblems({ id: "s", kind: "action", key: "s", text: "x", time: "full", sweep: { maneuver: "dance" } })).toContain("a sweep names its maneuver");
		expect(ruleProblems({ id: "l", kind: "action", key: "l", text: "x", time: "full", lecture: "yes" })).toContain("lecture is true or left out");
	});
});

describe("M88 Bamboozle (Virtuoso, p87)", () => {
	it("the lecture is a full action, with no note left", () => {
		const rules = abilityRules("virtuoso", "Bamboozle", { classLevel: 8 });
		const lecture = action(rules, "lecture");
		expect(lecture.time).toBe(SWEEP_TIME);
		expect(lecture.lecture).toBe(true);
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
	});

	it("fixates for the Int modifier's rounds on a failed Will save against the Profession bonus", () => {
		expect(LECTURE_SAVE).toBe("will");
		expect(LECTURE_CONDITION).toBe("fixated");
		expect(lectureOf({ professionBonus: 14, intMod: 3 })).toEqual({ dc: 14, rounds: 3 });
		expect(lectureOf({ professionBonus: -2, intMod: -1 }), "no Int bonus fixates no one").toEqual({ dc: 0, rounds: 0 });
	});

	it("talking about the field gives Bluff synergy of half the key skill's ranks, from Level 8, when the player says so", () => {
		const context = { ranks: { science: 13 } };
		const at = (classLevel) => abilityRules("virtuoso", "Field of Expertise", { options: ["science"], classLevel, context });
		const bamboozle = (rules) => rules.find((rule) => rule.id === "bamboozle");
		expect(bamboozle(at(7)), "not before Level 8").toBeUndefined();
		const rule = bamboozle(at(8));
		expect([rule.kind, rule.roll, rule.type, rule.value]).toEqual(["modifier", "skill", "synergy", 6]);
		expect(rule.when).toEqual({ skill: "bluff", ask: true });
		expect(problems(at(8)).filter((text) => /bamboozle/i.test(text))).toEqual([]);
	});
});
