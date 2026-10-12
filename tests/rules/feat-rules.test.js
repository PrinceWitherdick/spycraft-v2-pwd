import { describe, expect, it } from "vitest";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import {
	availableTricks,
	derivedModifiers,
	hitSaves,
	perDieDamage,
	heldAbilities,
	heldFeats,
	readCell,
	resolveValue,
	rollModifiers,
	ruleEffects,
	ruleNotes,
	reactionTriggered,
	ruleProblems,
	sourceGrants,
	sourceRules,
	trickGroup
} from "../../module/rules/feat-rules.js";
import { markValues, marksInForce, spendUses, usesLeft } from "../../module/rules/feat-uses.js";

describe("formulas", () => {
	const context = { numeral: 2, classLevel: 7, careerLevel: 9, startingDice: 3, mod: { dex: 3 }, base: { fortitude: 5 }, cell: { uses: 2 } };

	it("read the character's and the ability's numbers", () => {
		expect(resolveValue(4, context)).toBe(4);
		expect(resolveValue("@numeral", context)).toBe(2);
		expect(resolveValue("@mod.dex + 2", context)).toBe(5);
		expect(resolveValue("@classLevel / 2", context)).toBe(3);
		expect(resolveValue("ceil(@classLevel / 2)", context)).toBe(4);
		expect(resolveValue("max(1, @mod.str)", context)).toBe(1);
		expect(resolveValue("@base.fortitude", context)).toBe(5);
		expect(resolveValue("@cell.uses * 2", context)).toBe(4);
		expect(resolveValue("", context)).toBe(0);
	});

	it("keep dice, working out what's in braces", () => {
		expect(resolveValue("1d6", context)).toBe("1d6");
		expect(resolveValue("{@numeral}d6", context)).toBe("2d6");
		expect(resolveValue("{@classLevel / 2}d4+1", context)).toBe("3d4+1");
	});

	it("read a class table cell's uses and bonus", () => {
		expect(readCell("Mental leap 1/session")).toEqual({ uses: 1, per: "session", bonus: 0 });
		expect(readCell("Ranged sneak attack +1d6")).toEqual({ uses: 0, per: "", bonus: "1d6" });
		expect(readCell("Fortunes of war II")).toEqual({ uses: 0, per: "", bonus: 0 });
		expect(readCell("Quick change 2/session")).toMatchObject({ uses: 2 });
		expect(readCell("Bonus +2")).toMatchObject({ bonus: 2 });
	});
});

describe("conditions", () => {
	it("hold, fail, or can't be told", () => {
		expect(matchWhen(null, {})).toBe(true);
		expect(matchWhen({ skill: ["bluff", "impress"] }, { skill: "bluff" })).toBe(true);
		expect(matchWhen({ skill: "bluff" }, { skill: "notice" })).toBe(false);
		expect(matchWhen({ skill: "bluff" }, {})).toBeUndefined();
		expect(matchWhen({ skill: "bluff", odds: 2 }, { skill: "notice" })).toBe(false);
		expect(matchWhen({ skill: "bluff", odds: 2 }, { skill: "bluff" })).toBeUndefined();
		expect(matchWhen({ check: "athletics.forcedMarch" }, { skill: "athletics", check: "forcedMarch" })).toBe(true);
	});

	it("read the weapon, the target and the character", () => {
		const context = { weapon: { kind: "firearm", ranged: true, qualities: ["AP"] }, band: "cqb", target: { flanked: true, special: false }, statuses: ["braced"] };
		expect(matchWhen({ weapon: { ranged: true }, band: "cqb" }, context)).toBe(true);
		expect(matchWhen({ weapon: { kind: "melee" } }, context)).toBe(false);
		expect(matchWhen({ weapon: { quality: "AP" } }, context)).toBe(true);
		expect(matchWhen({ flanked: true }, context)).toBe(true);
		expect(matchWhen({ targetSpecial: false }, context)).toBe(true);
		expect(matchWhen({ status: "braced" }, context)).toBe(true);
		expect(matchWhen({ notStatus: "fatigued" }, context)).toBe(true);
		expect(matchWhen({ weapon: { kind: "firearm" } }, { weapon: null })).toBe(false);
	});
});

