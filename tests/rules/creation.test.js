import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { campaignEffects } from "../../module/rules/campaign-qualities.js";
import { classFeats } from "../../module/rules/classes.js";
import { contactAllowance, contactGrade } from "../../module/rules/contacts.js";
import {
	AGE_CATEGORIES,
	CREATION_STEPS,
	WARNING_STEPS,
	ageCategory,
	applyDraftChanges,
	ageYears,
	agingModifiers,
	contactMerges,
	creationSteps,
	draftChanges,
	heightAndWeight,
	levelGains,
	mergedContact,
	originFeatTree,
	sizeForAge
} from "../../module/rules/creation.js";
import { checkPrerequisites, parsePrerequisites } from "../../module/rules/prerequisites.js";

const lang = JSON.parse(readFileSync(join(import.meta.dirname, "../../languages/en.json"), "utf8"));

describe("age (Table 1.17, p62–63)", () => {
	it("reads a free-text age that's plainly a number of years", () => {
		expect(ageYears("34")).toBe(34);
		expect(ageYears(34)).toBe(34);
		expect(ageYears("about 45 years")).toBe(45);
		expect(ageYears(" 52 years old ")).toBe(52);
		expect(ageYears("")).toBeNull();
		expect(ageYears("unknown")).toBeNull();
		expect(ageYears(undefined)).toBeNull();
	});

	it("leaves other notes about age alone, rather than reading a year as an age", () => {
		expect(ageYears("born 1962")).toBeNull();
		expect(ageYears("1962")).toBeNull();
		expect(ageYears("30s")).toBeNull();
		expect(ageYears("45 (looks older)")).toBeNull();
	});

	it.each([
		[11, "child"], [12, "youngAdult"], [15, "youngAdult"], [16, "adult"], [40, "adult"],
		[41, "middleAge"], [59, "middleAge"], [60, "old"], [79, "old"], [80, "venerable"], [104, "venerable"]
	])("puts %i in the %s category", (age, key) => {
		expect(ageCategory(age).key).toBe(key);
	});

	it("gives no category without an age", () => {
		expect(ageCategory(null)).toBeNull();
		expect(ageCategory(0)).toBeNull();
		expect(agingModifiers(null)).toEqual({});
	});

	it("doesn't stack the categories: an old character has −2, not −3, to the physical scores", () => {
		expect(agingModifiers(65)).toEqual({ str: -2, dex: -2, con: -2, int: 1, wis: 1, cha: 1 });
		expect(agingModifiers(30)).toEqual({});
	});

	it("makes children Small", () => {
		expect(AGE_CATEGORIES.find((category) => category.key === "child").size).toBe("S");
		expect(sizeForAge(8, "M")).toBe("S");
	});

	it("puts a Small child back to Medium once they grow up, and leaves other Sizes alone", () => {
		expect(sizeForAge(30, "S")).toBe("M");
		expect(sizeForAge(null, "S")).toBe("M");
		expect(sizeForAge(30, "L")).toBe("L");
		expect(sizeForAge(8, "L")).toBe("L");
		expect(sizeForAge(30, "M")).toBe("M");
	});
});

describe("height and weight (Table 1.18, p63)", () => {
	it("adds the height roll, and the weight roll times the height roll", () => {
		expect(heightAndWeight("male", 12, 5)).toEqual({ inches: 70, pounds: 180 });
		expect(heightAndWeight("female", 2, 2)).toEqual({ inches: 55, pounds: 89 });
	});

	it("has nothing for a row the table doesn't print", () => {
		expect(heightAndWeight("other", 10, 4)).toBeNull();
	});
});

