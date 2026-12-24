import { describe, expect, it } from "vitest";
import { UNDERWATER_DAMAGE, strengthToDamage, underwaterHalves } from "../../module/rules/combat.js";

// Underwater Combat (p351): the damage of a melee weapon that takes the wielder's Strength modifier is half, rounded up.
describe("underwater melee damage", () => {
	it("halves a melee weapon's damage when Strength goes on it, whatever the modifier", () => {
		expect(UNDERWATER_DAMAGE).toBe(0.5);
		expect(underwaterHalves({ kind: "melee", strengthApplied: strengthToDamage("melee", ["lethal"]), underwater: true })).toBe(true);
	});

	it("leaves unarmed attacks, weapons that add no Strength, and attacks above water alone", () => {
		expect(underwaterHalves({ kind: "unarmed", strengthApplied: true, underwater: true })).toBe(false);
		expect(underwaterHalves({ kind: "melee", strengthApplied: strengthToDamage("melee", ["lethal"], true), underwater: true })).toBe(false);
		expect(underwaterHalves({ kind: "hurled", strengthApplied: true, underwater: true })).toBe(false);
		expect(underwaterHalves({ kind: "melee", strengthApplied: true })).toBe(false);
	});
});
