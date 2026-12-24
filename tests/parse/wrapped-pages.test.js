/**
 * The parse stage on pages whose sentences wrap and whose two columns' lines run together, as the extracted text has
 * them. The fixtures copy the pages' shape, never their text (docs/LEGAL.md): names are real where the parser keys on
 * them, and every sentence is invented.
 */
import { describe, expect, it } from "vitest";
import { classSection, parseClassProse } from "../../scripts/parse/classes.js";
import { classDocument, originDocument } from "../../scripts/parse/documents.js";
import { FEAT_FIXES, PRINTED_LAST, SPLIT_NAMES, bookFeats, fixFeats, inBookOrder, parseFeats } from "../../scripts/parse/feats.js";
import { parseOrigins } from "../../scripts/parse/origins.js";

const page = (number, lines) => ({ page: number, text: lines.join("\n") });
const brief = (feats) => feats.map(({ name, tree, prerequisites }) => ({ name, tree, prerequisites }));

describe("parseFeats on wrapped lines", () => {
	it("reads a flavor sentence and prerequisites that wrap", () => {
		const feats = parseFeats([page(174, [
			"Armor Basics",
			"An invented sentence of color that runs past the column's edge and",
			"ends on its second line.",
			"Benefits: An invented benefit that also",
			"wraps.",
			"",
			"Armor Mastery",
			"More color.",
			"Prerequisites: Base Defense bonus +3 or higher, Armor",
			"Basics.",
			"Benefit: Another invented benefit."
		])]);
		expect(brief(feats)).toEqual([
			{ name: "Armor Basics", tree: "basicCombat", prerequisites: "" },
			{ name: "Armor Mastery", tree: "basicCombat", prerequisites: "Base Defense bonus +3 or higher, Armor Basics" }
		]);
	});

	it("doesn't take a diagram's requirement or a prerequisite's second line for a name", () => {
		const feats = parseFeats([page(174, [
			"Armor Basics",
			"Color.",
			"Prerequisite: Career",
			"Level 6+.",
			"Benefit: An invented benefit.",
			"",
			"Level 6+",
			"",
			"Stray words of a diagram.",
			"Benefit: nothing a feat owns."
		])]);
		expect(feats.map((feat) => feat.name)).toEqual(["Armor Basics"]);
	});

	it("joins a name the page breaks in two, and drops a heading that breaks before its last word", () => {
		expect(SPLIT_NAMES).toContain("Tac-Squad Basics");
		const feats = parseFeats([page(177, [
			"Armor Basics",
			"Color.",
			"Benefit: An invented benefit.",
			"",
			"Tac-Squad",
			"Basics",
			"Invented color that",
			"wraps.",
			"Benefit: An invented benefit.",
			"",
			"Advanced Skill",
			"Feats",
			"",
			"An orphaned sentence.",
			"Benefit: it stays with the feat above."
		])]);
		expect(feats.map((feat) => feat.name)).toEqual(["Armor Basics", "Tac-Squad Basics"]);
	});
});

describe("parseFeats where two columns' feats start level", () => {
	it("gives the first text to the first name when a gap stands under the second", () => {
		const feats = parseFeats([page(176, [
			"Armor Basics",
			"Color.",
			"Benefit: An invented benefit.",
			"",
			"Left Feat",
			"",
			"Right Feat",
			"",
			"The left feat's color.",
			"Prerequisites: Armor Basics.",
			"Benefit: The left feat's benefit.",
			"A second paragraph of it.",
			"",
			"The right feat's color.",
			"Benefit: The right feat's benefit."
		])]);
		expect(brief(feats).slice(1)).toEqual([
			{ name: "Left Feat", tree: "basicCombat", prerequisites: "Armor Basics" },
			{ name: "Right Feat", tree: "basicCombat", prerequisites: "" }
		]);
		expect(feats[1].benefit).toContain("second paragraph");
	});

	it("gives the text to the second name when it stands right under it, and starts the next tree with the feat left waiting", () => {
		const feats = parseFeats([page(191, [
			"Armor Basics",
			"Color.",
			"Benefit: An invented benefit.",
			"",
			// The Melee Combat tree's first feat, level with the last Basic Combat feat.
			"All-Out Attack",
			"Last of the Tree",
			"Its own color.",
			"Prerequisites: Str 13+.",
			"Benefit: Its own benefit.",
			"",
			"Another of the Tree",
			"Color.",
			"Benefit: A benefit.",
			"",
			"The waiting feat's color.",
			"Benefit: The waiting feat's benefit.",
			"",
			"Axe Basics",
			"Color.",
			"Benefit: A benefit."
		])]);
		expect(brief(feats).slice(1)).toEqual([
			{ name: "Last of the Tree", tree: "basicCombat", prerequisites: "Str 13+" },
			{ name: "Another of the Tree", tree: "basicCombat", prerequisites: "" },
			{ name: "All-Out Attack", tree: "meleeCombat", prerequisites: "" },
			{ name: "Axe Basics", tree: "meleeCombat", prerequisites: "" }
		]);
	});
});

