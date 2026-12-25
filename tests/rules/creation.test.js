import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { classFeatCounts } from "../../module/rules/feat-rules.js";
import { NO_CAMPAIGN } from "../../module/rules/campaign-qualities.js";
import { contactAllowance, contactGrade } from "../../module/rules/contacts.js";
import {
	AGE_CATEGORIES,
	CREATION_STEPS,
	LEVEL_STEPS,
	WARNING_STEPS,
	ageCategory,
	applyDraftChanges,
	ageYears,
	agingModifiers,
	contactMerges,
	creationSteps,
	draftChanges,
	heightAndWeight,
	levelSteps,
	levelUpRefusal,
	mergedContact,
	openOriginTrees,
	originFeatChoice,
	originFeatChoices,
	originFeatTree,
	sizeForAge,
	startingXp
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
		expect(originFeatChoice("any Ranged Combat feat")).toEqual({ tree: "rangedCombat", name: "Ranged Combat" });
		expect(originFeatChoice("Combat Instincts")).toBeNull();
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
	// Their abilities carry the written rules the feat allowance reads (module/rules/feat-rules.js classFeatCounts).
	ranger: {
		name: "Ranger", tier: "base", vitalityDie: 12, skillPoints: 4, proficiencies: 5,
		classSkills: ["survival", "notice"], table: table(20, { 1: "Bonus feat", 3: "Bonus feat" }),
		abilities: [{ name: "Bonus Feat", rules: [{ id: "feat", kind: "effect", key: "bonusFeats", value: "@gained" }] }]
	},
	charmer: {
		name: "Charmer", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
		classSkills: ["bluff"], table: table(20, { 1: "Smooth operator (1 feat)" }),
		abilities: [{ name: "Smooth Operator", rules: [{ id: "feat", kind: "effect", key: "temporaryFeats", value: "@gained" }] }]
	},
	plain: {
		name: "Plain", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
		classSkills: ["notice"], table: table(20)
	},
	// A bonus feat limited to a tree, as the Hacker's is (p38).
	gunner: {
		name: "Gunner", tier: "base", vitalityDie: 10, skillPoints: 4, proficiencies: 5,
		classSkills: ["notice"], table: table(20, { 1: "Gun feat" }),
		abilities: [{ name: "Gun Feat", rules: [{ id: "feat", kind: "effect", key: "bonusFeats", value: "@gained", trees: ["rangedCombat"] }] }]
	},
	// An ability that names a feat, as Expert Sharpshooter does (p82).
	marksman: {
		name: "Marksman", tier: "base", vitalityDie: 10, skillPoints: 4, proficiencies: 5,
		classSkills: ["notice"], table: table(20, { 1: "Steady aim" }),
		abilities: [{ name: "Steady Aim", grants: [{ type: "feat", text: "Gift" }] }]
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
		wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 },
		interestsTaken: 2,
		xp: 1000,
		...overrides
	});
}
const has = (result, key) => result.warnings.some((warning) => warning.key === `spycraft.warnings.${key}`);

