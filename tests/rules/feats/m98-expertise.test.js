/**
 * M98: the Virtuoso's field of expertise (p86–87). Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { friendlyStartSteps } from "../../../module/rules/disposition.js";
import { KEY_SKILL_RANKS, directedBenefit, fieldParts, fieldWarnings, inField } from "../../../module/rules/expertise.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import {
	OWN_PICKS,
	heldAbilities,
	optionPickKey,
	rerollOffers,
	rollModifiers,
	ruleEffects,
	sourceRules
} from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { stackModifiers } from "../../../module/rules/modifiers.js";

const doc = JSON.parse(readFileSync(new URL("../../../packs/src/classes/virtuoso.json", import.meta.url), "utf8"));

/**
 * The Virtuoso's rules at a class level, with a key skill and its own picks (the key focus, then the Profession focus).
 * @param {number} level
 * @param {string} skill
 * @param {string[]} [focuses]
 */
function virtuoso(level, skill, focuses = []) {
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	const picks = [
		{ ability: "field of expertise", option: skill },
		...focuses.map((option) => ({ ability: optionPickKey("field of expertise", OWN_PICKS), option }))
	];
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }));
}

const fieldsOf = (rules) => ruleEffects(rules, "actor", {}).effects.expertField ?? [];
/** A skill check's context, with the character's fields. */
const check = (rules, skill, focus) => ({ skill, ...(focus === undefined ? {} : { focus }), fields: fieldsOf(rules) });
/** The check's feat modifiers as they stack: the best insight bonus counts. */
const insightOf = (rules, context) => stackModifiers(rollModifiers(rules, "skill", context).modifiers).total;
const threatOf = (rules, context) => rollModifiers(rules, "skill", context, { field: "threat" }).modifiers.reduce((sum, rule) => sum + rule.value, 0);
const notes = (rules) => rules.filter((rule) => rule.kind === "note");
const abilityNames = ["Field of Expertise", "Meticulous", "Brain Trust", "Professional Courtesy"];

describe("M98 the packs: no notes left", () => {
	it("leaves Field of Expertise, Meticulous, Brain Trust and Professional Courtesy no note, and every rule passes", () => {
		const rules = virtuoso(10, "science", ["Engineering", "Architect"]);
		for (const name of abilityNames) {
			const own = rules.filter((rule) => rule.name === name);
			expect(own.length, name).toBeGreaterThan(0);
			expect(notes(own), name).toEqual([]);
		}
		for (const ability of doc.system.abilities.filter((entry) => abilityNames.includes(entry.name))) {
			for (const rule of ability.rules) expect(ruleProblems(rule, { options: ["science"] }), `${ability.name}/${rule.id}`).toEqual([]);
		}
		expect(doc.system.abilities.find((entry) => entry.name === "Field of Expertise").picks).toEqual({ count: 2, kind: "focus" });
	});
});