describe("feats and abilities as rule sources", () => {
	const feat = (extra) => ({ id: "f1", name: "Smoke Feat", ...extra });

	it("bring their grants, with the option chosen and the pick in place", () => {
		const sources = heldFeats([feat({
			choice: "partial", pick: "rifle",
			grants: [
				{ type: "bonus", key: "fortitude", value: 3 },
				{ type: "forte", key: "@pick", value: 1, option: "" },
				{ type: "speed", value: 5, option: "moderate" }
			]
		})]);
		expect(sourceGrants(sources)).toEqual([
			{ type: "bonus", key: "fortitude", value: 3, source: "feat:f1" },
			{ type: "forte", key: "rifle", value: 1, option: "", source: "feat:f1" }
		]);
	});

	it("work out their rules' values and give each a lasting ref", () => {
		const sources = heldFeats([feat({ rules: [{ id: "cqb", kind: "modifier", roll: "attack", value: "@mod.dex", when: { band: "cqb" } }] })]);
		const [rule] = sourceRules(sources, { mod: { dex: 2 } });
		expect(rule).toMatchObject({ ref: "feat:f1/cqb", name: "Smoke Feat", value: 2, source: "feat" });
	});

	it("find the abilities a class's levels bring, with their stage and cell", () => {
		const held = heldAbilities({
			classes: [{ id: "soldier", name: "Soldier", level: 5, abilities: [
				{ key: "fortunes of war", text: "Fortunes of war II", levels: [2, 5] },
				{ key: "quick change", text: "Quick change 2/session", levels: [3] },
				{ key: "unknown", text: "Unknown", levels: [1] }
			] }],
			sources: { soldier: [
				{ name: "Fortunes of War", grants: [], rules: [{ kind: "modifier", roll: "derived", target: "drMelee", value: "@numeral" }] },
				{ name: "Quick Change", rules: [{ kind: "note", text: "x", uses: { per: "session", max: "@cell.uses" } }] }
			] },
			legacy: { "fortunes of war": { stage: 3 } }
		});
		expect(held.map((entry) => entry.ref)).toEqual(["ability:soldier:fortunes of war", "ability:soldier:quick change"]);
		expect(held[0].context).toMatchObject({ numeral: 3, classLevel: 5 });
		const rules = sourceRules(held);
		expect(rules[0].value).toBe(3);
		expect(rules[1].uses).toEqual({ per: "session", max: 2 });
	});
});

