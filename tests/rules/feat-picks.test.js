import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { bonusFeatSlots, boostedFacts, featCovers, fitBonusFeats, prerequisitesWithBoost, widenFeatSource } from "../../module/rules/feat-picks.js";
import { checkPrerequisites, featMatches, optionKeyOf, parsePrerequisites } from "../../module/rules/prerequisites.js";
import { normalizePrerequisites } from "../../scripts/parse/prerequisites.js";
import { pickFeat } from "../../module/rules/archetypes.js";

describe("bonusFeatSlots", () => {
	it("reads the class bonus feats limited to trees (p38, p44)", () => {
		const rules = [
			{ kind: "effect", key: "bonusFeats", value: 2, trees: ["gear", "advancedSkill"], ref: "ability:h1:bonus feat/feats", name: "Bonus Feat" },
			{ kind: "effect", key: "bonusFeats", value: 1, trees: ["basicSkill", "advancedSkill"], prereqCareerLevel: 2, ref: "ability:s1:intense study/feats", name: "Intense Study" },
			// No trees: any feat, as Fight On's (p51), which the plain allowance covers.
			{ kind: "effect", key: "bonusFeats", value: 1, ref: "ability:s2:fight on/feat", name: "Fight On" },
			{ kind: "effect", key: "bonusFeats", value: 0, trees: ["gear"], ref: "ability:h1:bonus feat/feats" }
		];
		expect(bonusFeatSlots(rules, { h1: "Hacker", s1: "Scientist" })).toEqual([
			{ ref: "ability:h1:bonus feat/feats", name: "Bonus Feat", className: "Hacker", trees: ["gear", "advancedSkill"], count: 2, careerLevel: 0 },
			{ ref: "ability:s1:intense study/feats", name: "Intense Study", className: "Scientist", trees: ["basicSkill", "advancedSkill"], count: 1, careerLevel: 2 }
		]);
	});
});

describe("fitBonusFeats", () => {
	const hacker = { trees: ["gear", "advancedSkill"], count: 1, careerLevel: 0 };
	const scientist = { trees: ["basicSkill", "advancedSkill"], count: 1, careerLevel: 2 };

	it("fits each pick with a feat of its trees", () => {
		const { fills, taken } = fitBonusFeats({ slots: [hacker], feats: [{ id: "a", tree: "basicCombat" }, { id: "b", tree: "gear" }] });
		expect(fills).toEqual({ b: 0 });
		expect(taken).toEqual([1]);
	});

	it("moves a feat to another pick to make room", () => {
		// The Advanced Skill feat could fill either; the Gear feat only the Hacker's.
		const { fills } = fitBonusFeats({ slots: [hacker, scientist], feats: [{ id: "adv", tree: "advancedSkill" }, { id: "gear", tree: "gear" }] });
		expect(fills).toEqual({ adv: 1, gear: 0 });
	});

	it("puts a feat that needs the higher career level only in such a pick, first", () => {
		const feats = [{ id: "plain", tree: "advancedSkill" }, { id: "boosted", tree: "advancedSkill", boosted: true }];
		expect(fitBonusFeats({ slots: [scientist], feats }).fills).toEqual({ boosted: 0 });
		expect(fitBonusFeats({ slots: [hacker], feats }).fills).toEqual({ plain: 0 });
	});

	it("lets a quality open a tree", () => {
		const fits = (tree, slotTree) => tree === slotTree || tree === "style";
		expect(fitBonusFeats({ slots: [hacker], feats: [{ id: "s", tree: "style" }], fits }).fills).toEqual({ s: 0 });
	});
});

describe("boostedFacts", () => {
	const facts = { bab: 3, careerLevel: 5 };

	it("adds a tree's boosts to the base attack bonus and career level (p82, p192)", () => {
		const boosts = [{ tree: "rangedCombat", value: 3 }, { tree: "rangedCombat", value: 1, on: "bab" }, { tree: "meleeCombat", value: 3 }];
		expect(boostedFacts(facts, "rangedCombat", boosts)).toEqual({ bab: 7, careerLevel: 8 });
		expect(boostedFacts(facts, "chase", boosts)).toBe(facts);
		expect(boostedFacts(facts, "rangedCombat", [{ tree: "rangedCombat", value: 2, on: "careerLevel" }])).toEqual({ bab: 3, careerLevel: 7 });
	});
});

