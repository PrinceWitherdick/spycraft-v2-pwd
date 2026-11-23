import { describe, expect, it } from "vitest";
import {
	ENTRY_QUALITIES,
	NATURAL_ATTACKS,
	NPC_QUALITIES,
	QUALITY_CHOICES,
	QUALITY_RESTRICTIONS,
	featLimit,
	naturalAttack,
	qualityEffects,
	qualityRestriction,
	canOpenDoors,
	qualityXp
} from "../../module/rules/npc-qualities.js";

describe("the quality catalog (p448–453)", () => {
	it("gives every quality a page, known restrictions and a known choice", () => {
		for (const [key, def] of Object.entries(NPC_QUALITIES)) {
			expect(def.page, key).toBeGreaterThanOrEqual(448);
			expect(def.page, key).toBeLessThanOrEqual(453);
			for (const only of def.only ?? []) expect(QUALITY_RESTRICTIONS, key).toContain(only);
			if (def.choice) expect(QUALITY_CHOICES, key).toContain(def.choice);
		}
		expect(ENTRY_QUALITIES).not.toContain("feat");
		expect(ENTRY_QUALITIES).toContain("tough");
	});

	it("prices entries by rank, flat, or by limited movement", () => {
		expect(qualityXp({ key: "damageReduction", rank: 5 })).toBe(15);
		expect(qualityXp({ key: "meek", rank: 4 })).toBe(-4);
		expect(qualityXp({ key: "augmented", rank: 3 })).toBe(9);
		expect(qualityXp({ key: "naturalAttack", rank: 3, choice: "slam" })).toBe(6);
		expect(qualityXp({ key: "classAbility", rank: 7, choice: "lead" })).toBe(7);
		expect(qualityXp({ key: "foil", rank: -4 })).toBe(-4);
		expect(qualityXp({ key: "fleet", rank: 2, choice: "" })).toBe(6);
		expect(qualityXp({ key: "fleet", rank: 2, choice: "swimming" })).toBe(2);
		expect(qualityXp({ key: "sluggish", rank: 1, choice: "" })).toBe(-2);
		expect(qualityXp({ key: "removableQuality", rank: 3, choice: "flight" })).toBe(-1);
		expect(qualityXp({ key: "construct" })).toBe(8);
		expect(qualityXp({ key: "feat" })).toBe(0);
	});

	it("checks who may take a quality", () => {
		const keys = new Set();
		expect(qualityRestriction("burrow", { category: "standard", keys })).toBe("animal");
		expect(qualityRestriction("burrow", { category: "standard", keys: new Set(["construct"]) })).toBeNull();
		expect(qualityRestriction("tough", { category: "special", keys })).toBe("notSpecial");
		expect(qualityRestriction("horde", { category: "standard", keys })).toBe("minion");
		expect(qualityRestriction("squadItem", { category: "standard", group: true, keys })).toBeNull();
		expect(qualityRestriction("squadItem", { category: "animal", group: true, keys })).toBe("notAnimal");
	});

	it("allows more feats to henchmen, foils and masterminds", () => {
		expect(featLimit([])).toBe(5);
		expect(featLimit(["foil"])).toBe(10);
		expect(featLimit(new Set(["henchman"]))).toBe(10);
		expect(featLimit(["mastermind"])).toBe(15);
	});

	it("keeps Speed at 10 ft. or more, lets fleet add up to 60 ft., and ignores movement-limited fleet (p449, p458; M144)", () => {
		// The race horse's +50 ft. (p458): the 60 ft. caps fleet's increase, not the Speed.
		expect(qualityEffects([{ key: "fleet", rank: 5 }]).speed).toBe(80);
		expect(qualityEffects([{ key: "fleet", rank: 6 }]).speed).toBe(90);
		expect(qualityEffects([{ key: "fleet", rank: 7 }]).speed).toBe(90);
		expect(qualityEffects([{ key: "sluggish", rank: 2 }]).speed).toBe(10);
		expect(qualityEffects([{ key: "fleet", rank: 1, choice: "swimming" }]).speed).toBe(30);
		expect(qualityEffects([{ key: "flight", rank: 3 }]).flightSpeed).toBe(60);
		expect(qualityEffects([{ key: "undersized", rank: 2 }]).size).toBe("T");
	});

	it("sets fear saves at 10 + the Threat Level", () => {
		expect(qualityEffects([{ key: "fearsome" }], { threatLevel: 7 }).fearDc).toBe(17);
		expect(qualityEffects([], { threatLevel: 7 }).fearDc).toBe(0);
	});
});

describe("Table 7.12 (p451)", () => {
	it("has five Calibers per attack", () => {
		for (const [key, row] of Object.entries(NATURAL_ATTACKS)) expect(row.calibers, key).toHaveLength(5);
	});

	it("reads an attack as a weapon's columns", () => {
		expect(naturalAttack("bite", 3)).toEqual({ damage: "1d10", errorThreat: "1–2/17–20", qualities: "", action: "standard" });
		expect(naturalAttack("gore", 1).qualities).toBe("BLD");
		expect(naturalAttack("tail", 5).damage).toBe("2d6 subdual");
		expect(naturalAttack("wing", 1)).toBeNull();
	});
});

describe("open doors (p450)", () => {
	it("lets anyone but an untrained animal open a door", () => {
		expect(canOpenDoors({ category: "standard", traits: [] })).toBe(true);
		expect(canOpenDoors({ category: "animal", traits: [] })).toBe(false);
		expect(canOpenDoors({ category: "animal", traits: ["openDoors"] })).toBe(true);
		expect(canOpenDoors({ attributes: {} })).toBe(true);
	});
});
