/**
 * M209, phase 6.1: what every attack with a weapon starts from, for the sheets' weapon rows: the rules asked only about
 * the weapon (weaponRuleParts), put together by the roll's own assembleAttack, as standingAttack does. The Sniper's rules
 * come from the class pack, Weapon Focus's from the feat pack. Page numbers are PDF pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityLevels } from "../../module/rules/classes.js";
import { formatRanges } from "../../module/rules/checks.js";
import { assembleAttack } from "../../module/rules/combat.js";
import { abilitySource, heldAbilities, heldFeats, sourceRules, weaponDescriptor, weaponOnlyRule, weaponRuleParts } from "../../module/rules/feat-rules.js";

const PACKS = fileURLToPath(new URL("../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));
const sniper = doc("classes/sniper").system;

/** A Sniper's rules at a class level: Magic Touch as play builds it, and Perfect Killer's One Shot picked (p82). */
function sniperRules(level) {
	const classes = [{ id: "s", name: "Sniper", level, abilities: abilityLevels(sniper.table.slice(0, level)) }];
	const magicTouch = sourceRules(heldAbilities({ classes, sources: { s: sniper.abilities } })).filter((rule) => rule.ref === "ability:s:magic touch/attack");
	const perfectKiller = sniper.abilities.find((ability) => ability.name === "Perfect Killer");
	const oneShot = sourceRules([abilitySource("ability:s:perfect killer", perfectKiller, { options: ["oneShot"], numeral: 1, classLevel: level, gained: 1, cell: {}, optionCount: {} })])
		.filter((rule) => rule.id === "oneShot");
	return [...magicTouch, ...oneShot];
}

/** Weapon Focus held with a pick (p178). */
function weaponFocus(pick) {
	const feat = doc("feats/weapon-focus");
	return sourceRules(heldFeats([{ id: "wf", name: feat.name, grants: feat.system.grants, rules: feat.system.rules, pick }]));
}

const boltAction = { ...weaponDescriptor({ category: "boltActionRifle", hands: 2 }, { name: "Bolt-action rifle" }), readied: true, trained: true };
const pistol = { ...weaponDescriptor({ category: "servicePistol", hands: 1 }, { name: "Service pistol" }), readied: true, trained: true };

/** A trained firearm attack from a bonus and the weapon's ranges, with the weapon-only rules, as standingAttack builds it. */
function standingAttack({ bonus, forte = 0, rules = [], weapon, error = null, threat = null, errorIncrease = 0 }) {
	const parts = weaponRuleParts(rules, weapon);
	return assembleAttack({
		base: bonus, attributeMod: 0, basics: { trained: true, penalty: 0 }, kind: "firearm", errorRange: error, threatRange: threat,
		options: { forte, feats: parts.modifiers, threatIncrease: parts.threat, errorIncrease: errorIncrease + parts.error }
	});
}

describe("weaponOnlyRule", () => {
	it("takes an attack modifier asked only about the weapon, or about nothing", () => {
		expect(weaponOnlyRule({ kind: "modifier", roll: "attack", value: 1, when: { weapon: { ranged: true } } })).toBe(true);
		expect(weaponOnlyRule({ kind: "modifier", roll: "attack", value: 1 })).toBe(true);
	});

	it("leaves out one that asks about anything else, one with uses, and other rolls' rules", () => {
		expect(weaponOnlyRule({ kind: "modifier", roll: "attack", value: 1, when: { weapon: { ranged: true }, targetStatus: "flatFooted" } })).toBe(false);
		expect(weaponOnlyRule({ kind: "modifier", roll: "attack", value: 1, uses: { per: "scene", count: 1 } })).toBe(false);
		expect(weaponOnlyRule({ kind: "modifier", roll: "damage", value: 1 })).toBe(false);
		expect(weaponOnlyRule({ kind: "effect", key: "aimBonus", value: 1 })).toBe(false);
	});
});

describe("weaponRuleParts with assembleAttack (p30, p82, p178, p301)", () => {
	it("gives a Sniper 9 with the Rifle forte +3 and no error range on a bolt-action rifle", () => {
		const result = standingAttack({ bonus: 10, forte: 1, rules: sniperRules(9), weapon: boltAction, error: 1, threat: 20 });
		expect(result.bonus).toBe(13);
		expect(result.error).toBe(0);
		expect(result.threat).toBe(20);
	});

	it("gives a Sniper 5 Magic Touch's +1", () => {
		expect(standingAttack({ bonus: 10, rules: sniperRules(5), weapon: boltAction, error: 1, threat: 20 }).bonus).toBe(11);
	});

	it("leaves a pistol at the bare numbers", () => {
		const result = standingAttack({ bonus: 10, rules: sniperRules(9), weapon: pistol, error: 1, threat: 20 });
		expect(result).toMatchObject({ bonus: 10, error: 1, threat: 20 });
	});

	it("counts Weapon Focus's forte once beside the same forte (p178)", () => {
		expect(standingAttack({ bonus: 5, forte: 1, rules: weaponFocus("rifle"), weapon: boltAction }).bonus).toBe(6);
		expect(standingAttack({ bonus: 5, forte: 0, rules: weaponFocus("rifle"), weapon: boltAction }).bonus).toBe(6);
		expect(standingAttack({ bonus: 5, forte: 0, rules: weaponFocus("rifle"), weapon: pistol }).bonus).toBe(5);
	});

	it("leaves out a rule that needs a flat-footed target (Surprise Shot, p82)", () => {
		const surpriseShot = { kind: "modifier", roll: "attack", field: "threat", value: 2, when: { weapon: { ranged: true }, targetStatus: "flatFooted" } };
		expect(standingAttack({ bonus: 0, rules: [surpriseShot], weapon: boltAction }).threat).toBe(20);
	});

	it("widens the threat range by a weapon-only threat rule", () => {
		const rule = { kind: "modifier", roll: "attack", field: "threat", value: 1, when: { weapon: { ranged: true } } };
		expect(standingAttack({ bonus: 0, rules: [rule], weapon: boltAction, threat: 20 }).threat).toBe(19);
	});

	it("widens the error range for untrained use, and starts from 1/20 when the weapon prints none", () => {
		expect(standingAttack({ bonus: 0, weapon: pistol, errorIncrease: 2 })).toMatchObject({ error: 3, threat: 20 });
	});
});

describe("formatRanges (p301)", () => {
	it("prints ranges as the book does, and no error range as a dash", () => {
		expect(formatRanges({ error: 1, threat: 20 })).toEqual({ error: "1", threat: "20" });
		expect(formatRanges({ error: 2, threat: 19 })).toEqual({ error: "1–2", threat: "19–20" });
		expect(formatRanges({ error: 0, threat: 20 })).toEqual({ error: "—", threat: "20" });
	});
});
