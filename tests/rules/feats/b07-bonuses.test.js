/**
 * B7 of the live test's fixes: attack, defense and damage bonuses on the wrong weapon, at the wrong amount, or never
 * arriving (docs/plans/live-test-findings.md). Page numbers are PDF pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { abilitySource, sourceRules } from "../../../module/rules/feat-rules.js";
import { maneuverTricks } from "../../../module/rules/maneuvers.js";
import { dodgeApart } from "../../../module/rules/modifiers.js";
import { attackDefense } from "../../../module/rules/combat.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { wornProtection } from "../../../module/rules/gear.js";
import { reactionAttack } from "../../../module/rules/strikes.js";
import { derivedModifiers, rulesOf } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));

/** A class ability's rules, as a character holding it at a class level with the options given would have them. */
function abilityRules(file, name, { options = [], classLevel = 10, context = {} } = {}) {
	const definition = JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8")).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral: 1, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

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

describe("bonuses for resisting a maneuver count on the contest card's check (F-127)", () => {
	const resisting = (rule, action, extra = {}) => matchWhen(rule.when, { action, ...extra });
	it("Equilibrium Mastery's dodge bonus, on the check resisting a Trip and not the Trip's own (p196)", () => {
		const rule = rulesOf(["equilibrium-mastery"], { context: { featCount: { covert: 13 } } }).find((entry) => entry.id === "trip");
		expect(rule.value).toBe(13);
		expect(resisting(rule, "tripResist")).toBe(true);
		expect(resisting(rule, "trip")).toBe(false);
		expect(resisting(rule, "")).toBe(false);
	});

	it("Great Sword Basics' +2 with a readied 2-handed sword (p180)", () => {
		const rule = rulesOf(["great-sword-basics"]).find((entry) => entry.id === "trip");
		const sword = { kind: "melee", sub: "SW", hands: 2 };
		expect(resisting(rule, "tripResist", { armed: [sword] })).toBe(true);
		expect(resisting(rule, "tripResist", { armed: [] })).toBe(false);
	});

	it("the Brawler's Still Standing against a Bull Rush or Trip (p68)", () => {
		const rule = abilityRules("brawler", "Ploy", { options: ["stillStanding"] }).find((entry) => entry.id === "stillStanding2");
		expect(rule.value).toBe(4);
		expect(resisting(rule, "bullRushResist")).toBe(true);
		expect(resisting(rule, "tripResist")).toBe(true);
		expect(resisting(rule, "trip")).toBe(false);
	});

	it("the Transporter's You Better Think Again on a Stand Off's Resolve check with the cargo near (p85)", () => {
		const rule = abilityRules("transporter", "You Better Think Again", { classLevel: 10 }).find((entry) => entry.id === "standOff");
		expect(rule.value).toBe(5);
		expect(matchWhen(rule.when, { skill: "resolve", action: "standOff", cargoNear: true })).toBe(true);
		expect(matchWhen(rule.when, { skill: "resolve", action: "standOff", cargoNear: false })).toBe(false);
		expect(matchWhen(rule.when, { skill: "resolve", action: "", cargoNear: true })).toBe(false);
	});
});

describe("Mud in Your Eye is the Feint's trick, picked as it starts (p187; F-159)", () => {
	it("adds +4 to the Feint's check, once per opponent a combat", () => {
		const [trick] = maneuverTricks(rulesOf(["dirty-fighting-moves"]), "feint");
		expect(trick).toMatchObject({ key: "mudInYourEye", modifier: 4, oncePerOpponent: "combat" });
		expect(maneuverTricks(rulesOf(["dirty-fighting-moves"]), "trip")).toEqual([]);
	});
});

describe("dodge bonuses from rules go with the dodge bonus (p86, p51, p344; F-220)", () => {
	it("Eye of the Storm's and Foibles' bonuses are dodge bonuses, and pass the pack checks", () => {
		const eye = abilityRules("triggerman", "Eye of the Storm", { classLevel: 8 }).filter((entry) => entry.roll === "defense");
		expect(eye.map((entry) => entry.type)).toEqual(["dodge", "dodge", "dodge"]);
		const foibles = abilityRules("soldier", "Weapon Specialist", { options: ["foibles"] }).find((entry) => entry.id === "foibles");
		expect(foibles.type).toBe("dodge");
		for (const rule of eye) expect(ruleProblems(rule)).toEqual([]);
		expect(ruleProblems({ id: "x", kind: "modifier", roll: "skill", type: "dodge", value: 1 })).toContain("unknown modifier type dodge");
	});

	it("splits a target's modifiers: dodge bonuses add up apart, the rest stack by type", () => {
		const modifiers = [{ type: "dodge", value: 3 }, { type: "dodge", value: 3 }, { type: "gear", value: 2 }, { type: "gear", value: 1 }, { value: 1 }];
		expect(dodgeApart(modifiers)).toEqual({ dodge: 6, plain: 3 });
		expect(dodgeApart([])).toEqual({ dodge: 0, plain: 0 });
	});

	it("so that laser damage ignores them, as it does the character's own (p340)", () => {
		const defense = { total: 24, dodge: 0, size: 0 };
		expect(attackDefense(defense, { extraDodge: 6 })).toBe(30);
		expect(attackDefense(defense, { extraDodge: 6, ignoreDodge: true })).toBe(24);
	});
});
