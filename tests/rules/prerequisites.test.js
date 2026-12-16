import { describe, expect, it } from "vitest";
import {
	checkPrerequisites,
	featChain,
	featMatches,
	featsReferenced,
	parsePrerequisites,
	referencedFeats,
	sameOption
} from "../../module/rules/prerequisites.js";

describe("parsePrerequisites (p66, p173)", () => {
	it("reads each kind of term", () => {
		const terms = parsePrerequisites(
			"Str 13, BAB +6, BDB +2, Career Level 9, Sense Motive 3, Science (Genetics) 3, Drive focus (air), "
			+ "Proficiency (Exotic Edged), Lifestyle 3, 2 Unarmed Combat feats, Sneak Attack 1, Cleave Basics"
		);
		expect(terms.map(({ text: _text, ...term }) => term)).toEqual([
			{ type: "attribute", key: "str", value: 13 },
			{ type: "bab", value: 6 },
			{ type: "defense", value: 2 },
			{ type: "careerLevel", value: 9, only: false },
			{ type: "skill", key: "senseMotive", value: 3 },
			{ type: "skill", key: "science", value: 3, focus: "Genetics" },
			{ type: "focus", key: "drive", value: "air" },
			{ type: "proficiency", key: "exoticEdged" },
			{ type: "lifestyle", value: 3 },
			{ type: "featCount", key: "unarmedCombat", value: 2 },
			{ type: "sneakAttack", value: 1 },
			{ type: "feat", name: "Cleave Basics" }
		]);
	});

	it("keeps each term's text for the sheet", () => {
		expect(parsePrerequisites(" BAB +3 ,  Tactics 4 ").map((term) => term.text)).toEqual(["BAB +3", "Tactics 4"]);
	});

	it("reads full attribute names and creation-only feats", () => {
		expect(parsePrerequisites("Intelligence 15")[0]).toMatchObject({ type: "attribute", key: "int", value: 15 });
		expect(parsePrerequisites("Career Level 1 only")[0]).toMatchObject({ type: "careerLevel", value: 1, only: true });
	});

	it("reads a choice between two terms", () => {
		const [term] = parsePrerequisites("Mechanics 4 or Science 4");
		expect(term.type).toBe("any");
		expect(term.options.map((option) => option.key)).toEqual(["mechanics", "science"]);
	});

	it("keeps a feat named with \"or\" whole", () => {
		expect(parsePrerequisites("All or Nothing")).toMatchObject([{ type: "feat", name: "All or Nothing" }]);
	});

	it("is empty for no prerequisites", () => {
		expect(parsePrerequisites("")).toEqual([]);
		expect(parsePrerequisites(undefined)).toEqual([]);
	});
});

describe("checkPrerequisites", () => {
	const facts = {
		attributes: { str: 14, dex: 12, con: 10, int: 16, wis: 10, cha: 8 },
		bab: 6,
		defense: 2,
		careerLevel: 7,
		skills: { tactics: { ranks: 5 }, science: { ranks: 4, focuses: ["Genetics"] }, drive: { ranks: 2, focuses: ["Rotary-Wing Aircraft"] } },
		proficiencies: ["handgun"],
		lifestyle: 2,
		feats: [{ name: "Cleave Basics", tree: "meleeCombat" }, { name: "Advanced Skill Mastery (Hustler)", tree: "advancedSkill" }]
	};
	const check = (text) => checkPrerequisites(parsePrerequisites(text), facts);

	it("passes what the agent has", () => {
		expect(check("Str 13, BAB +6, BDB +2, Career Level 6, Tactics 5, Science (Genetics) 3, Proficiency (Handgun), Cleave Basics"))
			.toMatchObject({ met: true, unmet: [], unknown: [] });
	});

	it("lists what the agent lacks", () => {
		expect(check("Str 15, BAB +6, Tactics 6, Lifestyle 3, Proficiency (Rifle), Cleave Mastery")).toMatchObject({
			met: false,
			unmet: ["Str 15", "Tactics 6", "Lifestyle 3", "Proficiency (Rifle)", "Cleave Mastery"],
			unknown: []
		});
	});

	it("needs the named focus for a skill with one", () => {
		expect(check("Science (Pharmacology) 3").met).toBe(false);
	});

	it("matches a Drive focus by the kind of vehicle", () => {
		expect(check("Drive focus (air)").met).toBe(true);
		expect(check("Drive focus (water)").met).toBe(false);
	});

	it("counts feats in a tree", () => {
		expect(check("1 Melee Combat feat").met).toBe(true);
		expect(check("2 Melee Combat feats").met).toBe(false);
	});

	it("matches any parenthetical for (any)", () => {
		expect(check("Advanced Skill Mastery (any)").met).toBe(true);
		expect(check("Grand Skill Mastery (any)").met).toBe(false);
	});

	it("meets a feat named with its option by the feat held with that option chosen (Electronic Warrior, p199)", () => {
		const held = (choice) => checkPrerequisites(parsePrerequisites("Extra Gear (Electronics)"), { ...facts, feats: [{ name: "Extra Gear", tree: "gear", choice }] });
		expect(held("electronics").met).toBe(true);
		expect(held("security").met).toBe(false);
		expect(held("").met).toBe(false);
		// One carrying the option in its own name still counts.
		expect(checkPrerequisites(parsePrerequisites("Extra Gear (Electronics)"), { ...facts, feats: [{ name: "Extra Gear (Electronics)", tree: "gear" }] }).met).toBe(true);
	});

	it("accepts either side of a choice", () => {
		expect(check("Mechanics 4 or Science 4").met).toBe(true);
		expect(check("Mechanics 4 or Tactics 6").met).toBe(false);
	});

	it("reports a Career Level 1 only feat held later, taken at an unknown level, as unknown", () => {
		expect(check("Career Level 1 only")).toMatchObject({ met: true, unmet: [], unknown: ["Career Level 1 only"] });
	});

	it("checks Career Level 1 only against the level the feat is taken at (p192, p210; F-134)", () => {
		const at = (takenAt) => checkPrerequisites(parsePrerequisites("Career Level 1 only"), { ...facts, takenAt });
		expect(at(5).unmet).toEqual(["Career Level 1 only"]);
		expect(at(1).met).toBe(true);
		// Taken as the agent was made.
		expect(at(0).met).toBe(true);
	});

	it("counts the agent's sneak attack dice, class abilities' too, so too few is unmet (p195; F-128)", () => {
		expect(check("Sneak Attack 2").unmet).toEqual(["Sneak Attack 2"]);
		expect(checkPrerequisites(parsePrerequisites("Sneak Attack 2"), { ...facts, sneakAttack: 3 }).met).toBe(true);
	});

	it("gives every term's status in order", () => {
		expect(check("BAB +6, Str 15, Sneak Attack 2").terms).toEqual([
			{ text: "BAB +6", status: "met" },
			{ text: "Str 15", status: "unmet" },
			{ text: "Sneak Attack 2", status: "unmet" }
		]);
	});
});

