import { describe, expect, it } from "vitest";
import {
	abilityKey,
	abilityLevels,
	abilityTitle,
	abilityTitles,
	givesAbility,
	canGainLevel,
	classLevels,
	classTotals,
	coreAbilityClasses,
	doublesDice,
	formatGearPicks,
	legacyAbilities,
	maxClassLevel,
	parseGearPicks,
	readAbility,
	skillPointsForLevel,
	splitAbilities,
	vitalityForLevel
} from "../../module/rules/classes.js";
import { doubledDiceOf } from "../../module/rules/feat-rules.js";

describe("readAbility", () => {
	it.each([
		["Fortunes of war II", "fortunes of war", 2],
		["Mental leap 1/session", "mental leap", 0],
		["Ranged sneak attack +1d6", "ranged sneak attack", 0],
		["Portable cover (1/4 cover)", "portable cover", 0],
		["Eye of the storm ×2", "eye of the storm", 0],
		["“Abort!”", "abort", 0],
		["Trust me…", "trust me", 0]
	])("reads %s", (entry, key, numeral) => {
		expect(readAbility(entry)).toEqual({ key, numeral });
		expect(abilityKey(entry)).toBe(key);
	});
});

describe("splitAbilities", () => {
	it("splits on commas outside brackets and numbers", () => {
		expect(splitAbilities("1,000 faces, doublespeak")).toEqual(["1,000 faces", "doublespeak"]);
		expect(splitAbilities("Versatility (4 skills), generous")).toEqual(["Versatility (4 skills)", "generous"]);
		expect(splitAbilities("")).toEqual([]);
	});

	it("keeps a name with a comma in it whole (p74)", () => {
		expect(splitAbilities("\"Any time, any place\", interpreter")).toEqual(["\"Any time, any place\"", "interpreter"]);
	});

	it("ends a quoted name at a comma inside its closing quote (p82)", () => {
		expect(splitAbilities("\"…I know what I'm doing,\" school of hard knocks")).toEqual(["\"…I know what I'm doing\"", "school of hard knocks"]);
	});

	it("drops the gear column's dash before a first row's abilities", () => {
		expect(splitAbilities("—          Ferocious, whatever's handy +1")).toEqual(["Ferocious", "whatever's handy +1"]);
	});
});

describe("abilityTitle", () => {
	it.each([
		["Fortunes of war II", "Fortunes of War II"],
		["One in a million 1/session", "One in a Million 1/session"],
		["The world is not enough", "The World Is Not Enough"],
		["In the zone", "In the Zone"],
		["Fight on", "Fight On"],
		["Shortest way to the heart", "Shortest Way to the Heart"],
		["Portable cover (1/4 cover)", "Portable Cover (1/4 cover)"],
		["Two-faced", "Two-Faced"],
		["\"Any time, any place\"", "\"Any Time, Any Place\""],
		["Custom 'ware", "Custom 'Ware"],
		["It's elementary", "It's Elementary"],
		["Ph.D. (1 skill)", "Ph.D. (1 skill)"],
		["CQB mastery", "CQB Mastery"]
	])("capitalizes %s", (entry, title) => {
		expect(abilityTitle(entry)).toBe(title);
	});

	it("capitalizes each ability in a table cell", () => {
		expect(abilityTitles("—   Accurate, fight on")).toBe("Accurate, Fight On");
		expect(abilityTitles("")).toBe("");
	});

	it("leaves out a core ability the class doesn't give (p30)", () => {
		expect(abilityTitles("Accurate, fight on", givesAbility("Accurate", false))).toBe("Fight On");
		expect(abilityTitles("Accurate, fight on", givesAbility("Accurate", true))).toBe("Accurate, Fight On");
		expect(givesAbility("", false)("accurate")).toBe(true);
	});
});