describe("applying rules", () => {
	const rules = [
		{ ref: "a", name: "Actor", kind: "modifier", roll: "skill", type: "insight", value: 2, when: { skill: ["bluff", "impress"] } },
		{ ref: "b", name: "Guts", kind: "modifier", roll: "skill", value: 4, when: { check: ["athletics.forcedMarch"] } },
		{ ref: "c", name: "Odds", kind: "modifier", roll: "attack", value: 1, when: { odds: 2 }, text: "With 2-to-1 odds" },
		{ ref: "d", name: "Once", kind: "modifier", roll: "skill", value: 2, uses: { per: "session", max: 1 }, text: "Once a session" },
		{ ref: "e", name: "Mastery", kind: "modifier", roll: "attack", field: "threat", value: 1, when: { braced: true } },
		{ ref: "f", name: "Marks", kind: "effect", key: "rangeScale", value: 1.5, when: { weapon: { kind: "firearm" } } },
		{ ref: "g", name: "Marks II", kind: "effect", key: "rangeScale", value: 2 },
		{ ref: "h", name: "Armor", kind: "modifier", roll: "derived", target: "drMelee", value: 1, when: { armor: "partial" } },
		{ ref: "i", name: "Note", kind: "note", text: "Reminder", scope: "attack", when: { weapon: { kind: "firearm" } } }
	];

	it("apply what certainly fits a roll, and offer what can't be told", () => {
		const skill = rollModifiers(rules, "skill", { skill: "bluff", check: "fastTalk" });
		expect(skill.modifiers).toEqual([{ label: "feat", name: "Actor", type: "insight", value: 2, ref: "a" }]);
		expect(skill.offered.map((entry) => entry.ref)).toEqual(["d"]);
		const ticked = rollModifiers(rules, "skill", { skill: "bluff", check: "fastTalk" }, { ticked: new Set(["d"]) });
		expect(ticked.modifiers.map((entry) => entry.ref)).toEqual(["a", "d"]);
		const march = rollModifiers(rules, "skill", { skill: "athletics", check: "forcedMarch" });
		expect(march.modifiers.map((entry) => entry.ref)).toEqual(["b"]);
		expect(rollModifiers(rules, "attack", {}).offered.map((entry) => entry.ref)).toEqual(["c"]);
	});

	it("leave out a rule whose uses are spent", () => {
		const spent = rollModifiers(rules, "skill", { skill: "notice" }, { usesLeft: () => 0 });
		expect(spent.offered).toEqual([]);
	});

	it("change the threat range apart from the bonus", () => {
		expect(rollModifiers(rules, "attack", { braced: true }, { field: "threat" }).modifiers.map((entry) => entry.value)).toEqual([1]);
	});

	it("merge effects onto what's there", () => {
		expect(ruleEffects(rules, "attack", { weapon: { kind: "firearm" } }, { base: { attack: 1 } }).effects).toEqual({ attack: 1, rangeScale: 3 });
		expect(ruleEffects(rules, "attack", { weapon: { kind: "hurled" } }).effects).toEqual({ rangeScale: 2 });
	});

	it("add derived modifiers only when they certainly hold", () => {
		expect(derivedModifiers(rules, { armor: "partial" })).toEqual({ drMelee: 1 });
		expect(derivedModifiers(rules, {})).toEqual({});
	});

	it("list the notes that fit", () => {
		expect(ruleNotes(rules, "attack", { weapon: { kind: "melee" } })).toEqual([]);
		expect(ruleNotes(rules, "attack", { weapon: { kind: "firearm" } })).toEqual([{ name: "Note", text: "Reminder" }]);
		expect(ruleNotes(rules, null)).toHaveLength(1);
	});
});

describe("checking rules", () => {
	it("find what's wrong", () => {
		expect(ruleProblems({ kind: "modifier", roll: "skill", value: 2 })).toEqual([]);
		expect(ruleProblems({ kind: "modifier", roll: "skills", value: 2 })).toEqual(["unknown roll skills"]);
		expect(ruleProblems({ kind: "modifier", roll: "derived", target: "luck", value: 1 })).toEqual(["unknown derived target luck"]);
		expect(ruleProblems({ kind: "effect", key: "warp" })).toEqual(["unknown effect warp"]);
		expect(ruleProblems({ kind: "note" })).toEqual(["a note needs text"]);
		expect(ruleProblems({ kind: "modifier", roll: "skill", value: 1, when: { phase: 1 } })).toEqual(["unknown condition phase"]);
		expect(ruleProblems({ kind: "modifier", roll: "skill", value: 1, option: "x" }, { options: ["y"] })).toEqual(["unknown option x"]);
		expect(ruleProblems({ kind: "modifier", roll: "skill", value: 1, uses: { per: "session", max: 1 } })).toEqual(["a rule with uses needs text"]);
	});
});

describe("uses", () => {
	const rule = { ref: "feat:x/0", uses: { per: "session", max: 2 } };

	it("count within the period and reset with a new one", () => {
		let records = [];
		expect(usesLeft(rule, records, { session: "4" })).toBe(2);
		records = spendUses(records, rule, { session: "4" });
		expect(usesLeft(rule, records, { session: "4" })).toBe(1);
		records = spendUses(records, rule, { session: "4" });
		expect(usesLeft(rule, records, { session: "4" })).toBe(0);
		expect(usesLeft(rule, records, { session: "5" })).toBe(2);
		records = spendUses(records, rule, { session: "4" }, -1);
		expect(usesLeft(rule, records, { session: "4" })).toBe(1);
		records = spendUses(records, rule, { session: "5" });
		expect(records).toEqual([{ ref: "feat:x/0", per: "session", epoch: "5", used: 1 }]);
	});

	it("keep marks in force only in the period they were set for", () => {
		const marks = [{ key: "rage", per: "combat", until: "c1", value: 2 }, { key: "old", per: "scene", until: "3", value: 1 }, { key: "unset", per: "round", until: "" }];
		const now = { combat: "c1", scene: "4", round: "" };
		expect(marksInForce(marks, now)).toEqual(["rage"]);
		expect(markValues(marks, now)).toEqual({ rage: 2 });
	});
});

