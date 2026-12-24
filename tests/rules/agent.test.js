import { describe, expect, it } from "vitest";
import { deriveAgent, repeatedFeats } from "../../module/rules/agent.js";
import { parsePrerequisites } from "../../module/rules/prerequisites.js";

/**
 * Invented classes with easy numbers, so every expected value below can be
 * worked out by hand. Row n of each table: BAB n, Fort n, Ref 0, Will 1,
 * Def n, Init 1, Wealth n, gear "nW".
 */
function table(length) {
	return Array.from({ length }, (_, index) => {
		const level = index + 1;
		return {
			bab: level, fortitude: level, reflex: 0, will: 1, defense: level, initiative: 1, wealth: level,
			gear: `${level}W`, abilities: level === 1 ? "Opening move" : ""
		};
	});
}

const CLASSES = {
	operator: {
		name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4,
		classSkills: ["notice", "drive", "athletics"], table: table(20)
	},
	analyst: {
		name: "Analyst", tier: "base", vitalityDie: 8, skillPoints: 8, proficiencies: 2,
		classSkills: ["analysis"], table: table(20)
	},
	specialist: {
		name: "Specialist", tier: "expert", vitalityDie: 8, skillPoints: 4, proficiencies: 0,
		classSkills: ["tactics"], table: table(10)
	}
};

// A Talent shaped like the book's: a swap, a class skill with a higher cap and a scaling save bonus.
const TALENT = [
	{ type: "attribute", key: "dex", value: 2 },
	{ type: "attribute", key: "str", value: -2 },
	{ type: "classSkill", key: "acrobatics" },
	{ type: "resultCap", key: "acrobatics", value: 5 },
	{ type: "insight", key: "reflex", value: 1, levels: "4/8/12/16/20" }
];

const ATTRIBUTES = { str: 10, dex: 14, con: 12, int: 12, wis: 10, cha: 15 };

function agent(overrides = {}) {
	return deriveAgent({
		attributes: Object.fromEntries(Object.entries(ATTRIBUTES).map(([key, base]) => [key, { base, bonus: 0 }])),
		advancement: [
			{ class: "operator", vitality: 0, attribute: "" },
			{ class: "operator", vitality: 6, attribute: "" },
			{ class: "operator", vitality: 3, attribute: "" }
		],
		classes: CLASSES,
		grants: TALENT,
		skills: {
			acrobatics: { bought: [4], misc: 0 },
			// Bought as the Career Levels allow: at most 4 ranks at Level 1, 5 by Level 2, 6 by Level 3 (p89).
			notice: { bought: [4, 1, 1], misc: 0 },
			bluff: { bought: [2], misc: 0 },
			cultures: { bought: [4], misc: 0, focuses: ["Western Europe", "Eastern Asia"], fortes: [] },
			drive: { bought: [], misc: 0, focuses: ["Ships", "Submarines"], fortes: [] }
		},
		wealth: { lifestyle: 2, possessions: 3, spendingCash: 2 },
		interestsTaken: 3,
		xp: 6000,
		...overrides
	});
}