describe("merging contacts at creation (p20)", () => {
	it("makes two origin contacts one associate", () => {
		expect(mergedContact({ origin: 2 })).toEqual({ gainedFrom: "origin", base: "associate", improvements: 0 });
	});

	it("takes the Level 1 contact in as an improvement, for a confederate", () => {
		const contact = mergedContact({ origin: 2, networking: 1 });
		expect(contact).toEqual({ gainedFrom: "origin", base: "associate", improvements: 1 });
		expect(contactGrade({ base: contact.base, improvements: contact.improvements, source: "origin" }, 1)).toBe("confederate");
		// It spends the Level 1 contact Networking gives.
		const allowance = contactAllowance({ careerLevel: 1, networkingRanks: 0, contacts: [{ source: "origin", improvements: 1 }] });
		expect(allowance).toMatchObject({ allowed: 1, spent: 1, over: false });
	});

	it("keeps Networking's own contacts as Networking's", () => {
		expect(mergedContact({ networking: 1 })).toEqual({ gainedFrom: "networking", base: "acquaintance", improvements: 0 });
		expect(mergedContact({ networking: 2 })).toEqual({ gainedFrom: "networking", base: "acquaintance", improvements: 1 });
		expect(mergedContact({})).toBeNull();
	});

	it("reads a merged contact back into the contacts merged", () => {
		const merges = [{ origin: 1, networking: 0 }, { origin: 2, networking: 1 }, { origin: 3, networking: 0 }, { origin: 0, networking: 1 }, { origin: 0, networking: 2 }];
		for (const parts of merges) expect(contactMerges(mergedContact(parts))).toEqual(parts);
		expect(contactMerges({ gainedFrom: "feat", base: "associate" })).toEqual({ origin: 0, networking: 0 });
	});

	it("finds the tree a Specialty's open feat choice is limited to (p22–28)", () => {
		expect(originFeatTree("any Style feat")).toBe("style");
		expect(originFeatTree("any Melee Combat feat")).toBe("meleeCombat");
		expect(originFeatTree("any Advanced Skill feat")).toBe("advancedSkill");
		expect(originFeatTree("Combat Instincts")).toBeNull();
		expect(originFeatTree("any Juggling feat")).toBeNull();
	});
});

describe("levelGains (Table 1.3, p29)", () => {
	it("gives Level 0 the origin only", () => {
		expect(levelGains(0)).toMatchObject({ feat: false, attribute: false, interest: false, maxRanks: 0, subplots: 0, tiers: [] });
	});

	it("gives Level 1 its feat and a base class", () => {
		expect(levelGains(1)).toMatchObject({ xp: 1000, feat: true, proficiency: false, maxRanks: 4, subplots: 1, tiers: ["base"] });
	});

	it.each([
		[2, { interest: true, feat: false }],
		[3, { feat: true, proficiency: true }],
		[4, { attribute: true, feat: false }],
		[6, { feat: true, interest: true, actionDice: { count: 4, die: 6 } }]
	])("knows what Level %i brings", (level, gains) => {
		expect(levelGains(level)).toMatchObject(gains);
	});

	it("opens expert classes at Level 5 and master classes at 10 (p29)", () => {
		expect(levelGains(5).tiers).toEqual(["base", "expert"]);
		expect(levelGains(10).tiers).toEqual(["base", "expert", "master"]);
	});

	it("follows the campaign's pace", () => {
		expect(levelGains(2, campaignEffects(["fastFeats"])).feat).toBe(true);
	});
});

/** An invented class table, with an ability at the levels given. */
function table(length, abilities = {}) {
	return Array.from({ length }, (_, index) => ({
		bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 2, gear: "1W",
		abilities: abilities[index + 1] ?? ""
	}));
}

const CLASSES = {
	ranger: {
		name: "Ranger", tier: "base", vitalityDie: 12, skillPoints: 4, proficiencies: 5,
		classSkills: ["survival", "notice"], table: table(20, { 1: "Bonus feat", 3: "Bonus feat" })
	},
	charmer: {
		name: "Charmer", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
		classSkills: ["bluff"], table: table(20, { 1: "Smooth operator (1 feat)" })
	},
	plain: {
		name: "Plain", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
		classSkills: ["notice"], table: table(20)
	}
};

const SCORES = { str: 10, dex: 14, con: 12, int: 12, wis: 10, cha: 13 };
const feat = (name, prerequisites = "") => ({ id: name, name, tree: "basicCombat", requirements: parsePrerequisites(prerequisites), waived: false });

/** A Level 1 agent in one of the classes above, with the overrides given. */
function build({ scores = SCORES, cls = "plain", ...overrides } = {}) {
	return deriveAgent({
		attributes: Object.fromEntries(Object.entries(scores).map(([key, base]) => [key, { base, bonus: 0 }])),
		advancement: [{ class: cls, vitality: 0, attribute: "" }],
		classes: CLASSES,
		grants: [],
		skills: {},
		wealth: { lifestyle: 1, possessions: 1, spendingCash: 1, liquidated: 0 },
		interestsTaken: 2,
		xp: 1000,
		...overrides
	});
}
const has = (result, key) => result.warnings.some((warning) => warning.key === `spycraft.warnings.${key}`);

