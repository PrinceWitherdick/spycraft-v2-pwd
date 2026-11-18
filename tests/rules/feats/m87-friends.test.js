/**
 * M87: friends on call. Backup's friend (p37, p75), Old Debts (p36), Security Detail's new detail (p79) and the city's
 * helpers (p44, p48, p53), read from the packs and held to their pages.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	BACKUP, REPLACEMENT, arrivalTime, arrivals, backupFriend, replacementDc, summonedIn, withGearPick, withSkill
} from "../../../module/rules/friends.js";
import { TIME_UNITS } from "../../../module/rules/time.js";

const PACKS = new URL("../../../packs/src/", import.meta.url);

/** One class ability's rules, as an agent holding it at a stage would have them. */
function abilityRules(cls, name, { options = [], numeral = 1, classLevel = 5, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(new URL(`classes/${cls}.json`, PACKS), "utf8"));
	// A cross-class ability's copy sits in the Pointman's and Schemer's Cross-Class Ability (scripts/cross-class.js).
	const crossClass = doc.system.abilities.flatMap((ability) => ability.crossClass ?? []);
	const definition = doc.system.abilities.find((ability) => ability.name === name) ?? crossClass.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options, numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [rule.option].filter(Boolean) }));
const action = (rules, key) => rules.find((rule) => rule.kind === "action" && rule.key === key);

describe("M87 Backup (p37, p75)", () => {
	it("calls a friend of the stage's Tier and gear Caliber, Supportive, 1d6 hours away", () => {
		expect(backupFriend(1)).toEqual({ tier: 1, caliber: 1, hours: "1d6", disposition: "supportive" });
		expect(backupFriend(3)).toMatchObject({ tier: 3, caliber: 3 });
		expect(backupFriend(9), "Backup IV at most").toMatchObject({ tier: 4, caliber: 4 });
		expect(backupFriend(0), "at least Backup I").toMatchObject({ tier: 1 });
		expect(BACKUP.grade).toBe(8);
	});

	it("Old Debts brings them in 1d4 hours, Helpful (p36)", () => {
		expect(backupFriend(2, { oldDebts: true })).toEqual({ tier: 2, caliber: 2, hours: "1d4", disposition: "helpful" });
	});

	it("gives the friend a Grade VIII skill, raising one they have", () => {
		expect(withSkill([{ skill: "notice", grade: 8 }, { skill: "search", grade: 7 }], "science")).toEqual([
			{ skill: "notice", grade: 8, focus: "" }, { skill: "search", grade: 7, focus: "" }, { skill: "science", grade: 8, focus: "" }
		]);
		expect(withSkill([{ skill: "search", grade: 7, focus: "" }], "search")).toEqual([{ skill: "search", grade: 8, focus: "" }]);
		expect(withSkill([{ skill: "science", grade: 10, focus: "" }], "science"), "never lowers one").toEqual([{ skill: "science", grade: 10, focus: "" }]);
		expect(withSkill([{ skill: "science", grade: 4, focus: "Chemistry" }], "science"), "a focus's entry stays").toHaveLength(2);
		expect(withSkill(undefined, "notice")).toEqual([{ skill: "notice", grade: 8, focus: "" }]);
	});

	it("adds 1 gear pick of the Caliber to what the sample carries", () => {
		const equipment = { weapon: { c1: 1 }, gear: { c1: 0, c2: 3 }, vehicle: {}, ammo: 0 };
		expect(withGearPick(equipment, 2)).toEqual({ ...equipment, gear: { c1: 0, c2: 4 } });
		expect(withGearPick({}, 1).gear).toEqual({ c1: 1 });
		expect(equipment.gear.c2, "the sample's own is left alone").toBe(3);
	});

	it("the Faceman's and the Guide's actions carry the stage, once a session per stage, with no note left", () => {
		for (const cls of ["faceman", "guide"]) {
			const rules = abilityRules(cls, "Backup", { numeral: 2 });
			const call = action(rules, "backup");
			expect(call.backup, cls).toEqual({ stage: 2 });
			expect(call.uses).toEqual({ per: "session", max: 2 });
			expect(notes(rules), cls).toEqual([]);
			expect(problems(rules), cls).toEqual([]);
		}
	});

	it("Old Debts is an effect on the Faceman's, Pointman's and Schemer's Masks", () => {
		for (const cls of ["faceman", "pointman", "schemer"]) {
			const rules = abilityRules(cls, "Masks", { options: ["oldDebts"] });
			expect(ruleEffects(rules, ["actor"], {}).effects.oldDebts, cls).toBe(true);
			expect(notes(rules).some((text) => /Old Debts/.test(text)), cls).toBe(false);
		}
	});

	it("a rule's backup needs a stage", () => {
		expect(ruleProblems({ id: "b", kind: "action", key: "b", text: "x", backup: {} })).toContain("backup needs a stage");
	});
});

