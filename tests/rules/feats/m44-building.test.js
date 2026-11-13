import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deriveAgent, unmetFeatOptions } from "../../../module/rules/agent.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { contactCheck, contactsOwed, ruleContactData } from "../../../module/rules/contacts.js";
import { heldAbilities, ruleEffects, sourceGrants, sourceRules } from "../../../module/rules/feat-rules.js";
import { totalGrants } from "../../../module/rules/grants.js";
import { lendPlan, lendableFeats, lentInForce } from "../../../module/rules/lent-feats.js";
import { earmarkedSkillPoints, maxFirstProblems, spendSkillPoints } from "../../../module/rules/skills.js";
import { effectsOf, grantsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");
const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const featDoc = (file) => JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));

/** One class's abilities as rule sources at a class level, with options picked. */
function abilitySources(name, level, picks = []) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } });
}

const abilityRules = (name, level, context = {}, picks = []) => sourceRules(abilitySources(name, level, picks), context);

/** A plain base class with easy numbers. */
const table = (length, abilities = {}) => Array.from({ length }, (_, index) => ({
	bab: 0, fortitude: 0, reflex: 0, will: 0, defense: 0, initiative: 0, wealth: 0, gear: "", abilities: abilities[index + 1] ?? ""
}));
const OPERATOR = { name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 4, proficiencies: 4, classSkills: ["notice"], table: table(20) };

/** A feat as deriveAgent takes it, from its pack file. */
function feat(file, { id = file, choice = "", pick = "" } = {}) {
	const doc = featDoc(file);
	return { id, name: doc.name, tree: doc.system.tree, requirements: [], waived: true, held: "permanent", grants: doc.system.grants ?? [], rules: doc.system.rules ?? [], choice, pick };
}

function agent({ levels = 1, attributes = {}, skills = {}, feats = [], classes = { operator: OPERATOR }, advancement } = {}) {
	const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...attributes };
	return deriveAgent({
		attributes: Object.fromEntries(Object.entries(scores).map(([key, base]) => [key, { base, bonus: 0 }])),
		advancement: advancement ?? Array.from({ length: levels }, () => ({ class: "operator", vitality: 5, attribute: "" })),
		classes,
		grants: [],
		skills,
		feats,
		wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 },
		interestsTaken: 0,
		xp: 0
	});
}

describe("Candidate: the 2 lowest attributes (p210)", () => {
	it("raises two different attributes, the lowest first", () => {
		const totals = totalGrants(grantsOf(["candidate"]), 1, { scores: { str: 12, dex: 8, con: 9, int: 14, wis: 10, cha: 15 } });
		expect(totals.attributes).toEqual({ dex: 1, con: 1 });
	});

	it("takes ties in sheet order, and leaves the origin's own lowest alone", () => {
		const grants = [{ type: "attribute", key: "lowest", value: 1 }, ...grantsOf(["candidate"])];
		const totals = totalGrants(grants, 1, { scores: { str: 8, dex: 8, con: 8, int: 14, wis: 10, cha: 15 } });
		expect(totals.attributes).toEqual({ str: 2, dex: 1 });
	});

	it("counts toward the agent's scores", () => {
		const result = agent({ attributes: { str: 8, wis: 9 }, feats: [feat("candidate")] });
		expect(result.attributes.str.value).toBe(9);
		expect(result.attributes.wis.value).toBe(10);
	});
});

