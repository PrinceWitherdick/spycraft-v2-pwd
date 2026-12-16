/**
 * M209: the choices a class's abilities ask for, read from the class packs. Page numbers are PDF pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { heldAbilities } from "../../module/rules/feat-rules.js";
import { abilityPickParts, chosenChoices, classPickInput, heldClassSkillsOf, heldPickGroups, openAbilityPicks, picksAtLevel, picksCrossClassSkills, picksFromForm } from "../../module/rules/ability-picks.js";
import { abilityKey } from "../../module/rules/classes.js";

const CLASSES = fileURLToPath(new URL("../../packs/src/classes/", import.meta.url));
const classDoc = (file) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8")).system;

/** A class's choices at a class level, with what's picked. */
const groups = (file, classLevel, picks = [], extra = {}) => {
	const system = classDoc(file);
	return heldPickGroups({ ...classPickInput({ ...system, picks }, classLevel), ...extra });
};
const named = (list, name) => list.find((group) => group.name === name);

/** A form's values from groups, as the class sheet and the builder name their selects, with every slot's choice. */
function formOf(list) {
	const values = { abilityPicks: {}, crossPicks: {}, optionPicks: {}, ownPicks: {} };
	for (const group of list) {
		values.abilityPicks[group.index] = Object.fromEntries(group.picks.map((slot) => [slot.slot, slot.selected]));
		for (const cross of group.crossPicks) values.crossPicks[cross.crossIndex] = Object.fromEntries(cross.picks.map((slot) => [slot.slot, slot.selected]));
		for (const option of group.optionPicks) {
			values.optionPicks[group.index] ??= {};
			values.optionPicks[group.index][option.optionKey] = Object.fromEntries(option.picks.map((slot) => [slot.slot, slot.selected]));
		}
		if (group.ownPicks.length) values.ownPicks[group.index] = Object.fromEntries(group.ownPicks.map((slot) => [slot.slot, slot.selected]));
	}
	return values;
}

describe("the Soldier's Fight On (p51)", () => {
	it("asks once each time it's gained: 1, 2 and 3 slots at Levels 1, 3 and 5", () => {
		for (const [level, slots] of [[1, 1], [3, 2], [5, 3]]) expect(named(groups("soldier", level), "Fight On").picks, `Level ${level}`).toHaveLength(slots);
	});

	it("offers both choices in every slot, which may repeat", () => {
		const fightOn = named(groups("soldier", 3, [{ ability: "fight on", option: "feat" }]), "Fight On");
		for (const slot of fightOn.picks) expect(slot.options.map((option) => option.value)).toEqual(["feat", "proficiencies"]);
		expect(fightOn.picks.map((slot) => slot.selected)).toEqual(["feat", ""]);
	});

	it("counts the open slots and names their abilities", () => {
		expect(openAbilityPicks(groups("soldier", 1))).toEqual({ open: 1, names: ["Fight On"] });
		expect(openAbilityPicks(groups("soldier", 1, [{ ability: "fight on", option: "feat" }]))).toEqual({ open: 0, names: [] });
		expect(openAbilityPicks(groups("soldier", 3, [{ ability: "fight on", option: "feat" }])).open).toBe(1);
	});

	it("leaves out an ability that asks for nothing", () => {
		expect(groups("soldier", 1).map((group) => group.name)).toEqual(["Fight On"]);
		const system = classDoc("soldier");
		const input = { abilities: system.abilities, rows: system.table, classLevel: 1 };
		expect(heldPickGroups(input, ["fight on"]).map((group) => group.name)).toEqual(["Fight On"]);
		expect(heldPickGroups(input, ["accurate"])).toEqual([]);
		expect(abilityPickParts({ abilities: classDoc("soldier").abilities, rows: classDoc("soldier").table, classLevel: 1 }).length).toBe(classDoc("soldier").abilities.length);
		// Only the abilities held are built; each part carries its key and the levels it comes at.
		const only = abilityPickParts({ ...input, only: new Set(["fight on"]) });
		expect(only).toEqual([expect.objectContaining({ key: "fight on", name: "Fight On", levels: expect.arrayContaining([1]) })]);
	});
});