describe("M87 Security Detail's new detail (p79)", () => {
	it("asks for a Request check against DC 15, +10 for each new detail this mission", () => {
		expect(replacementDc(0)).toBe(15);
		expect(replacementDc(1)).toBe(25);
		expect(replacementDc(3)).toBe(45);
		expect(replacementDc(-2)).toBe(15);
		expect(REPLACEMENT.hours).toBe("2d6");
	});

	it("counts the new details summoned in this mission only", () => {
		expect(summonedIn({ mission: "3", count: 2 }, "3")).toBe(2);
		expect(summonedIn({ mission: "2", count: 2 }, "3")).toBe(0);
		expect(summonedIn(null, "3")).toBe(0);
	});

	it("the Politico's ability has the new detail's action, naming the first's, and only the 30 ft. left as a note", () => {
		const rules = abilityRules("politico", "Security Detail", { classLevel: 6, context: { mod: { cha: 2 } } });
		const first = action(rules, "securityDetail");
		const replace = action(rules, "replaceDetail");
		expect(replace.replaceDetail).toEqual({ of: first.key, hours: "2d6" });
		expect(replace.uses, "no uses of its own").toBeUndefined();
		expect(notes(rules)).toEqual(["The bodyguards keep within 30 ft."]);
		expect(problems(rules)).toEqual([]);
		expect(ruleProblems({ id: "r", kind: "action", key: "r", text: "x", replaceDetail: {} })).toContain("a new detail names the action that brought the first");
	});
});

describe("M87 a city's helpers (p44, p48, p53)", () => {
	it("Faculty, Pit Crew and Friends on the Force work only in urban terrain, and their kits need no note", () => {
		const cases = [["scientist", "Research Project", "faculty"], ["wheelman", "Drivers Only", "pitCrew"], ["sleuth", "It's Elementary", "friendsOnTheForce"]];
		for (const [cls, name, option] of cases) {
			const rules = abilityRules(cls, name, { options: [option] });
			const call = rules.find((rule) => rule.kind === "action" && rule.callIn);
			expect(call.when, option).toEqual({ terrain: "urban" });
			expect(call.callIn.city, option).toBeUndefined();
			expect(matchWhen(call.when, { terrain: "urban" }), `${option} in a city`).toBe(true);
			expect(matchWhen(call.when, { terrain: "forest" }), `${option} in a forest`).toBe(false);
			// No terrain known (none set, no token, or the GC's map reading off): not refused.
			expect(matchWhen(call.when, {}), `${option} with no terrain`).toBeUndefined();
			expect(notes(rules).some((text) => /city|kit/.test(text)), option).toBe(false);
			expect(problems(rules), option).toEqual([]);
		}
		// Their leaving when wounded is the call-in's leavesWounded since M104.
		expect(notes(abilityRules("sleuth", "It's Elementary", { options: ["friendsOnTheForce"] }))).toEqual([]);
	});
});

describe("M87 people on their way", () => {
	it("arrive the hours after the call", () => {
		expect(arrivalTime(1000, 3)).toBe(1000 + 3 * TIME_UNITS.hour);
		expect(arrivalTime(1000, -1)).toBe(1000);
	});

	it("split into those due and those still coming", () => {
		const entries = [{ id: "a", at: 100 }, { id: "b", at: 200 }, { id: "c", at: 150 }];
		expect(arrivals(entries, 150)).toEqual({ due: [entries[0], entries[2]], coming: [entries[1]] });
		expect(arrivals(undefined, 0)).toEqual({ due: [], coming: [] });
	});
});
