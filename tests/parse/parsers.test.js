/**
 * The parse stage (scripts/parse/), run on short hand-written fixtures. The
 * fixtures copy the shape of the extracted pages, never their text
 * (docs/LEGAL.md): names are real where the parser keys on them, and every
 * sentence is invented.
 */
import { describe, expect, it } from "vitest";
import { classSection, parseClassProse, parseClassTables, tableAbilities } from "../../scripts/parse/classes.js";
import {
	PLACEHOLDER_CLASS_ICONS, classDocument, classIcon, documentId, featDocument, originDocument, sourceFor
} from "../../scripts/parse/documents.js";
import { looksLikeName, parseFeats, splitFeatText } from "../../scripts/parse/feats.js";
import { parseOrigins } from "../../scripts/parse/origins.js";
import { normalizePrerequisites, normalizeRequirements } from "../../scripts/parse/prerequisites.js";

describe("normalizePrerequisites", () => {
	it.each([
		["Base attack bonus +6 or higher, Cleave Basics.", "BAB +6, Cleave Basics"],
		["Base Defense bonus +3 or higher.", "BDB +3"],
		["Str 13+.", "Str 13"],
		["Career level 9+, Con 15+, Demolition Derby.", "Career Level 9, Con 15, Demolition Derby"],
		["Career level 1 only (when the feat is chosen).", "Career Level 1 only"],
		["Tactics skill 3+ ranks.", "Tactics 3"],
		["Science (Genetics) 3+ ranks.", "Science (Genetics) 3"],
		["Weapon proficiency (Exotic (Edged)).", "Proficiency (Exotic Edged)"],
		["Weapon proficiency (Rifle or Tactical).", "Proficiency (Rifle) or Proficiency (Tactical)"],
		["Weapon proficiency (Indirect).", "Proficiency (Indirect Fire)"],
		["Drive skill focus (any 1 water), Daredevil.", "Drive focus (water), Daredevil"],
		["Base attack bonus +3 or higher, at least 1 other Melee Combat feat.", "BAB +3, 1 Melee Combat feat"],
		["At least 2 other Ranged Combat feats.", "2 Ranged Combat feats"],
		["Career level 12+, any 1 Advanced Skill Mastery feat.", "Career Level 12, Advanced Skill Mastery (any)"],
		["Ability to inflict 3 dice of sneak attack damage.", "Sneak Attack 3"],
		["Career level 3+, Lifestyle 3+.", "Career Level 3, Lifestyle 3"],
		["Base attack bonus +12 or higher, Vital Point Basics, Vital Point Moves.", "BAB +12, Vital Points Basics, Vital Points Moves"]
	])("%s", (book, shorthand) => {
		expect(normalizePrerequisites(book)).toBe(shorthand);
	});
});

describe("normalizeRequirements (expert classes, p66–87)", () => {
	it("reads Label: value entries", () => {
		expect(normalizeRequirements("Falsify: 6+ ranks. Manipulate: 4+ ranks. Feats: Hustler.")).toBe("Falsify 6, Manipulate 4, Hustler");
		expect(normalizeRequirements("Strength: 15+. Weapon Proficiency: Tactical. Base Attack Bonus: +4 or higher."))
			.toBe("Str 15, Proficiency (Tactical), BAB +4");
		expect(normalizeRequirements("Intelligence: 15+. Mechanics or Science: 4+ ranks. Feats: Techie."))
			.toBe("Int 15, Mechanics 4 or Science 4, Techie");
		expect(normalizeRequirements("Sneak: 6+ ranks. Feats: Burglar, any 1 Melee Combat feat.")).toBe("Sneak 6, Burglar, 1 Melee Combat feat");
	});
});

describe("feat names", () => {
	it("takes title-case lines and rejects sentences", () => {
		expect(looksLikeName("Cleave Basics")).toBe(true);
		expect(looksLikeName("All or Nothing")).toBe(true);
		expect(looksLikeName("Bail Out!")).toBe(true);
		expect(looksLikeName("Professional Driver — Closed Course")).toBe(true);
		expect(looksLikeName("You hit things very hard.")).toBe(false);
		expect(looksLikeName("CLEAVE BASICS")).toBe(false);
	});
});

describe("splitFeatText", () => {
	it("separates the parts and keeps only the prerequisites' first sentence", () => {
		expect(splitFeatText("A line of color. Prerequisites: BAB +1.\nSidebar text. Benefit: You do a thing. Special: Once only."))
			.toEqual({ flavor: "A line of color.", prerequisites: "BAB +1", benefit: "You do a thing.", special: "Once only." });
	});
});

