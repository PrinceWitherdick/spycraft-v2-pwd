import { describe, expect, it } from "vitest";
import { asked, effectsOf, rulesOf, total } from "./feat-data.js";

const pistol = { kind: "firearm", category: "servicePistol", proficiency: "handgun", ranged: true, qualities: [] };
const rifle = { kind: "firearm", category: "assaultRifle", proficiency: "rifle", ranged: true, qualities: [] };
const grenade = { kind: "hurled", category: "hurled", sub: "HG", proficiency: "hurled", ranged: true, qualities: ["BLS"] };

describe("Ranged Combat feats (p182–185)", () => {
	it("CQB Basics: +1 attack and damage within CQB Range, not beyond it (p182)", () => {
		const rules = rulesOf(["cqb-basics"]);
		expect(total(rules, "attack", { weapon: pistol, band: "cqb" })).toBe(1);
		expect(total(rules, "damage", { weapon: pistol, band: "cqb" })).toBe(1);
		expect(total(rules, "attack", { weapon: pistol, band: "far" })).toBe(0);
		expect(effectsOf(rules, "attack", { weapon: pistol }).noOutOfMeleePenalty).toBe(true);
	});

	it("CQB Supremacy's cover step gives way to Sharpshooter Basics', which covers it (p182–184)", () => {
		const context = { weapon: pistol, band: "cqb" };
		expect(effectsOf(rulesOf(["cqb-supremacy"]), "attack", { ...context, feats: ["CQB Supremacy"] }).coverStep).toBe(1);
		const both = rulesOf(["cqb-supremacy", "sharpshooter-basics"]);
		expect(effectsOf(both, "attack", { ...context, feats: ["CQB Supremacy", "Sharpshooter Basics"] }).coverStep).toBe(1);
	});

	it("Marksmanship Supremacy's ranges replace Mastery's (p184)", () => {
		const mastery = rulesOf(["marksmanship-mastery"]);
		expect(effectsOf(mastery, "attack", { weapon: rifle, feats: ["Marksmanship Mastery"] }).rangeScale).toBe(1.5);
		const both = rulesOf(["marksmanship-mastery", "marksmanship-supremacy"]);
		const feats = ["Marksmanship Mastery", "Marksmanship Supremacy"];
		expect(effectsOf(both, "attack", { weapon: rifle, feats }).rangeScale).toBe(2);
		expect(effectsOf(both, "attack", { weapon: grenade, feats }).rangeScale).toBe(3);
		expect(effectsOf(both, "actor", { feats }).cqbRange).toBe(60);
	});

	it("Grenade Basics: +5 ft. range and 2 less error with grenades only (p183)", () => {
		const rules = rulesOf(["grenade-basics"]);
		expect(effectsOf(rules, "attack", { weapon: grenade }).rangeAdd).toBe(5);
		expect(total(rules, "attack", { weapon: grenade }, "error")).toBe(-2);
		expect(total(rules, "attack", { weapon: { ...grenade, sub: "TW" } }, "error")).toBe(0);
	});

	it("Bombard changes only indirect attacks (p182)", () => {
		const rules = rulesOf(["bombard"]);
		const effects = effectsOf(rules, "attack", { weapon: rifle, indirect: true });
		expect(effects).toMatchObject({ rangeScale: 2, reduceDcBonus: 2, deviationTwice: true });
		expect(effectsOf(rules, "attack", { weapon: rifle, indirect: false }).rangeScale).toBeUndefined();
	});

	it("Sharpshooter Mastery and Supremacy widen the threat range when braced or aimed (p184)", () => {
		const rules = rulesOf(["sharpshooter-mastery", "sharpshooter-supremacy"]);
		expect(total(rules, "attack", { weapon: rifle, braced: true, aimed: false }, "threat")).toBe(1);
		expect(total(rules, "attack", { weapon: rifle, braced: true, aimed: true }, "threat")).toBe(3);
		expect(effectsOf(rules, "attack", { weapon: rifle }).critCost).toBe(-1);
	});

	it("Style Over Caliber asks before swapping a pistol's damage, and eases Cheap Shot (p185)", () => {
		const rules = rulesOf(["style-over-caliber"]);
		expect(asked(rules, "attack", { weapon: pistol }, "attack")).toContain("Deal 1d10+2 in place of the pistol's damage");
		expect(effectsOf(rules, "attack", { weapon: pistol })).toMatchObject({ cheapShotPenalty: 2, cheapShotSafe: true });
		expect(effectsOf(rules, "attack", { weapon: rifle }).cheapShotPenalty).toBeUndefined();
	});

	it("Rock and Roll!'s volleys use 2 shots each (p184)", () => {
		const scale = effectsOf(rulesOf(["rock-and-roll"]), "attack", { weapon: rifle, action: "autofire" }).shotScale;
		expect(Math.ceil(3 * 5 * scale - 1e-9)).toBe(10);
	});

	it("CQB Supremacy's +5 Initiative needs a ranged weapon carried (p183)", () => {
		const rules = rulesOf(["cqb-supremacy"]);
		expect(total(rules, "initiative", { armed: [pistol] })).toBe(5);
		expect(total(rules, "initiative", { armed: [{ kind: "melee", melee: true }] })).toBe(0);
	});
});
