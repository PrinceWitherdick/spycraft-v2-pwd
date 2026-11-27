import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityClassSkills, abilityClassSkillsAt, isAbilityClassSkill } from "../../module/rules/ability-class-skills.js";
import { deriveAgent } from "../../module/rules/agent.js";

const DIR = fileURLToPath(new URL("../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** A class as deriveAgent takes it, from its pack file, with options picked. */
function classInput(name, picks = []) {
	const { system } = CLASSES.find((doc) => doc.name === name);
	return {
		name, tier: system.tier, vitalityDie: system.vitalityDie, skillPoints: system.skillPoints, proficiencies: system.proficiencies,
		classSkills: system.classSkills, coreAbility: system.coreAbility, table: system.table, abilities: system.abilities, picks
	};
}

const run = (...spans) => spans.flatMap(([cls, count]) => Array.from({ length: count }, () => ({ class: cls, vitality: 5, attribute: "" })));

function agent({ classes, advancement, skills = {} }) {
	const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
	return deriveAgent({
		attributes: Object.fromEntries(Object.entries(scores).map(([key, base]) => [key, { base, bonus: 0 }])),
		advancement, classes, grants: [], skills, feats: [],
		wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 }, interestsTaken: 0, xp: 0
	});
}

const pick = (ability, ...options) => options.map((option) => ({ ability, option }));
const VERSATILITY = pick("versatility", "bluff", "sneak", "computers", "medicine", "security");

describe("Versatility's class skills are the Pointman's, from the level they came (p41, p66)", () => {
	const classes = { soldier: classInput("Soldier"), pointman: classInput("Pointman", VERSATILITY) };

	it("doesn't price a Soldier 1–4 / Pointman 5's Soldier levels", () => {
		const result = agent({ classes, advancement: run(["soldier", 4], ["pointman", 1]) });
		for (const row of result.levels.slice(0, 4)) expect(row.classSkills).not.toContain("bluff");
		expect(result.levels[4].classSkills).toEqual(expect.arrayContaining(["bluff", "sneak", "computers", "medicine"]));
		// The fifth skill comes at Pointman Level 5.
		expect(result.levels[4].classSkills).not.toContain("security");
	});

	it("charges the Soldier levels' points 2 a rank, and the Pointman level's 1 (p66)", () => {
		const soldier = agent({ classes, advancement: run(["soldier", 4], ["pointman", 1]), skills: { bluff: { bought: [4, 0, 0, 0, 0], misc: 0 } } });
		const pointman = agent({ classes, advancement: run(["soldier", 4], ["pointman", 1]), skills: { bluff: { bought: [0, 0, 0, 0, 4], misc: 0 } } });
		expect(soldier.skillPoints.spent - pointman.skillPoints.spent).toBe(4);
	});

	it("adds the fifth skill at Pointman Level 5, and never to a later Soldier level's own", () => {
		const result = agent({ classes, advancement: run(["pointman", 5], ["soldier", 1]) });
		expect(result.levels[3].classSkills).not.toContain("security");
		expect(result.levels[4].classSkills).toContain("security");
		expect(result.levels[5].classSkills).not.toContain("bluff");
		expect(result.levels[5].classSkills).not.toContain("security");
	});
});

describe("By Any Means' class skills are the Advocate's (p32)", () => {
	it("comes at Advocate Levels 4 and 8, one pick each", () => {
		const classes = { advocate: classInput("Advocate", pick("by any means", "sneak", "athletics")), soldier: classInput("Soldier") };
		const result = agent({ classes, advancement: run(["advocate", 8], ["soldier", 1]) });
		expect(result.levels[2].classSkills).not.toContain("sneak");
		expect(result.levels[3].classSkills).toContain("sneak");
		expect(result.levels[6].classSkills).not.toContain("athletics");
		expect(result.levels[7].classSkills).toContain("athletics");
		expect(result.levels[8].classSkills).not.toContain("sneak");
	});

	it("is the taking class's when a Pointman picks it as a cross-class ability, from that pick (p42)", () => {
		const picks = [...VERSATILITY.slice(0, 4), ...pick("cross-class ability", "advocate: by any means"), ...pick("advocate: by any means", "survival")];
		const classes = { pointman: classInput("Pointman", picks), soldier: classInput("Soldier") };
		const result = agent({ classes, advancement: run(["pointman", 6], ["soldier", 1]) });
		expect(result.levels[4].classSkills).not.toContain("survival");
		expect(result.levels[5].classSkills).toContain("survival");
		// Soldier has Survival of its own; Sneak shows the Pointman's Versatility skills stay off the Soldier level.
		expect(result.levels[6].classSkills).not.toContain("sneak");
	});
});

describe("the Virtuoso's are class skills for every class, from the Career Level they came (p87)", () => {
	it("counts Field of Expertise from Virtuoso 1 and Versatility from Virtuoso 2, in later Soldier levels too", () => {
		const picks = [...pick("field of expertise", "athletics"), ...pick("versatility", "sneak", "bluff")];
		const classes = { soldier: classInput("Soldier"), virtuoso: classInput("Virtuoso", picks) };
		const result = agent({ classes, advancement: run(["soldier", 4], ["virtuoso", 2], ["soldier", 1]) });
		// Athletics is a Soldier skill; check Bluff and Sneak, and Field of Expertise through an earlier level.
		for (const row of result.levels.slice(0, 5)) expect(row.classSkills).not.toContain("sneak");
		expect(result.levels[5].classSkills).toEqual(expect.arrayContaining(["sneak", "bluff"]));
		expect(result.levels[6].classSkills).toEqual(expect.arrayContaining(["sneak", "bluff"]));
	});

	it("gives the key skill from the Career Level of Virtuoso 1", () => {
		const skills = abilityClassSkills([{ type: "classSkill", key: "sneak", everyClass: true, source: "ability:virtuoso:field of expertise" }],
			{ virtuoso: classInput("Virtuoso", pick("field of expertise", "sneak")) }, run(["soldier", 4], ["virtuoso", 1]));
		expect(skills).toEqual([{ skill: "sneak", classId: "virtuoso", classLevel: 1, careerLevel: 5, everyClass: true }]);
		expect(abilityClassSkillsAt(skills, { careerLevel: 4, classId: "soldier", classLevel: 4 })).toEqual([]);
		expect(abilityClassSkillsAt(skills, { careerLevel: 6, classId: "soldier", classLevel: 5 })).toEqual(["sneak"]);
	});
});

describe("abilityClassSkills", () => {
	it("leaves origin and feat grants, and an unchosen pick, to the global grants (p22)", () => {
		expect(isAbilityClassSkill({ type: "classSkill", key: "bluff", source: "feat:x" })).toBe(false);
		expect(isAbilityClassSkill({ type: "classSkill", key: "bluff" })).toBe(false);
		expect(isAbilityClassSkill({ type: "classSkill", key: "any", source: "ability:a:b" })).toBe(false);
		expect(isAbilityClassSkill({ type: "classSkill", key: "bluff", source: "ability:a:b" })).toBe(true);
	});

	it("reads each Versatility pick's class level from the table's count (p41)", () => {
		const grants = ["bluff", "security"].map((key) => ({ type: "classSkill", key, option: key, source: "ability:pointman:versatility" }));
		const skills = abilityClassSkills(grants, { pointman: classInput("Pointman", VERSATILITY) }, run(["soldier", 4], ["pointman", 5]));
		expect(skills.map(({ skill, classLevel, careerLevel }) => [skill, classLevel, careerLevel])).toEqual([["bluff", 1, 5], ["security", 5, 9]]);
		expect(abilityClassSkillsAt(skills, { careerLevel: 5, classId: "pointman", classLevel: 1 })).toEqual(["bluff"]);
		expect(abilityClassSkillsAt(skills, { careerLevel: 4, classId: "soldier", classLevel: 4 })).toEqual([]);
	});
});