describe("deriveAgent: feats at creation", () => {
	it("counts class bonus feats and temporary feats (p35, p37)", () => {
		expect(classFeats([{ abilities: [{ key: "bonus feat", levels: [1, 3] }, { key: "black hat", levels: [6] }] }]))
			.toEqual({ bonus: 2, temporary: 1 });
	});

	it("adds a class's bonus feat to the choices", () => {
		const two = build({ cls: "ranger", feats: [feat("One"), feat("Two")] });
		expect(two.allowances.feats).toMatchObject({ allowed: 2, taken: 2, classes: 1 });
		expect(has(two, "featsOver")).toBe(false);
		expect(has(build({ cls: "ranger", feats: [feat("One"), feat("Two"), feat("Three")] }), "featsOver")).toBe(true);
	});

	it("lets temporary feats sit on top of the choices", () => {
		const result = build({ cls: "charmer", feats: [feat("One"), feat("Borrowed")] });
		expect(result.allowances.feats).toMatchObject({ allowed: 1, temporary: 1 });
		expect(has(result, "featsOver")).toBe(false);
	});

	it("asks for the Specialty's named feat, and waives its prerequisites (p23)", () => {
		const grants = [{ type: "feat", text: "Advisor" }];
		expect(build({ grants }).warnings).toContainEqual({ key: "spycraft.warnings.originFeatMissing", data: { names: "Advisor" } });
		const taken = build({ grants, feats: [feat("Advisor", "Cha 19")] });
		expect(has(taken, "originFeatMissing")).toBe(false);
		expect(taken.featChecks.Advisor).toMatchObject({ met: false, waived: true });
		expect(has(taken, "featPrerequisites")).toBe(false);
	});

	it("doesn't count a feat a class ability names against the choices", () => {
		const named = { ...feat("Gift"), waived: true };
		const result = build({ feats: [feat("One"), named] });
		expect(result.allowances.feats).toMatchObject({ allowed: 1, taken: 1 });
		expect(has(result, "featsOver")).toBe(false);
		// The Specialty's named feat is counted in the allowance, so it counts as taken however it's marked.
		const origin = build({ grants: [{ type: "feat", text: "Gift" }], feats: [feat("One"), named] });
		expect(origin.allowances.feats).toMatchObject({ allowed: 2, taken: 2 });
	});

	it("leaves an 'any' feat to its tree", () => {
		expect(has(build({ grants: [{ type: "feat", text: "any Style feat" }] }), "originFeatMissing")).toBe(false);
	});

	it("gives the facts a feat not yet taken is checked against", () => {
		const result = build({ skills: { survival: { bought: [4], misc: 0 } }, cls: "ranger" });
		expect(checkPrerequisites(parsePrerequisites("Survival 4, BAB +1"), result.prerequisiteFacts).met).toBe(true);
		expect(checkPrerequisites(parsePrerequisites("Survival 5"), result.prerequisiteFacts).met).toBe(false);
	});
});

