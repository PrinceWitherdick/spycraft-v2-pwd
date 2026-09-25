import { describe, expect, it } from "vitest";
import {
	ACTIONS,
	ATTACK_ACTIONS,
	ATTACK_TRICKS,
	COVER,
	assembleAttack,
	attackKind,
	attributeDamage,
	criticalEffect,
	criticalMissOptions,
	drAgainst,
	hitsFor,
	maxIncrements,
	maxVolleys,
	parseRange,
	rangePenalty,
	recoilPenalty,
	resolveAttack,
	shotsUsed,
	sizeModifier,
	stackCover,
	strengthToDamage,
	threatCost,
	unarmedDamage,
	vehicleDefense
} from "../../module/rules/combat.js";

const trained = { trained: true, penalty: 0 };

describe("cover (Table 5.10)", () => {
	it("gives Defense and Reflex bonuses by quarter", () => {
		expect(COVER[1]).toEqual({ defense: 2, reflex: 1 });
		expect(COVER[4]).toEqual({ defense: 8, reflex: 4 });
	});

	it("adds personal and scenery cover up to total (p347's hostage behind a wall)", () => {
		expect(stackCover(2, 1)).toBe(3);
		expect(stackCover(3, 3)).toBe(4);
	});
});

describe("Size (Table 5.13)", () => {
	it("reads the combat modifier", () => {
		expect(sizeModifier("M")).toBe(0);
		expect(sizeModifier("S")).toBe(1);
		expect(sizeModifier("L")).toBe(-1);
		expect(sizeModifier("V")).toBe(-32);
	});
});

describe("Table 5.15", () => {
	it("has every action the dialog offers", () => {
		for (const key of ATTACK_ACTIONS) expect(ACTIONS, key).toHaveProperty(key);
		for (const key of ATTACK_TRICKS.filter((trick) => trick !== "none")) expect(ACTIONS[key].group, key).toBe("trick");
	});

	it("counts shots (p354–357)", () => {
		expect(shotsUsed({})).toBe(1);
		expect(shotsUsed({ trick: "burst" })).toBe(3);
		expect(shotsUsed({ action: "autofire", volleys: 4 })).toBe(12);
		expect(shotsUsed({ action: "autofire", volleys: 2, gatling: true })).toBe(50);
		expect(shotsUsed({ action: "kick" })).toBe(0);
		expect(maxVolleys(5)).toBe(0);
		expect(maxVolleys(20)).toBe(6);
		expect(maxVolleys(100)).toBe(10);
	});
});

describe("weapon kinds", () => {
	it("sorts categories into the critical miss table's kinds", () => {
		expect(attackKind("unarmed")).toBe("unarmed");
		expect(attackKind("exoticEdged")).toBe("melee");
		expect(attackKind("hurled")).toBe("hurled");
		expect(attackKind("servicePistol")).toBe("firearm");
		expect(attackKind("rocketLauncher")).toBe("firearm");
		expect(attackKind("explosive")).toBe("explosive");
	});

	it("uses the melee DR against muscle and the other against grenades and guns", () => {
		expect(drAgainst("melee")).toBe("melee");
		expect(drAgainst("hurled", ["lethal"])).toBe("melee");
		expect(drAgainst("hurled", ["explosive"])).toBe("ranged");
		expect(drAgainst("firearm")).toBe("ranged");
	});

	it("adds Strength to muscle-powered damage only (p331, p349)", () => {
		expect(strengthToDamage("melee", ["lethal"])).toBe(true);
		expect(strengthToDamage("hurled", ["explosive"])).toBe(false);
		expect(strengthToDamage("firearm", ["lethal"])).toBe(false);
		expect(strengthToDamage("melee", ["lethal"], true)).toBe(false);
	});
});

describe("damage from attributes", () => {
	it("deals 1d4 lethal with the Unarmed proficiency and 1d3 subdual without (p331)", () => {
		expect(unarmedDamage(true)).toEqual({ formula: "1d4", type: "lethal" });
		expect(unarmedDamage(false)).toEqual({ formula: "1d3", type: "subdual" });
	});

	it("doubles a positive Str modifier on a Kick (p360's example)", () => {
		expect(attributeDamage({ strength: 15, kick: true })).toBe(4);
		expect(attributeDamage({ strength: 8, kick: true })).toBe(-1);
	});

	it("counts Str 4 higher for a 1-handed weapon in both hands, and lets finesse use Dex", () => {
		expect(attributeDamage({ strength: 12 })).toBe(1);
		expect(attributeDamage({ strength: 12, twoHands: true })).toBe(3);
		expect(attributeDamage({ strength: 12, dexMod: 3, finesse: true, twoHands: true })).toBe(3);
	});
});

