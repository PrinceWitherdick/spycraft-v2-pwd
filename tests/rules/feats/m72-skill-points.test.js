/**
 * M72: skill points and picks. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../../module/rules/agent.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { creationSteps } from "../../../module/rules/creation.js";
import { heldAbilities, sourceRules } from "../../../module/rules/feat-rules.js";
import { extremeChoices, extremeTies } from "../../../module/rules/grants.js";
import {
	distributeRanks, earmarkedSkillPoints, levelSpending, pairedRanks, rankCost, ranksCost, spendSkillPoints
} from "../../../module/rules/skills.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");
const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const featDoc = (file) => JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));
const classDoc = (name) => CLASSES.find((doc) => doc.name === name);

/** One class's abilities as rule sources at a class level, with options picked. */
function abilityRules(name, level, picks = []) {
	const doc = classDoc(name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }));
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);

/** A plain base class with easy numbers: 4 points a level, Notice its only class skill. */
const table = (length) => Array.from({ length }, () => ({ bab: 0, fortitude: 0, reflex: 0, will: 0, defense: 0, initiative: 0, wealth: 0, gear: "", abilities: "" }));
const OPERATOR = { name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 4, proficiencies: 4, classSkills: ["notice"], table: table(20) };

/** A class from the packs, as deriveAgent takes it. */
const packClass = (name) => {
	const doc = classDoc(name);
	return { name, tier: doc.system.tier, vitalityDie: doc.system.vitalityDie, skillPoints: doc.system.skillPoints, proficiencies: doc.system.proficiencies,
		classSkills: doc.system.classSkills, table: doc.system.table, abilities: doc.system.abilities, picks: [] };
};