describe("deriveAgent: the rest of creation", () => {
	it("warns about more Interests than allowed (p55)", () => {
		expect(has(build({ interestsTaken: 2 }), "interestsOver")).toBe(false);
		expect(build({ interestsTaken: 3 }).warnings).toContainEqual({ key: "spycraft.warnings.interestsOver", data: { allowed: 2 } });
	});

	it("doesn't count an origin's forte against the focuses (p23)", () => {
		const skills = { drive: { bought: [], misc: 0, focuses: ["Cars"], fortes: [{ focus: "Cars", detail: "Rally" }] } };
		const granted = build({ skills, grants: [{ type: "forte", key: "drive", value: 1 }] });
		expect(granted.skills.drive).toMatchObject({ focusesEarned: 1, focusesUsed: 1, fortesGranted: 1, fortesOpen: 0 });
		expect(build({ skills }).skills.drive.focusesUsed).toBe(2);
		expect(build({ grants: [{ type: "forte", key: "drive", value: 1 }] }).skills.drive.fortesOpen).toBe(1);
	});

	it("says which part of the skill an origin's forte must go in", () => {
		const grants = [{ type: "forte", key: "drive", value: 1, text: "your air vehicle Drive focus" }];
		expect(build({ grants }).skills.drive.forteLimits).toEqual(["your air vehicle Drive focus"]);
		expect(build().skills.drive.forteLimits).toEqual([]);
	});

	it("raises one skill's maximum rank, with later choices waiting for their level (p24)", () => {
		const grants = [
			{ type: "maxRank", key: "any", choice: "survival", value: 1, levels: "" },
			{ type: "maxRank", key: "any", choice: "", value: 0, levels: "4" }
		];
		const skills = { survival: { bought: [5], misc: 0 } };
		const raised = build({ cls: "ranger", grants, skills });
		expect(raised.skills.survival.maxRanks).toBe(5);
		expect(raised.skills.notice.maxRanks).toBe(4);
		expect(has(raised, "ranksOverMax")).toBe(false);
		expect(has(raised, "grantsUnchosen")).toBe(false);
		expect(has(build({ cls: "ranger", skills }), "ranksOverMax")).toBe(true);
	});

	it("adds an origin's Spending Cash to the statistic (p23)", () => {
		const wealth = { lifestyle: 1, possessions: 1, spendingCash: 2, liquidated: 0 };
		expect(build({ wealth }).wealth.cash).toBe(400);
		expect(build({ wealth, grants: [{ type: "spendingCash", value: 1, levels: "4/8/12/16/20" }] }).wealth.cash).toBe(900);
	});

	it("passes on the origin's contacts", () => {
		expect(build({ grants: [{ type: "contact", value: 2 }] }).origin.contacts).toBe(2);
	});

	it("applies age from Level 1, skill points included (p62–63)", () => {
		const scores = { ...SCORES, int: 13 };
		const young = build({ scores });
		const middleAged = build({ scores, age: 45 });
		expect(middleAged.attributes.int).toMatchObject({ value: 14, mod: 2, aging: 1 });
		expect(middleAged.attributes.str).toMatchObject({ value: 9, aging: -1 });
		// (6 + 1) × 4 against (6 + 2) × 4.
		expect(young.skillPoints.budget).toBe(28);
		expect(middleAged.skillPoints.budget).toBe(32);
		// The point buy is of the scores before age.
		expect(middleAged.pointBuy.spent).toBe(young.pointBuy.spent);
	});
});

