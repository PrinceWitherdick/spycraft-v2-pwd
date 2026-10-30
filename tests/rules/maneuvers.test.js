import { describe, expect, it } from "vitest";
import { MANEUVERS, maneuverEffects, sizeAllows, sizeModifiers } from "../../module/rules/maneuvers.js";
import { CHECKS } from "../../module/rules/checks-table.js";
import { SKILLS } from "../../module/config.js";

describe("maneuvers (p356–363)", () => {
	it("name real skills and attributes for both sides", () => {
		for (const [key, maneuver] of Object.entries(MANEUVERS)) {
			for (const side of [maneuver.actor, maneuver.opponent]) {
				expect(SKILLS[side.skill], `${key}: ${side.skill}`).toBeDefined();
				expect(SKILLS[side.skill].attributes, `${key}: ${side.attribute}`).toContain(side.attribute);
			}
		}
		expect(CHECKS.length).toBeGreaterThan(0);
	});

	it("make a critical add to the win, or replace it (Tire's 2d4+2)", () => {
		expect(maneuverEffects("feint", { actorWon: true, critical: false })).toEqual([{ to: "target", status: "flatFooted" }]);
		expect(maneuverEffects("feint", { actorWon: true, critical: true })).toHaveLength(2);
		expect(maneuverEffects("tire", { actorWon: true, critical: true })).toEqual([{ to: "target", damage: { formula: "2d4 + 2", types: ["subdual"] } }]);
		expect(maneuverEffects("tire", { actorWon: false, critical: true }).map((effect) => effect.to)).toEqual(["actor", "actor"]);
		// An opponent who beats a Taunt or Threaten gains +1 on their next attack, or +2 instead on a critical (p363).
		for (const key of ["taunt", "threaten"]) {
			expect(maneuverEffects(key, { actorWon: false, critical: false })).toEqual([{ to: "target", note: "tauntPlusOne" }]);
			expect(maneuverEffects(key, { actorWon: false, critical: true })).toEqual([{ to: "target", note: "tauntPlusTwo" }]);
		}
	});

	it("give the bigger character +4 a Size category, and refuse targets 2 or more bigger", () => {
		expect(sizeModifiers("M", "S")).toEqual({ actor: 4, target: 0 });
		expect(sizeModifiers("S", "M")).toEqual({ actor: 0, target: 4 });
		expect(sizeModifiers("M", "M")).toEqual({ actor: 0, target: 0 });
		expect(sizeAllows("S", "M")).toBe(true);
		expect(sizeAllows("S", "L")).toBe(false);
	});
});