describe("the Soldier's Weapon Specialist (p51)", () => {
	it("asks for an option and a proficiency of its own at Level 6, from those held", () => {
		const specialist = named(groups("soldier", 6, [], { proficiencies: ["rifle", "handgun"] }), "Weapon Specialist");
		expect(specialist.picks).toHaveLength(1);
		expect(specialist.ownPicks).toHaveLength(1);
		expect(specialist.ownPicks[0].options).toEqual([{ value: "rifle", labelKey: "spycraft.proficiencies.rifle" }, { value: "handgun", labelKey: "spycraft.proficiencies.handgun" }]);
	});

	it("offers only the proficiencies an agent holds, none when they hold none, any off an agent (F-289, p51)", () => {
		const none = named(groups("soldier", 6, [], { proficiencies: [] }), "Weapon Specialist");
		expect(none.ownPicks[0].options, "no proficiency held").toEqual([]);
		// One chosen already stays listed, so the sheet shows it.
		const kept = named(groups("soldier", 6, [{ ability: "weapon specialist.own", option: "rifle" }], { proficiencies: [] }), "Weapon Specialist");
		expect(kept.ownPicks[0].options.map((option) => option.value)).toEqual(["rifle"]);
		const anywhere = named(groups("soldier", 6, [], { proficiencies: null }), "Weapon Specialist");
		expect(anywhere.ownPicks[0].options.length).toBeGreaterThan(10);
	});

	it("counts a proficiency picked only while the agent holds it (F-289, p51)", () => {
		const soldier = classDoc("soldier");
		const held = (proficiencies) => heldAbilities({
			classes: [{ id: "c", name: "Soldier", level: 6, abilities: [{ key: "weapon specialist", text: "Weapon Specialist", levels: [6] }] }],
			sources: { c: soldier.abilities },
			picks: { c: [{ ability: "weapon specialist", option: "killerInstinct" }, { ability: "weapon specialist.own", option: "rifle" }] },
			proficiencies
		})[0].abilityPicks;
		expect(held(["rifle"])).toEqual(["rifle"]);
		expect(held([]), "not held").toEqual([]);
		expect(held(null), "unknown: as picked").toEqual(["rifle"]);
	});

	it("asks for another proficiency when that's the option picked", () => {
		const picks = [{ ability: "weapon specialist", option: "proficiency" }];
		expect(named(groups("soldier", 6, picks), "Weapon Specialist").ownPicks).toHaveLength(2);
	});
});

describe("the Sniper's Perfect Killer (p82)", () => {
	it("asks at Levels 4, 6 and 8, each pick a different option", () => {
		for (const [level, slots] of [[4, 1], [6, 2], [8, 3]]) expect(named(groups("sniper", level), "Perfect Killer").picks, `Level ${level}`).toHaveLength(slots);
		const killer = named(groups("sniper", 6, [{ ability: "perfect killer", option: "oneShot" }]), "Perfect Killer");
		expect(killer.picks[1].options.map((option) => option.value)).not.toContain("oneShot");
		expect(killer.picks[0].options.map((option) => option.value)).toContain("oneShot");
	});

	it("asks nothing before Level 4", () => {
		expect(named(groups("sniper", 3), "Perfect Killer")).toBeUndefined();
	});
});

describe("the Hacker's Mad Skillz (p38–39)", () => {
	it("asks for Hard-Wired's 3 class skills once it's picked", () => {
		const madSkillz = named(groups("hacker", 6, [{ ability: "mad skillz", option: "hardWired" }]), "Mad Skillz");
		expect(madSkillz.optionPicks).toHaveLength(1);
		expect(madSkillz.optionPicks[0].picks).toHaveLength(3);
		expect(madSkillz.optionPicks[0].picks[0].options.map((option) => option.value)).toEqual([...classDoc("hacker").classSkills]);
		expect(openAbilityPicks([madSkillz])).toEqual({ open: 3, names: ["Mad Skillz"] });
	});
});