describe("deriveAgent: feats at creation", () => {
	it("counts class bonus feats and temporary feats (p35, p37)", () => {
		// Bonus Feat's rule worked out at its second gain, and Black Hat's at its first (module/rules/feat-rules.js).
		expect(classFeatCounts([{ kind: "effect", key: "bonusFeats", value: 2 }, { kind: "effect", key: "temporaryFeats", value: 1 }]))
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

	it("calls a feat a class ability names the class's, not the Specialty's (M209)", () => {
		const result = build({ cls: "marksman" });
		expect(result.warnings).toContainEqual({ key: "spycraft.warnings.classFeatMissing", data: { names: "Gift" } });
		expect(has(result, "originFeatMissing")).toBe(false);
		expect(has(build({ cls: "marksman", feats: [{ ...feat("Gift"), waived: true }] }), "classFeatMissing")).toBe(false);
		// Both at once: each under its own.
		const both = build({ cls: "marksman", grants: [{ type: "feat", text: "Advisor" }] });
		expect(both.warnings).toContainEqual({ key: "spycraft.warnings.originFeatMissing", data: { names: "Advisor" } });
		expect(both.warnings).toContainEqual({ key: "spycraft.warnings.classFeatMissing", data: { names: "Gift" } });
		// One both name is missed under each, not filed as the Specialty's alone.
		const same = build({ cls: "marksman", grants: [{ type: "feat", text: "Gift" }] });
		expect(same.warnings).toContainEqual({ key: "spycraft.warnings.originFeatMissing", data: { names: "Gift" } });
		expect(same.warnings).toContainEqual({ key: "spycraft.warnings.classFeatMissing", data: { names: "Gift" } });
		expect(WARNING_STEPS.classFeatMissing).toBe("feats");
	});

	describe("a Specialty's 'any' feat is of its tree (p22–28; M209)", () => {
		const grants = [{ type: "feat", text: "any Ranged Combat feat" }];
		const ranged = (name, data = {}) => ({ ...feat(name), tree: "rangedCombat", ...data });

		it("warns when no held feat is of the tree", () => {
			const result = build({ grants, feats: [feat("One"), feat("Two")] });
			expect(result.warnings).toContainEqual({ key: "spycraft.warnings.originFeatTree", data: { tree: "Ranged Combat" } });
			expect(WARNING_STEPS.originFeatTree).toBe("feats");
		});

		it("is filled by a feat of the tree, marked or not", () => {
			expect(has(build({ grants, feats: [feat("One"), ranged("Aim")] }), "originFeatTree")).toBe(false);
			expect(has(build({ grants, feats: [feat("One"), ranged("Aim", { choiceTree: "rangedCombat" })] }), "originFeatTree")).toBe(false);
		});

		it("waits while feats are still to choose", () => {
			expect(has(build({ grants, feats: [feat("One")] }), "originFeatTree")).toBe(false);
		});

		it("takes a feat of a tree a campaign quality opens to it (p408–410)", () => {
			const campaign = { ...NO_CAMPAIGN, featTrees: ["basicCombat"] };
			expect(has(build({ grants, campaign, feats: [feat("One"), feat("Two")] }), "originFeatTree")).toBe(false);
		});

		it("doesn't count a feat a class bonus feat of the tree needs (M209 review)", () => {
			// Two choices and a Ranged Combat bonus feat: one Ranged Combat feat fills the bonus feat, not the Specialty too.
			const short = build({ cls: "gunner", grants, feats: [feat("One"), feat("Two"), ranged("Aim")] });
			expect(short.allowances.feats).toMatchObject({ allowed: 3, taken: 3 });
			expect(has(short, "originFeatTree")).toBe(true);
			expect(has(build({ cls: "gunner", grants, feats: [feat("One"), ranged("Aim"), ranged("Snap")] }), "originFeatTree")).toBe(false);
		});

		it("doesn't count the feat a grant names, or one the GC waived in", () => {
			const named = [...grants, { type: "feat", text: "Aim" }];
			expect(has(build({ grants: named, feats: [feat("One"), feat("Two"), ranged("Aim")] }), "originFeatTree")).toBe(true);
			expect(has(build({ grants, feats: [feat("One"), feat("Two"), ranged("Aim", { waived: true })] }), "originFeatTree")).toBe(true);
		});

		it("counts the same for the warning and the builder (originFeatChoices, openOriginTrees)", () => {
			const texts = ["any Ranged Combat feat", "any Ranged Combat feat", "Advisor", "any Style feat"];
			const choices = originFeatChoices(texts, [{ tree: "rangedCombat" }, { tree: "basicCombat" }], NO_CAMPAIGN);
			expect(choices).toEqual([
				{ tree: "rangedCombat", name: "Ranged Combat", count: 2, marked: 0, filled: 1 },
				{ tree: "style", name: "Style", count: 1, marked: 0, filled: 0 }
			]);
			expect(openOriginTrees(choices)).toEqual(["rangedCombat", "style"]);
			// A feat marked for the tree counts, and one unmarked that fits fills the choice left.
			const marked = [{ tree: "rangedCombat", choiceTree: "rangedCombat" }, { tree: "rangedCombat" }];
			expect(originFeatChoices(texts, marked, NO_CAMPAIGN)[0]).toMatchObject({ marked: 1, filled: 2 });
			// A class bonus feat's pick of the tree takes an unmarked feat first.
			const slots = [{ trees: ["rangedCombat"], count: 1, careerLevel: 0 }];
			expect(originFeatChoices(texts, marked, NO_CAMPAIGN, { slots })[0]).toMatchObject({ marked: 1, filled: 1 });
			// A feat granted by name is no choice.
			expect(originFeatChoices(texts, [{ name: "Aim", tree: "rangedCombat" }], NO_CAMPAIGN, { named: ["Aim"] })[0].filled).toBe(0);
			// A temporary feat fills nothing (p173).
			expect(originFeatChoices(texts, [{ tree: "style", held: "temporary" }], NO_CAMPAIGN)[1].filled).toBe(0);
		});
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
		const wealth = { lifestyle: 1, possessions: 1, spendingCash: 2 };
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
			wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 }, interestsTaken: 0, xp: 0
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
			wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 }, interestsTaken: 2, xp: 0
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
			"spycraft.builder.issues.wealthUnspent",
			"spycraft.builder.issues.possessionsOpen",
			"spycraft.builder.issues.commonItemsOpen"
		]);
	});

	it("doesn't ask about attribute points that buy nothing (F-009)", () => {
		const agent = held(complete());
		const stuck = { ...agent, pointBuy: { ...agent.pointBuy, remaining: 1, spendable: false } };
		const { confirm } = creationSteps({ agent: stuck, name: "Rook", talent: true, specialty: true });
		expect(confirm.map((issue) => issue.key)).not.toContain("spycraft.builder.issues.pointsUnspent");
	});

	it("asks for a Debt Subplot under shoe string (p410)", () => {
		const input = { agent: held(complete()), name: "Rook", talent: true, specialty: true };
		const missing = creationSteps({ ...input, debt: false });
		expect(missing.steps.subplots.status).toBe("blocked");
		expect(missing.steps.subplots.issues.map((issue) => issue.key)).toEqual(["spycraft.builder.issues.debtMissing"]);
		expect(creationSteps({ ...input, debt: true }).steps.subplots.status).toBe("done");
		expect(creationSteps(input).steps.subplots.status).toBe("done");
	});

	it("holds a Discredited Subplot's fall to the book's least (p57; M139)", () => {
		const input = { agent: held(complete()), name: "Rook", talent: true, specialty: true };
		const short = creationSteps({ ...input, discredited: [{ name: "Burned", valid: false, min: "10" }] });
		expect(short.steps.subplots.status).toBe("blocked");
		expect(short.steps.subplots.issues[0]).toMatchObject({ key: "spycraft.builder.issues.discreditedDrop", data: { name: "Burned", min: "10" } });
		expect(creationSteps({ ...input, discredited: [{ name: "Burned", valid: true, min: "10" }] }).steps.subplots.status).toBe("done");
	});

	it("confirms gear left unchosen, which is only lost for the first mission (p218)", () => {
		const agent = held(complete());
		const gear = creationSteps({ agent, name: "Rook", talent: true, specialty: true }).steps.gear;
		// Possessions 1 gives 1/II and 2/I; Wisdom 10 gives 10 Common Items (p219).
		expect(gear.issues.slice(1)).toEqual([
			{ key: "spycraft.builder.issues.possessionsOpen", data: { count: 3 }, blocking: false },
			{ key: "spycraft.builder.issues.commonItemsOpen", data: { count: 10 }, blocking: false }
		]);
		const equipped = build({
			wealth: { lifestyle: 2, possessions: 1, spendingCash: 3 },
			gear: { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 10, missionItems: 0 },
			inventory: [2, 1, 1].map((caliber, index) => ({ id: `p${index}`, type: "gear", caliber, category: "T", source: "possession", weight: 0, quantity: 1, carried: true }))
		});
		expect(creationSteps({ agent: held(equipped), name: "Rook", talent: true, specialty: true }).steps.gear.issues).toEqual([]);
	});

	it("blocks a personal vehicle Lifestyle doesn't give (Table 4.1, p218)", () => {
		const agent = held(build({ inventory: [{ id: "jet", type: "vehicle", caliber: 3, category: "V", source: "lifestyle", weight: 0, quantity: 1, carried: true }] }));
		const { steps } = creationSteps({ agent, name: "Rook", talent: true, specialty: true });
		expect(steps.gear.status).toBe("blocked");
		expect(steps.gear.issues[0]).toMatchObject({ key: "spycraft.warnings.lifestyleVehicleOver", blocking: true });
	});

	it("confirms a starting Reputation or Net Worth other than the book's (p219)", () => {
		const issues = (standing) => creationSteps({ agent: { ...held(complete()), ...standing }, name: "Rook", talent: true, specialty: true })
			.confirm.filter((issue) => issue.key.endsWith("Changed"));
		expect(issues({ allegiance: "faction", reputation: 2, netWorth: 0 })).toEqual([]);
		expect(issues({ allegiance: "faction", reputation: 5 })).toEqual([
			{ key: "spycraft.builder.issues.reputationChanged", data: { value: 5, start: 2 }, blocking: false }
		]);
		expect(issues({ allegiance: "freelance", reputation: 5, netWorth: 100000 })).toEqual([]);
		expect(issues({ allegiance: "freelance", netWorth: 0 })).toMatchObject([{ key: "spycraft.builder.issues.netWorthChanged" }]);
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
		expect(steps.gear.issues).toContainEqual({ key: "spycraft.warnings.encumbered", data: {}, blocking: false });
		expect(steps).not.toHaveProperty("derived");
	});
});

