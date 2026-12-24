import { describe, expect, it } from "vitest";
import {
	camelKey,
	formatQuality,
	formatStatBlock,
	importedGrades,
	importedXpFit,
	parseEquipment,
	parseQualities,
	parseSkills,
	parseStatBlock
} from "../../module/rules/stat-block.js";
import { splitOutside } from "../../module/rules/gear-codes.js";

// Hand-written stat blocks in the book's shape (p445), not copied from it.
const DOCK_WORKER = "Dock Worker (Standard NPC — 30 XP): Init III; Atk IV; Def IV; Resilience V; Damage Save: VI; "
	+ "Competence: IV; Skills: Athletics VI, Science (Engineering) III; Wealth: II; Weapons: 1 × Caliber II; "
	+ "Gear: 2 × Caliber I; Vehicle: None; Qualities: tough (1 save), superior attribute (Str 14, Con 12), "
	+ "feat (Brawling Basics), specialty (Laborer).";

const SMUGGLER = "Smuggler Queen (Special NPC — 70 XP): Init VI; Atk V; Def V; Resilience V; v/wp: VI; "
	+ "Competence: VII; Skills: Streetwise VIII, Sense Motive VI; Wealth: VI; Weapons: 1 × Caliber IV, 2 × Caliber II; "
	+ "Gear: 1 × Caliber III; Vehicle: 1 × Caliber IV; Qualities: henchman, fearless (+8), meek (–4), "
	+ "fleet (+10 ft.), talented (Shrewd), class ability (lead 1/session).";

const GUARD_DOG = "Guard Dog (Animal — 20 XP): Init V; Atk IV; Def V; Resilience III; Damage Save: IV; Skills: Notice VI; "
	+ "Wealth: None; Weapons: None; Gear: None; Vehicle: None; Qualities: natural attack (bite II), attack on command, "
	+ "improved scent, undersized (Small), inferior attribute (Int 2), camouflaged (forest or swamp).";

describe("splitting and keys", () => {
	it("splits outside parentheses", () => {
		expect(splitOutside("feat (A, B), tough (2 saves)", ",")).toEqual(["feat (A, B)", "tough (2 saves)"]);
	});

	it("turns names into keys", () => {
		expect(camelKey("Sense Motive")).toBe("senseMotive");
		expect(camelKey("low-light vision")).toBe("lowLightVision");
		expect(camelKey("v/wp")).toBe("vWp");
	});
});