describe("prerequisitesWithBoost", () => {
	const level = (value) => [{ type: "careerLevel", value, only: false, text: `Career Level ${value}+` }];
	const facts = { careerLevel: 4 };

	it("checks again at the higher career level only when it's needed (Intense Study, p44)", () => {
		const met = prerequisitesWithBoost(level(4), facts, 2);
		expect(met).toMatchObject({ boosted: false, result: { met: true } });
		expect(met.result).toBe(met.base);
		const needed = prerequisitesWithBoost(level(6), facts, 2);
		expect(needed).toMatchObject({ boosted: true, result: { met: true }, base: { met: false } });
		const short = prerequisitesWithBoost(level(7), facts, 2);
		expect(short).toMatchObject({ boosted: false, result: { met: false } });
		expect(prerequisitesWithBoost(level(6), facts, 0)).toMatchObject({ boosted: false, result: { met: false } });
	});
});

describe("prerequisites that share a choice", () => {
	const feats = [
		{ name: "Hustler", tree: "basicSkill" },
		{ name: "Private Eye", tree: "basicSkill" },
		{ name: "Advanced Skill Mastery", tree: "advancedSkill", choice: "hustler" },
		{ name: "Martial Arts", tree: "unarmedCombat", choice: "wis" }
	];
	const met = (text, choice) => checkPrerequisites(parsePrerequisites(text), { feats, choice }).met;

	it("names options after feats", () => {
		expect(optionKeyOf("Private Eye")).toBe("private-eye");
		expect(optionKeyOf("Master’s Art")).toBe("masters-art");
	});

	it("matches a bare feat with (any)", () => {
		expect(featMatches("Advanced Skill Mastery (any)", "Advanced Skill Mastery")).toBe(true);
		expect(featMatches("Advanced Skill Mastery (any)", "Advanced Skill Mastery (Hustler)")).toBe(true);
		expect(featMatches("Advanced Skill Mastery (any)", "Advanced Skill")).toBe(false);
	});

	it("asks for the Basic Skill feat chosen (p201)", () => {
		expect(met("the chosen Basic Skill feat", "hustler")).toBe(true);
		expect(met("the chosen Basic Skill feat", "private-eye")).toBe(true);
		expect(met("the chosen Basic Skill feat", "diplomat")).toBe(false);
		// Not yet chosen, as in the builder's list: any Basic Skill feat does.
		expect(met("the chosen Basic Skill feat", "")).toBe(true);
		expect(checkPrerequisites(parsePrerequisites("the chosen Basic Skill feat"), { feats: [] }).met).toBe(false);
	});

	it("asks for the earlier feat with the same option (p189, p202)", () => {
		expect(met("Advanced Skill Mastery (same)", "hustler")).toBe(true);
		expect(met("Advanced Skill Mastery (same)", "diplomat")).toBe(false);
		expect(met("Advanced Skill Mastery (same)", "")).toBe(true);
		expect(met("Martial Arts (same)", "wis")).toBe(true);
		expect(met("Martial Arts (same)", "str")).toBe(false);
		expect(met("Grand Skill Mastery (same)", "")).toBe(false);
	});

	it("is what the parser writes for those feats", () => {
		expect(normalizePrerequisites("Career level 12+, any 1 Advanced Skill Mastery feat.", "Grand Skill Mastery")).toBe("Career Level 12, Advanced Skill Mastery (same)");
		expect(normalizePrerequisites("Career level 6+, any 1 Basic Skill feat.", "Advanced Skill Mastery")).toBe("Career Level 6, the chosen Basic Skill feat");
		expect(normalizePrerequisites("Career level 9+, False Start.", "Mark of a Professional")).toBe("Career Level 9, False Start (same)");
		expect(normalizePrerequisites("Career Level 15+, Martial Arts, at least 2 other Unarmed Combat feats.", "Master’s Art"))
			.toBe("Career Level 15, Martial Arts (same), 2 Unarmed Combat feats");
		// Another feat keeps "any 1 Basic Skill feat".
		expect(normalizePrerequisites("Career level 6+, at least 1 Basic Skill feat.", "Unlocked Potential")).toBe("Career Level 6, 1 Basic Skill feat");
	});
});

