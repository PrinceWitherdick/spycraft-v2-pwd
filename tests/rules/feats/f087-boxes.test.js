/**
 * F-087: a roll dialog's feat boxes are only the rules the chosen check leaves to the player. Worked out before the
 * check is chosen, every check-bound rule of the chase feats is asked; once the check is known, a Maneuver check settles
 * them all (p193–194) and an Impress check rules them out, leaving only what the book leaves to the player.
 */
import { describe, expect, it } from "vitest";
import { asked, rulesOf } from "./feat-data.js";

const CHASE = ["professional-driver-closed-course", "get-radical", "need-for-speed", "one-hand-on-the-wheel", "lane-dancer"];

describe("the chase feats' boxes (F-087)", () => {
	const rules = rulesOf(CHASE, { context: { ranks: { impress: 6, drive: 10, acrobatics: 0 }, featCount: { chase: 5 } } });
	const base = { conflict: null, driving: null, skill: "drive", attribute: "dex", tags: [] };

	it("are all asked before the check is chosen", () => {
		const early = asked(rules, "skill", { ...base, check: undefined }, "check");
		expect(early.length).toBeGreaterThanOrEqual(5);
	});

	it("leave only One Hand on the Wheel's free action to ask on a Maneuver check", () => {
		const maneuver = asked(rules, "skill", { ...base, check: "maneuverVehicle" }, "check");
		expect(maneuver).toEqual(["One Hand on the Wheel: a Maneuver check as a free action"]);
	});

	it("leave only Professional Driver's seen-by-the-target box on an Impress check", () => {
		const impress = asked(rules, "skill", { ...base, skill: "impress", attribute: "cha", check: "" }, "check");
		expect(impress).toEqual(["The target can see you and your vehicle"]);
	});
});