describe("deriveAgent: a Level 3 Operator", () => {
	const result = agent();

	it("applies the Talent to the bought scores", () => {
		expect(result.attributes.dex).toMatchObject({ value: 16, mod: 3 });
		expect(result.attributes.str).toMatchObject({ value: 8, mod: -1 });
		expect(result.pointBuy).toMatchObject({ spent: 31, remaining: 5, valid: true });
	});

	it("takes maximum vitality at Level 1 and the rolls after (p61)", () => {
		// (10 + 1) + (6 + 1) + (3 + 1)
		expect(result.vitality.max).toBe(22);
		expect(result.wounds.max).toBe(12);
	});

	it("sums the class table into combat values (p61–62)", () => {
		expect(result.bab).toBe(3);
		expect(result.attack).toEqual({ melee: 2, unarmed: 2, ranged: 6 });
		expect(result.saves.fortitude.total).toBe(4);
		expect(result.saves.reflex).toEqual({ base: 0, mod: 3, insight: 1, armor: 0, conditions: 0, total: 4 });
		expect(result.saves.will.total).toBe(1);
		expect(result.defense.total).toBe(16);
		expect(result.initiative.total).toBe(4);
	});

	it("works out the special check bonuses (p62)", () => {
		expect(result.knowledge).toBe(4);
		expect(result.request).toBe(5);
		expect(result.gearCheck).toBe(3);
	});

	it("spends skill points at class and cross-class cost", () => {
		// (6 + 1) × 4 + 7 + 7
		expect(result.skillPoints.budget).toBe(42);
		// Acrobatics 4 (class via Talent) + Notice 6 + Bluff 2×2 + Cultures 4×2
		expect(result.skillPoints.spent).toBe(22);
		expect(result.maxRanks).toBe(6);
	});

	it("shows one bonus per key attribute, with the Talent's higher cap", () => {
		expect(result.skills.acrobatics.bonuses).toEqual([{ attribute: "str", total: 3 }, { attribute: "dex", total: 7 }]);
		expect(result.skills.acrobatics.resultCap).toBe(35);
		expect(result.skills.acrobatics.classSkill).toBe(true);
		expect(result.skills.bluff.classSkill).toBe(false);
	});

	it("applies the Appearance modifier and marks untrained skills (p94, p218)", () => {
		expect(result.skills.networking.bonuses).toEqual([{ attribute: "wis", total: -1 }, { attribute: "cha", total: 1 }]);
		expect(result.skills.networking.untrained).toBe(true);
		expect(result.skills.networking.errorRange).toBe("1–3");
	});

	it("counts half the ranks of a focus skill with no focus, as the roll does (p100)", () => {
		const unfocused = agent({ skills: { cultures: { ranks: 5, misc: 0, focuses: [], fortes: [] } } }).skills.cultures;
		const focused = agent({ skills: { cultures: { ranks: 5, misc: 0, focuses: ["Western Europe"], fortes: [] } } }).skills.cultures;
		expect(focused.bonuses[0].total - unfocused.bonuses[0].total).toBe(5 - 2);
		expect(unfocused.untrained).toBe(true);
		expect(focused.untrained).toBe(false);
	});

	it("lends Skill training's ranks for the mission, none past 4 (p284)", () => {
		const trained = agent({ training: { allocation: { bluff: 3, drive: 1 }, power: 4, count: 1 } });
		// Bluff holds 2 already, so only 2 of the 3 fit under 4.
		expect(trained.skills.bluff).toMatchObject({ ranks: 4, trained: 2 });
		expect(trained.skills.drive.trained).toBe(1);
		expect(trained.warnings.map((warning) => warning.key)).toContain("spycraft.training.pastCap");
		const two = agent({ training: { allocation: { drive: 1 }, power: 4, count: 2 } });
		expect(two.warnings.map((warning) => warning.key)).toContain("spycraft.training.oneAtATime");
	});

	it("counts focuses against what each skill earns, then the shared pool (p100)", () => {
		expect(result.skills.cultures).toMatchObject({ focusesEarned: 2, focusesUsed: 2 });
		expect(result.skills.drive).toMatchObject({ focusesEarned: 1, focusesUsed: 2 });
		expect(result.focusPool).toEqual({ total: 1, used: 1, remaining: 0 });
	});

	it("sums Wealth and splits it (p217)", () => {
		expect(result.wealth).toMatchObject({ total: 5, allocated: 4, unspent: 1, appearance: -1, cash: 400, possessionPicks: "1/III, 1/II, 3/I" });
		// Merged into the stored Wealth statistics on the model, so no derived key may shadow one.
		expect(Object.keys(result.wealth)).not.toContain("possessions");
		expect(result.gearPicks).toBe("3W");
	});

	it("counts allowances from Table 1.3", () => {
		expect(result.allowances.proficiencies.allowed).toBe(5);
		expect(result.allowances.interests.allowed).toBe(3);
		expect(result.allowances.feats.allowed).toBe(2);
		expect(result.actionDice).toMatchObject({ count: 3, die: 4 });
	});

	it("loses an Interest's slot for good when it's given up (p55; M139)", () => {
		const gaveUp = agent({ interestsTaken: 2, interestsGivenUp: 1 });
		expect(gaveUp.allowances.interests).toEqual({ allowed: 2, taken: 2 });
		expect(gaveUp.warnings.map((warning) => warning.key)).not.toContain("spycraft.warnings.interestsOver");
		// Taking a new one in the lost slot is over the allowance.
		expect(agent({ interestsTaken: 3, interestsGivenUp: 1 }).warnings.map((warning) => warning.key)).toContain("spycraft.warnings.interestsOver");
		// Never below none.
		expect(agent({ interestsTaken: 0, interestsGivenUp: 9 }).allowances.interests.allowed).toBe(0);
	});

	it("marks the first base class's core ability", () => {
		expect(result.classes.find((cls) => cls.id === "operator")).toMatchObject({ level: 3, core: true });
		expect(result.classes.find((cls) => cls.id === "analyst")).toMatchObject({ level: 0, core: false });
	});

	it("never shadows a stored field when merged into the model", () => {
		for (const attribute of Object.values(result.attributes)) {
			for (const stored of ["base", "bonus"]) expect(Object.keys(attribute)).not.toContain(stored);
		}
		for (const skill of Object.values(result.skills)) {
			for (const stored of ["bought", "misc", "focuses", "fortes"]) expect(Object.keys(skill)).not.toContain(stored);
		}
		for (const stored of ["lifestyle", "possessions", "spendingCash", "liquidated"]) {
			expect(Object.keys(result.wealth)).not.toContain(stored);
		}
		for (const stored of ["value", "awarded"]) expect(Object.keys(result.actionDice)).not.toContain(stored);
	});

	it("has nothing to warn about", () => {
		expect(result.warnings).toEqual([]);
	});

	it("knows whether the XP earned allows another level", () => {
		// Level 3 takes 6,000 XP and Level 4 12,000 (Table 1.3).
		expect(result.nextLevel).toEqual({ xp: 12000, earned: false });
		expect(agent({ xp: 12000 }).nextLevel.earned).toBe(true);
	});
});

