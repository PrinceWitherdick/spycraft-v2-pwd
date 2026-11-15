import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/files.js";
import { gearEntryOf, heldGear } from "../../../module/rules/gear-rules.js";
import { rollModifiers, ruleNotes, sourceRules } from "../../../module/rules/feat-rules.js";

const PACKS = { armor: readPack("armor"), upgrades: readPack("upgrades") };

/**
 * A character's rules from armor and protective gear they own, as module/rules/agent.js gathers them.
 * @param {{pack: string, file: string, id?: string, changes?: object}[]} owned
 * @returns {object[]}
 */
function rulesOf(owned) {
	const items = owned.map(({ pack, file, id = file, changes = {} }) => {
		const doc = PACKS[pack].get(`${file}.json`);
		return gearEntryOf({ id, type: doc.type, name: doc.name, system: { ...doc.system, ...changes } });
	});
	return sourceRules(heldGear(items));
}

/** The total a roll's certain modifiers add, and the texts of those it asks about. */
const roll = (rules, kind, context, { ticked } = {}) => {
	const result = rollModifiers(rules, kind, context, { ticked });
	return { total: result.modifiers.reduce((sum, modifier) => sum + Number(modifier.value), 0), asked: result.offered.map((entry) => entry.text) };
};

describe("armor and protective gear as data (Tables 4.13–4.14, p234–235)", () => {
	it("a gas mask helps Fortitude saves against contagion only while worn (p286)", () => {
		const contagionSave = { save: "fortitude", against: ["contagion"] };
		const worn = rulesOf([{ pack: "armor", file: "gas-mask-cal1", changes: { worn: true } }]);
		expect(roll(worn, "save", contagionSave).total).toBe(4);
		expect(roll(worn, "save", { save: "fortitude", against: ["explosive"] }).total).toBe(0);
		expect(roll(worn, "save", { save: "reflex", against: ["contagion"] }).total).toBe(0);
		// Carried in a bag, it does nothing.
		expect(roll(rulesOf([{ pack: "armor", file: "gas-mask-cal1", changes: { worn: false } }]), "save", contagionSave).total).toBe(0);
		// The protective gear upgrade of the same name works the same way, and only worn.
		expect(roll(rulesOf([{ pack: "upgrades", file: "gas-mask", changes: { worn: true } }]), "save", contagionSave).total).toBe(4);
		expect(roll(rulesOf([{ pack: "upgrades", file: "gas-mask", changes: { worn: false } }]), "save", contagionSave).total).toBe(0);
	});

	it("NBC gear adds to saves against a contagion's Primary Phase, by Level, read from the save (p287; M115)", () => {
		// A contagion's save names its phase (module/rules/contagions.js contagionReasons).
		const primary = { save: "fortitude", against: ["contagion", "poison", "primary"] };
		const level = (file) => roll(rulesOf([{ pack: "armor", file, changes: { worn: true } }]), "save", primary).total;
		expect(level("nbc-gear-level-1-cal1")).toBe(1);
		expect(level("nbc-gear-level-2-cal2")).toBe(3);
		expect(level("nbc-gear-level-3-cal3")).toBe(6);
		expect(level("nbc-gear-level-4-cal4")).toBe(10);
		const worn = rulesOf([{ pack: "armor", file: "nbc-gear-level-4-cal4", changes: { worn: true } }]);
		// Nothing against the secondary phase, nor any other save, and nothing asked.
		expect(roll(worn, "save", { save: "fortitude", against: ["contagion", "poison", "secondary"] })).toEqual({ total: 0, asked: [] });
		expect(roll(worn, "save", { save: "will" }).asked).toEqual([]);
	});

	it("a radiation suit and a space suit read radiation's Primary Phase, a respirator an inhaled contagion (p287; M115)", () => {
		const radiation = { save: "fortitude", against: ["contagion", "poison", "primary", "radiation", "radiationPrimary"] };
		const otherPoison = { save: "fortitude", against: ["contagion", "poison", "primary"] };
		for (const file of ["radiation-suit-sealed-cal1", "space-suit-sealed-cal5"]) {
			const worn = rulesOf([{ pack: "armor", file, changes: { worn: true } }]);
			expect(roll(worn, "save", radiation).total, file).toBe(10);
			expect(roll(worn, "save", otherPoison), file).toEqual({ total: 0, asked: [] });
		}
	});

	it("a ballistic helmet adds 1 to Defense against a Called Shot, worn (p286)", () => {
		const helmet = (worn) => rulesOf([{ pack: "upgrades", file: "helmet-ballistic-modern", changes: { worn } }]);
		expect(roll(helmet(true), "defense", { trick: "calledShot" }).total).toBe(1);
		expect(roll(helmet(true), "defense", { trick: "none" }).total).toBe(0);
		expect(roll(helmet(false), "defense", { trick: "calledShot" }).total).toBe(0);
	});

	it("a worn shield adds its Defense bonus to resisting a Bull Rush (p288)", () => {
		const resist = { skill: "athletics", action: "bullRushResist" };
		expect(roll(rulesOf([{ pack: "upgrades", file: "shield-riot", changes: { worn: true } }]), "skill", resist).total).toBe(2);
		expect(roll(rulesOf([{ pack: "armor", file: "shield-tactical-cal1", changes: { worn: true } }]), "skill", resist).total).toBe(3);
		expect(roll(rulesOf([{ pack: "armor", file: "shield-tactical-cal1", changes: { worn: true } }]), "skill", { skill: "athletics", action: "bullRush" }).total).toBe(0);
		expect(roll(rulesOf([{ pack: "armor", file: "shield-tactical-cal1", changes: { worn: false } }]), "skill", resist).total).toBe(0);
	});

	it("a hobbyist's plate harness doubles its armor check penalty on Sneak checks with that tag (p286)", () => {
		const harness = (changes) => rulesOf([{ pack: "armor", file: "hobbyist-s-plate-harness-cal2", changes }]);
		expect(roll(harness({ worn: true }), "skill", { skill: "sneak", check: "hide", tags: ["ACP", "FLT"] }).total).toBe(-4);
		expect(roll(harness({ worn: true }), "skill", { skill: "sneak", check: "stashItemScenery", tags: ["HDO"] }).total).toBe(0);
		expect(roll(harness({ worn: true }), "skill", { skill: "athletics", check: "climb", tags: ["ACP"] }).total).toBe(0);
		expect(roll(harness({ worn: false }), "skill", { skill: "sneak", check: "hide", tags: ["ACP"] }).total).toBe(0);
		expect(roll(harness({ worn: true, condition: "broken" }), "skill", { skill: "sneak", check: "hide", tags: ["ACP"] }).total).toBe(0);
	});

	it("camouflage counts through the armor it's installed in, and asks about the terrain (p288)", () => {
		const owned = (worn) => rulesOf([
			{ pack: "armor", file: "tactical-vest-cal2", id: "vest", changes: { worn } },
			{ pack: "upgrades", file: "camouflage", changes: { installedIn: "vest" } }
		]);
		const hide = { skill: "sneak", check: "hide" };
		expect(roll(owned(true), "skill", hide)).toEqual({ total: 0, asked: ["In the terrain the camouflage pattern matches"] });
		expect(roll(owned(true), "skill", hide, { ticked: new Set(["gear:camouflage/camouflage"]) }).total).toBe(2);
		expect(roll(owned(true), "skill", { skill: "notice", check: "awareness" }).asked).toEqual([]);
		expect(roll(owned(false), "skill", hide).asked).toEqual([]);
	});

	it("keeps sealed suits' rules as reminders on the item", () => {
		const notes = ruleNotes(rulesOf([{ pack: "armor", file: "space-suit-sealed-cal5", changes: { worn: true } }]), null).map((entry) => entry.text);
		expect(notes.some((text) => text.startsWith("Sealed:"))).toBe(true);
		expect(notes.some((text) => text.includes("7 hours of air"))).toBe(true);
	});
});