describe("parseStatBlock", () => {
	it("reads a standard NPC", () => {
		const npc = parseStatBlock(DOCK_WORKER);
		expect(npc).toMatchObject({ name: "Dock Worker", category: "standard", xp: 30 });
		expect(npc.grades).toEqual({ initiative: 3, attack: 4, defense: 4, resilience: 5, damageSave: 6, competence: 4, wealth: 2 });
		expect(npc.skilled).toEqual([
			{ skill: "athletics", grade: 6, focus: "" },
			{ skill: "science", grade: 3, focus: "Engineering" }
		]);
		expect(npc.equipment).toEqual({ weapon: [0, 1, 0, 0, 0], gear: [2, 0, 0, 0, 0], vehicle: [0, 0, 0, 0, 0] });
		expect(npc.qualities).toEqual([{ key: "tough", rank: 1, choice: "" }]);
		expect(npc.attributes).toEqual({ str: 14, con: 12 });
		expect(npc.feats).toEqual(["Brawling Basics"]);
		expect(npc.specialty).toBe("Laborer");
		expect(npc.unknown).toEqual([]);
	});

	it("reads a special NPC's v/wp and turns printed bonuses into grades", () => {
		const npc = parseStatBlock(SMUGGLER);
		expect(npc.category).toBe("special");
		expect(npc.grades.vitality).toBe(6);
		expect(npc.equipment.weapon).toEqual([0, 2, 0, 1, 0]);
		expect(npc.qualities).toEqual([
			{ key: "henchman", rank: 1, choice: "" },
			{ key: "fearless", rank: 2, choice: "" },
			{ key: "meek", rank: 1, choice: "" },
			{ key: "fleet", rank: 1, choice: "" },
			{ key: "classAbility", rank: 1, choice: "lead 1/session" }
		]);
		expect(npc.talent).toBe("Shrewd");
		expect(npc.review).toEqual(["class ability (lead 1/session)"]);
	});

	it("reads an animal with natural attacks, Size and a terrain", () => {
		const npc = parseStatBlock(GUARD_DOG);
		expect(npc.category).toBe("animal");
		expect(npc.grades.wealth).toBe(0);
		expect(npc.grades.competence).toBeUndefined();
		expect(npc.qualities).toEqual([
			{ key: "naturalAttack", rank: 2, choice: "bite" },
			{ key: "attackOnCommand", rank: 1, choice: "" },
			{ key: "improvedScent", rank: 1, choice: "" },
			{ key: "undersized", rank: 1, choice: "" },
			{ key: "camouflaged", rank: 1, choice: "forest" }
		]);
		expect(npc.attributes).toEqual({ int: 2 });
	});

	it("keeps a seek on command that names no target, for the GC to name (p452, p458)", () => {
		// The work dog's block lists the quality bare; it's priced per target, so it has at least 1.
		const bare = parseQualities("improved scent, seek on command, superior attribute (Int 12)");
		expect(bare.qualities).toEqual([
			{ key: "improvedScent", rank: 1, choice: "" },
			{ key: "seekOnCommand", rank: 1, choice: "" }
		]);
		expect(bare.review).toEqual(["seek on command"]);
		expect(bare.unknown).toEqual([]);
		// It writes back out as it was read.
		expect(formatQuality(bare.qualities[1], "seek on command")).toBe("seek on command");
		// Named targets are an entry each, with nothing to check.
		const named = parseQualities("seek on command (drugs, explosives)");
		expect(named.qualities).toEqual([
			{ key: "seekOnCommand", rank: 1, choice: "drugs" },
			{ key: "seekOnCommand", rank: 1, choice: "explosives" }
		]);
		expect(named.review).toEqual([]);
	});

	it("keeps which attack of a shared row a natural attack is (Table 7.12, p451)", () => {
		const { qualities, unknown } = parseQualities("natural attack (kick III, slam III), natural attack (claws II, talons I, tail slap II, tentacle slap I)");
		expect(unknown).toEqual([]);
		expect(qualities.map((entry) => `${entry.choice} ${entry.rank}`)).toEqual(["kick 3", "slam 3", "claw 2", "talon 1", "tail 2", "tentacle 1"]);
		// And writes each back as itself.
		expect(formatQuality(qualities[0], "natural attack")).toBe("natural attack (kick III)");
		expect(parseQualities(formatQuality(qualities[5], "natural attack")).qualities).toEqual([qualities[5]]);
	});

	it("lists what it doesn't understand", () => {
		const npc = parseStatBlock("Init IV; Charm VI; Qualities: sparkly, damage reduction 3");
		expect(npc.name).toBe("");
		expect(npc.unknown).toEqual(["Charm VI", "sparkly"]);
		expect(npc.qualities).toEqual([{ key: "damageReduction", rank: 3, choice: "" }]);
	});
});

describe("the parts", () => {
	it("reads equipment", () => {
		expect(parseEquipment("None")).toEqual([0, 0, 0, 0, 0]);
		expect(parseEquipment("1 x Caliber V, 3 × Caliber I")).toEqual([3, 0, 0, 0, 1]);
	});

	it("reads skills and flags unknown ones", () => {
		expect(parseSkills("Sleight of Hand IV, Juggling III")).toEqual({
			skilled: [{ skill: "sleightOfHand", grade: 4, focus: "" }], unknown: ["Juggling III"]
		});
	});

	it("keeps an achilles heel that isn't a plain damage type as written", () => {
		expect(parseQualities("achilles heel (fire)").qualities).toEqual([{ key: "achillesHeel", rank: 1, choice: "fire" }]);
		expect(parseQualities("achilles heel (lethal damage from wooden stakes)").qualities[0].choice).toBe("lethal damage from wooden stakes");
		expect(parseQualities("hulking (Huge), unnerving (+2d4), foil (–3)").qualities).toEqual([
			{ key: "hulking", rank: 2, choice: "" },
			{ key: "unnerving", rank: 2, choice: "" },
			{ key: "foil", rank: -3, choice: "" }
		]);
	});

	it("reads a first-printing Style feat as the Basics feat it became", () => {
		expect(parseQualities("feat (Knife Style, Widget Wrangling)").feats).toEqual(["Knife Basics", "Widget Wrangling"]);
	});
});