describe("deriveAgent: levelling", () => {
	const five = (int) => [
		{ class: "operator", vitality: 0, attribute: "" },
		{ class: "operator", vitality: 5, attribute: "" },
		{ class: "operator", vitality: 5, attribute: "" },
		{ class: "operator", vitality: 5, attribute: int },
		{ class: "analyst", vitality: 5, attribute: "" }
	];

	it("uses the Int of the level each skill point came from (p19, p66)", () => {
		const attributes = Object.fromEntries(Object.entries({ ...ATTRIBUTES, int: 13 }).map(([key, base]) => [key, { base, bonus: 0 }]));
		// Int 13 (+1) until Level 4 raises it to 14 (+2); the Analyst level gets 8 + 2.
		const result = agent({ attributes, advancement: five("int") });
		expect(result.skillPoints.budget).toBe(28 + 7 + 7 + 8 + 10);
		expect(result.attributes.int.value).toBe(14);
	});

	it("doesn't give skill points for a temporary bonus", () => {
		const attributes = Object.fromEntries(Object.entries(ATTRIBUTES).map(([key, base]) => [key, { base, bonus: key === "int" ? 4 : 0 }]));
		const result = agent({ attributes });
		expect(result.attributes.int.mod).toBe(3);
		expect(result.skillPoints.budget).toBe(42);
	});

	it("sums a second class's table and makes its skills class skills", () => {
		const result = agent({ advancement: five("dex") });
		expect(result.bab).toBe(4 + 1);
		expect(result.skills.analysis.classSkill).toBe(true);
		expect(result.classes.find((cls) => cls.id === "analyst").core).toBe(false);
	});

	it("lists a core ability only on the first base class (p30; M209)", () => {
		const withCores = Object.fromEntries(Object.entries(CLASSES).map(([id, cls]) => [id, { ...cls, coreAbility: "Opening move" }]));
		const keys = (result, id) => result.classes.find((cls) => cls.id === id).abilities.map((ability) => ability.key);
		const second = agent({ classes: withCores, advancement: five("dex") });
		expect(keys(second, "operator")).toContain("opening move");
		expect(keys(second, "analyst")).not.toContain("opening move");
		const analystFirst = agent({ classes: withCores, advancement: [{ class: "analyst", vitality: 0, attribute: "" }, { class: "operator", vitality: 5, attribute: "" }] });
		expect(keys(analystFirst, "analyst")).toContain("opening move");
		expect(keys(analystFirst, "operator")).not.toContain("opening move");
	});

	it("asks for the attribute increase at Level 4", () => {
		const result = agent({ advancement: five("") });
		expect(result.warnings.map(({ key }) => key)).toContain("spycraft.warnings.increaseUnchosen");
	});

	it("warns about an expert class taken before Level 5 (p29)", () => {
		const result = agent({ advancement: [...agent().levels.map(() => ({ class: "operator", vitality: 4, attribute: "" })), { class: "specialist", vitality: 4, attribute: "" }] });
		expect(result.warnings).toContainEqual({ key: "spycraft.warnings.classTooEarly", data: { name: "Specialist", level: 5 } });
	});

	it("waits for vitality rolls", () => {
		const result = agent({ advancement: [{ class: "operator", vitality: 0, attribute: "" }, { class: "operator", vitality: 0, attribute: "" }] });
		expect(result.vitality.max).toBe(11);
		expect(result.warnings).toContainEqual({ key: "spycraft.warnings.vitalityUnrolled", data: { count: 1 } });
	});

	it("flags a level whose class is gone", () => {
		const result = agent({ advancement: [{ class: "operator", vitality: 0, attribute: "" }, { class: "deleted", vitality: 4, attribute: "" }] });
		expect(result.levels[1].missing).toBe(true);
		expect(result.warnings.map(({ key }) => key)).toContain("spycraft.warnings.missingClass");
	});

	it("warns about overspending", () => {
		const skills = { bluff: { ranks: 6, misc: 0 }, impress: { ranks: 6, misc: 0 }, sneak: { ranks: 6, misc: 0 }, search: { ranks: 7, misc: 0 } };
		const keys = agent({ skills, wealth: { lifestyle: 5, possessions: 1, spendingCash: 1 } }).warnings.map(({ key }) => key);
		expect(keys).toContain("spycraft.warnings.skillPointsOver");
		expect(keys).toContain("spycraft.warnings.ranksOverMax");
		// It names each skill over, with its own maximum (F-188).
		expect(agent({ skills }).warnings.find(({ key }) => key === "spycraft.warnings.ranksOverMax").data.skills)
			.toBe("Bluff (6), Impress (6), Search (6), Sneak (6)");
		expect(keys).not.toContain("spycraft.warnings.wealthOver");
		expect(agent({ wealth: { lifestyle: 5, possessions: 2, spendingCash: 2 } }).warnings.map(({ key }) => key))
			.toContain("spycraft.warnings.wealthOver");
	});

	it("doesn't count liquidated Wealth points as unspent (p222)", () => {
		const spent = agent({ wealth: { lifestyle: 3, possessions: 3, spendingCash: 2 } });
		expect(spent.wealth.unspent).toBe(0);
		// One Possessions point liquidated: the statistic drops, and the point doesn't come back to spend.
		const liquidated = agent({ wealth: { lifestyle: 3, possessions: 2, spendingCash: 2, liquidated: 1 } });
		expect(liquidated.wealth).toMatchObject({ total: spent.wealth.total, unspent: 0 });
		expect(liquidated.warnings.map(({ key }) => key)).not.toContain("spycraft.warnings.wealthOver");
	});

	it("reads only the homes its Lifestyle has a choice of (Table 4.1's note, p218; M120)", () => {
		const derived = (lifestyle, homes) => agent({ wealth: { lifestyle, possessions: 1, spendingCash: 1, homes } });
		const warned = (lifestyle, homes) => derived(lifestyle, homes).warnings.filter(({ key }) => key === "spycraft.warnings.lifestyleHomes");
		// Lifestyle 5 keeps the homes of any two lower Lifestyles, no two the same.
		expect(derived(5, { first: 4, second: 3, third: 0 }).wealth.homesTaken).toEqual([{ lifestyle: 4, housing: 8 }, { lifestyle: 3, housing: 6 }]);
		expect(warned(5, { first: 4, second: 3, third: 0 })).toEqual([]);
		expect(warned(5, { first: 4, second: 4, third: 0 })).toEqual([{ key: "spycraft.warnings.lifestyleHomes", data: { count: 1, allowed: 2 } }]);
		// Homes chosen at another Lifestyle are left alone where the sheet has no select to clear them with: any home once
		// the Lifestyle has no such choice, and the third once Lifestyle 10 has fallen to 5.
		expect(warned(6, { first: 4, second: 3, third: 0 })).toEqual([]);
		expect(derived(6, { first: 4, second: 3, third: 0 }).wealth.homesTaken).toEqual([]);
		expect(warned(5, { first: 4, second: 3, third: 2 })).toEqual([]);
		// One still in a slot the Lifestyle offers is said, and its select shows it.
		expect(warned(5, { first: 9, second: 3, third: 8 })).toEqual([{ key: "spycraft.warnings.lifestyleHomes", data: { count: 1, allowed: 2 } }]);
	});
});

describe("deriveAgent: skill points priced by the class that gave them (p66)", () => {
	// Operator 1–4, then an Analyst level: Analysis is only the Analyst's class skill, Notice only the Operator's.
	const advancement = [
		...Array.from({ length: 4 }, () => ({ class: "operator", vitality: 5, attribute: "dex" })),
		{ class: "analyst", vitality: 5, attribute: "" }
	];
	const multiclass = (skills, overrides = {}) => agent({ advancement, skills, ...overrides });

	it("charges each level's ranks at that level's class's prices", () => {
		const result = multiclass({ analysis: { bought: [0, 0, 0, 0, 2], misc: 0 }, notice: { bought: [1, 0, 0, 0, 1], misc: 0 } });
		// Level 1 (Operator): Notice 1. Level 5 (Analyst): Analysis 2 + Notice 1 × 2.
		expect(result.levels.map((row) => row.skillSpent)).toEqual([1, 0, 0, 0, 4]);
		expect(result.skillPoints.spent).toBe(5);
		expect(result.skills.analysis.ranks).toBe(2);
		expect(result.skills.notice.ranks).toBe(2);
	});

	it("prices the same ranks differently at another class's level", () => {
		const early = multiclass({ analysis: { bought: [2], misc: 0 } });
		expect(early.levels[0].skillSpent).toBe(4);
		// The latest level decides what the Skills tab marks as a class skill now.
		expect(early.skills.analysis.classSkill).toBe(true);
		expect(early.skills.notice.classSkill).toBe(false);
	});

	it("keeps each level's points to itself", () => {
		// Level 2 has 7 points; 4 cross-class ranks cost 8, though Level 1 has points left.
		const result = multiclass({ bluff: { bought: [0, 4], misc: 0 } });
		expect(result.levels[1]).toMatchObject({ skillPoints: 7, skillSpent: 8, skillRemaining: -1 });
		expect(result.warnings).toContainEqual({ key: "spycraft.warnings.skillPointsOver", data: { levels: "2" } });
	});

	it("holds ranks to the limit of the level they were bought at (p89)", () => {
		// 5 ranks at Level 1 break its limit of 4, though the agent may now hold 8.
		const result = multiclass({ notice: { bought: [5], misc: 0 } });
		expect(result.maxRanks).toBe(8);
		expect(result.skills.notice.overMax).toBe(true);
		expect(multiclass({ notice: { bought: [4, 1], misc: 0 } }).skills.notice.overMax).toBe(false);
	});

	it("ignores ranks recorded at a level the agent no longer has", () => {
		const result = agent({ skills: { notice: { bought: [1, 1, 1, 1], misc: 0 } } });
		expect(result.skills.notice.ranks).toBe(3);
		expect(result.warnings).toContainEqual({ key: "spycraft.warnings.ranksStale", data: { count: 1 } });
	});

	it("adds origin skill points to the level they come with (p20)", () => {
		const grants = [...TALENT, { type: "skillPoints", value: 2, levels: "each" }];
		const result = agent({ grants });
		expect(result.levels.map((row) => row.skillPoints)).toEqual([28 + 2, 7 + 1, 7 + 1]);
		expect(result.skillPoints.budget).toBe(42 + 4);
	});

	it("makes the origin's class skills class skills at every level", () => {
		const result = multiclass({ acrobatics: { bought: [0, 0, 0, 0, 3], misc: 0 } });
		expect(result.levels[4].skillSpent).toBe(3);
	});
});

