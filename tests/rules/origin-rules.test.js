import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { assembleAttack } from "../../module/rules/combat.js";
import { levelSteps } from "../../module/rules/creation.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { heldOrigins, sourceRules } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { grantArrives, grantsToChoose, keepGrantChoices, totalGrants, upgradeOriginGrants } from "../../module/rules/grants.js";
import { PICK_SOURCES, MISSION_SOURCES } from "../../module/rules/gear.js";

/**
 * M40: Talents and Specialties as data (p19–28). The origins' rules are a
 * feat's (module/rules/feat-rules.js); these tests cover what M40 added to
 * the engine. The packs' own entries are checked in tests/packs.test.js.
 */

const growing = (step) => `1 + floor(@careerLevel / ${step})`;

describe("origins as rule sources", () => {
	it("bring only their rules, under an origin ref", () => {
		const sources = heldOrigins([
			{ id: "t1", name: "Cunning", rules: [{ id: "charm", kind: "action", key: "charm", text: "Charm", uses: { per: "session", max: 1 }, shift: 1 }] },
			{ id: "s1", name: "Authority", rules: [] }
		]);
		expect(sources).toHaveLength(1);
		expect(sources[0]).toMatchObject({ ref: "origin:t1", name: "Cunning", source: "origin", grants: [], options: [] });
		const [rule] = sourceRules(sources);
		expect(rule).toMatchObject({ ref: "origin:t1/charm", name: "Cunning", source: "origin", uses: { per: "session", max: 1 } });
	});

	it("work out a Specialty's bonus as it grows with the Career Level (Hunter, p24)", () => {
		const sources = heldOrigins([{ id: "s", name: "Hunter", rules: [{ id: "sub", kind: "modifier", roll: "derived", target: "subdualThreshold", value: growing(6) }] }]);
		const at = (careerLevel) => sourceRules(sources, { careerLevel })[0].value;
		expect([at(1), at(5), at(6), at(12), at(18), at(20)]).toEqual([1, 1, 2, 3, 4, 4]);
	});

	it("work out a hint's bonus dice, which may grow with an ability's stage (Intuition, p48)", () => {
		const rule = { id: "hint", kind: "action", key: "hint", text: "Hint", hint: "@numeral" };
		const [resolved] = sourceRules([{ ref: "ability:c:intuition", name: "Intuition", source: "ability", grants: [], rules: [rule], options: [], context: { numeral: 2 } }]);
		expect(resolved.hint).toBe(2);
	});

	it("count Persistent's retries as the starting action dice (p22)", () => {
		const sources = heldOrigins([{ id: "t", name: "Persistent", rules: [{ id: "retry", kind: "effect", key: "freeRetry", value: true, when: { retry: true },
			text: "Retry", uses: { per: "session", max: "@startingDice" } }] }]);
		expect(sourceRules(sources, { startingDice: 3 })[0].uses.max).toBe(3);
	});
});

describe("an agent's origin rules", () => {
	const TABLE = Array.from({ length: 20 }, (_, index) => ({
		bab: index + 1, fortitude: 1, reflex: 0, will: 1, defense: 1, initiative: 1, wealth: 1, gear: "", abilities: ""
	}));
	const CLASSES = { plain: { name: "Plain", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4, classSkills: ["notice"], table: TABLE } };
	const derive = (levels, overrides = {}) => deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
		advancement: Array.from({ length: levels }, (_, index) => ({ class: "plain", vitality: index ? 6 : 0, attribute: "" })),
		classes: CLASSES,
		grants: [],
		skills: {},
		wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 },
		interestsTaken: 0,
		xp: 0,
		...overrides
	});

	it("raise the Defense while Fighting Defensively (Tribesman, p28)", () => {
		const origins = [{ id: "s", name: "Tribesman", rules: [{ id: "defense", kind: "modifier", roll: "derived", target: "defense", value: growing(5),
			when: { status: "fightDefensively" } }] }];
		const calm = derive(5, { origins });
		const defending = derive(5, { origins, conditions: ["fightDefensively"] });
		const plain = derive(5, { conditions: ["fightDefensively"] });
		expect(defending.defense.total - plain.defense.total).toBe(2);
		expect(calm.defense.total).toBe(derive(5).defense.total);
	});

	it("keep a class skill picked at a later Career Level out of the earlier levels' prices (Reliable, p22)", () => {
		const grants = [{ type: "classSkill", key: "any", choice: "bluff", value: 0, levels: "4" }];
		const four = derive(4, { grants });
		expect(four.levels.map((row) => row.classSkills.includes("bluff"))).toEqual([false, false, false, true]);
		expect(four.skills.bluff.classSkill).toBe(true);
		const three = derive(3, { grants: [{ ...grants[0], choice: "" }] });
		expect(three.skills.bluff.classSkill).toBe(false);
		expect(three.warnings.map((warning) => warning.key)).not.toContain("spycraft.warnings.grantsUnchosen");
		expect(derive(4, { grants: [{ ...grants[0], choice: "" }] }).warnings.map((warning) => warning.key)).toContain("spycraft.warnings.grantsUnchosen");
	});
});

