/**
 * M209: pack rules the Level 20 live test found wrong (Weapon Focus, Combat Instincts). Each rule is read from the
 * packs and held to its page. Page numbers are PDF pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assembleAttack } from "../../../module/rules/combat.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { heldFeats, sourceRules } from "../../../module/rules/feat-rules.js";

const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const featDoc = (file) => JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));

/** A held feat's attack modifiers that reach this weapon, as play names them. */
function featModifiers(file, pick, weapon) {
	const doc = featDoc(file);
	const rules = sourceRules(heldFeats([{ id: file, name: doc.name, grants: doc.system.grants, rules: doc.system.rules, pick }]));
	return rules.filter((rule) => rule.kind === "modifier" && rule.roll === "attack" && matchWhen(rule.when, { weapon }) !== false)
		.map((rule) => ({ label: "feat", name: rule.name, ...(rule.type ? { type: rule.type } : {}), value: rule.value }));
}

describe("Weapon Focus's forte (p178; the forte, p30)", () => {
	const rifle = { kind: "firearm", proficiency: "rifle", hands: 2, ranged: true };
	const pistol = { kind: "firearm", proficiency: "handgun", hands: 1, ranged: true };
	const attack = (forte, feats) => assembleAttack({ base: 0, attributeMod: 0, basics: { trained: true, penalty: 0 }, kind: "firearm", options: { forte, feats } });

	it("doesn't stack with the same forte held from the proficiency", () => {
		const result = attack(1, featModifiers("weapon-focus", "rifle", rifle));
		expect(result.bonus).toBe(1);
		expect(result.modifiers.filter((modifier) => modifier.applied)).toHaveLength(1);
	});

	it("gives +1, under its own name, where the forte isn't held otherwise", () => {
		const result = attack(0, featModifiers("weapon-focus", "handgun", pistol));
		expect(result.bonus).toBe(1);
		expect(result.modifiers).toEqual([expect.objectContaining({ name: "Weapon Focus", type: "forte", applied: true })]);
	});

	it("reaches only the picked proficiency's weapons", () => {
		expect(featModifiers("weapon-focus", "handgun", rifle)).toEqual([]);
	});

	it("may not pick Unarmed", () => {
		expect(featDoc("weapon-focus").system.pickExclude).toEqual(["unarmed"]);
	});
});

describe("Combat Instincts answers an adjacent opponent only (p174)", () => {
	const [rule] = featDoc("combat-instincts").system.rules;

	it("isn't offered against an attacker who isn't adjacent", () => {
		expect(matchWhen(rule.when, { statuses: [], target: { adjacent: false } })).toBe(false);
	});

	it("is offered against an adjacent attacker", () => {
		expect(matchWhen(rule.when, { statuses: [], target: { adjacent: true } })).not.toBe(false);
	});

	it("still isn't offered while flat-footed", () => {
		expect(matchWhen(rule.when, { statuses: ["flatFooted"], target: { adjacent: true } })).toBe(false);
	});
});