describe("deriveAgent: prerequisites (p66, p173)", () => {
	// Three Operator levels: BAB +3, base Defense +3, Str 8 after the Talent, Notice 6.
	const feat = (id, name, tree, prerequisites, waived = false) => ({ id, name, tree, requirements: parsePrerequisites(prerequisites), waived });
	const feats = [
		feat("a", "Opening Basics", "meleeCombat", "BAB +3"),
		feat("b", "Opening Mastery", "meleeCombat", "BAB +6, Opening Basics"),
		feat("c", "Brute", "basicCombat", "Str 13, 1 Melee Combat feat", true),
		feat("d", "Lookout", "covert", "Notice 6, 2 Melee Combat feats")
	];
	const result = agent({ feats });

	it("checks each feat against the agent, not counting the feat itself", () => {
		expect(result.featChecks.a).toMatchObject({ met: true, unmet: [], unknown: [], waived: false });
		expect(result.featChecks.b.unmet).toEqual(["BAB +6"]);
		expect(result.featChecks.d).toMatchObject({ met: true });
	});

	it("warns about unmet feats unless their prerequisites are waived", () => {
		expect(result.featChecks.c).toMatchObject({ met: false, waived: true });
		expect(result.warnings).toContainEqual({ key: "spycraft.warnings.featPrerequisites", data: { count: 1 } });
	});

	it("doesn't let an expert class count its own numbers toward entering it", () => {
		const classes = { ...CLASSES, specialist: { ...CLASSES.specialist, requirements: parsePrerequisites("BAB +3, Notice 6") } };
		const advancement = [
			...Array.from({ length: 4 }, () => ({ class: "operator", vitality: 4, attribute: "" })),
			{ class: "specialist", vitality: 4, attribute: "" }
		];
		const specialist = (overrides) => agent({ classes, advancement, ...overrides }).classes.find((cls) => cls.id === "specialist");
		expect(specialist().requirements).toMatchObject({ met: true, unmet: [], unknown: [] });
		const early = [...advancement.slice(0, 2), advancement[4]];
		expect(specialist({ advancement: early }).requirements.unmet).toEqual(["BAB +3"]);
	});
});