describe("Skill Mastery's class skill (p38–39, p44; F-199)", () => {
	it("asks for 1 class skill once it's picked, for every class that offers it", () => {
		for (const [file, name] of [["scientist", "Research Project"], ["hacker", "Mad Skillz"], ["intruder", "Criminal Mind"], ["wheelman", "Drivers Only"]]) {
			const group = named(groups(file, 20, [{ ability: abilityKey(name), option: "skillMastery" }]), name);
			expect(group.optionPicks, file).toHaveLength(1);
			expect(group.optionPicks[0].picks, file).toHaveLength(1);
			expect(group.optionPicks[0].picks[0].options.map((option) => option.value), file).toEqual([...classDoc(file).classSkills]);
		}
	});

	it("asks it of a Pointman who took Masks' Skill Mastery cross-class, and keeps it under the pick's key", () => {
		const picks = [{ ability: "cross-class ability", option: "faceman: masks" }, { ability: "faceman: masks", option: "skillMastery" }];
		const cross = named(groups("pointman", 6, picks), "Cross-Class Ability");
		expect(cross.optionPicks).toHaveLength(1);
		expect(cross.optionPicks[0].pickKey).toBe("faceman: masks.skillMastery");
		// "Your Faceman class skills" (p37): the Faceman's, not the Pointman's (rules as written, 2026-12-16).
		const offered = cross.optionPicks[0].picks[0].options.map((option) => option.value);
		expect(offered).toEqual([...classDoc("faceman").classSkills]);
		expect(offered).not.toEqual([...classDoc("pointman").classSkills]);
		const schemer = named(groups("schemer", 20, picks), "Cross-Class Ability");
		expect(schemer.optionPicks[0].picks[0].options.map((option) => option.value)).toEqual([...classDoc("faceman").classSkills]);
		const chosen = [...picks, { ability: "faceman: masks.skillMastery", option: "bluff" }];
		const back = picksFromForm(classDoc("pointman").abilities, formOf(groups("pointman", 6, chosen)));
		expect(back).toContainEqual({ ability: "faceman: masks.skillMastery", option: "bluff" });
		// The rules read the skill picked.
		const system = classDoc("pointman");
		const held = heldAbilities({
			classes: [{ id: "p", name: "Pointman", level: 6, abilities: [{ key: "cross-class ability", text: "Cross-Class Ability", levels: [2] }] }],
			sources: { p: system.abilities }, picks: { p: chosen }
		});
		const masks = held.find((source) => source.ref.endsWith("faceman: masks"));
		expect(masks.optionPicks).toEqual({ skillMastery: ["bluff"] });
	});
});

describe("the Pointman's Cross-Class Ability (p42)", () => {
	it("asks for a cross-class pick's own options", () => {
		const picks = [{ ability: "cross-class ability", option: "soldier: fight on" }];
		const cross = named(groups("pointman", 6, picks), "Cross-Class Ability");
		expect(cross.crossPicks).toHaveLength(1);
		expect(cross.crossPicks[0].picks[0].options.map((option) => option.value)).toEqual(["feat", "proficiencies"]);
	});
});

describe("what a row names as chosen (F-155, F-277)", () => {
	it("names the Cross-Class Ability's picks and their own options (p42)", () => {
		const picks = [{ ability: "cross-class ability", option: "soldier: fight on" }, { ability: "soldier: fight on", option: "feat" }];
		const cross = named(groups("pointman", 6, picks), "Cross-Class Ability");
		const chosen = chosenChoices(cross);
		expect(chosen.map((entry) => entry.value)).toEqual(["soldier: fight on", "feat"]);
		expect(chosen[0].label).toMatch(/Fight On/i);
	});

	it("counts an option picked twice once, with how many times (Fight On, p51)", () => {
		const fightOn = named(groups("soldier", 3, [{ ability: "fight on", option: "feat" }, { ability: "fight on", option: "feat" }]), "Fight On");
		expect(chosenChoices(fightOn)).toEqual([expect.objectContaining({ value: "feat", count: 2 })]);
	});

	it("names a skill by its key for the sheet to localize, and nothing when nothing's chosen (Hard-Wired, p39)", () => {
		const picks = [{ ability: "mad skillz", option: "hardWired" }, { ability: "mad skillz.hardWired", option: "computers" }];
		const madSkillz = named(groups("hacker", 6, picks), "Mad Skillz");
		expect(chosenChoices(madSkillz).map((entry) => entry.labelKey ?? entry.label)).toEqual([expect.any(String), "spycraft.skills.computers"]);
		expect(chosenChoices(named(groups("soldier", 1), "Fight On"))).toEqual([]);
	});
});

