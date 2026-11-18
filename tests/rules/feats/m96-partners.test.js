/**
 * M96: partners. Animal Partner (p203) and Personal Lieutenant (p206): each rule is read from the packs and held to its
 * page.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../../module/rules/agent.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { deriveNpc } from "../../../module/rules/npc.js";
import { NPC_QUALITIES } from "../../../module/rules/npc-qualities.js";
import { capDice } from "../../../module/rules/bonus-dice.js";
import {
	AGENT_PROFILE, CALIBER_SHIFTS, PARTNERS, characterProfile, checkTrained, currentLosses, lieutenantBuildWarnings, lieutenantLevel,
	lieutenantTiesWarnings, partnerGift, partnerLoss, partnerRefusal, partnerThreatLevel, partnerVitalityGrade, partnerXpLimit, trainedChoices
} from "../../../module/rules/partners.js";
import { rulesOf } from "./feat-data.js";

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [] }));

describe("M96 the packs: no notes left", () => {
	it("leaves Animal Partner and Personal Lieutenant no note, and every rule passes", () => {
		for (const file of ["animal-partner", "personal-lieutenant"]) {
			const rules = rulesOf([file]);
			expect(notes(rules), file).toEqual([]);
			expect(problems(rules), file).toEqual([]);
		}
		expect(rulesOf(["animal-partner"]).find((rule) => rule.kind === "action").partner).toBe("animal");
		expect(rulesOf(["personal-lieutenant"]).find((rule) => rule.kind === "action").partner).toBe("lieutenant");
	});

	it("finds Wolf Pack Mastery, an animal partner's gift, by the one feat with its flanking rule (module/actions/partners.js)", () => {
		const folder = new URL("../../../packs/src/feats/", import.meta.url);
		const flanking = readdirSync(folder).filter((file) => file.endsWith(".json")).filter((file) => JSON.parse(readFileSync(new URL(file, folder), "utf8")).system?.rules
			?.some((rule) => rule?.kind === "effect" && rule.key === "flankAdjacent"));
		expect(flanking).toEqual(["wolf-pack-mastery.json"]);
	});

	it("refuses an action that makes something else", () => {
		expect(ruleProblems({ id: "x", kind: "action", key: "x", partner: "dragon" }, { options: [] })).toContain("unknown partner dragon");
	});
});

describe("Animal Partner (p203)", () => {
	it("allows an XP reward of 35 + 5 per Style and Terrain feat", () => {
		expect(partnerXpLimit({})).toBe(35);
		expect(partnerXpLimit({ style: 2, terrain: 1, basicCombat: 4 })).toBe(50);
	});

	it("reads its statistics at the holder's career level − 2, at least 1", () => {
		expect(partnerThreatLevel(8)).toBe(6);
		expect(partnerThreatLevel(2)).toBe(1);
		expect(partnerThreatLevel(1)).toBe(1);
		expect(partnerThreatLevel(25)).toBe(20);
	});

	it("raises its vitality grade a step, X at most", () => {
		expect(partnerVitalityGrade(3)).toBe(4);
		expect(partnerVitalityGrade(10)).toBe(10);
	});

	it("gains Wolf Pack Mastery if Medium or larger, evasion I if Small or smaller", () => {
		expect(partnerGift("M")).toBe("wolfPackMastery");
		expect(partnerGift("L")).toBe("wolfPackMastery");
		expect(partnerGift("S")).toBe("evasion");
		expect(partnerGift("T")).toBe("evasion");
	});

	it("picks 2 different trained qualities it lacks, never skilled or a group's", () => {
		const choices = trainedChoices(NPC_QUALITIES, ["mount"]);
		expect(choices).toContain("attackOnCommand");
		expect(choices).toContain("fearless");
		expect(choices).not.toContain("mount");
		expect(choices).not.toContain("skilled");
		expect(choices).not.toContain("synchronized");
		expect(choices.every((key) => NPC_QUALITIES[key].trained)).toBe(true);
		expect(checkTrained(["rescue", "openDoors"], choices)).toEqual({ keys: ["rescue", "openDoors"] });
		expect(checkTrained(["rescue"], choices)).toEqual({ refusal: "count" });
		expect(checkTrained(["rescue", "rescue"], choices)).toEqual({ refusal: "same" });
		expect(checkTrained(["rescue", "mount"], choices)).toEqual({ refusal: "invalid" });
	});

	it("is a special character with its vitality a grade higher, one animal rather than a group", () => {
		const grades = { initiative: 3, attack: 4, defense: 5, resilience: 4, damageSave: 2, vitality: 1, competence: 1, wealth: 0 };
		const dog = { category: "animal", group: true, threatLevel: 6, grades, qualities: [], skilled: [], equipment: { weapon: [0, 0, 0, 0, 0], gear: [0, 0, 0, 0, 0], vehicle: [0, 0, 0, 0, 0], ammo: 0 } };
		const wild = deriveNpc(dog);
		const partner = deriveNpc({ ...dog, partner: true });
		const special = deriveNpc({ ...dog, category: "special", grades: { ...grades, vitality: 2 } });
		expect(wild.special).toBe(false);
		expect(partner.special).toBe(true);
		expect(partner.isPartner).toBe(true);
		expect(partner.animal).toBe(true);
		// Grade II at the same Threat Level, a step above the stat block's grade I.
		expect(partner.vitality.max).toBe(special.vitality.max);
		expect(partner.vitality.max).toBeGreaterThan(0);
		expect(partner.wounds.max).toBeGreaterThan(0);
		// Only an animal can be one.
		expect(deriveNpc({ ...dog, category: "standard", partner: true }).special).toBe(false);
	});
});

describe("Personal Lieutenant (p206)", () => {
	it("is half the holder's career level when the feat was taken, and gains 1 for every 2 they gain after", () => {
		expect(lieutenantLevel(6, 6)).toBe(3);
		expect(lieutenantLevel(7, 6)).toBe(3);
		expect(lieutenantLevel(8, 6)).toBe(4);
		expect(lieutenantLevel(8, 7)).toBe(3);
		expect(lieutenantLevel(9, 7)).toBe(4);
		expect(lieutenantLevel(1, 1)).toBe(0);
		// Not known when it was taken: as if taken now.
		expect(lieutenantLevel(9)).toBe(4);
	});

	it("costs Reputation equal to the career level, or $50,000 a level of Net Worth", () => {
		expect(partnerLoss(7, "faction")).toEqual({ field: "reputation", amount: 7 });
		expect(partnerLoss(7, "freelance")).toEqual({ field: "netWorth", amount: 350000 });
		expect(partnerLoss(7, "freelance", 0.1)).toEqual({ field: "netWorth", amount: 35000 });
		expect(partnerLoss(7, "faction", 0.1)).toEqual({ field: "reputation", amount: 7 });
		expect(PARTNERS.netWorthPerLevel).toBe(50000);
	});

	const partnerFeat = (name, partner) => ({ name, rules: [{ id: "make", kind: "action", key: "make", partner }] });

	it("warns of a level too high and the feats that make a partner or lieutenant, by their rules", () => {
		const keys = (warnings) => warnings.map((entry) => entry.key.split(".").at(-1));
		expect(keys(lieutenantBuildWarnings({ careerLevel: 4, allowed: 3 }))).toEqual(["level"]);
		expect(keys(lieutenantBuildWarnings({ careerLevel: 3, allowed: 3 }))).toEqual([]);
		expect(keys(lieutenantBuildWarnings({ careerLevel: 3, allowed: Number.NaN }))).toEqual([]);
		const feats = [partnerFeat("Beast Friend", "animal"), { name: "Brawler", rules: [] }, partnerFeat("Personal Lieutenant", "lieutenant")];
		const [warning] = lieutenantBuildWarnings({ careerLevel: 1, allowed: 1, feats });
		expect(warning).toEqual({ key: "spycraft.warnings.lieutenant.feats", data: { names: "Beast Friend, Personal Lieutenant" } });
		// A feat's name alone doesn't make it one.
		expect(lieutenantBuildWarnings({ careerLevel: 1, allowed: 1, feats: [{ name: "Animal Partner", rules: [] }] })).toEqual([]);
	});

	it("warns of contacts and Subplots", () => {
		const keys = (state) => lieutenantTiesWarnings(state).map((entry) => entry.key.split(".").at(-1));
		expect(keys({ contacts: 1, subplots: 2 })).toEqual(["contacts", "subplots"]);
		expect(keys({})).toEqual([]);
	});

	it("has a profile of its own, and an agent's overrides nothing", () => {
		expect(characterProfile(null)).toBe(AGENT_PROFILE);
		expect(characterProfile({ level: 3 })).toEqual({
			lieutenant: true, level: 3, pointBuy: PARTNERS.lieutenantPoints, wealth: 0, interests: 0, dice: PARTNERS.lieutenantDice,
			coreAbilities: false, missionGear: false, caliberShifts: false
		});
	});

	it("never holds more than its 1 die, the pool's first and then those held apart", () => {
		const d4 = (count) => ({ id: "a", die: 4, count, lasts: "scene", source: "" });
		expect(capDice({ value: 3, extra: undefined }, 1)).toEqual({ value: 1, extra: undefined });
		expect(capDice({ value: 1, extra: [d4(2)] }, 1)).toEqual({ value: 1, extra: [] });
		expect(capDice({ value: 0, extra: [d4(2)] }, 1)).toEqual({ value: 0, extra: [d4(1)] });
		expect(capDice({ value: 0, extra: [] }, 1)).toEqual({ value: 0, extra: [] });
		// No ceiling: as given.
		const extra = [d4(5)];
		expect(capDice({ value: 9, extra }, null)).toEqual({ value: 9, extra });
	});

	const operator = {
		name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 2, classSkills: [], coreAbility: "Accurate",
		table: Array.from({ length: 20 }, (_, index) => ({ bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 2, gear: "2A, 1B", abilities: "" }))
	};
	const agent = (lieutenant, more = {}) => deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
		advancement: Array.from({ length: 4 }, () => ({ class: "operator", vitality: 6, attribute: "" })),
		classes: { operator },
		grants: [],
		origins: [{ id: "origin", name: "Test Origin", rules: [{ id: "shift", kind: "effect", key: "teamCaliberRise", value: 1 }] }],
		skills: {},
		wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 },
		interestsTaken: 0,
		xp: 0,
		lieutenant,
		...more
	});
	const warned = (derived) => derived.warnings.map((entry) => entry.key);

	it("buys its scores with 32 points", () => {
		// Six 13s cost 36 points: the usual budget, and 4 over a lieutenant's.
		const thirteens = { attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 13, bonus: 0 }])) };
		expect(agent(null, thirteens).pointBuy.remaining).toBe(0);
		expect(warned(agent({ level: 4 }, thirteens))).toContain("spycraft.warnings.pointBuyOver");
		expect(agent({ level: 4 }, thirteens).pointBuy).toMatchObject({ budget: 32, remaining: -4 });
	});

	it("has 1 action die, no Wealth, no mission gear picks, no Interests, no core ability and no Caliber shift", () => {
		const plain = agent(null);
		const lieutenant = agent({ level: 4 });
		expect(plain.actionDice.count).toBeGreaterThan(1);
		expect(lieutenant.actionDice.count).toBe(1);
		expect(lieutenant.actionDice.max).toBe(1);
		expect(plain.actionDice.max).toBeNull();
		expect(plain.wealth.total).toBeGreaterThan(0);
		expect(lieutenant.wealth.total).toBe(0);
		expect(lieutenant.allowances.interests.allowed).toBe(0);
		expect(plain.classes.some((cls) => cls.core)).toBe(true);
		expect(lieutenant.classes.some((cls) => cls.core)).toBe(false);
		const shifts = (derived) => derived.rules.some((rule) => rule.key === "teamCaliberRise");
		expect(shifts(plain)).toBe(true);
		expect(shifts(lieutenant)).toBe(false);
		expect(CALIBER_SHIFTS).toContain("teamCaliberRise");
	});

	it("warns once it's past the level its holder allows, or holds Animal Partner", () => {
		expect(warned(agent({ level: 4 }))).not.toContain("spycraft.warnings.lieutenant.level");
		expect(warned(agent({ level: 3 }))).toContain("spycraft.warnings.lieutenant.level");
		const feats = [{ id: "ap", ...partnerFeat("Animal Partner", "animal"), tree: "style", requirements: [], waived: true }];
		expect(warned(agent({ level: 4 }, { feats }))).toContain("spycraft.warnings.lieutenant.feats");
		expect(warned(agent(null, { feats }))).not.toContain("spycraft.warnings.lieutenant.feats");
	});
});

describe("Replacing a lost partner (p203, p206)", () => {
	const lost = [{ kind: "animal", mission: "3" }, { kind: "lieutenant", mission: "2" }];

	it("allows one for each copy of the feat, less those alive and those lost this mission", () => {
		expect(partnerRefusal({ held: 0, living: 0, kind: "animal", mission: 3 })).toBe("none");
		expect(partnerRefusal({ held: 1, living: 0, kind: "animal", mission: 3 })).toBeNull();
		expect(partnerRefusal({ held: 1, living: 1, kind: "animal", mission: 3 })).toBe("living");
		expect(partnerRefusal({ held: 1, living: 0, lost, kind: "animal", mission: 3 })).toBe("thisMission");
		expect(partnerRefusal({ held: 1, living: 0, lost, kind: "animal", mission: 4 })).toBeNull();
		expect(partnerRefusal({ held: 2, living: 1, kind: "animal", mission: 3 })).toBeNull();
		expect(partnerRefusal({ held: 1, living: 0, lost, kind: "lieutenant", mission: 3 })).toBeNull();
	});

	it("keeps only this mission's losses", () => {
		expect(currentLosses(lost, "3")).toEqual([{ kind: "animal", mission: "3" }]);
	});
});