describe("deriveAgent: feats and classes that lapse (p67, p173)", () => {
	// Str 8 and Con 12 after the Talent; three Operator levels.
	const feat = (id, name, prerequisites = "", data = {}) => ({
		id, name, tree: "basicCombat", requirements: parsePrerequisites(prerequisites), waived: false, choiceTree: "", grants: [], rules: [], ...data
	});
	const wounds = [{ type: "wounds", value: 3 }];
	const plain = agent();
	const keys = (result) => result.warnings.map((warning) => warning.key);

	it("keeps a feat whose prerequisites are lost, but it does nothing", () => {
		const result = agent({ feats: [feat("tough", "Tough", "Con 15", { grants: wounds })] });
		expect(result.wounds.max).toBe(plain.wounds.max);
		expect(result.featChecks.tough).toMatchObject({ met: false, lapsed: true, unmet: ["Con 15"] });
		expect(result.lapsed.feats).toEqual(["tough"]);
		expect(keys(result)).toContain("spycraft.warnings.featPrerequisites");
		expect(agent({ feats: [feat("tough", "Tough", "Con 12", { grants: wounds })] }).wounds.max).toBe(plain.wounds.max + 3);
	});

	it("keeps a feat granted by name working whatever its prerequisites", () => {
		const result = agent({ feats: [feat("tough", "Tough", "Con 15", { grants: wounds, waived: true })] });
		expect(result.wounds.max).toBe(plain.wounds.max + 3);
		expect(result.featChecks.tough.lapsed).toBe(false);
	});

	it("takes away what a lapsed feat lent another's prerequisites", () => {
		const strength = { kind: "modifier", roll: "derived", target: "str", value: 6 };
		const brawn = (prerequisites) => feat("brawn", "Brawn", prerequisites, { rules: [strength] });
		const brute = feat("brute", "Brute", "Str 13", { grants: wounds });
		expect(agent({ feats: [brawn(""), brute] }).wounds.max).toBe(plain.wounds.max + 3);
		const lapsed = agent({ feats: [brawn("Con 15"), brute] });
		expect(lapsed.attributes.str.value).toBe(8);
		expect(lapsed.lapsed.feats).toEqual(["brawn", "brute"]);
		expect(lapsed.wounds.max).toBe(plain.wounds.max);
	});

	it("drops a lapsed feat's rules that are only for the rolls", () => {
		const rules = [{ kind: "note", text: "A reminder." }, { kind: "modifier", roll: "attack", value: 1 }];
		const result = agent({ feats: [feat("a", "Sharp", "Con 15", { rules }), feat("b", "Steady")] });
		expect(result.lapsed.feats).toEqual(["a"]);
		expect(result.featChecks.a).toMatchObject({ met: false, lapsed: true });
		expect(result.rules).toEqual([]);
		expect(result.workingFeats).toEqual(["Steady"]);
		expect(result.attributes).toEqual(plain.attributes);
		expect(agent({ feats: [feat("a", "Sharp", "Con 12", { rules })] }).rules.map((rule) => rule.ref)).toEqual(["feat:a/0", "feat:a/1"]);
	});

	it("gives a lesser feat's rule back when the greater one lapses", () => {
		const greater = (prerequisites) => feat("g", "Greater Pace", prerequisites, { rules: [{ kind: "note", text: "Faster." }] });
		const lesser = feat("l", "Pace", "", { rules: [{ kind: "modifier", roll: "derived", target: "speed", value: 10, when: { withoutFeat: "Greater Pace" } }] });
		expect(agent({ feats: [greater(""), lesser] }).speed).toBe(plain.speed);
		const lapsed = agent({ feats: [greater("Con 15"), lesser] });
		expect(lapsed.speed).toBe(plain.speed + 10);
		expect(lapsed.rules.map((rule) => rule.ref)).toEqual(["feat:l/0"]);
	});

	it("follows a chain of lapses to a feat that's only for the rolls", () => {
		const strength = { kind: "modifier", roll: "derived", target: "str", value: 6 };
		const result = agent({
			feats: [feat("brawn", "Brawn", "Con 15", { rules: [strength] }), feat("brute", "Brute", "Str 13", { rules: [{ kind: "note", text: "Big." }] })]
		});
		expect(result.lapsed.feats).toEqual(["brawn", "brute"]);
		expect(result.attributes.str.value).toBe(8);
		expect(result.rules).toEqual([]);
		expect(result.workingFeats).toEqual([]);
	});

	it("still counts a lapsed feat as held for others' prerequisites", () => {
		const result = agent({ feats: [feat("a", "Opening Basics", "Con 15"), feat("b", "Opening Mastery", "Opening Basics", { grants: wounds })] });
		expect(result.featChecks.b).toMatchObject({ met: true, lapsed: false });
		expect(result.wounds.max).toBe(plain.wounds.max + 3);
	});

	it("lets a temporary feat meet only another temporary feat's prerequisites", () => {
		const basics = feat("a", "Opening Basics", "", { held: "temporary" });
		const mastery = (held) => feat("b", "Opening Mastery", "Opening Basics", { held });
		expect(agent({ feats: [basics, mastery("permanent")] }).featChecks.b).toMatchObject({ met: false, lapsed: true });
		expect(agent({ feats: [basics, mastery("virtual")] }).featChecks.b.met).toBe(false);
		expect(agent({ feats: [basics, mastery("temporary")] }).featChecks.b.met).toBe(true);
	});

	it("passes a virtual feat's restriction to the feats it qualifies", () => {
		const result = agent({ feats: [feat("a", "Opening Basics", "", { held: "virtual" }), feat("b", "Opening Mastery", "Opening Basics")] });
		expect(result.featChecks.b).toMatchObject({ met: true, restrictedBy: ["Opening Basics"] });
		expect(result.featChecks.a.restrictedBy).toEqual([]);
	});

	it("gives a temporary feat already held nothing more", () => {
		const result = agent({ feats: [feat("own", "Tough", "", { grants: wounds }), feat("lent", "Tough", "", { grants: wounds, held: "temporary" })] });
		expect(result.wounds.max).toBe(plain.wounds.max + 3);
		expect(result.featChecks.lent.duplicate).toBe(true);
		expect(result.featChecks.own.duplicate).toBe(false);
	});

	// p173: a feat is taken once unless it says otherwise; p178 Toughness up to 3 times; p199 Extra Gear, each time a
	// new category (M138).
	it("leaves a copy idle past what a feat may be held", () => {
		const once = agent({ feats: [feat("a", "Tough", "", { grants: wounds }), feat("b", "Tough", "", { grants: wounds })] });
		expect(once.wounds.max).toBe(plain.wounds.max + 3);
		expect(once.featChecks.b.repeat).toBe("repeated");
		expect(once.featChecks.a.repeat).toBeUndefined();
		expect(once.warnings.map((entry) => entry.key)).toContain("spycraft.warnings.featRepeated");
		const toughness = (id) => feat(id, "Toughness", "", { grants: wounds, repeatable: true, maxTimes: 3 });
		const four = agent({ feats: ["a", "b", "c", "d"].map(toughness) });
		expect(four.wounds.max).toBe(plain.wounds.max + 9);
		expect(four.featChecks.d.repeat).toBe("tooMany");
		expect(["a", "b", "c"].map((id) => four.featChecks[id].repeat)).toEqual([undefined, undefined, undefined]);
	});

	it("needs another option on each copy of a feat whose copies differ", () => {
		const extra = (id, choice) => feat(id, "Extra Gear", "", { repeatable: true, repeatsDiffer: true, choice });
		const result = agent({ feats: [extra("a", "weapons"), extra("b", "vehicles"), extra("c", "weapons"), extra("d", "")] });
		expect(result.featChecks.b.repeat).toBeUndefined();
		expect(result.featChecks.c.repeat).toBe("sameChoice");
		// An unchosen copy waits for its choice rather than counting as a repeat.
		expect(result.featChecks.d.repeat).toBeUndefined();
	});

	it("counts copies in the order they were taken", () => {
		expect(repeatedFeats([
			{ id: "late", name: "Guts", created: 20 },
			{ id: "early", name: "Guts", created: 10 }
		])).toEqual(new Map([["late", "repeated"]]));
		expect(repeatedFeats([{ id: "a", name: "Guts" }, { id: "b", name: "Guts", held: "temporary" }]).size).toBe(0);
	});

	it("counts neither temporary nor virtual feats against the feat choices", () => {
		const taken = (held) => agent({ feats: [feat("a", "Tough", "", { held })] }).allowances.feats.taken;
		expect(taken("permanent")).toBe(1);
		expect(taken("temporary")).toBe(0);
		expect(taken("virtual")).toBe(0);
	});

	describe("expert classes", () => {
		const advancement = [
			...Array.from({ length: 4 }, () => ({ class: "operator", vitality: 4, attribute: "" })),
			{ class: "specialist", vitality: 4, attribute: "" }
		];
		const speed = [{ name: "Opening Move", rules: [{ id: "fast", kind: "modifier", roll: "derived", target: "speed", value: 10 }] }];
		const specialist = (requirements, feats = []) => agent({
			advancement, feats,
			classes: { ...CLASSES, specialist: { ...CLASSES.specialist, requirements: parsePrerequisites(requirements), abilities: speed } }
		});

		it("keep their numbers but lose their abilities when a requirement is lost", () => {
			const met = specialist("Con 12");
			const lost = specialist("Con 15");
			expect(met.speed).toBe(lost.speed + 10);
			expect(lost.classes.find((cls) => cls.id === "specialist")).toMatchObject({ lapsed: true, level: 1 });
			expect(lost.lapsed.classes).toEqual(["specialist"]);
			expect(lost.bab).toBe(met.bab);
			expect(keys(lost)).toContain("spycraft.warnings.classPrerequisites");
		});

		it("lose abilities that are only for the rolls from the rules", () => {
			const note = [{ name: "Opening Move", rules: [{ kind: "note", text: "First." }] }];
			const classes = (requirements) => ({ ...CLASSES, specialist: { ...CLASSES.specialist, requirements: parsePrerequisites(requirements), abilities: note } });
			expect(agent({ advancement, classes: classes("Con 12") }).rules.map((rule) => rule.ref)).toEqual(["ability:specialist:opening move/0"]);
			const lost = agent({ advancement, classes: classes("Con 15") });
			expect(lost.lapsed.classes).toEqual(["specialist"]);
			expect(lost.rules).toEqual([]);
		});

		it("can't be entered on temporary or virtual feats", () => {
			for (const held of ["temporary", "virtual"]) {
				const result = specialist("Opening Basics", [feat("a", "Opening Basics", "", { held })]);
				expect(result.classes.find((cls) => cls.id === "specialist").requirements.unmet).toEqual(["Opening Basics"]);
			}
			expect(specialist("Opening Basics", [feat("a", "Opening Basics")]).lapsed.classes).toEqual([]);
		});
	});
});