describe("writing stat blocks", () => {
	it("writes qualities the way stat blocks print them", () => {
		expect(formatQuality({ key: "tough", rank: 2 }, "tough")).toBe("tough (2 saves)");
		expect(formatQuality({ key: "meek", rank: 4 }, "meek")).toBe("meek (–16)");
		expect(formatQuality({ key: "damageReduction", rank: 5 }, "damage reduction")).toBe("damage reduction 5");
		expect(formatQuality({ key: "naturalAttack", rank: 3, choice: "bite" }, "natural attack")).toBe("natural attack (bite III)");
		expect(formatQuality({ key: "minion", rank: 1 }, "minion")).toBe("minion");
	});

	it("reads back a quality taken more than once with its choice", () => {
		const cases = [
			{ key: "extendedTraining", rank: 2, choice: "Hurled, Rotor-Wing Air Vehicles", label: "extended training" },
			{ key: "extendedTraining", rank: 3, choice: "Hurled", label: "extended training" },
			{ key: "squadItem", rank: 2, choice: "9mm pistol", label: "squad item" },
			{ key: "storyCritical", rank: 2, choice: "", label: "story-critical" }
		];
		for (const { label, ...entry } of cases) {
			expect(parseQualities(formatQuality(entry, label)).qualities).toEqual([entry]);
		}
		// Printed without a ×N, extended training counts the kinds it lists.
		expect(parseQualities("extended training (Hurled, Explosives)").qualities).toEqual([{ key: "extendedTraining", rank: 2, choice: "Hurled, Explosives" }]);
	});

	it("round-trips a stat block through the parser", () => {
		const parsed = parseStatBlock(DOCK_WORKER);
		const text = formatStatBlock({ ...parsed, xp: 30, qualities: ["tough (1 save)"] }, {
			skills: { athletics: "Athletics", science: "Science" },
			categories: { standard: "Standard NPC" }
		});
		expect(text).toBe("Dock Worker (Standard NPC — 30 XP): Init III; Atk IV; Def IV; Resilience V; Damage Save: VI; "
			+ "Competence: IV; Skills: Athletics VI, Science (Engineering) III; Wealth: II; Weapons: 1 × Caliber II; "
			+ "Gear: 2 × Caliber I; Vehicle: None; Qualities: tough (1 save).");
		expect(parseStatBlock(text).grades).toEqual(parsed.grades);
	});
});

describe("importedGrades (p445, p447; F-041)", () => {
	const current = { initiative: 5, attack: 5, defense: 5, resilience: 5, damageSave: 5, vitality: 5, competence: 5, wealth: 3 };
	it("sets a special NPC's Damage Save, which its block leaves out, to the lowest grade", () => {
		const printed = { initiative: 4, attack: 8, defense: 4, resilience: 4, vitality: 4, competence: 7, wealth: 7 };
		expect(importedGrades("special", printed, current)).toEqual({ ...printed, damageSave: 1 });
	});
	it("sets an animal's vitality and Competence to the lowest grade", () => {
		const grades = importedGrades("animal", { initiative: 6, attack: 6, defense: 6, resilience: 6, damageSave: 6 }, current);
		expect(grades).toMatchObject({ vitality: 1, competence: 1, wealth: 0, damageSave: 6 });
	});
	it("keeps a counted grade the block leaves out, and Wealth at None", () => {
		const grades = importedGrades("standard", { attack: 7 }, current);
		expect(grades).toMatchObject({ attack: 7, initiative: 5, damageSave: 5, vitality: 1, wealth: 0 });
	});
});

describe("importedXpFit (p454, p457; F-041)", () => {
	it("finds the GC's adjustment that brings the reward to the printed XP", () => {
		expect(importedXpFit(75, new Map([[false, 76]]), false)).toEqual({ group: false, adjustment: -1 });
	});
	it("takes the group setting that matches, the NPC's own first", () => {
		const totals = new Map([[true, 40], [false, 42]]);
		expect(importedXpFit(42, totals, true)).toEqual({ group: false, adjustment: 0 });
		expect(importedXpFit(41, totals, true)).toEqual({ group: true, adjustment: 1 });
		expect(importedXpFit(41, totals, false)).toEqual({ group: false, adjustment: -1 });
	});
	it("goes no further than ±10, and needs a printed XP", () => {
		expect(importedXpFit(90, new Map([[false, 79]]), false)).toBeNull();
		expect(importedXpFit(89, new Map([[false, 79]]), false)).toEqual({ group: false, adjustment: 10 });
		expect(importedXpFit(null, new Map([[false, 79]]), false)).toBeNull();
	});
});