describe("stances, tricks, hits and reactions (p178)", () => {
	const rules = [
		{ ref: "a", name: "Boxing Basics", kind: "trick", key: "doubleJab", text: "Double Jab", group: "unarmed", attacks: 2 },
		{ ref: "b", name: "Kicking Moves", kind: "trick", key: "guillotineKick", text: "Guillotine Kick", group: "unarmed", actions: ["kick"] },
		{ ref: "c", name: "Snap", kind: "trick", key: "snap", text: "Snap", group: "ranged" },
		{ ref: "d", name: "Brawling Moves", kind: "onHit", text: "Haymaker", when: { trick: "haymaker" }, save: { key: "fortitude", condition: "nauseated", rounds: "1" } }
	];

	it("offer a trick for the weapon's group and the action it goes with", () => {
		expect(trickGroup("unarmed")).toBe("unarmed");
		expect(trickGroup("firearm")).toBe("ranged");
		expect(availableTricks(rules, { kind: "unarmed" }).map((rule) => rule.key)).toEqual(["doubleJab"]);
		expect(availableTricks(rules, { kind: "unarmed", action: "kick" }).map((rule) => rule.key)).toEqual(["guillotineKick"]);
		expect(availableTricks(rules, { kind: "hurled" }).map((rule) => rule.key)).toEqual(["snap"]);
	});

	it("set off a reaction from the card's outcome", () => {
		expect(reactionTriggered({ trigger: "hit" }, { success: true }, 15)).toBe(true);
		expect(reactionTriggered({ trigger: "miss" }, { success: true }, 15)).toBe(false);
		expect(reactionTriggered({ trigger: "missBy", by: 5 }, { success: false, result: 9 }, 15)).toBe(true);
		expect(reactionTriggered({ trigger: "missBy", by: 5 }, { success: false, result: 12 }, 15)).toBe(false);
		expect(reactionTriggered({ trigger: "threat" }, { success: true, threat: true }, 15)).toBe(true);
	});

	it("put a hit's saves at 10 + the damage dealt", () => {
		expect(hitSaves([rules[3]], 7)).toEqual([{
			name: "Brawling Moves", save: "fortitude", dc: 17,
			consequence: { type: "featCondition", condition: "nauseated", rounds: "1", name: "Brawling Moves" }
		}]);
	});

	it("check the new kinds' data", () => {
		expect(ruleProblems({ kind: "stance", key: "closed", text: "Closed Stance" })).toEqual([]);
		expect(ruleProblems({ kind: "trick", key: "x", text: "X", group: "space" })).toEqual(["unknown trick group space"]);
		expect(ruleProblems({ kind: "reaction", trigger: "kill", text: "Cleave" })).toEqual(["unknown trigger kill"]);
		expect(ruleProblems({ kind: "onHit", text: "Wallop", save: { key: "luck" } })).toEqual(["unknown save luck"]);
		expect(ruleProblems({ kind: "action", text: "Rage" })).toEqual(["action needs a key"]);
	});

	it("give a long action or stance a short label for its button", () => {
		const text = "Talk your way past a checkpoint without a check";
		expect(ruleProblems({ kind: "action", key: "x", text })).toEqual(["a long action needs a label"]);
		expect(ruleProblems({ kind: "stance", key: "x", text })).toEqual(["a long stance needs a label"]);
		expect(ruleProblems({ kind: "trick", key: "x", text }), "a trick has no button").toEqual([]);
		expect(ruleProblems({ kind: "action", key: "x", text, label: "Pass a checkpoint" })).toEqual([]);
		expect(ruleProblems({ kind: "action", key: "x", text, label: "Talk your way past a checkpoint" })).toEqual(["a label should be a few words"]);
	});
});

describe("damage per die (Double Jab, p186)", () => {
	it("changes each die and keeps at least 1 a die", () => {
		expect(perDieDamage("2d6 + 3", -2)).toBe("max(2, 2d6 - 4) + 3");
		expect(perDieDamage("1d4", -2)).toBe("max(1, 1d4 - 2)");
		expect(perDieDamage("1d6", 0)).toBe("1d6");
	});
});