describe("deriveAgent: origin bonuses (p20–28)", () => {
	it("stacks untyped bonuses on top of the best insight bonus", () => {
		const grants = [
			...TALENT,
			{ type: "insight", key: "knowledge", value: 1 },
			{ type: "insight", key: "knowledge", value: 1 },
			{ type: "bonus", key: "knowledge", value: 1 },
			{ type: "bonus", key: "knowledge", value: 1 }
		];
		// Career Level 3 + Int mod 1 + best insight 1 + two untyped 1s.
		expect(agent({ grants }).knowledge).toBe(7);
	});

	it("raises Lifestyle and Possessions from the origin", () => {
		const result = agent({ grants: [...TALENT, { type: "possessions", value: 2 }, { type: "lifestyle", value: 1 }] });
		expect(result.wealth.possessionPicks).toBe(agent({ wealth: { lifestyle: 3, possessions: 5, spendingCash: 2 } }).wealth.possessionPicks);
		expect(result.wealth.housing).toBe(6);
		// The ranks bought stay 2, 3 and 2; the totals are what the sheet shows the bonus from.
		expect(result.wealth.statTotals).toEqual({ lifestyle: 3, spendingCash: 2, possessions: 5 });
	});

	// F-059 (book check, p222): an origin's or feat's points liquidated in the field stop raising the statistic.
	it("leaves out the granted Wealth points liquidated (p222)", () => {
		const result = agent({
			wealth: { lifestyle: 1, possessions: 2, spendingCash: 2, grantedSold: { lifestyle: 1, possessions: 0, spendingCash: 0 } },
			grants: [...TALENT, { type: "lifestyle", value: 2 }]
		});
		expect(result.wealth.statTotals.lifestyle).toBe(2);
		expect(result.wealth.statGrants).toEqual({ lifestyle: 1, spendingCash: 0, possessions: 0 });
		// More sold than the origin now gives (a feat given up) leaves the bought score.
		const over = agent({ wealth: { lifestyle: 3, possessions: 2, spendingCash: 2, grantedSold: { lifestyle: 4 } }, grants: [...TALENT, { type: "lifestyle", value: 1 }] });
		expect(over.wealth.statTotals.lifestyle).toBe(3);
	});

	it("raises a Wealth statistic to 10 at most (Silver Spoon, Pack Rat, Home Sweet Home, M137, p199)", () => {
		const raised = agent({
			wealth: { lifestyle: 9, possessions: 9, spendingCash: 9 },
			grants: [...TALENT, { type: "spendingCash", value: 2 }, { type: "possessions", value: 2 }, { type: "lifestyle", value: 2 }]
		});
		const ten = agent({ wealth: { lifestyle: 10, possessions: 10, spendingCash: 10 }, grants: TALENT });
		expect(raised.wealth.cash).toBe(10000);
		expect(raised.wealth.possessionPicks).toBe(ten.wealth.possessionPicks);
		expect(raised.wealth.housing).toBe(ten.wealth.housing);
	});
});

describe("deriveAgent: class abilities", () => {
	it("lists each ability once, keyed so the sheet can find its description", () => {
		const operator = agent().classes.find((cls) => cls.id === "operator");
		expect(operator.abilities).toEqual([{ key: "opening move", text: "Opening move", levels: [1] }]);
	});
});

