import { describe, expect, it } from "vitest";
import { derivedModifiers, effectsOf, rulesOf, total } from "./feat-data.js";

describe("Basic Combat feats (p174–178)", () => {
	it("Armor Basics improves only the armor type chosen, until Armor Supremacy takes over (p174)", () => {
		const rules = rulesOf(["armor-basics"], { choices: { "armor-basics": "partial" } });
		expect(derivedModifiers(rules, { armor: "P", feats: ["Armor Basics"] })).toMatchObject({ drMelee: 1, armorDefense: 2 });
		expect(derivedModifiers(rules, { armor: "M", feats: ["Armor Basics"] }).drRanged).toBeUndefined();
		const greater = rulesOf(["armor-basics", "armor-supremacy"], { choices: { "armor-basics": "partial" } });
		expect(derivedModifiers(greater, { armor: "P", feats: ["Armor Basics", "Armor Supremacy"] }).drMelee).toBe(2);
	});

	it("Toughness adds the base Fortitude bonus to vitality (p178)", () => {
		const rules = rulesOf(["toughness"], { context: { base: { fortitude: 4 } } });
		expect(derivedModifiers(rules, {}).vitality).toBe(4);
	});

	it("Combat Expertise trades the chosen penalty for a dodge bonus of up to 6 (p175)", () => {
		const rules = rulesOf(["combat-expertise"], { context: { markValue: { expertise: 8 } } });
		const context = { marks: ["expertise"] };
		expect(total(rules, "attack", context)).toBe(-8);
		expect(derivedModifiers(rules, context).defense).toBe(6);
	});

	it("Wolf Pack Supremacy widens the threat range and adds a sneak die against a flanked target (p178)", () => {
		const rules = rulesOf(["wolf-pack-supremacy"]);
		expect(total(rules, "attack", { target: { flanked: true } }, "threat")).toBe(1);
		expect(effectsOf(rules, "attack", { target: { flanked: true } }).sneakDice).toBe(1);
		expect(total(rules, "attack", { target: { flanked: false } }, "threat")).toBe(0);
	});

	it("Lightning Reflexes rolls Initiative twice (p176)", () => {
		expect(effectsOf(rulesOf(["lightning-reflexes"]), "actor", {}).initiativeTwice).toBe(true);
	});
});
