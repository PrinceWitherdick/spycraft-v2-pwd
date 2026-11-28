/**
 * A diving hardsuit's thrusters (p286): underwater, they replace the wearer's Speed with 15 ft. of underwater
 * movement, which needs no Swim check (Swim's movement, p119), and the suit counts as only 8 lbs. for encumbrance.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { thrusterSpeed } from "../../module/rules/athletics.js";
import { deriveAgent } from "../../module/rules/agent.js";
import { EFFECTS } from "../../module/rules/feat-rules.js";
import { carriedWeightOf, deriveLoadout, loadWeightOf, underwaterWeightOf } from "../../module/rules/gear.js";

const suitEntry = JSON.parse(fs.readFileSync("packs/src/armor/diving-hardsuit-sealed-cal5.json", "utf8"));
const suitRules = suitEntry.system.rules;

const stored = { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
const loadoutBase = { stored, classPicks: { S: 2 }, strength: 16, wisdom: 10, wisMod: 0, chaMod: 0, allegiance: "faction", missionCaliber: 5, possessions: 0 };

/** The suit as deriveLoadout reads it, worn. */
const suit = (overrides = {}) => ({
	id: "suit", name: "Diving hardsuit", type: "armor", caliber: 5, category: "", source: "", weight: 1140, quantity: 1, carried: true, worn: true,
	slot: "armor", armorType: "F", dr: { melee: 8, ranged: 8 }, defense: -8, acp: -10, speed: 0, resistances: [],
	underwaterWeight: underwaterWeightOf(suitRules), ...overrides
});

const operator = {
	name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 2, classSkills: ["notice"],
	table: Array.from({ length: 20 }, (_, index) => ({
		bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 1, gear: "", abilities: ""
	}))
};

/** A made-up Level 1 agent wearing the suit, with these statuses. */
function wearer(conditions = [], suitOverrides = {}) {
	return deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 10, bonus: 0 }])),
		advancement: [{ class: "operator", vitality: 5, attribute: "" }],
		classes: { operator },
		grants: [],
		skills: {},
		wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 },
		interestsTaken: 0,
		xp: 0,
		conditions,
		inventory: [suit(suitOverrides)],
		gearItems: [{ id: "suit", type: "armor", name: "Diving hardsuit", worn: suitOverrides.worn ?? true, rules: suitRules }]
	});
}

describe("a diving hardsuit's thrusters (p286)", () => {
	it("are two worn-armor effects on the pack entry, with only the 30-lb. inside carry left as a note", () => {
		// p286: 15 ft. of underwater movement; 8 lbs. for encumbrance underwater.
		expect(EFFECTS.underwaterSpeed.scope).toBe("actor");
		expect(EFFECTS.underwaterWeight.scope).toBe("item");
		expect(suitRules.find((rule) => rule.key === "underwaterSpeed")).toMatchObject({ kind: "effect", value: 15 });
		expect(suitRules.find((rule) => rule.key === "underwaterWeight")).toMatchObject({ kind: "effect", value: 8 });
		const notes = suitRules.filter((rule) => rule.kind === "note" && /thruster|8 lbs|underwater Speed/i.test(rule.text));
		expect(notes).toEqual([]);
		expect(suitRules.find((rule) => rule.id === "inside")).toMatchObject({ kind: "note" });
	});

	it("give 15 ft. of Speed only underwater", () => {
		expect(thrusterSpeed(15, ["underwater"])).toBe(15);
		expect(thrusterSpeed(15, new Set(["underwater", "holdingBreath"]))).toBe(15);
		expect(thrusterSpeed(15, [])).toBe(null);
		expect(thrusterSpeed(undefined, ["underwater"])).toBe(null);
		expect(thrusterSpeed(0, ["underwater"])).toBe(null);
	});

	it("count the worn suit as 8 lbs. underwater, and its own weight anywhere else", () => {
		expect(underwaterWeightOf(suitRules)).toBe(8);
		expect(underwaterWeightOf([])).toBe(null);
		expect(carriedWeightOf(suit(), true)).toBe(8);
		expect(carriedWeightOf(suit(), false)).toBe(1140);
		// Carried but not worn, its thrusters don't carry it.
		expect(carriedWeightOf(suit({ worn: false }), true)).toBe(1140);
		expect(carriedWeightOf({ weight: 5, worn: true }, true)).toBe(5);
	});

	it("count each row as the load does: all of them, underwater too, and never a vehicle or gear that stays put (p219–220)", () => {
		expect(loadWeightOf(suit(), true)).toBe(8);
		expect(loadWeightOf(suit({ quantity: 2, worn: false }), true)).toBe(2280);
		expect(loadWeightOf({ type: "vehicle", weight: 3000, quantity: 1 }, false)).toBe(null);
		expect(loadWeightOf({ type: "gear", portable: false, weight: 40, quantity: 1 }, false)).toBe(null);
	});

	it("leave a Str 16 wearer lightly loaded underwater, and overloaded out of it (Table 4.4, p220)", () => {
		const dry = deriveLoadout({ ...loadoutBase, inventory: [suit()] });
		const wet = deriveLoadout({ ...loadoutBase, inventory: [suit()], underwater: true });
		expect(dry.carrying).toMatchObject({ weight: 1140, load: "overloaded" });
		expect(wet.carrying).toMatchObject({ weight: 8, load: "light" });
		// The rest of what's carried counts as ever.
		expect(deriveLoadout({ ...loadoutBase, inventory: [suit(), { id: "rope", type: "gear", caliber: 1, category: "", source: "", weight: 10, quantity: 2, carried: true }],
			underwater: true }).carrying.weight).toBe(28);
	});

	it("put 15 ft. in place of the wearer's Speed underwater, with no Swim check, and nothing out of the water", () => {
		const wet = wearer(["underwater"]);
		expect(wet.attributes.str.value).toBe(16);
		expect(wet.loadout.carrying.load).toBe("light");
		expect(wet.speed).toBe(15);
		expect(wet.thrusterSpeed).toBe(15);
		// On land the suit's 1,140 lbs. overload the wearer, who can't move (Table 4.4, p220).
		const dry = wearer();
		expect(dry.loadout.carrying.load).toBe("overloaded");
		expect(dry.speed).toBe(0);
		expect(dry.thrusterSpeed).toBe(null);
	});

	it("still slow with the conditions that halve Speed", () => {
		// Conditions change the thrusters' Speed as they do the joints' scores (p342–344).
		expect(wearer(["underwater", "entangled"]).speed).toBe(7);
	});

	it("do nothing while the suit isn't worn", () => {
		const off = wearer(["underwater"], { worn: false });
		expect(off.thrusterSpeed).toBe(null);
		expect(off.loadout.carrying.weight).toBe(1140);
	});
});