describe("deriveAgent: gear (Chapter 4)", () => {
	const vest = {
		id: "vest", type: "armor", caliber: 1, category: "S", source: "possession", weight: 60, quantity: 1, carried: true,
		worn: true, slot: "armor", armorType: "M", dr: { melee: 4, ranged: 1 }, resistances: [], defense: -4, acp: -3, speed: -10
	};
	const kit = { id: "kit", type: "kit", caliber: 2, category: "T", source: "mission", weight: 20, quantity: 1, carried: true, kit: "Disguise Kit", grade: 2 };
	const result = agent({ inventory: [vest, kit], missionCaliber: 2 });

	it("counts the class tables' gear picks as mission picks", () => {
		// Operator 3 gives "3W"; the kit is a Tradecraft pick the classes don't give.
		expect(result.loadout.picks.total).toEqual({ allowed: 5, spent: 1 });
		expect(result.loadout.picks.charisma).toMatchObject({ bonus: 2, used: 1 });
		expect(result.loadout.kits).toEqual({ "Disguise Kit": 2 });
	});

	it("puts worn armor and the load into Defense, Reflex and Speed", () => {
		// Str 8 carries 26 lbs. light and 53 medium; 80 lbs. is a heavy load (−3 Defense, −4 ACP, −10 ft.).
		expect(result.loadout.carrying).toMatchObject({ weight: 80, load: "heavy" });
		expect(result.defense).toMatchObject({ armor: -4, total: 12 });
		expect(result.armorCheckPenalty).toBe(-4);
		expect(result.saves.reflex).toMatchObject({ armor: -4, total: 0 });
		expect(result.speed).toBe(10);
		expect(result.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.encumbered");
	});

	it("carries, defends and attacks by the agent's Size (p219, Table 5.13)", () => {
		// Str 8 as a Large agent carries 52 lbs. light and 106 medium, so 80 lbs. is a medium load.
		const large = agent({ inventory: [vest, kit], missionCaliber: 2, size: "L" });
		expect(large.loadout.carrying).toMatchObject({ load: "medium", size: "L" });
		expect(large.defense).toMatchObject({ size: -1 });
		expect(large.combat.sizeModifier).toBe(-1);
		expect(large.attack.melee).toBe(agent().attack.melee - 1);
		// Wounds are Con scaled by Size (Table 5.13, p351): 1.5 × Con rounded down, 2/3 × Con rounded up.
		const con = agent().attributes.con.value;
		expect(agent().wounds.max).toBe(con);
		expect(agent({ size: "L" }).wounds.max).toBe(Math.floor(con * 1.5));
		expect(agent({ size: "S" }).wounds.max).toBe(Math.ceil((con * 2) / 3));
	});
});

describe("deriveAgent: Career Level 0 (Table 1.3 notes, p29)", () => {
	const result = agent({ advancement: [], skills: {} });

	it("has 6 vitality, 2d4 action dice, 2 Interests and no skill points", () => {
		expect(result.careerLevel).toBe(0);
		expect(result.vitality.max).toBe(6);
		expect(result.actionDice).toMatchObject({ count: 2, die: 4 });
		expect(result.allowances.interests.allowed).toBe(2);
		expect(result.skillPoints.budget).toBe(0);
		expect(result.allowances.proficiencies.allowed).toBe(0);
	});
});

describe("deriveAgent: conditions and injuries (p333–344)", () => {
	it("lowers Str and Dex while fatigued, with everything that follows from them", () => {
		const result = agent({ conditions: ["fatigued"] });
		expect(result.attributes.dex).toMatchObject({ value: 14, mod: 2, conditions: -2, permanent: 16, permanentMod: 3 });
		expect(result.attributes.str).toMatchObject({ value: 6, mod: -2, permanent: 8, permanentMod: -1 });
		expect(result.defense.total).toBe(15);
		expect(result.saves.reflex.total).toBe(3);
	});

	it("keeps skill points to the lasting scores", () => {
		expect(agent({ conditions: ["exhausted"] }).skillPoints.budget).toBe(agent().skillPoints.budget);
	});

	it("drops a positive Dex bonus and dodge bonuses when vulnerable (p344)", () => {
		expect(agent({ conditions: ["flatFooted"] }).defense).toMatchObject({ conditions: -3, total: 13 });
		expect(agent({ conditions: ["totalDefense"] }).defense).toMatchObject({ dodge: 4, total: 20 });
		expect(agent({ conditions: ["totalDefense", "stunned"] }).defense).toMatchObject({ dodge: 0, total: 13 });
	});

	it("puts condition penalties into saves, skills and Initiative", () => {
		const result = agent({ conditions: ["sickened", "shaken2"] });
		expect(result.saves.will).toMatchObject({ conditions: -2, total: -1 });
		expect(result.initiative).toMatchObject({ conditions: -4, total: 0 });
		// Notice (Wis) with 6 ranks: 6 + 0, −2 sickened, −4 shaken.
		expect(result.skills.notice.bonuses[0].total).toBe(0);
		expect(result.conditionEffects.noTake).toBe(true);
	});

	it("halves Speed for the conditions that say so", () => {
		expect(agent({ conditions: ["entangled"] }).speed).toBe(15);
	});

	it("lowers an attribute for an internal rupture or brain damage (Table 5.5)", () => {
		const result = agent({ injuries: [{ key: "internalRupture", attribute: "dex" }, { key: "brokenLimb" }] });
		expect(result.attributes.dex).toMatchObject({ value: 14, conditions: -2, permanent: 16 });
	});

	it("takes attribute damage off the scores, permanent damage off the lasting one too (p19)", () => {
		const whole = agent().attributes.con;
		const result = agent({ attributeDamage: { con: { temporary: 1, permanent: 2 } } });
		expect(result.attributes.con).toMatchObject({ value: whole.value - 3, conditions: -1, permanent: whole.permanent - 2 });
	});

	it("gives the same combat profile NPCs have, with no DR of its own", () => {
		expect(agent().combat).toMatchObject({ baseAttack: agent().bab, sizeModifier: 0, naturalDr: 0, armorType: "", helmet: false });
	});

	it("counts the stress and subdual thresholds exceeded (Tables 5.8–5.9)", () => {
		const result = agent({ stress: 21, subdual: 12 });
		expect(result.stressLevel).toBe(2);
		expect(result.subdualLevel).toBe(0);
	});
});

describe("deriveAgent: feats as data (module/rules/feat-rules.js)", () => {
	const feat = (id, name, data = {}) => ({ id, name, tree: "", requirements: [], waived: true, choiceTree: "", grants: [], rules: [], ...data });
	const actor = feat("f-actor", "Actor", {
		grants: [
			{ type: "insight", key: "bluff", value: 2 }, { type: "insight", key: "impress", value: 2 },
			{ type: "threat", key: "bluff", value: 1 }, { type: "threat", key: "impress", value: 1 }
		],
		rules: [{ id: "knowledge", kind: "modifier", roll: "knowledge", type: "insight", value: 2, when: { topic: ["bluff", "impress"] }, text: "A Knowledge check about Bluff or Impress" }]
	});
	const greatFortitude = feat("f-gf", "Great Fortitude", { grants: [{ type: "wounds", value: 3 }, { type: "bonus", key: "fortitude", value: 3 }] });
	const toughness = feat("f-tough", "Toughness", { rules: [{ id: "vitality", kind: "modifier", roll: "derived", target: "vitality", value: "@base.fortitude" }] });
	const ironWill = feat("f-iw", "Iron Will", {
		grants: [{ type: "bonus", key: "will", value: 3 }],
		rules: [{ id: "stress", kind: "modifier", roll: "derived", target: "stressThreshold", value: 3 }]
	});

	it("adds a feat's grants as an origin's: Actor's insight and threat range (p200)", () => {
		const result = agent({ feats: [actor] });
		expect(result.skills.bluff).toMatchObject({ insight: 2, threatIncrease: 1, threatRange: "19–20" });
		expect(result.origin.feats).toEqual([]);
		expect(result.rules.map((rule) => rule.ref)).toEqual(["feat:f-actor/knowledge"]);
	});

	it("adds Great Fortitude's wounds and Fortitude, and Toughness's vitality from the base Fortitude (p176, p178)", () => {
		const plain = agent();
		const result = agent({ feats: [greatFortitude, toughness] });
		expect(result.wounds.max).toBe(plain.wounds.max + 3);
		expect(result.saves.fortitude.total).toBe(plain.saves.fortitude.total + 3);
		// Fort 3 from Operator 3, and 3 from Great Fortitude.
		expect(result.vitality.max).toBe(plain.vitality.max + 6);
	});

	it("counts Great Fortitude in the base save, not as an origin's insight (p176; M209)", () => {
		const plain = agent();
		const result = agent({ feats: [greatFortitude] });
		// Fort 3 from Operator 3, raised by 3.
		expect(result.saves.fortitude).toMatchObject({ base: 6, insight: 0, total: plain.saves.fortitude.total + 3 });
		// The Talent's Reflex insight is still insight.
		expect(result.saves.reflex).toMatchObject({ base: 0, insight: 1 });
	});

	it("raises the stress thresholds under Iron Will (p176)", () => {
		expect(agent({ feats: [ironWill] }).stressThreshold).toBe(agent().stressThreshold + 3);
	});

	it("works with the armor its option names (Armor Basics, p174)", () => {
		const vest = {
			id: "vest", type: "armor", caliber: 1, category: "S", source: "possession", weight: 5, quantity: 1, carried: true,
			worn: true, slot: "armor", armorType: "M", dr: { melee: 4, ranged: 1 }, resistances: [], defense: -4, acp: -3, speed: -10
		};
		const rules = [
			{ id: "moderateDr", option: "moderate", kind: "modifier", roll: "derived", target: "drRanged", value: 1, when: { armor: "M" } },
			{ id: "partialDr", option: "partial", kind: "modifier", roll: "derived", target: "drMelee", value: 1, when: { armor: "P" } }
		];
		const moderate = agent({ inventory: [vest], feats: [feat("f-ab", "Armor Basics", { rules, choice: "moderate" })] });
		expect(moderate.combat.dr).toEqual({ melee: 4, ranged: 2 });
		const partial = agent({ inventory: [vest], feats: [feat("f-ab", "Armor Basics", { rules, choice: "partial" })] });
		expect(partial.combat.dr).toEqual({ melee: 4, ranged: 1 });
		expect(agent({ feats: [feat("f-ab", "Armor Basics", { rules, unchosen: true })] }).warnings.map((warning) => warning.key))
			.toContain("spycraft.warnings.featChoice");
	});

	it("raises a partial armor's Defense modifier past 0 (Armor Grace, p80; F-255)", () => {
		const vest = {
			id: "vest", type: "armor", caliber: 1, category: "S", source: "possession", weight: 5, quantity: 1, carried: true,
			worn: true, slot: "armor", armorType: "P", dr: { melee: 2, ranged: 2 }, resistances: [], defense: -1, acp: 0, speed: 0
		};
		const rules = [{ id: "defense", kind: "modifier", roll: "derived", target: "armorDefenseRaise", value: 6, when: { armor: "P" } }];
		const bare = agent();
		expect(agent({ inventory: [vest] }).defense.total).toBe(bare.defense.total - 1);
		expect(agent({ inventory: [vest], feats: [feat("f-ag", "Armor Grace", { rules })] }).defense.total).toBe(bare.defense.total + 5);
		expect(agent({ feats: [feat("f-ag", "Armor Grace", { rules })] }).defense.total, "no armor, no bonus").toBe(bare.defense.total);
	});

	it("brings a class ability's rules at its stage (p31)", () => {
		const classes = {
			...CLASSES,
			operator: { ...CLASSES.operator, abilities: [{ name: "Opening Move", rules: [{ id: "bonus", kind: "modifier", roll: "derived", target: "speed", value: "@classLevel * 5" }] }] }
		};
		const result = agent({ classes });
		expect(result.rules.map((rule) => rule.ref)).toEqual(["ability:operator:opening move/bonus"]);
		expect(result.speed).toBe(agent().speed + 15);
	});
});

describe("deriveAgent: the stance held (p180, p186)", () => {
	const feat = (id, name, rules) => ({ id, name, tree: "meleeCombat", requirements: [], waived: true, choiceTree: "", grants: [], rules });
	const side = feat("side", "Side Basics", [
		{ id: "stance", kind: "stance", key: "sideStance", text: "Side Stance", attacks: "melee" },
		{ id: "defense", kind: "modifier", roll: "derived", target: "defense", value: -1, when: { stance: "sideStance" } },
		{ id: "square", kind: "effect", key: "shareOpponentSquare", value: true, when: { stance: "sideStance" } }
	]);
	const outside = agent({ feats: [side] });
	const ref = outside.rules.find((rule) => rule.kind === "stance").ref;

	it("counts the rules a stance holds only while the agent is in it", () => {
		const inside = agent({ feats: [side], stance: ref });
		expect(inside.defense.total).toBe(outside.defense.total - 1);
		expect(inside.featEffects.shareOpponentSquare).toBe(true);
		expect(outside.featEffects.shareOpponentSquare).toBeUndefined();
	});
});

describe("deriveAgent: Weapon Focus's forte (p178; M209)", () => {
	const focus = (pick) => ({
		id: `wf-${pick}`, name: "Weapon Focus", tree: "basicCombat", requirements: parsePrerequisites(""), waived: false, choiceTree: "", grants: [], pick,
		rules: [{ id: "forte", kind: "effect", key: "proficiencyFortes", value: ["@pick"] }]
	});

	it("holds the picked proficiency's forte beside the origin's", () => {
		const result = agent({ proficiencies: ["rifle"], feats: [focus("rifle")] });
		expect(result.proficiencyGrants.fortes).toEqual(["rifle"]);
		expect(result.proficiencyGrants.held).toEqual(agent({ proficiencies: ["rifle"] }).proficiencyGrants.held);
	});
});