describe("legacyAbilities (p31)", () => {
	// Invented classes: one gains a legacy ability at levels 2 and 4, the other at levels 3 and 6.
	const first = { name: "First", table: [{ abilities: "" }, { abilities: "Hunch I" }, { abilities: "" }, { abilities: "Hunch II" }] };
	const second = {
		name: "Second",
		table: [{ abilities: "" }, { abilities: "" }, { abilities: "Hunch I" }, { abilities: "" }, { abilities: "" }, { abilities: "Hunch III" }]
	};

	it("adds numerals across classes", () => {
		expect(legacyAbilities([{ ...first, level: 4 }, { ...second, level: 3 }]).hunch).toEqual({ stage: 3, cap: 3, classes: ["First", "Second"] });
	});

	it("caps the total at the highest numeral any of the classes offers", () => {
		expect(legacyAbilities([{ ...first, level: 4 }, { ...second, level: 6 }]).hunch.stage).toBe(3);
	});

	it("leaves out abilities not yet gained", () => {
		expect(legacyAbilities([{ ...first, level: 1 }, { ...second, level: 0 }])).toEqual({});
	});
});

describe("class tiers (p29)", () => {
	it("gives base classes 20 levels and expert classes 10", () => {
		expect(maxClassLevel("base")).toBe(20);
		expect(maxClassLevel("expert")).toBe(10);
	});
});

describe("gear pick codes (p31)", () => {
	it("reads a class table's code", () => {
		expect(parseGearPicks("3G, 2E, 1S")).toEqual({ G: 3, E: 2, S: 1 });
		expect(parseGearPicks("")).toEqual({});
	});

	it("ignores letters that aren't gear categories", () => {
		expect(parseGearPicks("2W, 1X")).toEqual({ W: 2 });
	});

	it("writes picks back in category order", () => {
		expect(formatGearPicks({ W: 2, E: 1, S: 0 })).toBe("1E, 2W");
	});
});

describe("classLevels", () => {
	it("counts levels per class", () => {
		const levels = classLevels([{ class: "a" }, { class: "a" }, { class: "b" }]);
		expect(levels.get("a")).toBe(2);
		expect(levels.get("b")).toBe(1);
	});
});

describe("classTotals (p66)", () => {
	const row = (bab, gear) => ({ bab, fortitude: 1, reflex: 0, will: 2, defense: 1, initiative: 1, wealth: 2, gear });
	const first = { table: [row(0, "1G, 1E"), row(1, "2G, 1E")] };
	const second = { table: [row(1, "1W")] };

	it("sums each class's row at its class level", () => {
		const totals = classTotals([{ ...first, level: 2 }, { ...second, level: 1 }]);
		expect(totals.bab).toBe(2);
		expect(totals.will).toBe(4);
		expect(totals.wealth).toBe(4);
		expect(totals.gear).toEqual({ G: 2, E: 1, W: 1 });
	});

	it("skips classes with no levels", () => {
		expect(classTotals([{ ...first, level: 0 }]).bab).toBe(0);
	});
});

describe("vitalityForLevel (p61)", () => {
	it("takes the die's maximum at Career Level 1", () => {
		expect(vitalityForLevel({ die: 10, roll: 0, conMod: 2, first: true })).toBe(12);
	});

	it("takes the roll plus Con later, at least 1", () => {
		expect(vitalityForLevel({ die: 8, roll: 5, conMod: 1, first: false })).toBe(6);
		expect(vitalityForLevel({ die: 8, roll: 1, conMod: -3, first: false })).toBe(1);
	});

	it("won't count a roll above the die", () => {
		expect(vitalityForLevel({ die: 8, roll: 11, conMod: 0, first: false })).toBe(8);
	});

	it("takes fragile's few points in place of the roll, with Con, at least 1 (p409)", () => {
		expect(vitalityForLevel({ die: 10, roll: 0, conMod: 0, first: false, fixed: 3 })).toBe(3);
		expect(vitalityForLevel({ die: 10, roll: 7, conMod: 2, first: false, fixed: 3 })).toBe(5);
		expect(vitalityForLevel({ die: 8, roll: 0, conMod: -3, first: false, fixed: 2 })).toBe(1);
		expect(vitalityForLevel({ die: 12, roll: 0, conMod: 1, first: true, fixed: 4 })).toBe(13);
	});

	it("waits for a roll", () => {
		expect(vitalityForLevel({ die: 8, roll: 0, conMod: 0, first: false })).toBeNull();
	});
});