describe("widenFeatSource", () => {
	const covers = [{ option: "hustler", skill: "intimidate" }];
	const hustler = {
		ref: "feat:h", name: "Hustler", source: "feat", options: [], pick: "", context: {},
		grants: [{ type: "insight", key: "falsify", value: 2 }, { type: "insight", key: "manipulate", value: 2 }, { type: "threat", key: "falsify", value: 1 }],
		rules: [{ id: "knowledge", kind: "modifier", roll: "knowledge", value: 2, when: { topic: ["falsify", "manipulate"] } }]
	};

	it("extends Hustler to Intimidate (Glib Explanation, p68)", () => {
		const wide = widenFeatSource(hustler, covers);
		expect(wide.grants).toContainEqual({ type: "insight", key: "intimidate", value: 2 });
		expect(wide.grants).toContainEqual({ type: "threat", key: "intimidate", value: 1 });
		expect(wide.grants.filter((grant) => grant.key === "intimidate")).toHaveLength(2);
		expect(wide.rules[0].when.topic).toEqual(["falsify", "manipulate", "intimidate"]);
	});

	it("extends a Skill Mastery feat chosen for Hustler, and only that option's entries", () => {
		const mastery = {
			ref: "feat:m", name: "Mark of a Professional", source: "feat", options: ["hustler"], pick: "", context: {}, grants: [],
			rules: [
				{ id: "hustlerError", option: "hustler", kind: "modifier", roll: "skill", field: "error", value: -1, when: { skill: ["falsify", "manipulate"] } },
				{ id: "actorError", option: "actor", kind: "modifier", roll: "skill", field: "error", value: -1, when: { skill: ["bluff", "impress"] } }
			]
		};
		const wide = widenFeatSource(mastery, covers);
		expect(wide.rules[0].when.skill).toEqual(["falsify", "manipulate", "intimidate"]);
		expect(wide.rules[1]).toBe(mastery.rules[1]);
		// Chosen for another feat, it's left as it is.
		const diplomat = { ...mastery, options: ["diplomat"] };
		expect(widenFeatSource(diplomat, covers)).toBe(diplomat);
	});

	it("reads the covers from class abilities", () => {
		const sources = [{ rules: [{ kind: "effect", key: "featCovers", value: { option: "diplomat", skill: "profession" } }, { kind: "note", text: "x" }] }];
		expect(featCovers(sources)).toEqual([{ option: "diplomat", skill: "profession" }]);
	});
});

describe("pickFeat with a class bonus feat's trees", () => {
	const entry = (name, tree, prerequisites = "") => ({ name, uuid: name, system: { tree }, requirements: parsePrerequisites(prerequisites) });
	const catalog = [entry("Brawl", "basicCombat"), entry("Gadget", "gear"), entry("Late", "advancedSkill", "Career Level 3"), entry("Aim", "rangedCombat", "BAB +2")];
	const facts = { careerLevel: 1, bab: 1, feats: [] };

	it("takes a feat from the trees given", () => {
		expect(pickFeat({ wishlist: ["Brawl", "Gadget"], catalog, facts, owned: [], trees: ["gear", "advancedSkill"] }).feat.name).toBe("Gadget");
	});

	it("reads Intense Study's career level and a tree's boosts", () => {
		expect(pickFeat({ wishlist: ["Late"], catalog, facts, owned: [], trees: ["advancedSkill"] }).feat).toBe(null);
		expect(pickFeat({ wishlist: ["Late"], catalog, facts, owned: [], trees: ["advancedSkill"], careerLevelBoost: 2 }).feat.name).toBe("Late");
		expect(pickFeat({ wishlist: ["Aim"], catalog, facts, owned: [], boosts: [{ tree: "rangedCombat", value: 1, on: "bab" }] }).feat.name).toBe("Aim");
	});
});

/* -------------------------------------------- */
/*  The agent                                   */
/* -------------------------------------------- */

/** An invented class table, with an ability at Level 1. */
const table = (ability) => Array.from({ length: 20 }, (_, index) => ({
	bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 2, gear: "1W", abilities: index === 0 ? ability : ""
}));
const base = { tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4, classSkills: ["notice"] };
const CLASSES = {
	hacker: { ...base, name: "Hacker", table: table("Bonus feat"), abilities: [{ name: "Bonus Feat", rules: [{ id: "feats", kind: "effect", key: "bonusFeats", value: "@gained", trees: ["gear", "advancedSkill"] }] }] },
	scientist: {
		...base, name: "Scientist", table: table("Intense study"),
		abilities: [{ name: "Intense Study", rules: [{ id: "feats", kind: "effect", key: "bonusFeats", value: "@gained", trees: ["basicSkill", "advancedSkill"], prereqCareerLevel: 2 }] }]
	},
	sniper: {
		...base, name: "Sniper", table: table("Magic touch"),
		abilities: [{ name: "Magic Touch", rules: [{ id: "prerequisites", kind: "effect", key: "prereqBoost", value: { tree: "rangedCombat", value: 1, on: "bab" } }] }]
	},
	cleaner: {
		...base, name: "Cleaner", table: table("Glib explanation"),
		abilities: [{ name: "Glib Explanation", rules: [{ id: "covers", kind: "effect", key: "featCovers", value: { option: "hustler", skill: "intimidate" } }] }]
	}
};
const feat = (name, tree, prerequisites = "", data = {}) => ({
	id: data.id ?? name, name, tree, requirements: parsePrerequisites(prerequisites), waived: false, choiceTree: "", grants: [], rules: [], ...data
});
const build = (cls, feats) => deriveAgent({
	attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
	advancement: [{ class: cls, vitality: 0, attribute: "" }],
	classes: CLASSES, grants: [], skills: {}, wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 }, interestsTaken: 2, xp: 1000, feats
});
const has = (result, key) => result.warnings.some((warning) => warning.key === `spycraft.warnings.${key}`);

