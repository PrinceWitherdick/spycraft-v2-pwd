import { describe, expect, it } from "vitest";
import { abilityGrantArrival } from "../../module/rules/ability-class-skills.js";
import { deriveAgent } from "../../module/rules/agent.js";
import { replacementFeatSlots } from "../../module/rules/feat-picks.js";
import { parsePrerequisites } from "../../module/rules/prerequisites.js";

/** An invented class table, with an ability at Level 1. */
const table = (ability) => Array.from({ length: 20 }, (_, index) => ({
	bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 2, gear: "1W", abilities: index === 0 ? ability : ""
}));
const base = { tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4, classSkills: ["notice"] };
const CLASSES = {
	plain: { ...base, name: "Plain", table: table(""), abilities: [] },
	// As the Faceman's 1,000 Faces names Flawless Identity (p35).
	masked: { ...base, name: "Masked", table: table("Many faces"), abilities: [{ name: "Many Faces", grants: [{ type: "feat", text: "Mask" }] }] }
};
const feat = (name, tree, data = {}) => ({
	id: data.id ?? name, name, tree, requirements: parsePrerequisites(data.prerequisites ?? ""), waived: false, choiceTree: "", grants: [], rules: [], ...data
});
const build = (order, feats) => deriveAgent({
	attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
	advancement: order.map((cls) => ({ class: cls, vitality: 0, attribute: "" })),
	classes: CLASSES, grants: [], skills: {}, wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 }, interestsTaken: 2, xp: 1000, feats
});
const has = (result, key) => result.warnings.some((warning) => warning.key === `spycraft.warnings.${key}`);

describe("abilityGrantArrival", () => {
	it("finds the Career Level a class ability's grant came at", () => {
		const advancement = ["plain", "plain", "masked"].map((cls) => ({ class: cls }));
		expect(abilityGrantArrival({ source: "ability:masked:many faces" }, CLASSES, advancement)).toEqual({ classId: "masked", classLevel: 1, careerLevel: 3 });
		expect(abilityGrantArrival({ source: "feat:abc" }, CLASSES, advancement)).toBeNull();
		expect(abilityGrantArrival({ source: "ability:plain:nothing" }, CLASSES, advancement)).toBeNull();
	});
});

describe("replacementFeatSlots (p173)", () => {
	const grants = [{ type: "feat", text: "Mask", source: "ability:masked:many faces", sourceName: "Many Faces" }];
	const arrival = () => ({ classId: "masked", classLevel: 1, careerLevel: 3 });
	const slots = (feats) => replacementFeatSlots({ grants, feats, arrival, classNames: { masked: "Masked" } });

	it("gives 1 pick of the same tree for a named feat held before the ability came", () => {
		expect(slots([{ id: "m", name: "Mask", tree: "tradecraft", takenAt: 1 }])).toEqual([
			{ ref: "ability:masked:many faces", name: "Many Faces", className: "Masked", trees: ["tradecraft"], count: 1, careerLevel: 0, replaces: "m" }
		]);
	});

	it("gives none for the grant's own feat, one with no level kept, one taken as the agent was made, or a temporary one", () => {
		expect(slots([{ id: "m", name: "Mask", tree: "tradecraft", takenAt: 3 }])).toEqual([]);
		expect(slots([{ id: "m", name: "Mask", tree: "tradecraft", takenAt: null }])).toEqual([]);
		expect(slots([{ id: "m", name: "Mask", tree: "tradecraft", takenAt: 0 }])).toEqual([]);
		expect(slots([{ id: "m", name: "Mask", tree: "tradecraft", takenAt: 1, held: "temporary" }])).toEqual([]);
		expect(slots([{ id: "o", name: "Other", tree: "tradecraft", takenAt: 1 }])).toEqual([]);
	});

	it("reads the first of two copies taken before the ability came, whichever is held first", () => {
		const copies = [{ id: "late", name: "Mask", tree: "tradecraft", takenAt: 5 }, { id: "early", name: "mask", tree: "tradecraft", takenAt: 2 }];
		expect(slots(copies).map((slot) => slot.replaces)).toEqual(["early"]);
		expect(slots([...copies].reverse()).map((slot) => slot.replaces)).toEqual(["early"]);
	});

	it("leaves a grant of any feat of a tree alone", () => {
		expect(replacementFeatSlots({ grants: [{ type: "feat", text: "any Tradecraft feat", source: "ability:masked:many faces" }], feats: [], arrival })).toEqual([]);
	});
});

describe("deriveAgent: a class names a feat the agent holds already (p173)", () => {
	const order = ["plain", "plain", "masked"];
	// Career Levels 1 and 3 each give a feat (Table 1.3), and the class names one more.
	const mask = feat("Mask", "tradecraft", { takenAt: 1 });

	it("counts the grant as a choice, held to the named feat's tree", () => {
		const wrong = build(order, [mask, feat("Brawl", "basicCombat", { takenAt: 3 }), feat("Punch", "basicCombat", { takenAt: 3 })]);
		expect(wrong.allowances.feats).toMatchObject({ allowed: 3, taken: 3 });
		expect(wrong.warnings).toContainEqual({ key: "spycraft.warnings.bonusFeatTrees", data: { count: 1, classes: "Masked" } });
		const right = build(order, [mask, feat("Brawl", "basicCombat", { takenAt: 3 }), feat("Cover", "tradecraft", { takenAt: 3 })]);
		expect(has(right, "bonusFeatTrees")).toBe(false);
		expect(right.featChecks.Cover.bonus).toBe("Masked");
		expect(right.allowances.feats.bonus).toEqual([expect.objectContaining({ className: "Masked", trees: ["tradecraft"], count: 1, taken: 1 })]);
	});

	it("asks the replacement for its prerequisites, which the named feat's grant waives", () => {
		const unmet = build(order, [
			{ ...mask, requirements: parsePrerequisites("Career Level 9") }, feat("Brawl", "basicCombat", { takenAt: 3 }),
			feat("Deep Cover", "tradecraft", { takenAt: 3, prerequisites: "Career Level 9" })
		]);
		expect(unmet.featChecks.Mask.lapsed).toBe(false);
		expect(unmet.featChecks["Deep Cover"].lapsed).toBe(true);
	});

	it("leaves the pick open without a fault, and the grant's own feat as it was", () => {
		expect(has(build(order, [mask, feat("Brawl", "basicCombat", { takenAt: 3 })]), "bonusFeatTrees")).toBe(false);
		const own = build(order, [feat("Mask", "tradecraft", { takenAt: 3 }), feat("Brawl", "basicCombat", { takenAt: 1 }), feat("Punch", "basicCombat", { takenAt: 3 })]);
		expect(has(own, "bonusFeatTrees")).toBe(false);
		expect(own.allowances.feats.bonus).toEqual([]);
	});
});