describe("parseFeats (p174–211)", () => {
	// Two trees, each starting at the feat the parser anchors on, plus a diagram and a table to skip.
	const pages = [
		{
			page: 174,
			text: [
				"Basic Combat Feats",
				"Armor Basics",
				"Invented color line.",
				"Benefit: An invented benefit.",
				"ARMOR MASTERY",
				"BDB +3",
				"Armor Mastery",
				"More color. Prerequisites: Base Defense bonus +3 or higher, Armor Basics. Benefit: Another benefit."
			].join("\n")
		},
		{
			page: 178,
			text: [
				"All-Out Attack",
				"Color line. Prerequisites: Str 13+. Benefit: Swing wildly.",
				"Table 3.1: Invented Table",
				"Column Header",
				"cell one cell two cell three",
				"Benefit: continues after the table.",
				"\"Quoted Feat!\"",
				"Color. Benefit: Something quoted."
			].join("\n")
		}
	];
	const feats = parseFeats(pages);

	it("finds each feat with its tree and page", () => {
		expect(feats.map(({ name, tree, page }) => ({ name, tree, page }))).toEqual([
			{ name: "Armor Basics", tree: "basicCombat", page: 174 },
			{ name: "Armor Mastery", tree: "basicCombat", page: 174 },
			{ name: "All-Out Attack", tree: "meleeCombat", page: 178 },
			{ name: "Quoted Feat!", tree: "meleeCombat", page: 178 }
		]);
	});

	it("takes the prerequisites as printed", () => {
		expect(feats[1].prerequisites).toBe("Base Defense bonus +3 or higher, Armor Basics");
	});

	it("doesn't take a table's column header for a feat", () => {
		expect(feats.some((feat) => feat.name === "Column Header")).toBe(false);
	});
});

describe("parseClassTables", () => {
	const text = [
		"                 Table 1.99: The Invented",
		"Level   BAB  Fort  Ref  Will  Def  Init   Wealth  Gear        Abilities",
		"1       +0   +1    +0   +2    +1   +1     1       1E, 1G      Core thing, first trick",
		"2       +1   +2    +0   +3    +1   +2     1       —           Second trick I",
		"3       +2   +2    +1   +3    +2   +2     2       2E, 1G      A long ability that",
		"                                                              wraps onto a second line",
		...Array.from({ length: 7 }, (_, index) => `${index + 4}       +${index + 3}   +3    +1   +4    +2   +3     2       2E          Second trick II`),
		"Prose resumes here."
	].join("\n");

	it("reads every row, with wrapped abilities joined", () => {
		const [rows] = parseClassTables(text);
		expect(rows).toHaveLength(10);
		expect(rows[0]).toEqual({
			level: 1, bab: 0, fortitude: 1, reflex: 0, will: 2, defense: 1, initiative: 1, wealth: 1,
			gear: "1E, 1G", abilities: "Core thing, first trick"
		});
		expect(rows[1].gear).toBe("");
		expect(rows[2].abilities).toBe("A long ability that wraps onto a second line");
	});

	it("names each ability once, with the levels it comes at", () => {
		const [rows] = parseClassTables(text);
		expect(tableAbilities(rows, "Second Trick I: invented.")).toContainEqual({ name: "Second Trick", key: "second trick", levels: [2, 4, 5, 6, 7, 8, 9, 10] });
	});
});

describe("parseClassProse", () => {
	const text = [
		"Invented",
		"REQUIREMENTS",
		"Tactics: 4+ ranks. Feats: Surge",
		"of Speed.",
		"T his invented class does invented things.",
		"Vitality: 1d10 + Con modifier per level.",
		"The Invented's class skills are Analysis, Sense Motive, and Tactics.",
		"Skill Points at Each Additional Level: 6 + Int modifier.",
		"Core Ability",
		"Steady Hands: An invented core ability.",
		"Next Class"
	].join("\n");

	it("reads the numbers, skills, core ability and requirements", () => {
		const section = classSection(text, "Invented", "Next Class");
		expect(parseClassProse(section, "Invented")).toEqual({
			name: "Invented",
			vitalityDie: 10,
			proficiencies: null,
			skillPoints: 6,
			classSkills: ["analysis", "senseMotive", "tactics"],
			coreAbility: "Steady Hands",
			prerequisites: "Tactics 4, Surge of Speed",
			requirementsText: "Tactics: 4+ ranks. Feats: Surge of Speed."
		});
	});
});

describe("parseOrigins (p20–28)", () => {
	it("collects each entry's bullets, joining wrapped ones", () => {
		const origins = parseOrigins([{
			page: 20,
			text: ["Adaptable: An invented flavor line.", "• First benefit.", "• Second benefit that", "wraps.", "Agile: More flavor.", "• Only benefit."].join("\n")
		}]);
		expect(origins).toEqual([
			{ name: "Adaptable", kind: "talent", page: 20, bullets: ["First benefit.", "Second benefit that wraps."] },
			{ name: "Agile", kind: "talent", page: 20, bullets: ["Only benefit."] }
		]);
	});
});