describe("range", () => {
	it("reads firearm and hurled increments", () => {
		expect(parseRange("25 ft.")).toEqual({ increment: 25, thrown: null });
		expect(parseRange("10 ft. × 4")).toEqual({ increment: 10, thrown: 4 });
		expect(parseRange("1,200 ft.")).toEqual({ increment: 1200, thrown: null });
		expect(parseRange("")).toEqual({ increment: null, thrown: null });
	});

	it("penalizes −2 per increment past the first (p349's Colt M1911)", () => {
		expect(rangePenalty(20, 25).penalty).toBe(0);
		expect(rangePenalty(80, 25)).toEqual({ penalty: -6, increments: 4 });
	});

	it("reaches 5 or 10 increments, or a hurled weapon's own plus Str (p227)", () => {
		expect(maxIncrements("servicePistol", null)).toBe(10);
		expect(maxIncrements("pumpActionShotgun", null)).toBe(5);
		expect(maxIncrements("hurled", 4, 2)).toBe(6);
		expect(maxIncrements("hurled", 4, 9)).toBe(10);
	});
});

describe("recoil (p227)", () => {
	it("costs −1 in Single-Shot and the difference otherwise", () => {
		expect(recoilPenalty({ recoil: 12, strength: 10, mode: "S" })).toBe(-1);
		expect(recoilPenalty({ recoil: 12, strength: 10, mode: "F" })).toBe(-2);
		expect(recoilPenalty({ recoil: 12, strength: 12, mode: "F" })).toBe(0);
	});

	it("counts Brace and both hands toward Strength, and doubles for Strafe", () => {
		expect(recoilPenalty({ recoil: 16, strength: 10, mode: "B", braced: true })).toBe(-4);
		expect(recoilPenalty({ recoil: 16, strength: 10, mode: "B", twoHands: true })).toBe(-2);
		expect(recoilPenalty({ recoil: 16, strength: 10, mode: "F", strafe: true })).toBe(-12);
	});
});

describe("assembleAttack", () => {
	it("adds BAB, the attribute and the options", () => {
		const attack = assembleAttack({
			base: 5, attributeMod: 2, basics: trained, kind: "firearm", errorRange: 1, threatRange: 20,
			options: { range: -2, aim: true, brace: true, discretionary: 2, gear: 1 }
		});
		expect(attack.bonus).toBe(5 + 2 - 2 + 1 + 1 + 2 + 1);
		expect(attack.threat).toBe(20);
		expect(attack.error).toBe(1);
		expect(attack.errorCost).toBe(1);
	});

	it("widens the error range and adds the penalty when untrained (p330)", () => {
		const attack = assembleAttack({ base: 3, attributeMod: 0, basics: { trained: false, penalty: -4 }, kind: "firearm", errorRange: 2 });
		expect(attack.bonus).toBe(-1);
		expect(attack.error).toBe(4);
	});

	it("costs −4 and +2 error range each for firing into and out of melee (p330)", () => {
		const attack = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", options: { intoMelee: true, outOfMelee: true } });
		expect(attack.bonus).toBe(-8);
		expect(attack.error).toBe(5);
		const melee = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", options: { intoMelee: true } });
		expect(melee.bonus).toBe(0);
	});

	it("prices Autofire volleys and its error range (p356)", () => {
		const attack = assembleAttack({ base: 4, attributeMod: 0, basics: trained, kind: "firearm", action: "autofire", mode: "F", volleys: 3 });
		expect(attack.bonus).toBe(1);
		expect(attack.error).toBe(3);
		expect(attack.shots).toBe(9);
	});

	it("prices a Called Shot by the target's armor (p357)", () => {
		const attack = assembleAttack({
			base: 0, attributeMod: 0, basics: trained, kind: "firearm", trick: "calledShot",
			options: { calledShot: { armor: "M", helmet: true } }
		});
		expect(attack.bonus).toBe(-7);
	});

	it("widens the threat range for accurized weapons when trained and aimed (p303)", () => {
		const qualities = [{ code: "ACC", param: "" }, { code: "SPA", param: "" }];
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities, threatRange: 20, options: { aim: true } }).threat).toBe(19);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities, threatRange: 20, options: { aim: true, brace: true } }).threat).toBe(18);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: { trained: false, penalty: -4 }, kind: "firearm", qualities, threatRange: 20, options: { aim: true } }).threat).toBe(20);
	});

	it("reads inaccurate, massive, dependable and unreliable (p303–304)", () => {
		const inaccurate = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities: [{ code: "INA", param: "–2" }] });
		expect(inaccurate.bonus).toBe(-2);
		const massive = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", qualities: [{ code: "MAS", param: "" }], options: { strength: 14 } });
		expect(massive.bonus).toBe(-4);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities: [{ code: "DEP", param: "" }] }).errorCost).toBe(2);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities: [{ code: "UNR", param: "" }] }).errorCost).toBe(0);
	});

	it("gives flanking +2 in melee and +1 at range (p343)", () => {
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", options: { flanking: true } }).bonus).toBe(2);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", options: { flanking: true } }).bonus).toBe(1);
	});

	it("keeps only one discretionary modifier within ±4 (p348)", () => {
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", options: { discretionary: 7 } }).bonus).toBe(4);
	});
});