describe("the feats the pages can't give (FEAT_FIXES)", () => {
	it("puts a found feat's fields right and adds one the read missed", () => {
		const fixed = fixFeats([{ name: "Tough Luck", tree: "chase", page: 193, prerequisites: "Career level 9+, Jinx" }]);
		expect(fixed.find((feat) => feat.name === "Tough Luck")).toMatchObject({ tree: "chance", page: 193, prerequisites: "Career level 9+, Jinx" });
		expect(fixed.find((feat) => feat.name === "Diplomat")).toMatchObject({ tree: "basicSkill", page: 200, prerequisites: "" });
		// A fix that only corrects a field can't make a feat of itself.
		expect(fixed.some((feat) => feat.name === "Whack")).toBe(false);
	});

	it("names only fields a feat holds", () => {
		for (const fix of Object.values(FEAT_FIXES)) expect(Object.keys(fix).every((key) => ["tree", "page", "prerequisites"].includes(key))).toBe(true);
	});

	it("orders feats by tree, then name, a leading The aside, with the feats printed last at the end", () => {
		const names = (feats) => inBookOrder(feats).map((feat) => feat.name);
		expect(names([
			{ name: "World Traveler", tree: "basicSkill" }, { name: PRINTED_LAST[1], tree: "basicSkill" }, { name: PRINTED_LAST[0], tree: "basicSkill" },
			{ name: "Actor", tree: "basicSkill" }, { name: "Fortunate", tree: "chance" }, { name: "The Dice are Hot", tree: "chance" }, { name: "Black Cat", tree: "chance" }
		])).toEqual(["Black Cat", "The Dice are Hot", "Fortunate", "Actor", "World Traveler", ...PRINTED_LAST]);
	});

	it("reads, fixes and orders in one step", () => {
		const feats = bookFeats([page(174, ["Armor Basics", "Color.", "Benefit: A benefit.", "", "Armor Aardvark", "Color.", "Benefit: A benefit."])]);
		expect(feats.filter((feat) => feat.tree === "basicCombat").map((feat) => feat.name)).toEqual(["Armor Aardvark", "Armor Basics"]);
		expect(feats.find((feat) => feat.name === "Diplomat")).toMatchObject({ tree: "basicSkill" });
	});
});

describe("parseOrigins out of order", () => {
	it("returns the entries in the book's order whatever order the page's lines come in", () => {
		const origins = parseOrigins([page(20, ["Burly: Invented.", "• A benefit.", "Authority: Invented.", "• A benefit.", "Adaptable: Invented.", "• A benefit."])]);
		expect(origins.map((origin) => origin.name)).toEqual(["Adaptable", "Burly", "Authority"]);
	});
});

describe("parseClassProse on scattered lines", () => {
	it("reads a requirement whose label ends its line", () => {
		const text = ["Invented", "REQUIREMENTS", "Strength: 15+.", "Weapon Proficiency:", "Tactical.", "Base Attack Bonus:", "+4 or higher.", "T", "he invented class."].join("\n");
		expect(parseClassProse(classSection(text, "Invented", null), "Invented").prerequisites).toBe("Str 15, Proficiency (Tactical), BAB +4");
	});

	it("finds the Class Skills block by the class's name when the heading comes out under it", () => {
		const text = [
			"The end of the class before.",
			"Vitality: 1d12 + Con modifier per level.",
			"Starting Weapon Proficiencies: 6.",
			"The Earlier's class skills are Analysis and Tactics.",
			"Skill Points at Each Additional Level: 4 + Int modifier.",
			"A long invented paragraph that stands between the two blocks, so that neither is taken for the other when the page is read as one run of words, whatever the order the columns came out in.",
			"Vitality: 1d10 + Con modifier per level.",
			"Starting Weapon Proficiencies: 5.",
			"Class Skills",
			"The Invented's class skills are Drive, Notice, and Tactics.",
			"Skill Points at Level 1: (6 + Int modifier) × 4.",
			"Skill Points at Each Additional Level: 6 + Int modifier.",
			"Invented",
			"An invented introduction."
		].join("\n");
		expect(parseClassProse(classSection(text, "Invented", null), "Invented", text)).toMatchObject({
			vitalityDie: 10, proficiencies: 5, skillPoints: 6, classSkills: ["drive", "notice", "tactics"]
		});
	});
});

describe("written data a re-parse keeps", () => {
	it("keeps a Specialty's options and its count (M112)", () => {
		const options = [{ key: "aquatic", label: "Aquatic", picks: { count: 0, kind: "" } }];
		const doc = originDocument({ name: "Test Subject", kind: "specialty", page: 27 }, { system: { options, optionCount: 2, picks: [], rules: [{ id: "a" }], rulesVersion: 3 } });
		expect(doc.system).toMatchObject({ options, optionCount: 2, picks: [], rules: [{ id: "a" }], rulesVersion: 3 });
		expect(originDocument({ name: "Suit", kind: "specialty", page: 27 }, null).system).not.toHaveProperty("options");
	});

	it("keeps an ability's own picks beside its options (M80)", () => {
		const picks = { count: 1, kind: "proficiency", more: "proficiency" };
		const cls = { name: "Invented", tier: "base", abbreviation: "Inv", page: 32, rows: [], abilities: [{ name: "Weapon Specialist" }], classSkills: [] };
		const doc = classDocument(cls, { system: { abilities: [{ name: "Weapon Specialist", description: "<p>Ours.</p>", options: [], picks, slots: "once" }] } });
		expect(doc.system.abilities[0]).toMatchObject({ description: "<p>Ours.</p>", picks, slots: "once" });
	});
});
