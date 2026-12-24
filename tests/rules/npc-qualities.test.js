import { describe, expect, it } from "vitest";
import {
	ENTRY_QUALITIES,
	NATURAL_ATTACKS,
	NPC_QUALITIES,
	QUALITY_CHOICES,
	QUALITY_RESTRICTIONS,
	featLimit,
	naturalAttack,
	naturalAttackAllows,
	naturalAttackSize,
	naturalGrappleRanges,
	poisonLinked,
	qualityEffects,
	qualityRestriction,
	qualityWarnings,
	sharedRowAttacks,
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
		expect(naturalAttack("bite", 3)).toEqual({ damage: "1d10", errorThreat: "1–2/17–20", qualities: "", action: "standardAttack", grapple: false, smaller: 0 });
		expect(naturalAttack("gore", 1).qualities).toBe("BLD");
		expect(naturalAttack("tail", 5).damage).toBe("2d6 subdual");
		expect(naturalAttack("wing", 1)).toBeNull();
		expect(naturalAttack("constructor", 1)).toBeNull();
	});

	it("gives each attack its Attack Type, the shared rows split by their notes", () => {
		const type = (attack) => NATURAL_ATTACKS[attack].action;
		for (const attack of ["bite", "gore", "squeeze", "swallow", "claw", "slam", "tentacle"]) expect(type(attack), attack).toBe("standardAttack");
		for (const attack of ["sting", "trample", "kick", "talon", "tail"]) expect(type(attack), attack).toBe("kick");
		expect(type("poison")).toBe("linked");
		// Claw, kick, slam and talon read one row of the table, and so do the two slaps.
		for (const attack of ["kick", "slam", "talon"]) expect(naturalAttack(attack, 4).damage, attack).toBe(naturalAttack("claw", 4).damage);
		expect(naturalAttack("tentacle", 2)).toMatchObject({ damage: "1d8 subdual", errorThreat: "—/20" });
	});

	it("holds an attack to its action", () => {
		expect(naturalAttackAllows("bite", "standardAttack")).toBe(true);
		expect(naturalAttackAllows("bite", "kick")).toBe(false);
		expect(naturalAttackAllows("kick", "kick")).toBe(true);
		expect(naturalAttackAllows("kick", "standardAttack")).toBe(false);
		expect(naturalAttackAllows("trample", "pummel")).toBe(false);
		expect(naturalAttackAllows("claw", "pummel")).toBe(false);
		// A Grapple, a Disarm or a Coup de Grace is left to its own rules.
		for (const action of ["grapple", "disarm", "coupDeGrace"]) expect(naturalAttackAllows("claw", action), action).toBe(true);
		// A squeeze or swallow deals its damage only in a grapple.
		for (const attack of ["squeeze", "swallow"]) {
			expect(naturalAttackAllows(attack, "grapple"), attack).toBe(true);
			for (const action of ["standardAttack", "kick", "coupDeGrace"]) expect(naturalAttackAllows(attack, action), `${attack} ${action}`).toBe(false);
		}
		// A weapon that isn't a natural attack is none of this rule's business.
		expect(naturalAttackAllows("", "kick")).toBe(true);
	});

	it("gives a squeeze's and a swallow's ranges to the grapple's Athletics checks", () => {
		expect(naturalGrappleRanges("squeeze", 1)).toEqual({ error: 0, threat: 20 });
		expect(naturalGrappleRanges("squeeze", 4)).toEqual({ error: 0, threat: 18 });
		expect(naturalGrappleRanges("swallow", 2)).toEqual({ error: 1, threat: 17 });
		expect(naturalGrappleRanges("bite", 2)).toBeNull();
	});

	it("wants a trample's target 1 Size smaller and a swallow's 2", () => {
		// The second number is how many Sizes bigger the target is (negative when smaller).
		expect(naturalAttackSize("trample", -1)).toEqual({ allowed: true, smaller: 1 });
		expect(naturalAttackSize("trample", 0)).toEqual({ allowed: false, smaller: 1 });
		expect(naturalAttackSize("swallow", -1).allowed).toBe(false);
		expect(naturalAttackSize("swallow", -2).allowed).toBe(true);
		expect(naturalAttackSize("bite", 3)).toEqual({ allowed: true, smaller: 0 });
	});

	it("gives the attack a poison is linked to the injector quality", () => {
		expect(poisonLinked("")).toBe("INJ");
		expect(poisonLinked("—")).toBe("INJ");
		expect(poisonLinked("BLD")).toBe("BLD, INJ");
		expect(poisonLinked("INJ")).toBe("INJ");
		expect(NATURAL_ATTACKS.poison.calibers.every(([damage]) => damage === "")).toBe(true);
	});

	it("flags more than one attack from a shared row", () => {
		const entry = (choice) => ({ key: "naturalAttack", rank: 1, choice });
		expect(sharedRowAttacks([entry("bite"), entry("claw")])).toEqual([]);
		expect(sharedRowAttacks([entry("kick"), entry("slam"), entry("tail")])).toEqual([["kick", "slam"]]);
		const warned = (entries) => qualityWarnings(entries, { category: "animal" }).map((warning) => warning.key);
		expect(warned([entry("kick"), entry("slam")])).toContain("sharedRow");
		expect(warned([entry("tail"), entry("tentacle")])).toContain("sharedRow");
		expect(warned([entry("bite"), entry("claw")])).not.toContain("sharedRow");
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