describe("starting XP and levelling up (p29)", () => {
	it("starts a Level 1 game with 1,000 XP and a Level 0 game with none", () => {
		expect(startingXp(1)).toBe(1000);
		expect(startingXp(0)).toBe(0);
	});

	it("gives a game started higher that level's XP, at the campaign's pace (p409–410)", () => {
		expect(startingXp(5)).toBe(20000);
		expect(startingXp(3, 0.5)).toBe(3000);
		expect(startingXp(25)).toBe(startingXp(20));
	});

	it("allows a level once the XP is there, not past 20 or the levels allowed between missions", () => {
		const agent = { careerLevel: 1, xp: 3000, nextXp: 3000, levelsLeft: 1 };
		expect(levelUpRefusal(agent)).toBe(null);
		expect(levelUpRefusal({ ...agent, xp: 2999 })).toBe("xp");
		expect(levelUpRefusal({ ...agent, levelsLeft: 0 })).toBe("betweenMissions");
		expect(levelUpRefusal({ ...agent, careerLevel: 20, nextXp: null })).toBe("maxLevel");
		// Before the first mission there's no limit (levelsLeft is Infinity).
		expect(levelUpRefusal({ ...agent, levelsLeft: Infinity })).toBe(null);
	});
});

describe("levelSteps (p15, p29, p224)", () => {
	/** What the agent model holds, as creationSteps' tests make it. */
	const held = (result) => ({
		...result,
		contactAllowance: contactAllowance({ careerLevel: result.careerLevel, networkingRanks: 0, contacts: [{ source: "networking" }] }),
		originContacts: { granted: 0, held: 0 },
		subplotsOpen: 0
	});
	const ready = {
		skills: {
			cultures: { bought: [], misc: 0, focuses: ["Western Europe", "Eastern Europe"], fortes: [] },
			drive: { bought: [], misc: 0, focuses: ["Cars"], fortes: [] },
			profession: { bought: [], misc: 0, focuses: ["Pilot"], fortes: [] },
			science: { bought: [], misc: 0, focuses: ["Chemistry"], fortes: [] }
		},
		proficiencies: ["handgun", "rifle", "edged", "blunt"],
		feats: [feat("One")]
	};
	/**
	 * An agent before and after gaining a Career Level in Plain, with Level 1's choices made.
	 * @param {number} level The level gained.
	 * @param {object} [entry] The new level's record.
	 * @param {object} [overrides]
	 */
	const gain = (level, entry = {}, overrides = {}) => {
		const earlier = Array.from({ length: level - 1 }, () => ({ class: "plain", vitality: 6, attribute: "" }));
		const input = { ...ready, ...overrides };
		return {
			before: held(build({ ...input, advancement: earlier })),
			agent: held(build({ ...input, advancement: [...earlier, { class: "plain", vitality: 0, attribute: "", ...entry }] }))
		};
	};
	const keys = (status, step) => status.steps[step].issues.map((issue) => [issue.key.split(".").at(-1), issue.blocking]);

	it("shows the steps the level brings something to", () => {
		// Level 2 brings an Interest (Table 1.3); Level 3 a feat and a proficiency; Level 4 an attribute point.
		expect(levelSteps(gain(2, { vitality: 4 })).order).toEqual(["class", "skills", "interests", "review"]);
		expect(levelSteps(gain(3, { vitality: 4 })).order).toEqual(["class", "skills", "feats", "review"]);
		const levelThreeDone = { feats: [feat("One"), feat("Two")], proficiencies: [...ready.proficiencies, "shotgun"] };
		expect(levelSteps(gain(4, { vitality: 4 }, levelThreeDone)).order).toEqual(["class", "attributes", "skills", "review"]);
		expect(LEVEL_STEPS).toEqual(expect.arrayContaining(levelSteps(gain(4)).order));
	});

	it("blocks on an earlier level's choices still open, since each level's come before the next (p15)", () => {
		const status = levelSteps(gain(4, { vitality: 4, attribute: "dex" }));
		expect(status.order).toContain("feats");
		expect(keys(status, "feats")).toEqual([["featsUnchosen", true]]);
	});

	it("asks for the vitality roll after Career Level 1 (p61)", () => {
		const status = levelSteps(gain(2));
		expect(keys(status, "class")).toEqual([["vitalityMissing", true]]);
		expect(levelSteps(gain(2, { vitality: 4 })).steps.class.status).toBe("done");
	});

	it("asks for the class a level goes to, and one the agent may enter", () => {
		expect(keys(levelSteps(gain(2, { class: "", vitality: 4 })), "class")).toEqual([["levelClassMissing", true]]);
		const refused = levelSteps({ ...gain(2, { vitality: 4 }), entry: { allowed: false, name: "Plain", unmet: ["BAB +3"] } });
		expect(refused.steps.class.issues).toEqual([
			{ key: "spycraft.builder.issues.classNotAllowed", data: { name: "Plain", list: "BAB +3" }, blocking: true }
		]);
	});

	it("blocks until the attribute point is placed (Table 1.3)", () => {
		expect(keys(levelSteps(gain(4, { vitality: 4 })), "attributes")).toEqual([["increaseMissing", true]]);
		expect(levelSteps(gain(4, { vitality: 4, attribute: "dex" })).steps.attributes.status).toBe("done");
	});

	it("blocks a new feat and proficiency, and only confirms the level's unspent skill points", () => {
		const status = levelSteps(gain(3, { vitality: 4 }));
		expect(keys(status, "feats")).toEqual([["featsUnchosen", true]]);
		// Plain gives 6 + Int 1 skill points a level (p30).
		expect(status.steps.skills.issues).toEqual([
			{ key: "spycraft.builder.issues.levelSkillPointsUnspent", data: { count: 7, level: 3 }, blocking: false },
			{ key: "spycraft.builder.issues.proficienciesUnchosen", data: { count: 1 }, blocking: true }
		]);
	});

	it("confirms bonus skill points left to spend, such as Training's (p203; F-195)", () => {
		const input = gain(2, { vitality: 4 });
		expect(levelSteps(input).steps.skills.issues.map((issue) => issue.key)).not.toContain("spycraft.builder.issues.bonusSkillPointsUnspent");
		const withBonus = levelSteps({ ...input, agent: { ...input.agent, skillPoints: { ...input.agent.skillPoints, bonus: { total: 5, used: 2 } } } });
		expect(withBonus.steps.skills.issues).toContainEqual({ key: "spycraft.builder.issues.bonusSkillPointsUnspent", data: { count: 3 }, blocking: false });
	});

	it("blocks the level's own skill points overspent", () => {
		const overspent = gain(2, { vitality: 4 }, { skills: { ...ready.skills, notice: { bought: [0, 9], misc: 0 } } });
		expect(keys(levelSteps(overspent), "skills")).toContainEqual(["levelSkillPointsOver", true]);
	});

	it("only confirms warnings the agent had before the level, and blocks new ones", () => {
		const unmet = { ...ready, feats: [feat("One", "BAB +9")] };
		// An old warning in a step the level brings nothing to is left to the sheet.
		const old = gain(2, { vitality: 4 }, unmet);
		expect(levelSteps(old).order).not.toContain("feats");
		expect(levelSteps(old).blocking).toBe(0);
		// In a step the level brings something to, it's there to confirm.
		expect(keys(levelSteps(gain(3, { vitality: 4 }, unmet)), "feats")).toEqual([["featPrerequisites", false], ["featsUnchosen", true]]);
		const fresh = { before: gain(2).before, agent: old.agent };
		expect(keys(levelSteps(fresh), "feats")).toEqual([["featPrerequisites", true]]);
		expect(levelSteps(fresh).order).toContain("feats");
	});

	it("blocks a second feat or class the GC left out, by name, and only confirms the one held (p67, p210)", () => {
		const input = gain(2, { vitality: 4 });
		const banned = (key, names) => ({ key: `spycraft.warnings.${key}`, data: { names } });
		const status = (before, after, added = []) => levelSteps({
			before: { ...input.before, warnings: before }, agent: { ...input.agent, warnings: after }, added
		});
		const feats = (result) => result.steps.feats?.issues.filter((issue) => issue.key.endsWith("featBanned")).map((issue) => [issue.data.names, issue.blocking]);
		const second = status([banned("featBanned", "Mole")], [banned("featBanned", "Mole, Brawl")], ["Brawl"]);
		expect(feats(second)).toEqual([["Brawl", true], ["Mole", false]]);
		expect(second.blocking).toBe(1);
		// One held before blocks nothing, but another copy of it does.
		expect(status([banned("featBanned", "Mole")], [banned("featBanned", "Mole")]).blocking).toBe(0);
		expect(feats(status([banned("featBanned", "Mole")], [banned("featBanned", "Mole")], ["Mole"]))).toEqual([["Mole", true]]);
		expect(status([], [banned("featBanned", "Mole")], ["Mole"]).blocking).toBe(1);
		// A class and a Cross-Class Ability's pick go the same way.
		for (const key of ["classBanned", "crossClassBanned"]) {
			const both = status([banned(key, "Sniper")], [banned(key, "Sniper, Hacker")]);
			expect(both.steps.class.issues.map((issue) => [issue.data.names, issue.blocking]), key).toEqual([["Hacker", true], ["Sniper", false]]);
		}
	});

	it("shows the Wealth a level adds, and only confirms it unspent (p224)", () => {
		const rich = { ...CLASSES.plain, table: table(20).map((row, index) => ({ ...row, wealth: index + 1 })) };
		const status = levelSteps(gain(2, { vitality: 4 }, { classes: { ...CLASSES, plain: rich } }));
		expect(status.order).toContain("gear");
		expect(keys(status, "gear")).toContainEqual(["wealthUnspent", false]);
		expect(status.blocking).toBe(0);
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
