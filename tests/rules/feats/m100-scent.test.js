/**
 * M100: the nose knows. Everyone's scent range (p352), the options that raise it so smell serves as eyes and ears
 * (Night Training, p209; Keen Senses, p45, p48; improved scent, p450), and detecting someone by smell alone. Each rule
 * is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../../module/rules/agent.js";
import { abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { deriveNpc } from "../../../module/rules/npc.js";
import { SCENT_PER_WIS, perceives, scentRange, scentSenses, smells } from "../../../module/rules/senses.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const classDoc = (file) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8"));

/** A class ability's rules, as a character holding it with the options given would have them. */
function abilityRules(file, name, options = []) {
	const definition = classDoc(file).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral: 1, classLevel: 10, gained: 1, cell: {}, optionCount: {} })], {});
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note");

const operator = {
	name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 2, classSkills: ["notice"],
	table: Array.from({ length: 20 }, (_, index) => ({
		bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 1, gear: "", abilities: ""
	}))
};

/** A made-up agent with Wis 12, holding the feats given (their data from the packs). */
function agent(featFiles = []) {
	const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
	const feats = featFiles.map((file) => {
		const doc = JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));
		return {
			id: file, name: doc.name, tree: doc.system.tree, grants: doc.system.grants, rules: doc.system.rules, requirements: [], choice: "", pick: ""
		};
	});
	return deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: key === "wis" ? 12 : 10, bonus: 0 }])),
		advancement: [{ class: "operator", vitality: 5, attribute: "" }],
		classes: { operator },
		grants: [],
		feats,
		skills: {},
		wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 },
		interestsTaken: 0,
		xp: 0
	});
}

const START = { weapon: [1, 0, 0, 0, 0], gear: [1, 0, 0, 0, 0], vehicle: [0, 0, 0, 0, 0], ammo: 0 };
const GRADES = { initiative: 4, attack: 4, defense: 6, resilience: 5, damageSave: 5, vitality: 3, competence: 1, wealth: 0 };
const guard = { category: "standard", threatLevel: 5, grades: GRADES, qualities: [], skilled: [], equipment: START };

describe("M100 the packs: no scent notes left", () => {
	it("gives Night Training a 3 × Wis scent range in place of its note, and every rule passes", () => {
		const rules = rulesOf(["night-training"]);
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", {}).scentPerWis).toBe(3);
		for (const rule of rules) expect(ruleProblems(rule), rule.id).toEqual([]);
	});

	it("leaves the Scout's and Sleuth's Keen Senses its 20 ft. on every sense and no note (p45, p48)", () => {
		for (const [file, name] of [["scout", "Huntsman"], ["sleuth", "It's Elementary"]]) {
			const rules = abilityRules(file, name, ["keenSenses"]);
			expect(rules.filter((rule) => rule.option === "keenSenses" && rule.kind === "note"), file).toEqual([]);
			expect(ruleEffects(rules, "actor", {}).effects.senseFeet, file).toBe(20);
		}
		// It's Elementary's officers are still the GC's.
		expect(notes(abilityRules("sleuth", "It's Elementary", ["keenSenses"])).map((rule) => rule.option)).not.toContain("keenSenses");
	});

	it("checks a scentPerWis effect", () => {
		expect(ruleProblems({ id: "x", kind: "effect", key: "scentPerWis", value: 3, name: "X" })).toEqual([]);
	});
});

describe("M100 the scent range (p352)", () => {
	it("is Wis × 1 ft. for everyone, and keen only once an option raises it", () => {
		expect(SCENT_PER_WIS).toBe(1);
		expect(scentRange({ wis: 12 })).toEqual({ feet: 12, keen: false });
		// Night Training: 3 ft. × Wis (p209).
		expect(scentRange({ wis: 12, perWis: 3 })).toEqual({ feet: 36, keen: true });
		// Keen Senses: 20 ft. more (p45).
		expect(scentRange({ wis: 12, extra: 20 })).toEqual({ feet: 32, keen: true });
		expect(scentRange({ wis: 12, perWis: 3, extra: 20 })).toEqual({ feet: 56, keen: true });
		// Improved scent: Wis × 10 ft. (p450).
		expect(scentRange({ wis: 8, perWis: 10 })).toEqual({ feet: 80, keen: true });
		// Less than everyone's counts as everyone's.
		expect(scentRange({ wis: 12, perWis: 0.5 })).toEqual({ feet: 12, keen: false });
		expect(scentSenses({ feet: 36, keen: true })).toEqual({ scent: 36, keenScent: true });
	});

	it("is an agent's derived sense, raised by Night Training", () => {
		expect(agent().senses).toMatchObject({ scent: 12, keenScent: false });
		expect(agent(["night-training"]).senses).toMatchObject({ scent: 36, keenScent: true });
	});

	it("is an NPC's, Wis × 10 ft. with improved scent (p450)", () => {
		const plain = deriveNpc(guard);
		const wis = plain.attributes.wis.value;
		expect(plain.senses).toMatchObject({ scent: wis, keenScent: false });
		const keen = deriveNpc({ ...guard, qualities: [{ key: "improvedScent", rank: 1, choice: "" }] });
		expect(keen.senses).toMatchObject({ scent: wis * 10, keenScent: true });
	});
});

describe("M100 detecting by smell alone (p352, p45)", () => {
	it("reaches only within the keen range, with no wall that stops sound", () => {
		expect(smells({ scent: 36, feet: 35 })).toBe(true);
		expect(smells({ scent: 36, feet: 36 })).toBe(true);
		expect(smells({ scent: 36, feet: 40 })).toBe(false);
		expect(smells({ scent: 36, feet: 5, walled: true })).toBe(false);
		expect(smells({ scent: 0, feet: 5 })).toBe(false);
		expect(smells({ scent: 36, feet: null })).toBe(false);
	});

	it("counts as perceiving someone the eyes and ears miss", () => {
		const blindDeaf = { blind: true, deaf: true, feet: 20, visual: 120, hearing: 60 };
		expect(perceives(blindDeaf)).toBe(false);
		expect(perceives({ ...blindDeaf, scent: 36 })).toBe(true);
		expect(perceives({ ...blindDeaf, scent: 36, feet: 40 })).toBe(false);
		// Invisible or hidden behind a wall that blocks sight only: smelled still.
		expect(perceives({ unseen: true, deaf: true, sightWalled: true, feet: 10, visual: 120, hearing: 60, scent: 32 })).toBe(true);
		expect(perceives({ unseen: true, deaf: true, soundWalled: true, feet: 10, visual: 120, hearing: 60, scent: 32 })).toBe(false);
	});
});
