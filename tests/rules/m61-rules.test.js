import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contactsOwed } from "../../module/rules/contacts.js";
import { friendlyStartSteps, startingDisposition } from "../../module/rules/disposition.js";
import { abilitySource, ruleEffects, sourceRules } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { lentInForce, temporaryFeatChoices } from "../../module/rules/lent-feats.js";
import { parsePrerequisites } from "../../module/rules/prerequisites.js";

/**
 * M61: the Intel Phase and the people you know. Page numbers are PDF pages.
 */

const PACKS = new URL("../../packs/src/", import.meta.url);

/**
 * A class ability's rules as sourceRules works them out.
 * @param {string} cls The class's file name.
 * @param {string} name
 * @param {object} [held]
 * @returns {object[]}
 */
function abilityRules(cls, name, { options = [], numeral = 1, classLevel = 4, gained = 1, cell = {}, optionCount = {}, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(new URL(`classes/${cls}.json`, PACKS), "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options, numeral, classLevel, gained, cell, optionCount })], context);
}

describe("friendlyStartSteps (p33, p39, p44, p87)", () => {
	const npc = (skills) => ({ npcSkills: skills });
	it("counts an NPC with enough ranks in the skill", () => {
		const entries = [{ skill: "tactics", ranks: 8 }];
		expect(friendlyStartSteps(entries, npc({ tactics: { ranks: 8 } }))).toBe(1);
		expect(friendlyStartSteps(entries, npc({ tactics: { ranks: 7 } }))).toBe(0);
		expect(friendlyStartSteps(entries, npc({}))).toBe(0);
	});

	it("adds up Professional Courtesy's two stages (p87)", () => {
		const entries = [{ skill: "tactics", ranks: 8 }, { skill: "tactics", ranks: 10 }];
		expect(friendlyStartSteps(entries, npc({ tactics: { ranks: 9 } }))).toBe(1);
		expect(friendlyStartSteps(entries, npc({ tactics: { ranks: 10 } }))).toBe(2);
	});

	it("needs a focus the holder shares for Professional Recognition (p33, p44)", () => {
		const entries = [{ skill: "profession", ranks: 8, matchFocus: true }];
		const holderSkills = { profession: { focuses: ["Law"] } };
		expect(friendlyStartSteps(entries, { npcSkills: { profession: { ranks: 9, focuses: new Set([" law "]) } }, holderSkills })).toBe(1);
		expect(friendlyStartSteps(entries, { npcSkills: { profession: { ranks: 9, focuses: new Set(["Medicine"]) } }, holderSkills })).toBe(0);
		expect(friendlyStartSteps(entries, { npcSkills: { profession: { ranks: 9, focuses: new Set(["Law"]) } } })).toBe(0);
	});

	it("needs Science (Mathematics) as well for Hacker Culture (p39)", () => {
		const entries = [{ skill: "computers", ranks: 8, focus: { skill: "science", focus: "Mathematics" } }];
		expect(friendlyStartSteps(entries, npc({ computers: { ranks: 8 }, science: { ranks: 2, focuses: ["mathematics"] } }))).toBe(1);
		expect(friendlyStartSteps(entries, npc({ computers: { ranks: 8 }, science: { ranks: 2, focuses: ["Chemistry"] } }))).toBe(0);
	});

	it("starts that many grades better than Neutral (p459)", () => {
		expect(startingDisposition(0)).toBe("neutral");
		expect(startingDisposition(1)).toBe("intrigued");
		expect(startingDisposition(2)).toBe("friendly");
		expect(startingDisposition(20)).toBe("helpful");
		expect(startingDisposition(-3)).toBe("neutral");
	});
});

describe("temporary feats for the mission (p31, p173)", () => {
	const facts = { attributes: { dex: 14 }, feats: [{ name: "Shadow Basics", tree: "covert", held: "permanent" }], skills: {}, careerLevel: 5, bab: 3 };
	const entry = (name, tree, prerequisites = "") => ({ uuid: `u.${name}`, name, system: { tree }, requirements: parsePrerequisites(prerequisites) });
	const catalog = [
		entry("Shadow Mastery", "covert", "Shadow Basics"),
		entry("Shadow Basics", "covert"),
		entry("Elusive", "covert", "Dex 20+"),
		entry("Quick Draw", "basicCombat"),
		entry("Advanced Skill Mastery", "covert", "Field of Expertise ability")
	];

	it("offers the tree's feats the agent meets the prerequisites for and doesn't hold", () => {
		const choices = temporaryFeatChoices({ catalog, tree: "covert", facts, held: ["Shadow Basics"] });
		expect(choices.map((choice) => choice.name)).not.toContain("Shadow Basics");
		expect(choices.map((choice) => choice.name)).not.toContain("Quick Draw");
		expect(choices.find((choice) => choice.name === "Shadow Mastery")).toMatchObject({ uuid: "u.Shadow Mastery", unknown: false });
	});

	it("leaves out a feat whose prerequisites fail, and marks one it can't check", () => {
		const names = temporaryFeatChoices({ catalog, tree: "covert", facts, held: [] }).map((choice) => choice.name);
		expect(names).not.toContain("Elusive");
		const unknown = temporaryFeatChoices({ catalog, tree: "covert", facts, held: [] }).filter((choice) => choice.unknown);
		expect(unknown.every((choice) => choice.name !== "Shadow Mastery")).toBe(true);
	});

	it("lasts the mission it was taken in", () => {
		const stamp = { per: "mission", until: "3", from: "Agent", source: "SWAT" };
		expect(lentInForce(stamp, { session: "9", mission: "3" })).toBe(true);
		expect(lentInForce(stamp, { session: "9", mission: "4" })).toBe(false);
	});

	it("gives each of the 7 abilities a button for its tree, with its uses a mission", () => {
		const cases = [
			["counter-terrorist", "SWAT", "covert"], ["faceman", "Smooth Operator", "style"], ["guide", "Any Time, Any Place", "terrain"],
			["raptor", "Outrider", "chase"], ["snoop", "Black Hat", "tradecraft"], ["tactician", "Art of War", "basicCombat"]
		];
		for (const [cls, name, tree] of cases) {
			const action = abilityRules(cls, name, { gained: 2 }).find((rule) => rule.temporaryFeat);
			expect(action, name).toMatchObject({ kind: "action", temporaryFeat: { tree }, uses: { per: "mission", max: 2 } });
		}
		// Renaissance Man counts its table cell's uses (p81).
		const renaissance = abilityRules("schemer", "Renaissance Man", { cell: { uses: 2 } }).find((rule) => rule.temporaryFeat);
		expect(renaissance).toMatchObject({ temporaryFeat: { tree: "basicSkill" }, uses: { per: "mission", max: 2 } });
	});
});

describe("Armor Use's free armor (p51, p71)", () => {
	it("picks armor up to the stage's Caliber, once a mission", () => {
		for (const cls of ["counter-terrorist", "soldier"]) {
			const action = abilityRules(cls, "Armor Use", { numeral: 2 }).find((rule) => rule.freePick);
			expect(action).toMatchObject({ uses: { per: "mission", max: 1 }, freePick: { pack: "armor", kind: "armor", maxCaliber: 2 } });
		}
	});
});

describe("helpers called in (p44, p48, p53, p79)", () => {
	it("brings as many as the starting action dice, until the next scene ends", () => {
		const cases = [["scientist", "Research Project", "faculty", "Academic"], ["sleuth", "It's Elementary", "friendsOnTheForce", "Police Officer"],
			["wheelman", "Drivers Only", "pitCrew", "Tool-Pusher"]];
		for (const [cls, name, option, npc] of cases) {
			const action = abilityRules(cls, name, { options: [option], context: { startingDice: 4 } }).find((rule) => rule.callIn);
			expect(action, name).toMatchObject({ max: 4, uses: { per: "mission", max: 1 }, callIn: { npc, tier: 2, lasts: "nextScene", leavesHurt: true } });
		}
	});

	it("gives Security Detail's bodyguards for the mission: Charisma modifier + 2 (p79)", () => {
		const action = abilityRules("politico", "Security Detail", { context: { mod: { cha: 3 } } }).find((rule) => rule.callIn);
		expect(action).toMatchObject({ max: 5, callIn: { npc: "Bodyguard", tier: 2, lasts: "mission" } });
	});

	it("checks what a call-in needs", () => {
		const action = (callIn) => ({ id: "a", kind: "action", key: "a", text: "Call", callIn });
		expect(ruleProblems(action({ npc: "Academic", lasts: "nextScene" }))).toEqual([]);
		expect(ruleProblems(action({ npc: "", lasts: "nextScene" }))).toContain("helpers called in need an NPC and how long they stay");
		expect(ruleProblems(action({ npc: "Academic", lasts: "day" }))).toContain("helpers called in need an NPC and how long they stay");
	});
});

describe("NPCs who start friendlier, as data (p33, p39, p44, p87)", () => {
	const friendly = (rules) => ruleEffects(rules, "actor", {}).effects.friendlyStart ?? [];
	it("reads Professional Recognition and Hacker Culture", () => {
		expect(friendly(abilityRules("advocate", "Small Steps", { options: ["professionalRecognition"] })))
			.toEqual([{ skill: "profession", ranks: 8, matchFocus: true }]);
		expect(friendly(abilityRules("scientist", "Research Project", { options: ["professionalRecognition"] })))
			.toEqual([{ skill: "science", ranks: 8, matchFocus: true }]);
		expect(friendly(abilityRules("hacker", "Mad Skillz", { options: ["hackerCulture"] })))
			.toEqual([{ skill: "computers", ranks: 8, focus: { skill: "science", focus: "Mathematics" } }]);
	});

	it("reads Professional Courtesy by the Field of Expertise key skill, from Level 4 and again from Level 8 (M98)", () => {
		expect(friendly(abilityRules("virtuoso", "Professional Courtesy", { classLevel: 3 }))).toEqual([]);
		expect(friendly(abilityRules("virtuoso", "Professional Courtesy", { classLevel: 4 }))).toEqual([{ keySkill: true, ranks: 8 }]);
		expect(friendly(abilityRules("virtuoso", "Professional Courtesy", { classLevel: 8 })))
			.toEqual([{ keySkill: true, ranks: 8 }, { keySkill: true, ranks: 10 }]);
		const fields = [{ skill: "tactics", focuses: ["", "Soldier"] }];
		const steps = (ranks) => friendlyStartSteps([{ keySkill: true, ranks: 8 }, { keySkill: true, ranks: 10 }], { npcSkills: { tactics: { ranks } }, fields });
		expect([steps(7), steps(8), steps(10)]).toEqual([0, 1, 2]);
	});
});

describe("new associate-grade contacts (p32–33, p36, p44, p49)", () => {
	it("owes Networks' contacts until each one it was picked for is added", () => {
		const [rule] = abilityRules("advocate", "Networks", { options: ["contact", "contact", "contact"], optionCount: { contact: 3 } })
			.filter((entry) => entry.contact);
		expect(rule).toMatchObject({ max: 3, contact: { grade: "associate" } });
		const added = (count) => Array.from({ length: count }, () => ({ grantedBy: rule.ref }));
		expect(contactsOwed([rule], added(2))).toHaveLength(1);
		expect(contactsOwed([rule], added(3))).toHaveLength(0);
	});

	it("owes Schmooze's one contact", () => {
		for (const [cls, name] of [["faceman", "Masks"], ["scientist", "Research Project"], ["snoop", "Spookshow"]]) {
			const [rule] = abilityRules(cls, name, { options: ["schmooze"] }).filter((entry) => entry.contact);
			expect(contactsOwed([rule], [])).toHaveLength(1);
			expect(contactsOwed([rule], [{ grantedBy: rule.ref }])).toHaveLength(0);
		}
	});
});

describe("making both sides change Strategy (p48, p50)", () => {
	it("names the conflict each ability works in", () => {
		const moves = [
			...abilityRules("sleuth", "It's Elementary", { options: ["theGameIsAfoot", "theTruthWillSetYouFree"] }),
			...abilityRules("snoop", "Spookshow", { options: ["subvert"] })
		].filter((rule) => rule.conflictMove).map((rule) => [rule.conflictMove, rule.conflict]);
		expect(moves).toEqual([["change", "manhunt"], ["change", "interrogation"], ["change", "brainwashing"]]);
	});

	it("refuses a move named for a conflict it can't be made in", () => {
		const action = (extra) => ({ id: "a", kind: "action", key: "a", text: "Move", ...extra });
		expect(ruleProblems(action({ conflictMove: "change", conflict: "manhunt" }))).toEqual([]);
		expect(ruleProblems(action({ conflictMove: "change", conflict: "chase" }))).toContain("no move is made in chase");
		expect(ruleProblems(action({ conflictMove: "lock", conflict: "manhunt" }))).toContain("no move is made in manhunt");
	});
});