describe("featMatches", () => {
	it("ignores case and curly apostrophes", () => {
		expect(featMatches("Gunslinger's Eye", "gunslinger’s eye")).toBe(true);
		expect(featMatches("Extra Gear (Security)", "Extra Gear (Gadgets)")).toBe(false);
	});
});

describe("referencedFeats", () => {
	it("finds feats inside choices too", () => {
		expect(referencedFeats(parsePrerequisites("BAB +3, Rolling Basics, Proficiency (Blunt) or Hard Core"))).toEqual(["Rolling Basics", "Hard Core"]);
	});
});

describe("featsReferenced", () => {
	it("picks the feats a list names or counts the tree of", () => {
		const feats = [
			{ name: "Field of Expertise", tree: "basicSkill" },
			{ name: "Rolling Basics", tree: "unarmedCombat" },
			{ name: "Hard Core", tree: "style" }
		];
		expect(featsReferenced(parsePrerequisites("Rolling Basics, 1 Basic Skill feat"), feats).map(({ name }) => name))
			.toEqual(["Field of Expertise", "Rolling Basics"]);
		expect(featsReferenced(parsePrerequisites("Wis 13 or Hard Core"), feats).map(({ name }) => name)).toEqual(["Hard Core"]);
		expect(featsReferenced(parsePrerequisites("BAB +3"), feats)).toEqual([]);
	});
});

describe("featChain (p173)", () => {
	it("finds the chain and step", () => {
		expect(featChain("Cleave Basics")).toEqual({ chain: "Cleave", step: 1 });
		expect(featChain("Boxing Moves")).toEqual({ chain: "Boxing", step: 2 });
		expect(featChain("Autofire Supremacy")).toEqual({ chain: "Autofire", step: 3 });
	});

	it("leaves other feats alone, including the Skill Mastery feats", () => {
		expect(featChain("Bandage")).toBeNull();
		expect(featChain("Advanced Skill Mastery")).toBeNull();
	});
});

describe("sameOption (Master's Art, p189; F-180)", () => {
	const masters = { requirements: parsePrerequisites("Career Level 15, Martial Arts (same), 2 Unarmed Combat feats"), choice: "" };

	it("takes the option of the one feat its (same) prerequisite names", () => {
		expect(sameOption(masters, [{ name: "Martial Arts", choice: "dex" }])).toBe("dex");
		expect(sameOption({ ...masters, choice: "wis" }, [{ name: "Martial Arts", choice: "dex" }]), "its own choice stands").toBe("wis");
	});

	it("takes none with two such feats, or one with no option chosen", () => {
		const two = [{ name: "Advanced Skill Mastery", choice: "actor" }, { name: "Advanced Skill Mastery", choice: "observer" }];
		expect(sameOption({ requirements: parsePrerequisites("Advanced Skill Mastery (same)"), choice: "" }, two)).toBe("");
		expect(sameOption(masters, [{ name: "Martial Arts", choice: "" }])).toBe("");
	});
});