describe("skillPointsForLevel (p30)", () => {
	it("quadruples Career Level 1", () => {
		expect(skillPointsForLevel({ perLevel: 6, intMod: 2, first: true })).toBe(32);
	});

	it("gives at least 1 a level", () => {
		expect(skillPointsForLevel({ perLevel: 4, intMod: -5, first: false })).toBe(1);
		expect(skillPointsForLevel({ perLevel: 4, intMod: -5, first: true })).toBe(4);
	});
});

describe("coreAbilityClasses (p30)", () => {
	const tiers = { a: "base", b: "base", x: "expert", y: "expert" };

	it("keeps only the first base and first expert class", () => {
		const cores = coreAbilityClasses(
			[{ class: "a" }, { class: "b" }, { class: "a" }, { class: "x" }, { class: "y" }],
			(id) => tiers[id]
		);
		expect([...cores].sort()).toEqual(["a", "x"]);
	});
});

describe("abilityLevels (p31)", () => {
	it("lists each ability once with the levels that name it and its latest stage", () => {
		const rows = [{ abilities: "Fortunes of war I, fight on" }, { abilities: "" }, { abilities: "Fortunes of war II" }];
		expect(abilityLevels(rows)).toEqual([
			{ key: "fortunes of war", text: "Fortunes of war II", levels: [1, 3] },
			{ key: "fight on", text: "fight on", levels: [1] }
		]);
	});
});

describe("canGainLevel (p29)", () => {
	const levels = (count, id = "a") => Array.from({ length: count }, () => ({ class: id }));

	it("stops at the class's last level", () => {
		expect(canGainLevel(levels(9, "x"), "x", "expert")).toMatchObject({ allowed: true });
		expect(canGainLevel(levels(10, "x"), "x", "expert")).toEqual({ allowed: false, reason: "classLevel", max: 10 });
	});

	it("stops at Career Level 20", () => {
		expect(canGainLevel([...levels(10), ...levels(10, "b")], "c", "base")).toEqual({ allowed: false, reason: "careerLevel", max: 20 });
	});
});

/** The doubled dice of some core abilities' written rules (module/rules/feat-rules.js doubledDiceOf). */
const coreRules = (entries) => entries.map(([name, value]) => ({ name, kind: "effect", key: "doubledDice", value }));
const DRIVEN = ["maneuverFoot", "maneuverVehicle", "maneuverPersonalVehicle", "maneuverCrewedVehicle", "maneuverAnimal", "mechanics.repair"];

describe("doubled action dice (p65)", () => {
	it("gives the Soldier's accurate to attack checks only", () => {
		const doubled = doubledDiceOf(coreRules([["Accurate", { attack: true }]]));
		expect(doubled.abilities).toEqual(["accurate"]);
		expect(doublesDice(doubled, { attack: true })).toBe(true);
		expect(doublesDice(doubled, { attribute: "str", skill: "athletics" })).toBe(false);
	});

	it("gives the skill abilities to their checks", () => {
		const doubled = doubledDiceOf([...coreRules([["Astute", { attributes: ["int", "wis"] }], ["Driven", { checks: DRIVEN }]]), { name: "Fight On", kind: "note" }]);
		expect(doubled.abilities).toEqual(["astute", "driven"]);
		expect(doublesDice(doubled, { attack: true })).toBe(false);
		expect(doublesDice(doubled, { attribute: "wis", skill: "notice" })).toBe(true);
		expect(doublesDice(doubled, { attribute: "dex", skill: "drive", check: "maneuverVehicle" })).toBe(true);
		expect(doublesDice(doubled, { attribute: "dex", skill: "electronics", check: "repair" })).toBe(false);
		expect(doublesDice(doubled, { attribute: "dex", skill: "mechanics", check: "repair" })).toBe(true);
		expect(doublesDice(null, { attack: true })).toBe(false);
	});
});