describe("pack documents", () => {
	it("gives every entry a stable id and a source", () => {
		expect(documentId("feats", "Armor Basics")).toBe(documentId("feats", "Armor Basics"));
		expect(documentId("feats", "Armor Basics")).not.toBe(documentId("classes", "Armor Basics"));
		const doc = featDocument({ name: "Armor Basics", tree: "basicCombat", page: 174, prerequisites: "" }, null);
		expect(doc).toMatchObject({ _key: `!items!${doc._id}`, type: "feat", system: { source: sourceFor(174), description: "" } });
	});

	it("keeps what an author wrote and rewrites what the parser owns", () => {
		const existing = { img: "custom.svg", system: { description: "<p>Ours.</p>", prerequisites: "stale" } };
		const doc = featDocument({ name: "Armor Mastery", tree: "basicCombat", page: 174, prerequisites: "BDB +3, Armor Basics" }, existing);
		expect(doc.img).toBe("custom.svg");
		expect(doc.system).toMatchObject({ description: "<p>Ours.</p>", prerequisites: "BDB +3, Armor Basics" });
	});

	it("keeps a feat's and an ability's hand-written rules", () => {
		const rules = [{ id: "dr", kind: "modifier", roll: "derived", target: "drMelee", value: 1 }];
		const feat = featDocument({ name: "Armor Basics", tree: "basicCombat", page: 174, prerequisites: "" }, {
			system: { grants: [{ type: "speed", value: 5 }], rules, options: [{ key: "partial", label: "Partial" }], repeatable: true, rulesVersion: 2 }
		});
		expect(feat.system).toMatchObject({ rules, options: [{ key: "partial", label: "Partial" }], repeatable: true, rulesVersion: 2 });
		const cls = {
			name: "Invented", tier: "base", page: 32, abbreviation: "Inv", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
			classSkills: [], coreAbility: "", prerequisites: "", rows: [], abilities: [{ name: "Go Now" }]
		};
		const doc = classDocument(cls, { system: { rulesVersion: 3, abilities: [{ name: "Go Now", description: "<p>Kept.</p>", rules }] } });
		expect(doc.system.abilities).toEqual([{ name: "Go Now", description: "<p>Kept.</p>", rules }]);
		expect(doc.system.rulesVersion).toBe(3);
	});

	it("matches class ability descriptions by key, whatever the punctuation", () => {
		const cls = {
			name: "Invented", tier: "base", page: 32, abbreviation: "Inv", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
			classSkills: [], coreAbility: "", prerequisites: "",
			rows: [{ level: 1, bab: 0, fortitude: 0, reflex: 0, will: 0, defense: 0, initiative: 0, wealth: 0, gear: "", abilities: "" }],
			abilities: [{ name: "\"Go Now!\"" }]
		};
		const doc = classDocument(cls, { system: { abilities: [{ name: "Go Now", description: "<p>Kept.</p>" }] } });
		expect(doc.system.abilities).toEqual([{ name: "\"Go Now!\"", description: "<p>Kept.</p>" }]);
		expect(doc.system.table[0]).not.toHaveProperty("level");
		expect(doc.img).toBe(classIcon("Invented"));
	});

	it("keeps a class's own picture but replaces an old placeholder", () => {
		const cls = {
			name: "Invented", tier: "base", page: 32, abbreviation: "Inv", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
			classSkills: [], coreAbility: "", prerequisites: "", rows: [], abilities: []
		};
		expect(classDocument(cls, { img: "custom.svg", system: {} }).img).toBe("custom.svg");
		for (const img of PLACEHOLDER_CLASS_ICONS) expect(classDocument(cls, { img, system: {} }).img).toBe(classIcon("Invented"));
	});

	it("keeps an origin's grants", () => {
		const grants = [{ type: "speed", key: "", choice: "", value: 5, levels: "", text: "" }];
		const doc = originDocument({ name: "Agile", kind: "talent", page: 20 }, { system: { grants } });
		expect(doc.system.grants).toBe(grants);
		expect(doc.type).toBe("talent");
	});

	it("keeps an origin's type for the builder's filter", () => {
		expect(originDocument({ name: "Agile", kind: "talent", page: 20 }, { system: { category: "physical" } }).system.category).toBe("physical");
		expect(originDocument({ name: "Agile", kind: "talent", page: 20 }, null).system.category).toBe("");
	});
});