describe("resolveAttack", () => {
	it("hits on the Defense or more, with no automatic hits or misses (p330–332)", () => {
		expect(resolveAttack({ natural: 20, bonus: 0, threat: 20, error: 1, defense: 21 })).toMatchObject({ hit: false, threat: false });
		expect(resolveAttack({ natural: 1, bonus: 20, threat: 20, error: 1, defense: 15 })).toMatchObject({ hit: true, error: false });
		expect(resolveAttack({ natural: 20, bonus: 5, threat: 20, error: 1, defense: 15 })).toMatchObject({ hit: true, threat: true, margin: 10 });
	});

	it("counts a negative result as an error (p332)", () => {
		expect(resolveAttack({ natural: 3, bonus: -5, threat: 20, error: 1, defense: 10 }).error).toBe(true);
	});

	it("sends a miss that only cover caused into the cover (p347's hostage)", () => {
		expect(resolveAttack({ natural: 10, bonus: 5, threat: 20, error: 1, defense: 14, cover: 4 })).toMatchObject({ hit: false, coverHit: true });
		expect(resolveAttack({ natural: 10, bonus: 2, threat: 20, error: 1, defense: 14, cover: 4 }).coverHit).toBe(false);
	});

	it("scores a Triumph at 75 (p332)", () => {
		expect(resolveAttack({ natural: 15, bonus: 60, threat: 20, error: 1, defense: 30 }).triumph).toBe(true);
	});
});

describe("hits", () => {
	it("lands a burst's shots by margin (p357)", () => {
		expect(hitsFor({ margin: 0, trick: "burst" })).toBe(1);
		expect(hitsFor({ margin: 5, trick: "burst" })).toBe(2);
		expect(hitsFor({ margin: 12, trick: "burst" })).toBe(3);
		expect(hitsFor({ margin: -1, trick: "burst" })).toBe(0);
	});

	it("lands Autofire hits per 4 over, at most one per volley (p356)", () => {
		expect(hitsFor({ margin: 9, action: "autofire", volleys: 5 })).toBe(3);
		expect(hitsFor({ margin: 30, action: "autofire", volleys: 3 })).toBe(3);
		expect(hitsFor({ margin: 9, action: "autofire", volleys: 10, gatling: true })).toBe(5);
	});
});

describe("criticals", () => {
	it("costs 1 die, one fewer for lasers, and more for big items (p331, p340, p226)", () => {
		expect(threatCost({})).toBe(1);
		expect(threatCost({ types: ["laser"] })).toBe(0);
		expect(threatCost({ itemSize: "C" })).toBe(3);
	});

	it("sends a critical to wounds, or offers a critical injury (p331)", () => {
		expect(criticalEffect({ dice: 1, target: "special", damage: 20, con: 12, vitality: 10 })).toMatchObject({ toWounds: true, injury: null });
		expect(criticalEffect({ dice: 2, target: "special", damage: 20, con: 12, vitality: 10 }).injury).toBe("choice");
		expect(criticalEffect({ dice: 2, target: "special", damage: 10, con: 12, vitality: 10 }).injury).toBeNull();
		expect(criticalEffect({ dice: 1, target: "special", damage: 5, vitality: 0 }).injury).toBe("extra");
	});

	it("fails a standard character's Damage saves and doubles an item's (p331, p226)", () => {
		expect(criticalEffect({ dice: 6, target: "standard" }).failures).toBe(4);
		expect(criticalEffect({ dice: 1, target: "item" }).doubled).toBe(true);
		expect(criticalEffect({ dice: 0, target: "standard" }).failures).toBe(0);
	});

	it("reads Table 5.4 by dice and error range (p332)", () => {
		expect(criticalMissOptions("firearm", 1, 1).map((row) => row.key)).toEqual(["dud"]);
		expect(criticalMissOptions("firearm", 2, 1).map((row) => row.key)).toEqual(["jam"]);
		expect(criticalMissOptions("firearm", 2, 2).map((row) => row.key)).toEqual(["jam", "hitsAdjacent"]);
		expect(criticalMissOptions("firearm", 4, 2).map((row) => row.key)).toEqual(["broken"]);
		expect(criticalMissOptions("melee", 6, 3).map((row) => row.key)).toEqual(["destroyedSelf"]);
		expect(criticalMissOptions("unarmed", 2, 1, 2).map((row) => row.key)).toEqual(["trip"]);
	});
});

describe("vehicleDefense (p289)", () => {
	it("adds the driver's Dex while moving and any lead in Acceleration and Turning", () => {
		expect(vehicleDefense({ base: 10 })).toBe(10);
		expect(vehicleDefense({ base: 10, moving: true, driverDex: 3 })).toBe(13);
		expect(vehicleDefense({ base: 10, vehicle: { acceleration: 4, turning: 2 }, attacker: { acceleration: 1, turning: 3 } })).toBe(13);
	});
});