describe("picksFromForm", () => {
	it("gives back the picks the groups were made from", () => {
		const cases = [
			["soldier", 5, [{ ability: "fight on", option: "feat" }, { ability: "fight on", option: "proficiencies" }, { ability: "fight on", option: "feat" }]],
			["soldier", 6, [{ ability: "fight on", option: "feat" }, { ability: "weapon specialist", option: "proficiency" }, { ability: "weapon specialist.own", option: "rifle" }, { ability: "weapon specialist.own", option: "handgun" }]],
			["sniper", 8, [{ ability: "perfect killer", option: "oneShot" }, { ability: "perfect killer", option: "nest" }, { ability: "perfect killer", option: "sprint" }]],
			["hacker", 6, [{ ability: "mad skillz", option: "hardWired" }, { ability: "mad skillz.hardWired", option: "computers" }, { ability: "mad skillz.hardWired", option: "electronics" }]],
			["pointman", 6, [{ ability: "cross-class ability", option: "soldier: fight on" }, { ability: "soldier: fight on", option: "feat" }]]
		];
		for (const [file, level, picks] of cases) {
			const stored = classDoc(file).abilities;
			const back = picksFromForm(stored, formOf(groups(file, level, picks)));
			const sorted = (list) => list.map(({ ability, option }) => `${ability}|${option}`).sort();
			expect(sorted(back), file).toEqual(sorted(picks));
		}
	});

	it("drops an empty slot", () => {
		const stored = classDoc("soldier").abilities;
		const index = stored.findIndex((ability) => ability.name === "Fight On");
		expect(picksFromForm(stored, { abilityPicks: { [index]: { 0: "", 1: "feat" } } })).toEqual([{ ability: "fight on", option: "feat" }]);
	});
});

describe("picksAtLevel: a class's picks once a level is undone (F-017)", () => {
	const crash = abilityKey("Crash Course");
	const wheelman = (picks, classLevel) => classPickInput({ ...classDoc("wheelman"), picks }, classLevel);

	it("drops the choice the undone level made (Crash Course at Wheelman 3 and 5, p53)", () => {
		const picks = [{ ability: crash, option: "feat" }, { ability: crash, option: "focuses" }];
		expect(picksAtLevel(wheelman(picks, 5), 4)).toEqual([{ ability: crash, option: "feat" }]);
		expect(picksAtLevel(wheelman(picks, 5), 2)).toEqual([]);
	});

	it("keeps what the level below still has room for, and picks the class doesn't know", () => {
		const picks = [{ ability: crash, option: "feat" }, { ability: "someoneElse", option: "x" }];
		expect(picksAtLevel(wheelman(picks, 4), 3)).toEqual(picks);
	});
});

describe("Versatility picks cross-class skills only (p41, p87; F-249, rules as written)", () => {
	const versatility = (file, level, picks, held) => named(abilityPickParts(classPickInput({ ...classDoc(file), picks }, level, null, held)), "Versatility");
	const offered = (group, slot = 0) => group.picks[slot].options.map((option) => option.value);

	it("leaves out a skill the origin made a class skill (\"always a class skill\", p20–23), on an agent", () => {
		expect(offered(versatility("pointman", 1, [], null))).toContain("athletics");
		// A Pointman with Athletics a class skill from the origin: it isn't cross-class for them (p30).
		const held = [...classDoc("pointman").classSkills, "athletics"];
		expect(offered(versatility("pointman", 1, [], held))).not.toContain("athletics");
		expect(offered(versatility("virtuoso", 2, [], [...classDoc("virtuoso").classSkills, "athletics"]))).not.toContain("athletics");
	});

	it("keeps a skill this Versatility picked, which is a class skill because of it", () => {
		const key = abilityKey("Versatility");
		const picks = [{ ability: key, option: "athletics" }];
		const held = [...classDoc("pointman").classSkills, "athletics"];
		const group = versatility("pointman", 1, picks, held);
		expect(group.picks[0].selected).toBe("athletics");
		expect(offered(group, 0)).toContain("athletics");
		expect(offered(group, 1)).toContain("acrobatics");
	});

	it("reads an agent's class skills from its skills, and leaves By Any Means (any skill, p32) alone", () => {
		expect(heldClassSkillsOf({ bluff: { classSkill: true }, drive: { classSkill: false } })).toEqual(["bluff"]);
		expect(heldClassSkillsOf(undefined)).toBe(null);
		const advocate = classDoc("advocate");
		expect(picksCrossClassSkills(advocate.abilities.find((ability) => ability.name === "By Any Means"))).toBe(false);
		expect(picksCrossClassSkills(classDoc("pointman").abilities.find((ability) => ability.name === "Versatility"))).toBe(true);
	});
});