describe("conditions M40 added", () => {
	it("read the roller's part in a group check (Instructor, p25)", () => {
		const when = { groupRole: ["tutor", "member"] };
		expect(matchWhen(when, { groupRole: "tutor" })).toBe(true);
		expect(matchWhen(when, { groupRole: "member" })).toBe(true);
		expect(matchWhen(when, { groupRole: "helper" })).toBe(false);
		expect(matchWhen(when, { groupRole: "" })).toBe(false);
	});

	it("read whether a check is a retry, asking until the dialog says (Persistent, p22)", () => {
		expect(matchWhen({ retry: true }, { retry: true })).toBe(true);
		expect(matchWhen({ retry: true }, { retry: false })).toBe(false);
		expect(matchWhen({ retry: true }, {})).toBeUndefined();
	});
});

describe("checking an origin's rules", () => {
	const action = (extra) => ({ id: "a", kind: "action", key: "a", text: "Do it", ...extra });
	it("accept a free pick that names an item at its Caliber, or a kind up to one (p20)", () => {
		expect(ruleProblems(action({ freePick: { pack: "gear", name: "Medical assistance", caliber: 2 } }))).toEqual([]);
		expect(ruleProblems(action({ freePick: { pack: "weapons", kind: "melee", maxCaliber: 2 } }))).toEqual([]);
		expect(ruleProblems(action({ freePick: { pack: "gear", name: "Medical assistance" } }))).toContain("a named free pick needs its caliber");
		expect(ruleProblems(action({ freePick: { pack: "vehicles", kind: "melee", maxCaliber: 2 } }))).toContain("unknown free pick pack vehicles");
		// Armor Use's free armor, up to the stage's Caliber (p51, p71).
		expect(ruleProblems(action({ freePick: { pack: "armor", kind: "armor", maxCaliber: "@numeral" } }))).toEqual([]);
		expect(ruleProblems(action({ freePick: { pack: "armor", kind: "melee", maxCaliber: 2 } }))).toContain("armor comes from the armor pack, and only armor");
		expect(ruleProblems(action({ freePick: { pack: "weapons", kind: "armor", maxCaliber: 2 } }))).toContain("armor comes from the armor pack, and only armor");
		expect(ruleProblems(action({ freePick: { pack: "gear" } }))).toContain("a free pick names an item or a kind to choose from");
	});

	it("ask a hint for its dice and pockets for a bonus", () => {
		expect(ruleProblems(action({ hint: 1 }))).toEqual([]);
		expect(ruleProblems(action({ hint: "@numeral" }))).toEqual([]);
		expect(ruleProblems(action({ hint: true }))).toContain("a hint gives a number of dice");
		expect(ruleProblems(action({ pockets: { bonus: 4 } }))).toEqual([]);
		expect(ruleProblems(action({ pockets: {} }))).toContain("pockets need a bonus");
	});
});

describe("grants that come at a later Career Level", () => {
	it("turn Reliable's and Rowdy's note into class skills picked at Levels 4–20 (p22)", () => {
		const upgraded = upgradeOriginGrants([{ type: "note", key: "", choice: "", value: 0, levels: "", text: "Choose 1 more permanent class skill at Career Levels 4, 8, 12, 16, 20" }]);
		expect(upgraded.map((grant) => [grant.type, grant.key, grant.levels])).toEqual([
			["classSkill", "any", "4"], ["classSkill", "any", "8"], ["classSkill", "any", "12"], ["classSkill", "any", "16"], ["classSkill", "any", "20"]
		]);
	});

	it("know when a grant arrives rather than grows", () => {
		expect(grantArrives({ type: "classSkill", key: "any", levels: "8" })).toBe(8);
		expect(grantArrives({ type: "classSkill", key: "bluff", levels: "" })).toBe(0);
		// Contract Professional's later skills are worth nothing until their level (p24).
		expect(grantArrives({ type: "maxRank", key: "any", value: 0, levels: "4" })).toBe(4);
		expect(grantArrives({ type: "maxRank", key: "any", value: 1, levels: "" })).toBe(0);
		// A bonus that grows at its levels is held from the start.
		expect(grantArrives({ type: "threat", key: "any", value: 1, levels: "5/10/15/20" })).toBe(0);
	});

	it("count a later class skill only once its level comes", () => {
		const grant = { type: "classSkill", key: "any", choice: "", levels: "4" };
		expect(totalGrants([grant], 3).unchosen).toBe(0);
		expect(totalGrants([grant], 4).unchosen).toBe(1);
		expect([...totalGrants([{ ...grant, choice: "bluff" }], 3).classSkills]).toEqual([]);
		expect([...totalGrants([{ ...grant, choice: "bluff" }], 4).classSkills]).toEqual(["bluff"]);
	});

	it("ask a new level for the choices it brings and any left open (p15)", () => {
		const grants = [
			{ type: "classSkill", key: "any", choice: "notice" },
			{ type: "classSkill", key: "any", choice: "", levels: "4" },
			{ type: "classSkill", key: "any", choice: "bluff", levels: "8" },
			{ type: "classSkill", key: "any", choice: "", levels: "12" },
			{ type: "threat", key: "any", choice: "", value: 1, levels: "5/10/15/20" },
			// Settles itself (p19).
			{ type: "attribute", key: "lowest", choice: "", value: 2 }
		];
		expect(grantsToChoose(grants, 4)).toEqual([1, 4]);
		expect(grantsToChoose(grants, 8)).toEqual([1, 2, 4]);
		expect(grantsToChoose(grants, 12)).toEqual([1, 3, 4]);
	});

	it("put an origin choice the level opens in its skills step, blocking (p15, p22)", () => {
		const row = { careerLevel: 4, classId: "plain", className: "Plain", vitality: 5, skillRemaining: 0, increase: false };
		const agent = { careerLevel: 4, levels: [{}, {}, {}, row], warnings: [{ key: "spycraft.warnings.grantsUnchosen", data: { count: 1 } }], allowances: {}, wealth: {} };
		const status = levelSteps({ agent, before: { careerLevel: 3, warnings: [], allowances: {}, wealth: {} } });
		expect(status.steps.skills.issues).toContainEqual(expect.objectContaining({ key: "spycraft.warnings.grantsUnchosen", blocking: true }));
	});
});

