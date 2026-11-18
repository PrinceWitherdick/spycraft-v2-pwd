import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/files.js";
import { gearEntryOf, heldGear } from "../../../module/rules/gear-rules.js";
import { derivedModifiers, rollModifiers, ruleNotes, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { mechanismKind } from "../../../module/rules/gadgets.js";

const GADGETS = readPack("gadgets");

/**
 * A character's rules from gadget Mechanisms they own, as module/rules/agent.js gathers them.
 * @param {Record<string, object>} owned Each owned copy's system changes, by file name; `idle` stands for a † Mechanism
 *   switched off (MechanismModel#idle).
 * @param {object[]} [others] Other owned gear, such as a Housing.
 * @returns {object[]}
 */
function rulesOf(owned, others = []) {
	const items = Object.entries(owned).map(([file, changes]) => {
		const doc = GADGETS.get(`${file}.json`);
		return gearEntryOf({ id: file, type: doc.type, name: doc.name, system: { ...doc.system, ...changes } });
	});
	return sourceRules(heldGear([...items, ...others]));
}

/** The total a roll's certain modifiers add to one field, and the texts of those it asks about. */
const roll = (rules, kind, context, { field = "bonus", ticked } = {}) => {
	const result = rollModifiers(rules, kind, context, { field, ticked });
	return { total: result.modifiers.reduce((sum, modifier) => sum + Number(modifier.value), 0), asked: result.offered };
};

describe("gadget Mechanisms as data (Table 4.10, p230–231)", () => {
	it("every Mechanism has rules that pass the checks, and is a Mechanism the code knows", () => {
		for (const doc of GADGETS.values()) {
			if (doc.type !== "mechanism") continue;
			expect(mechanismKind(doc.name), doc.name).not.toBeNull();
			// The hidden turret is the vehicles' (M42, module/rules/vehicle-qualities.js).
			if (mechanismKind(doc.name).key === "turretHidden") continue;
			expect(doc.system.rules?.length, doc.name).toBeGreaterThan(0);
			for (const rule of doc.system.rules) expect(ruleProblems(rule), `${doc.name}: ${rule.id}`).toEqual([]);
		}
	});

	it("Damage Reduction gives DR/— equal to its Power Rating while carried (p281)", () => {
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal2": {} }), {})).toEqual({ drMelee: 2, drRanged: 2 });
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": {} }), {})).toEqual({ drMelee: 4, drRanged: 4 });
		// Left behind, or broken, it does nothing (p226).
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { carried: false } }), {})).toEqual({});
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { condition: "broken" } }), {})).toEqual({});
	});

	it("follows its Housing: a Mechanism in a dropped or broken item does nothing (p280)", () => {
		const housing = { id: "watch", type: "gear", name: "Wristwatch", carried: true, condition: "intact" };
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { housing: "watch" } }, [housing]), {})).toEqual({ drMelee: 4, drRanged: 4 });
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { housing: "watch" } }, [{ ...housing, carried: false }]), {})).toEqual({});
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { housing: "watch" } }, [{ ...housing, condition: "broken" }]), {})).toEqual({});
		// A Common Item Housing is named, not owned: the Mechanism counts while carried.
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { housing: "Pen" } }), {})).toEqual({ drMelee: 4, drRanged: 4 });
	});

	it("Skill Boost adds its Power Rating and result cap to the skill chosen, while on (p283)", () => {
		const rules = rulesOf({ "skill-boost-cal3": { choice: "security" } });
		expect(roll(rules, "skill", { skill: "security", check: "disable" }).total).toBe(4);
		expect(roll(rules, "skill", { skill: "security", check: "disable" }, { field: "cap" }).total).toBe(10);
		expect(roll(rules, "skill", { skill: "athletics" }).total).toBe(0);
		// Nothing chosen yet, or switched off: nothing.
		expect(roll(rulesOf({ "skill-boost-cal3": {} }), "skill", { skill: "security" }).total).toBe(0);
		expect(roll(rulesOf({ "skill-boost-cal3": { choice: "security", idle: true } }), "skill", { skill: "security" }).total).toBe(0);
	});

	it("Attribute Boost raises the attribute chosen and the cap of checks with it (p281)", () => {
		const rules = rulesOf({ "attribute-boost-cal5": { choice: "dex" } });
		expect(derivedModifiers(rules, {})).toEqual({ dex: 2 });
		expect(roll(rules, "skill", { skill: "athletics", attribute: "dex" }, { field: "cap" }).total).toBe(5);
		expect(roll(rules, "skill", { skill: "athletics", attribute: "str" }, { field: "cap" }).total).toBe(0);
	});

	it("Defense boost, Speed boost and Damage resistance change the derived numbers (p281–283)", () => {
		expect(derivedModifiers(rulesOf({ "defense-boost-cal4": {} }), {})).toEqual({ defense: 3 });
		expect(derivedModifiers(rulesOf({ "defense-boost-cal4": { idle: true } }), {})).toEqual({});
		expect(derivedModifiers(rulesOf({ "speed-boost-cal2": {} }), {})).toEqual({ speed: 20 });
		expect(derivedModifiers(rulesOf({ "damage-resistance-cal3": { choice: "fireResistance" } }), {})).toEqual({ fireResistance: 8 });
	});

	it("leaves effects the rolls can't read to notes, with each row's own numbers", () => {
		const notes = ruleNotes(rulesOf({ "silence-rep": {}, "x-ray-vision-cal5": {}, "skill-check-cal3": {}, "healing-cal4": {} }), null)
			.map((entry) => entry.text);
		expect(notes).toEqual(expect.arrayContaining([
			expect.stringContaining("−14 on Notice and Search checks"),
			expect.stringContaining("+32 or less"),
			expect.stringContaining("+12 bonus"),
			expect.stringContaining("3 wound points and 3d8 vitality")
		]));
	});

	it("gives the Attack Mechanism its row's dice and range", () => {
		const [text] = ruleNotes(rulesOf({ "attack-cal4": {} }), null).map((entry) => entry.text);
		expect(text).toContain("6d6 damage");
		expect(text).toContain("range increment 25 ft.");
		expect(text).toContain("cone blast (5d6) or a radius blast (4d6)");
	});
});