describe("M98 the field (Field of Expertise, p86)", () => {
	const fields = [{ skill: "science", focuses: ["Engineering", "Architect"] }];

	it("carries the key skill and its two focuses", () => {
		expect(fieldsOf(virtuoso(1, "science", ["Engineering", "Architect"]))).toEqual(fields);
		expect(fieldParts(fields[0])).toEqual({ skill: "science", keyFocus: "Engineering", profession: "Architect" });
		expect(fieldParts({ skill: "notice", focuses: "@abilityPicks" })).toEqual({ skill: "notice", keyFocus: "", profession: "" });
	});

	it("covers a focus key skill's focus only, and the related Profession focus", () => {
		expect(inField(fields, { skill: "science", focus: "engineering " })).toBe(true);
		expect(inField(fields, { skill: "science", focus: "Chemistry" })).toBe(false);
		expect(inField(fields, { skill: "profession", focus: "Architect" })).toBe(true);
		expect(inField(fields, { skill: "profession", focus: "Soldier" })).toBe(false);
		expect(inField(fields, { skill: "notice" })).toBe(false);
		// Asked while the check's focus isn't known, or nothing says what the fields are.
		expect(inField(fields, { skill: "science" })).toBeUndefined();
		expect(inField(undefined, { skill: "science", focus: "Engineering" })).toBeUndefined();
		expect(inField([], { skill: "science", focus: "Engineering" })).toBe(false);
		// A focus key skill without its focus picked.
		expect(inField([{ skill: "science", focuses: ["", "Architect"] }], { skill: "science", focus: "Engineering" })).toBeUndefined();
	});

	it("covers the whole of a skill without focuses, whatever the check's focus", () => {
		expect(inField([{ skill: "notice", focuses: ["", "Lookout"] }], { skill: "notice" })).toBe(true);
	});

	it("keeps Meticulous to the key skill (p87)", () => {
		expect(inField(fields, { skill: "profession", focus: "Architect" }, { keyOnly: true })).toBe(false);
		expect(inField(fields, { skill: "science", focus: "Engineering" }, { keyOnly: true })).toBe(true);
		expect(matchWhen({ field: "key" }, { skill: "profession", focus: "Architect", fields })).toBe(false);
		expect(matchWhen({ field: true }, { skill: "profession", focus: "Architect", fields })).toBe(true);
	});

	it("gives +2 insight and 19–20 in the field, and nothing outside it", () => {
		const rules = virtuoso(1, "science", ["Engineering", "Architect"]);
		expect(insightOf(rules, check(rules, "science", "Engineering"))).toBe(2);
		expect(threatOf(rules, check(rules, "science", "Engineering"))).toBe(1);
		expect(insightOf(rules, check(rules, "profession", "Architect"))).toBe(2);
		expect(insightOf(rules, check(rules, "science", "Chemistry"))).toBe(0);
		expect(threatOf(rules, check(rules, "science", "Chemistry"))).toBe(0);
	});
});

describe("M98 the masteries (Field of Expertise, p86; p201–202)", () => {
	const engineering = (level) => {
		const rules = virtuoso(level, "science", ["Engineering", "Architect"]);
		return { rules, context: check(rules, "science", "Engineering") };
	};

	it("raises the insight to +3, +4 and +5 and widens the threat range a step at Levels 3, 5 and 9", () => {
		const at = (level) => {
			const { rules, context } = engineering(level);
			return [insightOf(rules, context), threatOf(rules, context)];
		};
		expect([at(2), at(3), at(5), at(8), at(9)]).toEqual([[2, 1], [3, 2], [4, 3], [4, 3], [5, 4]]);
	});

	it("re-rolls a failed check once a session from Level 3, and 3 more from Level 9", () => {
		const offers = (level) => {
			const { rules, context } = engineering(level);
			return rerollOffers(rules, context).filter((offer) => offer.name.endsWith("(Field of Expertise)"));
		};
		expect(offers(2)).toEqual([]);
		// Each named for its mastery, so the card's choice tells them apart (F-245).
		expect(offers(3)).toEqual([{ ref: expect.any(String), name: "Advanced Skill Mastery (Field of Expertise)", dice: 0, failedOnly: true }]);
		expect(offers(9).map((offer) => offer.name)).toEqual(["Advanced Skill Mastery (Field of Expertise)", "Perfect Skill Mastery (Field of Expertise)"]);
		const { rules } = engineering(9);
		expect(rules.filter((rule) => rule.key === "reroll" && rule.name === "Field of Expertise").map((rule) => rule.uses.max)).toEqual([1, 3]);
	});

	it("cuts a threat's cost from Level 5, and takes 20 in 15 times as long and starts over from Level 7", () => {
		const effects = (level) => {
			const { rules, context } = engineering(level);
			return ruleEffects(rules, "check", context).effects;
		};
		expect(effects(4).threatCostCut).toBeUndefined();
		expect(effects(5).threatCostCut).toBe(1);
		expect(effects(6).falseStart).toBeUndefined();
		expect(effects(7)).toMatchObject({ take20Time: 15, falseStart: true });
		const { rules } = engineering(7);
		expect(ruleEffects(rules, "check", check(rules, "science", "Chemistry")).effects.falseStart).toBeUndefined();
	});
});