describe("deriveAgent: class bonus feats from trees", () => {
	it("warns when a feat past the free choice fits no bonus feat's tree (p38)", () => {
		const wrong = build("hacker", [feat("Brawl", "basicCombat"), feat("Punch", "basicCombat")]);
		expect(wrong.allowances.feats).toMatchObject({ allowed: 2, taken: 2, free: 1 });
		expect(wrong.warnings).toContainEqual({ key: "spycraft.warnings.bonusFeatTrees", data: { count: 1, classes: "Hacker" } });
		const right = build("hacker", [feat("Brawl", "basicCombat"), feat("Gadget", "gear")]);
		expect(has(right, "bonusFeatTrees")).toBe(false);
		expect(right.featChecks.Gadget.bonus).toBe("Hacker");
		expect(right.allowances.feats.bonus[0]).toMatchObject({ className: "Hacker", trees: ["gear", "advancedSkill"], count: 1, taken: 1 });
		// One feat leaves the bonus feat open, which isn't a fault.
		expect(has(build("hacker", [feat("Brawl", "basicCombat")]), "bonusFeatTrees")).toBe(false);
	});

	it("reads Intense Study's feats at the career level 2 higher, one a pick (p44)", () => {
		const one = build("scientist", [feat("Study", "basicSkill", "Career Level 3")]);
		expect(one.featChecks.Study).toMatchObject({ met: true, lapsed: false, bonus: "Scientist" });
		const two = build("scientist", [feat("Study", "basicSkill", "Career Level 3"), feat("Study Two", "advancedSkill", "Career Level 3")]);
		expect([two.featChecks.Study.lapsed, two.featChecks["Study Two"].lapsed].filter(Boolean)).toHaveLength(1);
		expect(build("scientist", [feat("Fight", "basicCombat", "Career Level 3")]).featChecks.Fight.lapsed).toBe(true);
		expect(build("scientist", [feat("Deep", "basicSkill", "Career Level 4")]).featChecks.Deep.lapsed).toBe(true);
	});

	it("reads the base attack bonus 1 higher for Ranged Combat feats (Magic Touch, p82)", () => {
		expect(build("sniper", [feat("Aim", "rangedCombat", "BAB +2")]).featChecks.Aim.met).toBe(true);
		expect(build("sniper", [feat("Aim", "rangedCombat", "Career Level 2")]).featChecks.Aim.met).toBe(false);
		expect(build("sniper", [feat("Cut", "meleeCombat", "BAB +2")]).featChecks.Cut.met).toBe(false);
		expect(build("sniper", []).prerequisiteBoosts).toEqual([{ tree: "rangedCombat", value: 1, on: "bab" }]);
	});
});

describe("deriveAgent: feats that share a choice", () => {
	it("asks a Skill Mastery feat for the Basic Skill feat it chose (p201–202)", () => {
		const feats = [
			feat("Hustler", "basicSkill"),
			feat("Advanced Skill Mastery", "advancedSkill", "Career Level 1, the chosen Basic Skill feat", { id: "asm", choice: "hustler" }),
			feat("Advanced Skill Mastery", "advancedSkill", "Career Level 1, the chosen Basic Skill feat", { id: "asm2", choice: "diplomat" }),
			feat("Grand Skill Mastery", "advancedSkill", "Career Level 1, Advanced Skill Mastery (same)", { id: "gsm", choice: "hustler" }),
			feat("Grand Skill Mastery", "advancedSkill", "Career Level 1, Advanced Skill Mastery (same)", { id: "gsm2", choice: "techie" })
		];
		const checks = build("hacker", feats).featChecks;
		expect(checks.asm.met).toBe(true);
		expect(checks.asm2.met).toBe(false);
		expect(checks.gsm.met).toBe(true);
		expect(checks.gsm2.met).toBe(false);
	});

	it("extends Hustler and its masteries to Intimidate (Glib Explanation, p68)", () => {
		const hustler = feat("Hustler", "basicSkill", "", {
			grants: [{ type: "insight", key: "falsify", value: 2 }, { type: "insight", key: "manipulate", value: 2 }],
			rules: [{ id: "knowledge", kind: "modifier", roll: "knowledge", type: "insight", value: 2, when: { topic: ["falsify", "manipulate"] } }]
		});
		const cleaner = build("cleaner", [hustler]);
		expect(cleaner.rules.find((rule) => rule.ref === "feat:Hustler/knowledge").when.topic).toContain("intimidate");
		expect(build("hacker", [hustler]).rules.find((rule) => rule.ref === "feat:Hustler/knowledge").when.topic).not.toContain("intimidate");
	});
});
