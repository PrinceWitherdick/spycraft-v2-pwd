/**
 * B7 of the live test's fixes: attack, defense and damage bonuses on the wrong weapon, at the wrong amount, or never
 * arriving (docs/plans/live-test-findings.md). Page numbers are PDF pages.
 */
import { describe, expect, it } from "vitest";
import { wornProtection } from "../../../module/rules/gear.js";
import { reactionAttack } from "../../../module/rules/strikes.js";
import { derivedModifiers, rulesOf } from "./feat-data.js";

const reaction = (file, id) => rulesOf([file]).find((rule) => rule.kind === "reaction" && (!id || rule.id === id || rule.key === id));

describe("a reaction's final attack is made with the card's weapon (p174–187; F-112)", () => {
	it("Snap Shot and Cleave strike again with the weapon that dropped the opponent, at whoever is targeted", () => {
		expect(reactionAttack(reaction("snap-shot"), "glock", ["glock", "knife"])).toEqual({ weapon: "glock", aim: null });
		expect(reactionAttack(reaction("cleave-basics"), "sword", ["sword"])).toEqual({ weapon: "sword", aim: null });
	});

	it("Remiss and Double Twirl strike the same opponent with the same weapon (p180)", () => {
		expect(reactionAttack(reaction("fencing-basics"), "rapier", ["rapier"])).toEqual({ weapon: "rapier", aim: "target" });
		expect(reactionAttack(reaction("flail-basics"), "flail", ["flail"])).toEqual({ weapon: "flail", aim: "target" });
	});

	it("an unarmed card's reaction stays unarmed, and a weapon no longer ready refuses", () => {
		expect(reactionAttack(reaction("brawling-supremacy"), null, ["knife"])).toEqual({ weapon: null, aim: null });
		expect(reactionAttack(reaction("snap-shot"), "glock", ["knife"]).weapon).toBe(false);
	});

	it("Combat Instincts strikes the attacker with a weapon the target chooses (p174; F-138)", () => {
		expect(reactionAttack(reaction("combat-instincts"), "glock", ["knife"])).toEqual({ weapon: undefined, aim: "attacker" });
	});
});

describe("Bloodstain Resistant's Defense counts unless obvious armor is worn (p203; F-091)", () => {
	const rules = rulesOf(["bloodstain-resistant"], { context: { appearance: 1 } });
	it("adds the positive appearance modifier to the derived Defense", () => {
		expect(derivedModifiers(rules, { obviousArmor: false }).defense).toBe(1);
	});

	it("gives none in obvious armor, or with no positive modifier", () => {
		expect(derivedModifiers(rules, { obviousArmor: true }).defense ?? 0).toBe(0);
		expect(derivedModifiers(rulesOf(["bloodstain-resistant"], { context: { appearance: -1 } }), { obviousArmor: false }).defense ?? 0).toBe(0);
	});

	it("reads obvious armor from any piece worn (p227)", () => {
		const vest = { type: "P", dr: { melee: 2, ranged: 2 }, defense: -1, acp: -1, speed: 0 };
		expect(wornProtection([vest]).obvious).toBe(false);
		expect(wornProtection([{ ...vest, obvious: true }]).obvious).toBe(true);
	});
});
