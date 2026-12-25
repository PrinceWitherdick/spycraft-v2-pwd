import { describe, expect, it } from "vitest";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import {
	ABILITY_RULE_FIELDS,
	abilitiesWithRules,
	apartModifiers,
	availableTricks,
	boxRef,
	derivedModifiers,
	effectRules,
	errorParts,
	featCountByTree,
	hitSaves,
	offeredEffects,
	rerollOffers,
	rollFieldModifiers,
	ruleSourceRef,
	withApartResistances,
	withRuleResistances,
	chosenName,
	heldAbilities,
	heldFeats,
	expandSourceRules,
	raiseTreeInsight,
	ruleBaseName,
	resolveSourceRules,
	readCell,
	resolveValue,
	rollModifiers,
	ruleEffects,
	ruleNotes,
	reactionTriggered,
	sourceGrants,
	sourceRules,
	trickGroup
} from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";

describe("formulas", () => {
	const context = { numeral: 2, classLevel: 7, careerLevel: 9, startingDice: 3, mod: { dex: 3 }, base: { fortitude: 5 }, cell: { uses: 2 } };

	it("call only the formula functions, and count feats by tree", () => {
		expect(resolveValue("toString + 5", context)).toBe(5);
		expect(featCountByTree([{ tree: "chase" }, { tree: "chase" }, { tree: "melee" }])).toEqual({ chase: 2, melee: 1 });
		expect(featCountByTree(undefined)).toEqual({});
	});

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
		// Each named for its feat, so a bonus it gives is named on a card (F-167).
		expect(sourceGrants(sources)).toEqual([
			{ type: "bonus", key: "fortitude", value: 3, source: "feat:f1", sourceName: "Smoke Feat" },
			{ type: "forte", key: "rifle", value: 1, option: "", source: "feat:f1", sourceName: "Smoke Feat" }
		]);
	});

	it("work out their rules' values and give each a lasting ref", () => {
		const sources = heldFeats([feat({ rules: [{ id: "cqb", kind: "modifier", roll: "attack", value: "@mod.dex", when: { band: "cqb" } }] })]);
		const [rule] = sourceRules(sources, { mod: { dex: 2 } });
		expect(rule).toMatchObject({ ref: "feat:f1/cqb", name: "Smoke Feat", value: 2, source: "feat" });
	});

	it("expand once and resolve with each context, as sourceRules does, sharing no rule between contexts", () => {
		const sources = [
			...heldFeats([feat({ pick: "rifle", choice: "a", rules: [
				{ id: "pick", kind: "modifier", roll: "attack", value: "@mod.dex", when: { weapon: { proficiency: "@pick" } }, text: "With your @pick" },
				{ kind: "effect", key: "classSkill", value: ["@option"], eachOption: true },
				{ kind: "note", text: "b only", option: "b" },
				{ kind: "action", key: "rage", text: "Rage", uses: { per: "session", max: "@mod.con" }, input: {} }
			] })]),
			{ ref: "ability:c:k", name: "Ability", source: "ability", grants: [], options: ["x"], optionPicks: { x: ["bluff"] }, abilityPicks: ["handgun"],
				context: { numeral: 1 }, rules: [
					{ kind: "effect", key: "classSkill", value: "@optionPicks", option: "x" },
					{ kind: "effect", key: "prereqBoost", value: "@abilityPicks" },
					{ kind: "note", text: "later", minStage: 2 }
				] }
		];
		const expanded = expandSourceRules(sources);
		for (const context of [{ mod: { dex: 2, con: 1 } }, { mod: { dex: 4, con: 3 } }]) expect(resolveSourceRules(expanded, context)).toEqual(sourceRules(sources, context));
		const [first, second] = [resolveSourceRules(expanded, { mod: { dex: 2 } }), resolveSourceRules(expanded, { mod: { dex: 4 } })];
		expect(first[0]).not.toBe(second[0]);
		expect(first.map((rule) => [rule.ref, rule.value ?? null])).toEqual([
			["feat:f1/pick", 2], ["feat:f1/1:a", ["a"]], ["feat:f1/3", null], ["ability:c:k/0", ["bluff"]], ["ability:c:k/1", ["handgun"]]
		]);
		expect(first[0]).toMatchObject({ when: { weapon: { proficiency: "rifle" } }, text: "With your rifle" });
		expect(first[2]).toMatchObject({ uses: { per: "session", max: 0 }, input: { max: 0 } });
		expect(resolveSourceRules(expanded, { numeral: 2 }).map((rule) => rule.ref), "the source's own numeral counts").not.toContain("ability:c:k/2");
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
	// F-155: a card credits a feat or ability with what was chosen for it, as its row names it (Favored Gear's pick, p199;
	// Research Project's option, p43), while the rules that tell a feat by its own name still do.
	it("name their rules and grants with what was chosen, keeping the source's own name", () => {
		const sources = heldFeats([
			feat({ chosen: "Glock 17", grants: [{ type: "bonus", key: "fortitude", value: 1 }], rules: [{ id: "a", kind: "modifier", roll: "attack", value: 1, type: "insight" }] }),
			feat({ id: "f2", rules: [{ id: "a", kind: "modifier", roll: "attack", value: 1 }] })
		]);
		const rules = sourceRules(sources);
		expect(rules[0]).toMatchObject({ name: "Smoke Feat (Glock 17)", baseName: "Smoke Feat" });
		expect(rules[1].name).toBe("Smoke Feat");
		expect(rules[1]).not.toHaveProperty("baseName");
		expect(rules.map(ruleBaseName)).toEqual(["Smoke Feat", "Smoke Feat"]);
		expect(sourceGrants(sources)[0].sourceName).toBe("Smoke Feat (Glock 17)");
		// A Terrain feat's insight rises by its own name (Woodcraft, p46).
		expect(raiseTreeInsight(rules, ["Smoke Feat"], 1)[0].value).toBe(2);
		expect(chosenName("Research Project", "")).toBe("Research Project");
	});

	it("name a class ability's rules with its options chosen, by class and ability key", () => {
		const held = heldAbilities({
			classes: [{ id: "sci", name: "Scientist", level: 2, abilities: [{ key: "research project", text: "Research project", levels: [2] }] }],
			sources: { sci: [{ name: "Research Project", options: [{ key: "lab", label: "Lab" }], rules: [{ kind: "note", text: "x", option: "lab" }] }] },
			picks: { sci: [{ ability: "research project", option: "lab" }] },
			chosen: { sci: { "research project": "Lab" } }
		});
		expect(held[0].chosen).toBe("Lab");
		expect(sourceRules(held)[0]).toMatchObject({ name: "Research Project (Lab)", baseName: "Research Project" });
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

	it("name a modifier on the card by its own name where it gives one (F-046)", () => {
		const named = [{ ref: "v", name: "Sedan", cardName: "Sedan: untrained", kind: "modifier", roll: "skill", value: -4 }];
		expect(rollModifiers(named, "skill", { skill: "drive" }).modifiers[0].name).toBe("Sedan: untrained");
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

	it("combine damage multipliers the same way whatever their order (p331)", () => {
		const scale = (value, ref) => ({ ref, name: ref, kind: "effect", key: "damageScale", value });
		const half = scale(0.5, "half");
		const twice = scale(2, "twice");
		const again = scale(2, "again");
		// ×2 and ×2 make ×3, and the ½ scales that: ×1.5 in every order.
		for (const order of [[half, twice, again], [twice, half, again], [twice, again, half]]) {
			expect(ruleEffects(order, "attack", {}).effects.damageScale).toBe(1.5);
		}
	});

	it("gather every part of a roll in one pass, as each part alone would", () => {
		const context = { skill: "bluff", check: "fastTalk", braced: true };
		for (const roll of ["skill", "attack"]) {
			const parts = rollFieldModifiers(rules, roll, context, { ticked: new Set(["d"]) });
			expect(Object.keys(parts)).toEqual(["bonus", "threat", "error", "cap"]);
			for (const field of Object.keys(parts)) expect(parts[field]).toEqual(rollModifiers(rules, roll, context, { ticked: new Set(["d"]), field }));
		}
	});

	it("add derived modifiers only when they certainly hold", () => {
		expect(derivedModifiers(rules, { armor: "partial" })).toEqual({ drMelee: 1 });
		expect(derivedModifiers(rules, {})).toEqual({});
	});

	it("add derived modifiers up, and keep the best of those apart, each without the other", () => {
		const derived = (target, value, extra = {}) => ({ kind: "modifier", roll: "derived", target, value, ...extra });
		const held = [derived("speed", 5), derived("speed", 10), derived("speed", 15, { apart: true }), derived("speed", 20, { apart: true }),
			derived("speed", 30, { uses: { per: "scene", max: 1 } })];
		expect(derivedModifiers(held, {})).toEqual({ speed: 15 });
		expect(apartModifiers(held, {})).toEqual({ speed: 20 });
	});

	it("raise resistances by the rules, the apart ones as the better of the two, a total one staying so", () => {
		expect(withRuleResistances({ cold: 2, fire: "all" }, { coldResistance: 3, fireResistance: 2, heatResistance: 1 })).toEqual({ cold: 5, fire: "all", heat: 1 });
		expect(withApartResistances({ cold: 2, fire: "all" }, { coldResistance: 3, fireResistance: 2, heatResistance: 1 })).toEqual({ cold: 3, fire: "all", heat: 1 });
		expect(withApartResistances({ cold: 4 }, { coldResistance: 3 })).toEqual({ cold: 4 });
	});

	it("name a rule's source by its ref, a teammate's rule keeping its own source", () => {
		expect(ruleSourceRef({ ref: "feat:abc/3" })).toBe("feat:abc");
		expect(ruleSourceRef({ ref: "ability:cls:key/fury:melee" })).toBe("ability:cls:key");
		expect(ruleSourceRef({ ref: "team:holder/feat:abc/3" })).toBe("team:holder/feat:abc");
		expect(ruleSourceRef({ ref: "ambush" })).toBe("ambush");
		expect(ruleSourceRef({})).toBe("");
		expect(boxRef({ ref: "feat:abc/3", box: "key" })).toBe("feat:abc/box:key");
		expect(boxRef({ ref: "team:holder/feat:abc/3", box: "key" })).toBe("team:holder/feat:abc/box:key");
		expect(boxRef({ ref: "feat:abc/3" })).toBe("feat:abc/3");
	});

	it("offer a card's effects with a use left whose circumstances hold, or whose box was ticked", () => {
		const reroll = (ref, extra = {}) => ({ ref, name: ref, kind: "effect", key: "reroll", value: { dice: 1 }, uses: { per: "session", max: 1 }, ...extra });
		const held = [reroll("feat:a/0"), reroll("feat:b/0", { when: { ask: true } }), reroll("feat:c/0", { when: { skill: "notice" } }),
			{ ref: "feat:d/0", kind: "effect", key: "aimBonus", value: 1 }];
		expect(effectRules(held, "reroll").map((rule) => rule.ref)).toEqual(["feat:a/0", "feat:b/0", "feat:c/0"]);
		expect(offeredEffects(held, "reroll", { skill: "bluff" }).map((rule) => rule.ref)).toEqual(["feat:a/0"]);
		expect(offeredEffects(held, "reroll", { skill: "bluff" }, { ticked: new Set(["feat:b/0", "feat:c/0"]) }).map((rule) => rule.ref)).toEqual(["feat:a/0", "feat:b/0"]);
		expect(offeredEffects(held, "reroll", { skill: "bluff" }, { usesLeft: (rule) => (rule.ref === "feat:a/0" ? 0 : 1) })).toEqual([]);
		expect(rerollOffers(held, { skill: "notice" })).toEqual([
			{ ref: "feat:a/0", name: "feat:a/0", dice: 1, failedOnly: false }, { ref: "feat:c/0", name: "feat:c/0", dice: 1, failedOnly: false }
		]);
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
		expect(ruleProblems({ kind: "modifier", roll: "skill", field: "error", value: -1, min: 1 })).toEqual([]);
		expect(ruleProblems({ kind: "modifier", roll: "skill", value: -1, min: 1 })).toEqual(["only an error modifier takes min, and it's 1"]);
	});

	it("keep an error cut marked min 1 apart from those that may reach 0 (p202, p203; F-092, F-184)", () => {
		expect(errorParts([{ value: -1, min: 1 }, { value: -2 }, { value: 3 }, { value: "-2", min: 1 }])).toEqual({ error: 1, errorToOne: 3 });
		expect(errorParts([])).toEqual({ error: 0, errorToOne: 0 });
		const parts = rollFieldModifiers([{ kind: "modifier", roll: "skill", field: "error", value: -1, min: 1, ref: "feat:a/x", name: "Mark" }], "skill", {});
		expect(errorParts(parts.error.modifiers)).toEqual({ error: 0, errorToOne: 1 });
	});

	it("read every action part's counts from one table: those it needs, each a number or formula, worked out with the source", () => {
		const action = (extra) => ({ kind: "action", key: "a", text: "Act", ...extra });
		expect(ruleProblems(action({ synchronized: {} }))).toEqual(["synchronized needs a stage"]);
		expect(ruleProblems(action({ bonusDice: { die: 4 } }))).toEqual(["bonus dice need a count"]);
		expect(ruleProblems(action({ forage: {} }))).toEqual(["forage needs a stage"]);
		expect(ruleProblems(action({ sources: { stage: 1, level: true } }))).toEqual(["sources.level is a number or a formula"]);
		expect(ruleProblems(action({ freePick: { pack: "gear", name: "Kit", caliber: 1, stage: "@numeral", maxPower: [] } }))).toEqual(["freePick.maxPower is a number or a formula"]);
		expect(ruleProblems(action({ synchronized: { stage: "@gained" }, bonusDice: { count: 1 }, forage: { stage: 2 } }))).toEqual([]);
		const sources = [{ ref: "ability:c:k", name: "A", source: "ability", grants: [], options: [], context: { gained: 2, numeral: 3 }, rules: [
			action({ synchronized: { stage: "@gained" }, forage: { stage: "@numeral" }, bonusDice: { die: 4, count: "@mod.int" }, freePick: { stage: "@numeral", maxPower: "@numeral - 1" } })
		] }];
		expect(sourceRules(sources, { mod: { int: 2 } })[0]).toMatchObject({
			synchronized: { stage: 2 }, forage: { stage: 3 }, bonusDice: { die: 4, count: 2 }, freePick: { stage: 3, maxPower: 2 }
		});
	});

	it("check a stance's, trick's and action's own fields apart, and their shared ones alike", () => {
		expect(ruleProblems({ kind: "stance", key: "s", text: "Stance", noRun: "yes", idleMark: "idle" })).toEqual(["noRun is true or left out"]);
		expect(ruleProblems({ kind: "action", key: "a", text: "Act", idleMark: "idle", noRun: "yes" })).toEqual(["idleMark is a stance's mark key"]);
		expect(ruleProblems({ kind: "trick", key: "t", text: "Trick", group: "grapple", sleeper: 1, jointLock: true })).toEqual(["sleeper is true or left out"]);
		expect(ruleProblems({ kind: "trick", key: "t", text: "Trick", group: "grapple", attributeDamage: { choose: ["luck"] } }))
			.toEqual(["an attributeDamage chooses attributes and a whole amount"]);
		// Fling's throw into a square up to 15 ft. away (p191; F-164).
		expect(ruleProblems({ kind: "trick", key: "t", text: "Trick", group: "grapple", throwFeet: 15 })).toEqual([]);
		expect(ruleProblems({ kind: "trick", key: "t", text: "Trick", group: "grapple", throwFeet: "far" })).toEqual(["a throwFeet is a whole number of feet above 0"]);
		expect(ruleProblems({ kind: "trick", key: "t", text: "Trick", group: "unarmed", throwFeet: 15 })).toEqual(["only a grapple trick has throwFeet"]);
		expect(ruleProblems({ kind: "onHit", text: "Hit", attributeHit: { choose: [] }, save: { key: "fortitude" } })).toEqual(["an attributeHit chooses attributes"]);
		expect(ruleProblems({ kind: "stance", key: "s", text: "Stance", lecture: true, time: "half" })).toEqual(["a sweep, a cyclone or a lecture is a full action"]);
		expect(ruleProblems({ kind: "modifier", roll: "derived", target: "will", value: 1 })).toEqual([]);
		expect(ruleProblems({ kind: "modifier", roll: "derived", target: "cha", value: 1 })).toEqual([]);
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
		expect(reactionTriggered({ trigger: "approach" }, { success: true }, 15), "read from the map").toBe(false);
		expect(reactionTriggered({ trigger: "constructor" }, { success: true }, 15)).toBe(false);
		expect(ruleProblems({ kind: "reaction", trigger: "toString", text: "x" })).toEqual(["unknown trigger toString"]);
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

describe("abilitiesWithRules: an owned class brought up to its entry's rules", () => {
	const picks = { count: 1, kind: "proficiency", more: "proficiency" };
	const entry = { name: "Weapon Specialist I", description: "The entry's.", grants: [], rules: [{ id: "a", kind: "note" }], options: [{ key: "x" }], picks, slots: "distinct", crossClass: [] };

	it("brings an ability's own picks with the rest of its rules (p51)", () => {
		const [ability] = abilitiesWithRules([{ name: "Weapon Specialist I", description: "The copy's.", grants: [], rules: [], options: [], slots: "", crossClass: [] }], [entry]);
		expect(ability).toEqual({ ...entry, description: "The copy's." });
		expect(ABILITY_RULE_FIELDS).toContain("picks");
	});

	it("leaves picks out where the entry has none, a copy's own among them", () => {
		const { picks: _picks, ...bare } = entry;
		const [ability] = abilitiesWithRules([{ ...entry, rules: [] }], [bare]);
		expect("picks" in ability).toBe(false);
		expect(ability.rules).toEqual(bare.rules);
		const [never] = abilitiesWithRules([{ ...bare, picks: undefined }], [bare]);
		expect("picks" in never).toBe(false);
	});

	it("leaves an ability the entry doesn't name as it is", () => {
		const own = { name: "House Rule", description: "Ours.", grants: [], rules: [{ id: "b" }], options: [], slots: "", crossClass: [] };
		expect(abilitiesWithRules([own], [entry])).toEqual([own]);
		expect(abilitiesWithRules([own], undefined)).toEqual([own]);
	});
});