describe("M98 Meticulous (p87)", () => {
	it("narrows the key skill's error range by 2, its focus only and not the Profession focus", () => {
		const rules = virtuoso(1, "science", ["Engineering", "Architect"]);
		const error = (context) => rollModifiers(rules, "skill", context, { field: "error" }).modifiers.reduce((sum, rule) => sum + rule.value, 0);
		expect(error(check(rules, "science", "Engineering"))).toBe(-2);
		expect(error(check(rules, "science", "Chemistry"))).toBe(0);
		expect(error(check(rules, "profession", "Architect"))).toBe(0);
	});
});

describe("M98 Brain Trust (p87)", () => {
	it("marks the holder from Level 4", () => {
		expect(ruleEffects(virtuoso(3, "tactics"), "actor", {}).effects.brainTrust).toBeUndefined();
		expect(ruleEffects(virtuoso(4, "tactics"), "actor", {}).effects.brainTrust).toBe(true);
	});

	it("gives a watcher the tutor's bonus in place of the synergy when it's better", () => {
		expect(directedBenefit({ synergy: 2, tutorBonus: 14, own: 5 })).toEqual({ modifier: 9 });
		expect(directedBenefit({ synergy: 2, tutorBonus: 6, own: 5 })).toEqual({ synergy: 2 });
		// A Student's +1 more synergy (p27) still wins against a small lead.
		expect(directedBenefit({ synergy: 3, tutorBonus: 8, own: 5 })).toEqual({ synergy: 3 });
		expect(directedBenefit({ synergy: 2, tutorBonus: null, own: 5 })).toEqual({ synergy: 2 });
	});
});

describe("M98 Professional Courtesy (p87)", () => {
	const courtesy = (level) => ruleEffects(virtuoso(level, "science", ["Engineering", "Architect"]), "actor", {}).effects.friendlyStart ?? [];
	const fields = [{ skill: "science", focuses: ["Engineering", "Architect"] }];

	it("starts NPCs with ranks in the key skill a grade better from Level 4, and 2 from Level 8, with its focus", () => {
		const npc = (ranks, focuses) => ({ science: { ranks, focuses } });
		const steps = (level, ranks, focuses = ["Engineering"]) => friendlyStartSteps(courtesy(level), { npcSkills: npc(ranks, focuses), fields });
		expect(steps(3, 12)).toBe(0);
		expect(steps(4, 8)).toBe(1);
		expect(steps(4, 12)).toBe(1);
		expect(steps(8, 9)).toBe(1);
		expect(steps(8, 10)).toBe(2);
		expect(steps(8, 7)).toBe(0);
		// Science without the Engineering focus isn't the key skill's.
		expect(steps(8, 12, ["Chemistry"])).toBe(0);
	});

	it("reaches nobody while a focus key skill has no focus picked", () => {
		expect(friendlyStartSteps([{ keySkill: true, ranks: 8 }], { npcSkills: { science: { ranks: 12, focuses: ["Engineering"] } }, fields: [{ skill: "science", focuses: [] }] })).toBe(0);
	});
});

describe("M98 the sheet's warnings (p86)", () => {
	it("warns of a key skill under 6 ranks, a missing focus and no Profession focus", () => {
		const keys = (fields, skills) => fieldWarnings(fields, skills).map((warning) => warning.key.split(".").pop());
		expect(KEY_SKILL_RANKS).toBe(6);
		expect(keys([{ skill: "notice", focuses: ["", "Lookout"] }], { notice: { ranks: 6 } })).toEqual([]);
		expect(keys([{ skill: "notice", focuses: [] }], { notice: { ranks: 5 } })).toEqual(["ranks", "noProfession"]);
		expect(keys([{ skill: "science", focuses: ["", "Architect"] }], { science: { ranks: 7, focuses: ["Engineering"] } })).toEqual(["noFocus"]);
		expect(keys([{ skill: "science", focuses: ["Physics", "Architect"] }], { science: { ranks: 7, focuses: ["Engineering"] } })).toEqual(["focusMissing"]);
		expect(keys([], {})).toEqual([]);
	});
});
