import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EFFECTS, abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { effectsOf, rulesOf, total } from "./feat-data.js";

const PACKS = fileURLToPath(new URL("../../../packs/src/", import.meta.url));

/** Every feat's and class ability's rules, with the entry's name. */
function everyRule() {
	const read = (folder) => readdirSync(`${PACKS}${folder}`).filter((file) => file.endsWith(".json"))
		.map((file) => JSON.parse(readFileSync(`${PACKS}${folder}/${file}`, "utf8")));
	const feats = read("feats").filter((doc) => doc.type === "feat").flatMap((doc) => (doc.system.rules ?? []).map((rule) => ({ name: doc.name, rule })));
	const abilities = read("classes").flatMap((doc) => (doc.system?.abilities ?? [])
		.flatMap((ability) => (ability.rules ?? []).map((rule) => ({ name: `${doc.name}: ${ability.name}`, rule }))));
	return [...feats, ...abilities];
}

/**
 * A class ability's rules at a stage.
 * @param {string} cls The class's file name.
 * @param {string} name
 * @param {number} numeral
 * @returns {object[]}
 */
function abilityRules(cls, name, numeral) {
	const doc = JSON.parse(readFileSync(`${PACKS}classes/${cls}.json`, "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options: [], numeral, classLevel: numeral * 4, gained: 1, cell: {}, optionCount: {} })]);
}

describe("M44 follow-ups", () => {
	it("leaves wholly as notes only what's the GC's to settle (M44)", () => {
		const read = (folder) => readdirSync(`${PACKS}${folder}`).filter((file) => file.endsWith(".json"))
			.map((file) => JSON.parse(readFileSync(`${PACKS}${folder}/${file}`, "utf8")));
		const onlyNotes = (entry) => entry.rules?.length > 0 && entry.rules.every((rule) => rule.kind === "note") && !entry.grants?.length;
		const feats = read("feats").filter((doc) => doc.type === "feat" && onlyNotes(doc.system)).map((doc) => doc.name);
		const abilities = read("classes").flatMap((doc) => (doc.system?.abilities ?? []).filter(onlyNotes).map((ability) => `${doc.name}: ${ability.name}`));
		expect(feats.sort()).toEqual([
			// Companions the player and GC build, ranks paired or banked, line of sight, no temporary vitality or barred dice.
			"Animal Partner", "Containment Supremacy", "Crippling Strike", "Fire-Team Mastery", "Fortune's Fool", "I Can Swim",
			"Personal Lieutenant", "Tough Luck", "Undermine"
		]);
		expect(abilities.sort()).toEqual([
			"Advocate: Persistent", "Con Artist: Bait and Switch", "Con Artist: Long Con", "Counter-Terrorist: Hostile Negotiator",
			"Illuminatus: Terminally Harmless", "Inventor: Edison", "Pointman: Assistance", "Pointman: Cross-Class Ability",
			"Politico: Security Detail", "Raptor: Cyclone", "Schemer: Cross-Class Ability",
			"Tactician: Blood of Heroes", "Transporter: Take the Hit", "Virtuoso: Bamboozle", "Virtuoso: Brain Trust",
			"Virtuoso: Professional Courtesy"
		]);
	});

	it("Bandage frees First Aid and Stabilize from the first aid kit (p174)", () => {
		const effects = effectsOf(rulesOf(["bandage"]), "check", { skill: "medicine", check: "firstAid" });
		expect(effects.dropGear).toEqual(["First Aid Kit"]);
	});

	it("keeps a list effect's value a list, since a plain word works out to 0", () => {
		const words = everyRule().filter(({ rule }) => rule.kind === "effect" && EFFECTS[rule.key]?.merge === "set"
			&& typeof rule.value === "string" && !rule.value.startsWith("@"));
		expect(words.map(({ name, rule }) => `${name}: ${rule.key}`)).toEqual([]);
	});

	it("Opportunist's final attack may be halved, when the player says it's Opportunist's (p177)", () => {
		const rules = rulesOf(["opportunist"]);
		const asked = ruleEffects(rules, "attack", { action: "finalAttack" });
		expect(asked.offered.map((entry) => entry.rule.key)).toEqual(["damageScale"]);
		const ticked = ruleEffects(rules, "attack", { action: "finalAttack" }, { ticked: new Set(asked.offered.map((entry) => entry.ref)) });
		expect(ticked.effects.damageScale).toBe(0.5);
		expect(ruleEffects(rules, "attack", { action: "standardAttack" }).offered).toEqual([]);
	});

	it("Always Get Your Man and Escape and Evasion Training lend synergy in a chase and a manhunt (p208)", () => {
		const ranks = { investigation: 11, bluff: 7, falsify: 15 };
		const chase = (role) => ({ skill: "drive", check: "maneuverVehicle", conflict: { type: "chase", role } });
		const hunter = rulesOf(["always-get-your-man"], { context: { ranks } });
		expect(total(hunter, "skill", chase("predator"))).toBe(2);
		expect(total(hunter, "skill", chase("prey"))).toBe(0);
		const prey = rulesOf(["escape-and-evasion-training"], { context: { ranks } });
		expect(total(prey, "skill", chase("prey"))).toBe(1);
		expect(total(prey, "skill", { skill: "notice", check: "awareness", conflict: { type: "manhunt", role: "prey" } })).toBe(3);
		expect(total(prey, "skill", { skill: "notice", check: "awareness", conflict: null })).toBe(0);
	});

	it("Explorer's and Intruder's Uncanny Dodge keep Dex, then stop flanking (p35, p39)", () => {
		for (const cls of ["explorer", "intruder"]) {
			expect(effectsOf(abilityRules(cls, "Uncanny Dodge", 1), "actor", {}), cls).toEqual({ keepDex: true });
			expect(effectsOf(abilityRules(cls, "Uncanny Dodge", 2), "actor", {}), cls).toEqual({ keepDex: true, neverFlanked: true });
		}
	});
});
