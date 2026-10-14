import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/files.js";
import { gearEntryOf, heldGear } from "../../../module/rules/gear-rules.js";
import { derivedModifiers, rollModifiers, ruleNotes, sourceRules } from "../../../module/rules/feat-rules.js";

const GADGETS = readPack("gadgets");

/**
 * A character's rules from gadget Mechanisms they own, as module/rules/agent.js gathers them.
 * @param {Record<string, object>} owned Each owned copy's system changes, by file name.
 * @returns {object[]}
 */
function rulesOf(owned) {
	const items = Object.entries(owned).map(([file, changes]) => {
		const doc = GADGETS.get(`${file}.json`);
		return gearEntryOf({ id: file, type: doc.type, name: doc.name, system: { ...doc.system, ...changes } });
	});
	return sourceRules(heldGear(items));
}

/** The total a roll's certain modifiers add to one field, and the texts of those it asks about. */
const roll = (rules, kind, context, { field = "bonus", ticked } = {}) => {
	const result = rollModifiers(rules, kind, context, { field, ticked });
	return { total: result.modifiers.reduce((sum, modifier) => sum + Number(modifier.value), 0), asked: result.offered };
};

describe("gadget Mechanisms as data (Table 4.10, p230–231)", () => {
	it("Damage Reduction gives DR/— equal to its Power Rating while carried (p281)", () => {
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal2": {} }), {})).toEqual({ drMelee: 2, drRanged: 2 });
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": {} }), {})).toEqual({ drMelee: 4, drRanged: 4 });
		// Left behind, or broken, it does nothing (p226).
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { carried: false } }), {})).toEqual({});
		expect(derivedModifiers(rulesOf({ "damage-reduction-cal4": { condition: "broken" } }), {})).toEqual({});
	});

	it("Skill Boost asks whether it's on, then adds its Power Rating and result cap (p283)", () => {
		const rules = rulesOf({ "skill-boost-cal3": {} });
		const context = { skill: "security", check: "disable" };
		const unticked = roll(rules, "skill", context);
		expect(unticked.total).toBe(0);
		expect(unticked.asked.map((entry) => entry.text)).toEqual(["Skill boost on, for the skill it boosts"]);
		const ticked = new Set(rules.filter((rule) => rule.kind === "modifier").map((rule) => rule.ref));
		expect(roll(rules, "skill", context, { ticked }).total).toBe(4);
		expect(roll(rules, "skill", context, { ticked, field: "cap" }).total).toBe(10);
		expect(roll(rulesOf({ "skill-boost-cal1": {} }), "skill", context, { ticked: new Set(["gear:skill-boost-cal1/bonus"]) }).total).toBe(2);
	});

	it("Attribute Boost raises the result cap of checks with its attribute when ticked (p281)", () => {
		const rules = rulesOf({ "attribute-boost-cal5": {} });
		expect(roll(rules, "skill", { skill: "athletics" }, { field: "cap", ticked: new Set(["gear:attribute-boost-cal5/cap"]) }).total).toBe(5);
		expect(rules.some((rule) => rule.kind === "note" && rule.text.includes("+2 to the attribute"))).toBe(true);
	});

	it("leaves activated effects the rolls can't switch on to notes, with each row's own numbers", () => {
		const notes = ruleNotes(rulesOf({ "defense-boost-cal4": {}, "silence-rep": {}, "x-ray-vision-cal5": {}, "skill-check-cal3": {} }), null)
			.map((entry) => entry.text);
		expect(notes).toEqual(expect.arrayContaining([
			expect.stringContaining("+3 Defense"),
			expect.stringContaining("−14 on Notice and Search checks"),
			expect.stringContaining("+32 or less"),
			expect.stringContaining("+12 bonus")
		]));
		// No modifier for these: nothing tells a roll they're on.
		expect(derivedModifiers(rulesOf({ "defense-boost-cal4": {} }), {})).toEqual({});
	});

	it("gives the Attack Mechanism its row's dice and range", () => {
		const [text] = ruleNotes(rulesOf({ "attack-cal4": {} }), null).map((entry) => entry.text);
		expect(text).toContain("6d6 damage");
		expect(text).toContain("range increment 25 ft.");
		expect(text).toContain("cone blast (5d6) or a radius blast (4d6)");
	});
});