/** A feat as deriveAgent takes it, from its pack file. */
function feat(file, { id = file, choice = "", grants } = {}) {
	const doc = featDoc(file);
	return { id, name: doc.name, tree: doc.system.tree, requirements: [], waived: true, held: "permanent", grants: grants ?? doc.system.grants ?? [], rules: doc.system.rules ?? [], choice, pick: "" };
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

describe("Well-Rounded: ranks 1–3 in any skill cost 1 point (p203)", () => {
	it("prices a cross-class skill's first 3 ranks at 1", () => {
		expect(rankCost(false, 1, 3)).toBe(1);
		expect(rankCost(false, 3, 3)).toBe(1);
		expect(rankCost(false, 4, 3)).toBe(2);
		expect(rankCost(true, 9, 0)).toBe(1);
		expect(ranksCost(5, 0, false, 3)).toBe(7);
		expect(ranksCost(2, 2, false, 3)).toBe(3);
		expect(ranksCost(2, 3, false, 3)).toBe(4);
		expect(ranksCost(2, 0, false)).toBe(4);
	});

	it("gives the feat's 3, and leaves no note", () => {
		expect(effectsOf(rulesOf(["well-rounded"]), "actor", {}).cheapRanks).toBe(3);
		expect(notes(rulesOf(["well-rounded"]))).toEqual([]);
	});

	it("spends a level's points at those prices, over the levels in turn", () => {
		const levels = [{ budget: 4, classSkills: [] }, { budget: 4, classSkills: [] }];
		const result = spendSkillPoints({ levels, bought: { bluff: [2, 2] }, cheapRanks: 3 });
		// Level 1: ranks 1–2 at 1. Level 2: rank 3 at 1, rank 4 at 2.
		expect(result.levels.map((level) => level.spent)).toEqual([2, 3]);
		expect(levelSpending({ levels, bought: { bluff: [2, 2] }, index: 1, cheapRanks: 3 }).spent).toBe(3);
		expect(levelSpending({ levels, bought: { bluff: [2] }, index: 0, cheapRanks: 3 }).skills.bluff.cost).toBe(1);
		expect(levelSpending({ levels, bought: { bluff: [3] }, index: 0, cheapRanks: 3 }).skills.bluff.cost).toBe(2);
	});

	it("prices only the ranks bought once the feat is held (F-196)", () => {
		const levels = [{ budget: 4, classSkills: [] }, { budget: 4, classSkills: [] }];
		// Taken at Level 2: Level 1's ranks cost 2 each, Level 2's third rank 1.
		expect(spendSkillPoints({ levels, bought: { bluff: [2, 1] }, cheapRanks: 3, cheapFrom: 2 }).levels.map((level) => level.spent)).toEqual([4, 1]);
		const taken = agent({ levels: 2, skills: { bluff: { bought: [2, 1] } }, feats: [{ ...feat("well-rounded"), takenAt: 2 }] });
		const always = agent({ levels: 2, skills: { bluff: { bought: [2, 1] } }, feats: [feat("well-rounded")] });
		expect(taken.skillPoints.spent - always.skillPoints.spent).toBe(2);
	});

	it("buys cheap ranks first when ranks are spread over levels again", () => {
		const levels = [{ budget: 3, classSkills: [] }];
		expect(distributeRanks({ totals: { bluff: 3 }, levels, cheapRanks: 3 })).toEqual({ bluff: [3] });
		// Without the feat, 3 points buy 1 cross-class rank, and the rest goes over at the last level.
		expect(distributeRanks({ totals: { bluff: 3 }, levels }).bluff).toEqual([3]);
		expect(spendSkillPoints({ levels, bought: { bluff: [3] } }).levels[0].remaining).toBe(-3);
	});

	it("prices an agent's cross-class ranks so, and the next rank's cost", () => {
		// Level 1 has 4 × 4 = 16 points: 4 cheap cross-class ranks cost 4, not 8.
		const result = agent({ skills: { bluff: { bought: [3] }, sneak: { bought: [1] } }, feats: [feat("well-rounded")] });
		expect(result.levels[0].skillRemaining).toBe(12);
		expect(result.skills.bluff.cost).toBe(2);
		expect(result.skills.sneak.cost).toBe(1);
		const without = agent({ skills: { bluff: { bought: [3] }, sneak: { bought: [1] } } });
		expect(without.levels[0].skillRemaining).toBe(8);
	});
});

describe("points for one skill (Field of Expertise p86, Plausible Deniability p76)", () => {
	it("pay that skill's ranks, a point for a point, earliest level first", () => {
		const levels = [{ budget: 4, classSkills: ["notice"] }, { budget: 4, classSkills: ["notice"] }];
		const result = spendSkillPoints({ levels, bought: { notice: [4, 2], bluff: [0, 1] }, earmarked: [{ skill: "notice", points: 5 }] });
		// Level 1's 4 Notice ranks take 4, and level 2's first Notice rank the last.
		expect(result.levels.map((level) => level.remaining)).toEqual([4, 1]);
		expect(result.earmarked).toEqual([{ skill: "notice", total: 5, used: 5 }]);
		expect(result.budget).toBe(13);
		expect(result.spent).toBe(13 - 5);
	});

	it("never pay for another skill, and wait for the skill's ranks", () => {
		const levels = [{ budget: 4, classSkills: ["notice"] }];
		const result = spendSkillPoints({ levels, bought: { bluff: [3] }, earmarked: [{ skill: "notice", points: 2 }] });
		expect(result.levels[0].remaining).toBe(-2);
		expect(result.overspent).toEqual([1]);
		expect(result.earmarked).toEqual([{ skill: "notice", total: 2, used: 0 }]);
	});

	it("pay 2 for a cross-class rank", () => {
		const levels = [{ budget: 0, classSkills: [] }];
		const result = spendSkillPoints({ levels, bought: { bureaucracy: [2] }, earmarked: [{ skill: "bureaucracy", points: 3 }] });
		expect(result.levels[0].remaining).toBe(-1);
		expect(result.earmarked[0].used).toBe(3);
	});

	it("give the Virtuoso a point a class level for the key skill picked", () => {
		const rules = abilityRules("Virtuoso", 4, [{ ability: "field of expertise", option: "science" }]);
		expect(earmarkedSkillPoints(rules)).toEqual([{ skill: "science", points: 4 }]);
		expect(notes(rules).some((text) => /extra point/.test(text))).toBe(false);
		expect(earmarkedSkillPoints(abilityRules("Virtuoso", 4))).toEqual([]);
	});

	it("give the Illuminatus a Bureaucracy point a class level", () => {
		expect(earmarkedSkillPoints(abilityRules("Illuminatus", 3))).toEqual([{ skill: "bureaucracy", points: 3 }]);
		expect(notes(abilityRules("Illuminatus", 1)).join(" ")).not.toMatch(/skill point/);
	});

	it("count on the agent, only for that skill", () => {
		const classes = { operator: OPERATOR, illuminatus: packClass("Illuminatus") };
		const advancement = [...Array(5).fill("operator"), "illuminatus", "illuminatus"].map((cls) => ({ class: cls, vitality: 5, attribute: "" }));
		const bought = { bureaucracy: [0, 0, 0, 0, 0, 2] };
		const result = agent({ classes, advancement, skills: { bureaucracy: { bought: bought.bureaucracy } } });
		expect(result.skillPoints.earmarked).toEqual([{ skill: "bureaucracy", total: 2, used: 2 }]);
	});
});

describe("Talented: a rank in one skill gives one in the other (p203)", () => {
	it("pairs each Basic Skill feat's skills, by the option picked", () => {
		expect(effectsOf(rulesOf(["talented"], { choices: { talented: "observer" } }), "actor", {}).pairedSkills).toEqual([["notice", "search"]]);
		expect(notes(rulesOf(["talented"]))).toEqual([]);
		const doc = featDoc("talented");
		expect(doc.system.rules.filter((rule) => rule.key === "pairedSkills")).toHaveLength(doc.system.options.length);
	});

	it("gives each skill the other's bought ranks, up to its maximum", () => {
		const max = () => 4;
		expect(pairedRanks({ notice: 3, search: 2 }, [["notice", "search"]], max)).toEqual({ notice: 4, search: 4 });
		expect(pairedRanks({ notice: 1 }, [["notice", "search"]], max)).toEqual({ notice: 1, search: 1 });
		const held = { notice: 1 };
		expect(pairedRanks(held, [], max)).toBe(held);
	});

	it("counts only the ranks bought once the feat is held (F-196)", () => {
		const max = () => 10;
		const since = { notice: [4, 2], search: [0, 0] };
		const boughtSince = (key, level) => since[key].slice(level - 1).reduce((sum, ranks) => sum + ranks, 0);
		expect(pairedRanks({ notice: 6, search: 0 }, [["notice", "search", 2]], max, boughtSince)).toEqual({ notice: 6, search: 2 });
		// Taken at Level 3, Computers' 8 ranks from before give Electronics none.
		const result = agent({ levels: 3, skills: { computers: { bought: [4, 4, 0] } }, feats: [{ ...feat("talented", { choice: "techie" }), takenAt: 3 }] });
		expect(result.skills.electronics.ranks).toBe(0);
		const before = agent({ levels: 3, skills: { computers: { bought: [4, 4, 0] } }, feats: [feat("talented", { choice: "techie" })] });
		expect(before.skills.electronics.ranks, "taken at an unknown level, every rank counts").toBe(6);
	});

	it("raises both skills' result caps by 5 past 60, with no limit (p203; F-192)", () => {
		const bought = [4, ...Array(19).fill(1)];
		const cap = (feats) => agent({ levels: 20, skills: { bluff: { bought } }, feats }).skills.bluff.resultCap;
		expect(cap([])).toBe(60);
		expect(cap([feat("talented", { choice: "actor" })])).toBe(65);
	});

	it("shows on the agent's ranks without costing points", () => {
		const result = agent({ skills: { notice: { bought: [3] } }, feats: [feat("talented", { choice: "observer" })] });
		expect(result.skills.notice.ranks).toBe(3);
		expect(result.skills.search.ranks).toBe(3);
		expect(result.skills.search.classSkill).toBe(true);
		expect(result.levels[0].skillRemaining).toBe(13);
	});
});

describe("I Can Swim: skill points banked for a check (p202)", () => {
	it("is a rule, not a note", () => {
		expect(effectsOf(rulesOf(["i-can-swim"]), "actor", {}).bankSkillPoints).toBe(true);
		expect(notes(rulesOf(["i-can-swim"]))).toEqual([]);
	});

	it("banks the latest level's points, and only an earlier level's leftovers warn", () => {
		const one = agent({ skills: { notice: { bought: [1] } }, feats: [feat("i-can-swim")] });
		expect(one.skillPoints.banked).toBe(15);
		expect(one.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.bankedUnspent");
		const two = agent({ levels: 2, skills: { notice: { bought: [1, 4] } }, feats: [feat("i-can-swim")] });
		expect(two.skillPoints.banked).toBe(0);
		expect(two.warnings.find((entry) => entry.key === "spycraft.warnings.bankedUnspent")?.data).toEqual({ levels: "1" });
		expect(agent({ skills: { notice: { bought: [1] } } }).skillPoints.banked).toBeNull();
	});

	it("doesn't ask the builder to spend them", () => {
		const banked = agent({ feats: [feat("i-can-swim")] });
		const plain = agent();
		const asks = (values) => creationSteps({ agent: values, name: "A", talent: true, specialty: true }).confirm.map((issue) => issue.key);
		expect(asks(plain)).toContain("spycraft.builder.issues.skillPointsUnspent");
		expect(asks(banked)).not.toContain("spycraft.builder.issues.skillPointsUnspent");
	});
});

describe("Candidate: the player breaks a tie (p210)", () => {
	const scores = { str: 8, dex: 8, con: 8, int: 14, wis: 10, cha: 15 };

	it("lists the attributes tied for each grant, after the earlier one's", () => {
		expect(extremeTies("lowest", scores)).toEqual(["str", "dex", "con"]);
		const grants = featDoc("candidate").system.grants.map((grant, index) => (index === 0 ? { ...grant, choice: "con" } : grant));
		expect([...extremeChoices(grants, scores)]).toEqual([[0, ["str", "dex", "con"]], [1, ["str", "dex"]]]);
	});

	it("raises the tied attributes picked, and leaves no note", () => {
		const grants = featDoc("candidate").system.grants.map((grant, index) => ({ ...grant, choice: ["con", "dex"][index] }));
		const result = agent({ attributes: scores, feats: [feat("candidate", { grants })] });
		expect([result.attributes.str.value, result.attributes.dex.value, result.attributes.con.value]).toEqual([8, 9, 9]);
		expect(notes(rulesOf(["candidate"]))).toEqual([]);
	});

	it("ignores a pick that isn't tied for the lowest", () => {
		const grants = featDoc("candidate").system.grants.map((grant) => ({ ...grant, choice: "cha" }));
		const result = agent({ attributes: scores, feats: [feat("candidate", { grants })] });
		expect([result.attributes.str.value, result.attributes.dex.value, result.attributes.cha.value]).toEqual([9, 9, 15]);
	});
});

describe("Everyday Genius: a Basic Skill feat until the session ends (p202)", () => {
	it("takes a temporary feat of the tree for the session", () => {
		const [borrow] = rulesOf(["everyday-genius"]).filter((rule) => rule.kind === "action");
		expect(borrow.temporaryFeat).toEqual({ tree: "basicSkill", per: "session" });
		expect(borrow.uses.per).toBe("mission");
		expect(notes(rulesOf(["everyday-genius"]))).toEqual([]);
	});
});