describe("skill points no level owns (Training, Evolved Mind, Hyperconscious, p80, p203)", () => {
	const levels = [{ budget: 4, classSkills: ["notice"] }, { budget: 1, classSkills: ["notice"] }];

	it("pays a short level's cross-class ranks first, 1 point a rank", () => {
		const result = spendSkillPoints({ levels, bought: { notice: [2], bluff: [2, 1] }, bonus: 3 });
		// Level 1: 2 + 2×2 = 6 of 4, short 2: 1 bonus point buys a cross-class rank. Level 2: 2 of 1, short 1: 1 point.
		expect(result.levels.map((level) => level.remaining)).toEqual([0, 0]);
		expect(result.levels.map((level) => level.bonus)).toEqual([1, 1]);
		expect(result.bonus).toEqual({ total: 3, used: 2 });
		expect(result).toMatchObject({ budget: 8, spent: 7, overspent: [] });
	});

	it("still overspends when the points run out", () => {
		const result = spendSkillPoints({ levels, bought: { bluff: [4] }, bonus: 1 });
		// 8 of 4: 1 point buys 1 rank (2 off), leaving 2 short.
		expect(result.levels[0].remaining).toBe(-2);
		expect(result.overspent).toEqual([1]);
	});

	it("gives Training 5 points a copy", () => {
		const effects = effectsOf(rulesOf(["training"]), "actor", {});
		expect(effects.bonusSkillPoints).toBe(5);
		const result = agent({ skills: { bluff: { bought: [8], misc: 0 } }, feats: [feat("training"), feat("training", { id: "second" })] });
		// Level 1: 4 × 4 = 16 points, 8 cross-class ranks cost 16, and nothing more is needed.
		expect(result.skillPoints.bonus).toEqual({ total: 10, used: 0 });
		const over = agent({ attributes: { int: 10 }, skills: { bluff: { bought: [4] }, sneak: { bought: [4] }, search: { bought: [4] } }, feats: [feat("training")] });
		// 12 cross-class ranks cost 24 of 16: 5 points buy 5 ranks (10 off), still 0 short at most.
		expect(over.skillPoints.bonus.used).toBe(4);
		expect(over.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.skillPointsOver");
	});

	it("makes every skill a Schemer class skill from Level 6, with 12 points, and 24 more at 10", () => {
		const schemer = CLASSES.find((doc) => doc.name === "Schemer");
		const classes = {
			operator: OPERATOR,
			schemer: { name: "Schemer", tier: "expert", vitalityDie: 8, skillPoints: 8, proficiencies: 0, classSkills: schemer.system.classSkills, table: schemer.system.table, abilities: schemer.system.abilities }
		};
		const advancement = (count) => [...Array(4).fill("operator"), ...Array(count).fill("schemer")].map((cls) => ({ class: cls, vitality: 5, attribute: "" }));
		const result = agent({ classes, advancement: advancement(6) });
		// Schemer levels 1–5 (Career Levels 5–9) keep their own class skills; 6 on, every skill.
		expect(result.levels[8].classSkills).not.toContain("acrobatics");
		expect(result.levels[9].classSkills).toContain("acrobatics");
		// Operator levels never do.
		expect(result.levels[3].classSkills).not.toContain("acrobatics");
		expect(result.skillPoints.bonus.total).toBe(12);
		expect(agent({ classes, advancement: advancement(10) }).skillPoints.bonus.total).toBe(36);
		const hyper = sourceRules(abilitySources("Schemer", 10));
		expect(ruleEffects(hyper, "check", { attribute: "int" }).effects.take10NoDouble).toBe(true);
		expect(ruleEffects(hyper, "check", { attribute: "wis" }).effects.take10NoDouble).toBeUndefined();
	});
});

describe("Unlocked Potential: the skill first (p203)", () => {
	it("finds levels that bought other ranks while the skill was short", () => {
		const levels = [{}, {}, {}];
		expect(maxFirstProblems(levels, { sneak: [4, 1, 0], notice: [0, 0, 2] }, ["sneak"])).toEqual([3]);
		expect(maxFirstProblems(levels, { sneak: [4, 1, 1], notice: [0, 0, 1] }, ["sneak"])).toEqual([]);
		// A level's raised maximum counts (Unlocked Potential's own +3).
		expect(maxFirstProblems([{ maxBonus: { sneak: 3 } }], { sneak: [4], notice: [1] }, ["sneak"])).toEqual([1]);
	});

	it("warns on the agent, and raises the skill's maximum by 3", () => {
		const held = feat("unlocked-potential", { pick: "sneak" });
		const short = agent({ skills: { sneak: { bought: [4] }, notice: { bought: [2] } }, feats: [held] });
		expect(short.skills.sneak.maxRanks).toBe(7);
		expect(short.warnings.map((entry) => entry.key)).toContain("spycraft.warnings.maxFirst");
		const full = agent({ attributes: { int: 14 }, skills: { sneak: { bought: [7] }, notice: { bought: [2] } }, feats: [held] });
		expect(full.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.maxFirst");
	});
});

describe("Depth of Study's fortes (p202)", () => {
	it("pays for fortes beyond the skill's own focuses, not for focuses", () => {
		const skills = { cultures: { bought: [], focuses: ["Western Europe"], fortes: [{ focus: "Western Europe", detail: "France" }, { focus: "Western Europe", detail: "Spain" }] } };
		const without = agent({ skills });
		expect(without.warnings.map((entry) => entry.key)).toContain("spycraft.warnings.focusesOver");
		const fortes = agent({ skills, feats: [feat("depth-of-study", { choice: "fortes" })] });
		expect(fortes.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.focusesOver");
		const focuses = { cultures: { bought: [], focuses: ["Western Europe", "Eastern Asia", "Africa"], fortes: [] } };
		const notForFocuses = agent({ skills: focuses, feats: [feat("depth-of-study", { choice: "fortes" })] });
		expect(notForFocuses.warnings.map((entry) => entry.key)).toContain("spycraft.warnings.focusesOver");
		const both = agent({ skills: focuses, feats: [feat("depth-of-study", { choice: "both" })] });
		expect(both.focusPool.total).toBe(1);
	});
});

describe("Trouble Magnet (p193)", () => {
	it("allows 1 more Subplot a copy, and asks for one always in play", () => {
		expect(agent().allowances.subplots).toBe(1);
		const result = agent({ feats: [feat("trouble-magnet"), feat("trouble-magnet", { id: "again" })] });
		expect(result.allowances.subplots).toBe(3);
		expect(result.featEffects.subplotRequired).toBe(true);
	});
});

describe("feats a class ability names for an option (CSI, Mark of a Professional, Practice Makes Perfect, p72, p77)", () => {
	it("names Examiner for each of CSI's masteries as they come", () => {
		const grants = sourceGrants(abilitySources("Field Analyst", 5));
		expect(grants.filter((grant) => grant.type === "feat").map((grant) => [grant.text, grant.featOption]))
			.toEqual([["Advanced Skill Mastery", "examiner"], ["Grand Skill Mastery", "examiner"]]);
		const inventor = sourceGrants(abilitySources("Inventor", 8)).filter((grant) => grant.type === "feat");
		expect(inventor.map((grant) => grant.featOption)).toEqual(["techie", "techie"]);
	});

	it("is met only by a feat of that name with that option, one each", () => {
		const grants = [{ type: "feat", text: "Advanced Skill Mastery", featOption: "examiner" }, { type: "feat", text: "Grand Skill Mastery", featOption: "examiner" }];
		expect(unmetFeatOptions(grants, [{ name: "Advanced Skill Mastery", choice: "techie" }]))
			.toEqual([{ name: "Advanced Skill Mastery", option: "examiner" }, { name: "Grand Skill Mastery", option: "examiner" }]);
		expect(unmetFeatOptions(grants, [{ name: "Advanced Skill Mastery", choice: "examiner" }, { name: "grand skill mastery", choice: "examiner" }])).toEqual([]);
		expect(unmetFeatOptions([{ type: "feat", text: "Favored Gear" }], [])).toEqual([]);
	});
});

describe("Field of Expertise's key skill (p86)", () => {
	it("makes the skill picked a class skill and a point a level; its insight and threat range are rules by the field (M98)", () => {
		const sources = abilitySources("Virtuoso", 3, [{ ability: "field of expertise", option: "medicine" }]);
		const totals = totalGrants(sourceGrants(sources), 3);
		expect(totals.classSkills.has("medicine")).toBe(true);
		expect(totals.insight.medicine).toBeUndefined();
		expect(ruleEffects(sourceRules(sources), "actor", {}).effects.expertField).toEqual([{ skill: "medicine", focuses: [] }]);
		// The point a level must buy the key skill's ranks (M72).
		expect(earmarkedSkillPoints(sourceRules(sources))).toEqual([{ skill: "medicine", points: 3 }]);
		expect(ruleEffects(sourceRules(sources), "actor", {}).effects.bonusSkillPoints).toBeUndefined();
		// Nothing until it's picked.
		expect(totalGrants(sourceGrants(abilitySources("Virtuoso", 1)), 1).classSkills.size).toBe(0);
	});
});

describe("the Contacts feats and Connected (p33, p203–207)", () => {
	const FILES = readdirSync(FEATS).filter((file) => /-contacts\.json$/.test(file)).map((file) => file.replace(/\.json$/, ""));

	it("give an associate-grade contact each feat favors", () => {
		expect(FILES).toHaveLength(15);
		for (const file of FILES) {
			const action = rulesOf([file]).find((rule) => rule.kind === "action");
			expect(action.contact, file).toMatchObject({ grade: "associate", favored: true });
			expect(ruleContactData(action)).toMatchObject({ base: "associate", gainedFrom: "feat", favored: true, people: [] });
		}
	});

	it("halve the summon time and cut the error range by 2 for that contact", () => {
		const plain = contactCheck({ grade: "associate", threatLevel: 3, careerLevel: 3 });
		const favored = contactCheck({ grade: "associate", threatLevel: 3, careerLevel: 3, favored: true });
		expect(favored.summonSeconds).toBe(plain.summonSeconds / 2);
		expect(favored.error).toBe(Math.max(0, plain.error - 2));
	});

	it("owe the contact until one is added from the rule", () => {
		const rules = rulesOf(["academic-contacts"]);
		expect(contactsOwed(rules, [])).toHaveLength(1);
		expect(contactsOwed(rules, [{ grantedBy: rules[0].ref }])).toHaveLength(0);
	});

	it("let Connected find a new acquaintance with a consultant each time, for 1 action die", () => {
		const connected = abilityRules("Explorer", 1).find((rule) => rule.kind === "action" && rule.contact);
		expect(connected).toMatchObject({ dice: 1, contact: { grade: "acquaintance", repeat: true, hours: "1d6" } });
		expect(contactsOwed([connected], [])).toHaveLength(0);
		expect(ruleContactData(connected)).toMatchObject({ base: "acquaintance", gainedFrom: "ability", people: [{ kind: "consultant", grade: "acquaintance" }] });
	});
});

describe("feats lent to the team (Professor, Trailblazer, Fire Team, p43, p45, p73)", () => {
	const now = { session: "4", combat: "c1" };

	it("count only in the period they were lent for", () => {
		expect(lentInForce(null, now)).toBe(true);
		expect(lentInForce({ per: "session", until: "4" }, now)).toBe(true);
		expect(lentInForce({ per: "session", until: "3" }, now)).toBe(false);
		expect(lentInForce({ per: "combat", until: "c0" }, now)).toBe(false);
	});

	it("count a combat's feats while that combat runs, whichever combat is viewed (p73)", () => {
		expect(lentInForce({ per: "combat", until: "c0" }, now, ["c0", "c1"])).toBe(true);
		expect(lentInForce({ per: "combat", until: "c1" }, now, ["c0"])).toBe(false);
		expect(lentInForce({ per: "combat", until: "" }, { ...now, combat: "" }, [])).toBe(false);
		// Session feats still go by the session.
		expect(lentInForce({ per: "session", until: "3" }, now, ["c0"])).toBe(false);
		const held = [{ id: "y", name: "Autofire Mastery", lent: { per: "combat", until: "c0" } }];
		expect(lendPlan(held, ["Autofire Mastery"], now, ["c0", "c1"])).toEqual({ give: [], kept: ["Autofire Mastery"], stale: [] });
	});

	it("lend a tree's feats held for good, once each", () => {
		const feats = [
			{ id: "a", name: "Examiner", tree: "basicSkill" },
			{ id: "b", name: "Techie", tree: "basicSkill", held: "temporary" },
			{ id: "c", name: "Scholar", tree: "basicSkill", lent: { per: "session", until: "4" } },
			{ id: "d", name: "Arctic Training", tree: "terrain" }
		];
		expect(lendableFeats(feats, "basicSkill").map((entry) => entry.id)).toEqual(["a"]);
		expect(lendableFeats(feats, "terrain").map((entry) => entry.id)).toEqual(["d"]);
	});

	it("skip feats the borrower holds, and clear their lent copies that ran out", () => {
		const held = [
			{ id: "x", name: "Autofire Basics" },
			{ id: "y", name: "Autofire Mastery", lent: { per: "combat", until: "c0" } }
		];
		expect(lendPlan(held, ["Autofire Basics", "Autofire Mastery"], now)).toEqual({ give: ["Autofire Mastery"], kept: ["Autofire Basics"], stale: ["y"] });
	});

	it("lend Autofire Basics from Level 4 and Autofire Mastery from Level 8", () => {
		expect(ruleEffects(abilityRules("Grunt", 3), "actor", {}).effects.combatFeats).toBeUndefined();
		expect(ruleEffects(abilityRules("Grunt", 4), "actor", {}).effects.combatFeats).toEqual(["Autofire Basics"]);
		expect(ruleEffects(abilityRules("Grunt", 8), "actor", {}).effects.combatFeats).toEqual(["Autofire Basics", "Autofire Mastery"]);
	});

	it("let the Scientist and Scout lend up to their starting action dice once a session", () => {
		const professor = abilityRules("Scientist", 1, { startingDice: 3 }).find((rule) => rule.lend);
		expect(professor).toMatchObject({ kind: "action", max: 3, lend: { tree: "basicSkill" }, uses: { per: "session", max: 1 } });
		const trailblazer = abilityRules("Scout", 1, { startingDice: 4 }).find((rule) => rule.lend);
		expect(trailblazer).toMatchObject({ max: 4, lend: { tree: "terrain" } });
	});
});

describe("1,000 Faces (p35)", () => {
	it("adds personas as many times a mission as the starting action dice", () => {
		const persona = abilityRules("Faceman", 1, { startingDice: 3 }).find((rule) => rule.kind === "action" && rule.key === "thousandFaces");
		expect(persona.uses).toEqual({ per: "mission", max: 3 });
	});
});