describe("bringing an owned origin up to date", () => {
	it("keeps the player's choices on the grants that match, and drops notes now written as rules", () => {
		const owned = [
			{ type: "classSkill", key: "any", choice: "bluff", value: 0, levels: "", text: "" },
			{ type: "note", key: "", choice: "", value: 0, levels: "", text: "Once per session: improve 1 non-villain NPC's disposition" }
		];
		const theirs = [
			{ type: "classSkill", key: "any", choice: "", value: 0, levels: "", text: "" },
			{ type: "classSkill", key: "any", choice: "", value: 0, levels: "4", text: "" }
		];
		expect(keepGrantChoices(owned, theirs).map((grant) => [grant.levels, grant.choice])).toEqual([["", "bluff"], ["4", ""]]);
	});

	it("match each owned grant once", () => {
		const same = { type: "focus", key: "any", value: 1, levels: "", text: "" };
		const result = keepGrantChoices([{ ...same, choice: "Pilot" }, { ...same, choice: "Chemistry" }], [{ ...same, choice: "" }, { ...same, choice: "" }, { ...same, choice: "" }]);
		expect(result.map((grant) => grant.choice)).toEqual(["Pilot", "Chemistry", ""]);
	});
});

describe("Caustic's verbal Cheap Shot (p20, p357)", () => {
	const trained = { trained: true, penalty: 0 };
	it("takes no −4 and doesn't widen the error range", () => {
		const base = { base: 4, attributeMod: 0, basics: trained, kind: "melee", trick: "cheapShot" };
		const usual = assembleAttack(base);
		const free = assembleAttack({ ...base, options: { effects: { freeTricks: ["cheapShot"] } } });
		expect(free.bonus - usual.bonus).toBe(4);
		expect(usual.error - free.error).toBe(1);
		const other = assembleAttack({ ...base, options: { effects: { freeTricks: ["burst", "twoShotBurst"] } } });
		expect(other, "another trick freed leaves Cheap Shot's costs").toMatchObject({ bonus: usual.bonus, error: usual.error });
	});

	it("frees only a Cheap Shot at Charisma (p20; F-305)", () => {
		const doc = JSON.parse(readFileSync(new URL("../../packs/src/talents/caustic.json", import.meta.url), "utf8"));
		const rule = doc.system.rules.find((entry) => entry.key === "freeTricks");
		expect(matchWhen(rule.when, { trick: "cheapShot", weakness: "cha" })).toBe(true);
		expect(matchWhen(rule.when, { trick: "cheapShot", weakness: "str" })).toBe(false);
		// In the dialog, before the weakness is picked, it's offered.
		expect(matchWhen(rule.when, { trick: "cheapShot" })).toBeUndefined();
	});

	it("frees Autofire Mastery's Burst of its wider error range (p182)", () => {
		const firearm = { base: 4, attributeMod: 0, basics: trained, kind: "firearm" };
		for (const trick of ["burst", "twoShotBurst"]) {
			const usual = assembleAttack({ ...firearm, trick });
			const free = assembleAttack({ ...firearm, trick, options: { effects: { freeTricks: ["burst", "twoShotBurst"] } } });
			expect(usual.error - free.error).toBe(1);
			expect(free.bonus).toBe(usual.bonus);
		}
	});
});

describe("gear an origin hands out (p20, p224)", () => {
	it("goes back at the end of the mission", () => {
		expect(PICK_SOURCES).toContain("origin");
		expect(MISSION_SOURCES).toContain("origin");
	});
});