describe("creationSteps (p14–15)", () => {
	/** What the agent model holds: deriveAgent's values plus the Dossier's. */
	const held = (result, { networking = 1 } = {}) => ({
		...result,
		contactAllowance: contactAllowance({
			careerLevel: result.careerLevel,
			networkingRanks: 0,
			contacts: Array.from({ length: networking }, () => ({ source: "networking" }))
		}),
		originContacts: { granted: result.origin.contacts, held: 0 },
		subplotsOpen: 0
	});
	const complete = () => build({
		skills: {
			cultures: { bought: [], misc: 0, focuses: ["Western Europe", "Eastern Europe"], fortes: [] },
			drive: { bought: [], misc: 0, focuses: ["Cars"], fortes: [] },
			profession: { bought: [], misc: 0, focuses: ["Pilot"], fortes: [] },
			science: { bought: [], misc: 0, focuses: ["Chemistry"], fortes: [] }
		},
		proficiencies: ["handgun", "rifle", "edged", "blunt"],
		feats: [feat("One")]
	});

	it("files every warning under a step, and knows each one", () => {
		for (const [key, step] of Object.entries(WARNING_STEPS)) {
			expect(CREATION_STEPS, key).toContain(step);
			expect(lang.spycraft.warnings[key], key).toBeTypeOf("string");
		}
	});

	it("blocks an empty build on its name, origin and class", () => {
		const empty = deriveAgent({
			attributes: Object.fromEntries(Object.keys(SCORES).map((key) => [key, { base: 8, bonus: 0 }])),
			advancement: [], classes: {}, grants: [], skills: {},
			wealth: { lifestyle: 1, possessions: 1, spendingCash: 1, liquidated: 0 }, interestsTaken: 0, xp: 0
		});
		const { steps } = creationSteps({ agent: held(empty, { networking: 0 }), name: "", talent: false, specialty: false });
		expect(steps.concept.issues.map((issue) => issue.key)).toEqual(["spycraft.builder.issues.nameMissing"]);
		expect(steps.origin.issues).toHaveLength(2);
		expect(steps.class).toMatchObject({ status: "blocked" });
		expect(steps.attributes.issues).toEqual([{ key: "spycraft.builder.issues.pointsUnspent", data: { count: 36 }, blocking: false }]);
		expect(steps.attributes.status).toBe("confirm");
	});

	it("lets a Level 0 build finish without a class", () => {
		const levelZero = deriveAgent({
			attributes: Object.fromEntries(Object.entries(SCORES).map(([key, base]) => [key, { base, bonus: 0 }])),
			advancement: [], classes: {}, grants: [], skills: {},
			wealth: { lifestyle: 1, possessions: 1, spendingCash: 1, liquidated: 0 }, interestsTaken: 2, xp: 0
		});
		const { steps, blocking } = creationSteps({
			agent: held(levelZero, { networking: 0 }), name: "Rook", talent: true, specialty: true, startingLevel: 0
		});
		expect(steps.class.status).toBe("done");
		expect(blocking).toBe(0);
	});

	it("finishes a complete Level 1 build, confirming what's left unspent", () => {
		const { steps, blocking, confirm } = creationSteps({ agent: held(complete()), name: "Rook", talent: true, specialty: true });
		expect(blocking).toBe(0);
		expect(steps.skills.status).toBe("confirm");
		expect(confirm.map((issue) => issue.key)).toEqual([
			"spycraft.builder.issues.pointsUnspent",
			"spycraft.builder.issues.skillPointsUnspent",
			"spycraft.builder.issues.wealthUnspent"
		]);
	});

	it("blocks the choices a level brings until they're made", () => {
		const agent = held(build(), { networking: 0 });
		const { steps } = creationSteps({ agent: { ...agent, originContacts: { granted: 2, held: 0 } }, name: "Rook", talent: true, specialty: true });
		expect(steps.skills.issues.filter((issue) => issue.blocking).map((issue) => [issue.key, issue.data.count])).toEqual([
			// The four free focuses and 1 for Int (p14, p100).
			["spycraft.builder.issues.focusesUnchosen", 5],
			["spycraft.builder.issues.proficienciesUnchosen", 4],
			["spycraft.builder.issues.contactsUnchosen", 1],
			["spycraft.builder.issues.originContactsUnchosen", 2]
		]);
		expect(steps.feats.issues).toEqual([{ key: "spycraft.builder.issues.featsUnchosen", data: { count: 1 }, blocking: true }]);
		expect(steps.interests.status).toBe("done");
	});

	it("confirms open Interests rather than blocking (p55)", () => {
		const { steps } = creationSteps({ agent: held(build({ interestsTaken: 1 })), name: "Rook", talent: true, specialty: true });
		expect(steps.interests).toMatchObject({ status: "confirm" });
	});

	it("only confirms ranks a Level 0 agent has recorded for Level 1", () => {
		const agent = { ...held(complete()), warnings: [{ key: "spycraft.warnings.ranksWaiting", data: { count: 4 } }] };
		const { steps } = creationSteps({ agent, name: "Rook", talent: true, specialty: true });
		expect(steps.skills.issues).toContainEqual({ key: "spycraft.warnings.ranksWaiting", data: { count: 4 }, blocking: false });
		expect(steps.skills.status).toBe("confirm");
	});

	it("blocks a creation warning in its step, and only notes one about play", () => {
		const agent = {
			...held(complete()),
			warnings: [{ key: "spycraft.warnings.featsOver", data: {} }, { key: "spycraft.warnings.encumbered", data: {} }]
		};
		const { steps } = creationSteps({ agent, name: "Rook", talent: true, specialty: true });
		expect(steps.feats.status).toBe("blocked");
		expect(steps.derived).toMatchObject({ status: "confirm", issues: [{ key: "spycraft.warnings.encumbered", blocking: false }] });
	});
});

describe("draft changes", () => {
	it("lists each value that differs, taking arrays whole", () => {
		const before = { name: "Rook", system: { details: { age: "30", notes: "" }, skills: { notice: { bought: [2], focuses: [] } } } };
		const after = { name: "Rook", system: { details: { age: "45", notes: "" }, skills: { notice: { bought: [3], focuses: [] } } } };
		expect(draftChanges(before, after)).toEqual([
			[["system", "details", "age"], "45"],
			[["system", "skills", "notice", "bought"], [3]]
		]);
		expect(draftChanges(before, structuredClone(before))).toEqual([]);
	});

	it("puts the changes back on data changed elsewhere, keeping what they don't touch", () => {
		const changes = [[["system", "details", "age"], "45"], [["system", "advancement"], [{ class: "a" }]]];
		const sheet = { name: "Rook", system: { details: { age: "30", notes: "Owes the Doctor" }, advancement: [] } };
		expect(applyDraftChanges(sheet, changes)).toEqual({
			name: "Rook", system: { details: { age: "45", notes: "Owes the Doctor" }, advancement: [{ class: "a" }] }
		});
	});

	it("copies the values it puts back", () => {
		const value = [1];
		const target = applyDraftChanges({}, [[["list"], value]]);
		value.push(2);
		expect(target.list).toEqual([1]);
	});
});
