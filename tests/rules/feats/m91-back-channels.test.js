/**
 * M91: back channels. Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { abilitySource, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	SOURCES_CATEGORIES, SOURCES_HOURS, SOURCES_KINDS, TOTAL_CONTROL, afterDiscard, discardCount, sourcesBonus,
	sourcesKindOf, sourcesKinds, totalControlRefusal
} from "../../../module/rules/back-channels.js";
import { pickAllowedNow } from "../../../module/rules/resources.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const PACKS = new URL("../../../packs/src/", import.meta.url);

/** One class ability's rules, as an agent holding it at a stage would have them. */
function abilityRules(cls, name, { numeral = 1, classLevel = 5, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(new URL(`classes/${cls}.json`, PACKS), "utf8"));
	const crossClass = doc.system.abilities.flatMap((ability) => ability.crossClass ?? []);
	const definition = doc.system.abilities.find((ability) => ability.name === name) ?? crossClass.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options: [], numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [] }));

describe("M91 Sources: Request checks through informants (Sleuth, p47)", () => {
	it("is an action with no notes, whose stage and class level come from the ability", () => {
		const rules = abilityRules("sleuth", "Sources", { numeral: 2, classLevel: 11, context: { startingDice: 3 } });
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
		const action = rules.find((rule) => rule.kind === "action");
		expect(action).toMatchObject({ key: "sources", time: "free", sources: { stage: 2, level: 11 }, uses: { per: "session", max: 3 } });
	});

	it("is copied into the Pointman's and Schemer's cross-class abilities with no notes", () => {
		for (const cls of ["pointman", "schemer"]) {
			const rules = abilityRules(cls, "Sources", { numeral: 1, classLevel: 2 });
			expect(notes(rules), cls).toEqual([]);
			expect(rules.find((rule) => rule.kind === "action")?.sources, cls).toEqual({ stage: 1, level: 2 });
		}
	});

	it("asks for a dossier, then skill training, then legal immunity", () => {
		expect(sourcesKinds(1)).toEqual(["dossier"]);
		expect(sourcesKinds(2)).toEqual(["dossier", "skillTraining"]);
		expect(sourcesKinds(3)).toEqual(["dossier", "skillTraining", "immunity"]);
		expect(sourcesKinds(0), "at least Sources I").toEqual(["dossier"]);
		expect(sourcesKinds(7), "at most Sources III").toEqual(SOURCES_KINDS);
		expect(SOURCES_CATEGORIES).toEqual({ dossier: "T", skillTraining: "R", immunity: "T" });
		expect(SOURCES_HOURS).toBe(1);
	});

	it("tells the picks apart by kind or by name", () => {
		expect(sourcesKindOf({ name: "Dossier" })).toBe("dossier");
		expect(sourcesKindOf({ name: "Dossier (Reputation)" })).toBe("dossier");
		expect(sourcesKindOf({ name: "Skill training" })).toBe("skillTraining");
		expect(sourcesKindOf({ name: "Coaching", gearKind: "skillTraining" })).toBe("skillTraining");
		expect(sourcesKindOf({ name: "Legal help, immunity" })).toBe("immunity");
		expect(sourcesKindOf({ name: "Legal help, pardon" })).toBeNull();
		expect(sourcesKindOf({ name: "Dossier", gearKind: "none" })).toBeNull();
		expect(sourcesKindOf({ name: "Bag full of guns" })).toBeNull();
	});

	it("adds the class level in place of the career level", () => {
		expect(sourcesBonus({ request: 12, careerLevel: 10, classLevel: 4 })).toBe(6);
		expect(sourcesBonus({ request: 12, careerLevel: 10, classLevel: 10 })).toBe(12);
	});

	it("keeps skill training to the Intel Phase, except through Sources (p284)", () => {
		expect(pickAllowedNow("skillTraining", { intelPhase: true })).toBe(true);
		expect(pickAllowedNow("skillTraining", { intelPhase: false })).toBe(false);
		expect(pickAllowedNow("skillTraining", { intelPhase: false, anyTime: true })).toBe(true);
		// Feat Training too may only be gained during the Intel Phase (p283).
		expect(pickAllowedNow("featTraining", { intelPhase: true })).toBe(true);
		expect(pickAllowedNow("featTraining", { intelPhase: false })).toBe(false);
		expect(pickAllowedNow("dossier", { intelPhase: false })).toBe(true);
		expect(pickAllowedNow(null, { intelPhase: false })).toBe(true);
	});
});

describe("M91 Total Control: the team raises the Caliber (p211)", () => {
	const rules = rulesOf(["total-control"]);

	it("is an action with no note, and still opens Caliber V Requests", () => {
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
		expect(rules.find((rule) => rule.kind === "action")).toMatchObject({ key: "totalControl", caliberRise: true, time: "free" });
		expect(effectsOf(rules, "request", {}).caliberVRequests).toBe(true);
		expect(problems([{ kind: "action", text: "x", caliberRise: 1 }])).toContain("caliberRise is true or left out");
	});

	it("raises the Caliber by 1 for 2 dice a session", () => {
		expect(TOTAL_CONTROL).toEqual({ rise: 1, discard: 2 });
		expect(afterDiscard(5)).toBe(3);
		expect(afterDiscard(1)).toBe(0);
		// Past a d12 each die is 2 d6, so the 2 dice are 4 of them (p191).
		expect(discardCount(2)).toBe(4);
		expect(afterDiscard(10, 2)).toBe(6);
	});

	it("only in the Intel Phase, once a mission, below Caliber V", () => {
		const base = { intelPhase: true, taken: false, caliber: 2, maxCaliber: 5 };
		expect(totalControlRefusal(base)).toBeNull();
		expect(totalControlRefusal({ ...base, intelPhase: false })).toBe("intelOnly");
		expect(totalControlRefusal({ ...base, taken: true })).toBe("taken");
		expect(totalControlRefusal({ ...base, caliber: 5 })).toBe("maxCaliber");
		expect(totalControlRefusal({ ...base, caliber: 4 })).toBeNull();
	});

});

describe("M91 Sources' rule fields", () => {
	it("needs a stage and a level", () => {
		expect(problems([{ kind: "action", text: "x", sources: { stage: 1 } }])).toContain("sources needs a stage and a level");
	});
});
