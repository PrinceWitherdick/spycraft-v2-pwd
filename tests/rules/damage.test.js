import { describe, expect, it } from "vitest";
import {
	applyToHealth,
	reflexShare,
	sharedDamage,
	sizedWounds,
	takesTenOnSave,
	armorDrAgainst,
	breakingPoint,
	buildUpTracks,
	criticalInjury,
	DAMAGE_KINDS,
	damageSaveDc,
	deathThreshold,
	dyingHealedOut,
	failedSaves,
	healthConditions,
	injuredAttribute,
	itemCondition,
	itemCriticalCost,
	itemFailedSaves,
	itemSaveBonus,
	knockoutTime,
	massiveDamageSave,
	maximizeDice,
	parseDamage,
	perDieDamage,
	reduceDamage,
	ruggedBonus,
	sneakTaken,
	standardDamageOutcome,
	stressFromDamage,
	TABLE_OF_OUCH,
	thresholdSave,
	changedHealthTracks,
	typedHealth,
	thresholdsExceeded,
	woundConditions
} from "../../module/rules/damage.js";

describe("parseDamage", () => {
	it("reads dice, AP and types as the weapon tables print them", () => {
		expect(parseDamage("2d12+2 (AP 10)")).toEqual({ formula: "2d12 + 2", types: ["lethal"], ap: 10, modifier: false, min: null });
		expect(parseDamage("1d4 subdual")).toMatchObject({ formula: "1d4", types: ["subdual"], ap: null });
		expect(parseDamage("3d10 fire (AP 24)")).toMatchObject({ formula: "3d10", types: ["fire"], ap: 24 });
		expect(parseDamage("4d8 (flash & bang)")).toMatchObject({ formula: "4d8", types: ["flash", "bang"] });
		expect(parseDamage("5d4 electrical")).toMatchObject({ types: ["electric"] });
		expect(parseDamage("2d10 explosive").types).toEqual(["explosive"]);
		expect(parseDamage("1 + 1d6 subdual")).toMatchObject({ formula: "1 + 1d6", types: ["subdual"] });
	});

	it("marks ammunition's changes to a weapon's damage", () => {
		expect(parseDamage("+1d4–1 (min. 0)")).toMatchObject({ formula: "+1d4 - 1", modifier: true, min: 0 });
		expect(parseDamage("+2 subdual")).toMatchObject({ formula: "+2", modifier: true, types: ["subdual"] });
	});

	it("has no formula for entries that point elsewhere", () => {
		expect(parseDamage("as arrow").formula).toBe("");
		expect(parseDamage("special").formula).toBe("");
		expect(parseDamage("").formula).toBe("");
	});
});

describe("damage formulas", () => {
	it("changes each die and keeps at least 1 a die (Double Jab, p186)", () => {
		expect(perDieDamage("2d6 + 3", -2)).toBe("max(2, 2d6 - 4) + 3");
		expect(perDieDamage("1d4", -2)).toBe("max(1, 1d4 - 2)");
		expect(perDieDamage("1d6", 0)).toBe("1d6");
	});

	it("maximizes a formula's dice, inside a per-die cut too (Cheap Shot, p68)", () => {
		expect(maximizeDice("2d6 + 3")).toBe("12 + 3");
		expect(maximizeDice("max(2, 2d6 - 4) + d4")).toBe("max(2, 12 - 4) + 4");
	});
});

describe("reduceDamage", () => {
	it("takes DR off lethal damage (p332's tuxedo liner)", () => {
		expect(reduceDamage({ amount: 12, dr: 2 })).toMatchObject({ amount: 10, reduced: 2, bruise: 0, negated: false });
	});

	it("lowers DR by armor-piercing for the hit", () => {
		expect(reduceDamage({ amount: 12, dr: 6, ap: 4 }).amount).toBe(10);
		expect(reduceDamage({ amount: 12, dr: 6, ap: "all" }).amount).toBe(12);
	});

	it("bruises: DR that stops a hit still leaves 1 subdual (p332)", () => {
		expect(reduceDamage({ amount: 3, dr: 4 })).toMatchObject({ amount: 0, bruise: 1, negated: true });
		expect(reduceDamage({ amount: 3, dr: 4, character: false }).bruise).toBe(0);
	});

	it("counts DR double against subdual damage (p341)", () => {
		expect(reduceDamage({ amount: 7, type: "subdual", dr: 3 }).amount).toBe(1);
	});

	it("applies resistance to its own type after DR (the polar bear, p333)", () => {
		expect(reduceDamage({ amount: 12, type: "cold", resistance: 2 }).amount).toBe(10);
		expect(reduceDamage({ amount: 12, type: "fire", dr: 2, ap: 0, resistance: 3 })).toMatchObject({ amount: 7, reduced: 2, resisted: 3 });
		expect(reduceDamage({ amount: 12, type: "lethal", resistance: 5 }).amount).toBe(12);
		expect(reduceDamage({ amount: 12, type: "acid", resistance: "all" }).amount).toBe(0);
	});

	it("gives types their own armor-piercing (p335–342)", () => {
		expect(reduceDamage({ amount: 9, type: "vacuum", dr: 5 }).amount).toBe(9);
		expect(reduceDamage({ amount: 9, type: "vacuum", dr: 5, character: false }).amount).toBe(4);
		expect(reduceDamage({ amount: 9, type: "laser", dr: 5 }).amount).toBe(9);
		expect(reduceDamage({ amount: 3, type: "laser", dr: 5 }).amount).toBe(1);
	});

	it("reads armor's melee/ranged DR (Table 4.13 note)", () => {
		expect(armorDrAgainst({ melee: 4, ranged: 2 }, "melee")).toBe(4);
		expect(armorDrAgainst({ melee: 4, ranged: 2 }, "ranged")).toBe(2);
	});
});

describe("damage kinds", () => {
	it("turns some damage types into stress (p335–342)", () => {
		expect(stressFromDamage("acid", 5)).toBe(2);
		expect(stressFromDamage("collision", 20)).toBe(5);
		expect(stressFromDamage("fire", 13)).toBe(13);
		expect(stressFromDamage("vacuum", 5)).toBe(3);
		expect(stressFromDamage("lethal", 20)).toBe(0);
	});

	it("allows boosting only plain lethal damage", () => {
		expect(Object.entries(DAMAGE_KINDS).filter(([, kind]) => kind.boost).map(([key]) => key)).toEqual(["lethal"]);
	});
});

describe("special characters", () => {
	it("takes standard hits from vitality and criticals from wounds (p333)", () => {
		expect(applyToHealth({ vitality: 20, wounds: 12, amount: 8 })).toEqual({ vitality: 12, wounds: 12, lostVitality: 8, lostWounds: 0 });
		expect(applyToHealth({ vitality: 20, wounds: 12, amount: 8, toWounds: true })).toEqual({ vitality: 20, wounds: 4, lostVitality: 0, lostWounds: 8 });
	});

	it("carries what's left of a hit over from vitality into wounds (p333, Lifeline p35)", () => {
		expect(applyToHealth({ vitality: 5, wounds: 12, amount: 8 })).toEqual({ vitality: 0, wounds: 9, lostVitality: 5, lostWounds: 3 });
		expect(applyToHealth({ vitality: 8, wounds: 12, amount: 8 })).toEqual({ vitality: 0, wounds: 12, lostVitality: 8, lostWounds: 0 });
	});

	it("takes damage from wounds once vitality is gone", () => {
		expect(applyToHealth({ vitality: 0, wounds: 12, amount: 8 })).toMatchObject({ wounds: 4, lostWounds: 8 });
	});

	it("reads the wound thresholds (p333)", () => {
		expect(healthConditions({ vitality: 10, wounds: 12, woundsMax: 12 })).toEqual([]);
		expect(healthConditions({ vitality: 0, wounds: 12, woundsMax: 12 })).toEqual(["fatigued"]);
		expect(healthConditions({ vitality: 10, wounds: 0, woundsMax: 12 })).toEqual(["fatigued", "unconscious"]);
		expect(healthConditions({ vitality: 10, wounds: -1, woundsMax: 12 })).toEqual(["fatigued", "dying"]);
		expect(healthConditions({ vitality: 10, wounds: -10, woundsMax: 12 })).toEqual(["fatigued", "dead"]);
		expect(healthConditions({ vitality: 10, wounds: -25, woundsMax: 12 })).toEqual(["fatigued", "destroyed"]);
	});

	it("scales death for small characters (Table 5.13 note)", () => {
		expect(deathThreshold("S")).toBe(-7);
		expect(deathThreshold("T")).toBe(-5);
		expect(deathThreshold("D")).toBe(-4);
		expect(deathThreshold("M")).toBe(-10);
		expect(deathThreshold("L")).toBe(-10);
		expect(healthConditions({ vitality: 1, wounds: -7, woundsMax: 6, size: "S" })).toContain("dead");
	});

	it("scales a special character's wounds by Size (Table 5.13 Wounds column, p351)", () => {
		// Con 10: 1/8, 1/4, 1/3, 1/2 and 2/3 round up; 1.5 rounds down; the rest are whole.
		expect(Object.fromEntries(["N", "F", "D", "T", "S", "M", "L", "H", "G", "C", "E", "V"].map((size) => [size, sizedWounds(10, size)])))
			.toEqual({ N: 2, F: 3, D: 4, T: 5, S: 7, M: 10, L: 15, H: 20, G: 30, C: 40, E: 50, V: 60 });
		expect(sizedWounds(13, "S")).toBe(9);
		expect(sizedWounds(13, "L")).toBe(19);
		expect(sizedWounds(12, "D")).toBe(4);
		expect(sizedWounds(12)).toBe(12);
		expect(sizedWounds(12, "")).toBe(12);
	});

	it("leaves the death threshold at −10 for Large and bigger, whose rows the note doesn't mark (p351)", () => {
		expect(["L", "H", "G", "C", "E", "V"].map((size) => deathThreshold(size))).toEqual([-10, -10, -10, -10, -10, -10]);
		expect(deathThreshold("F")).toBe(-3);
		expect(deathThreshold("N")).toBe(-2);
	});

	it("calls for a Fortitude save after a big hit (p333)", () => {
		expect(massiveDamageSave(24)).toBeNull();
		expect(massiveDamageSave(25)).toEqual({ dc: 12, severe: false, injury: 25 });
		expect(massiveDamageSave(51)).toEqual({ dc: 25, severe: true, injury: 51 });
	});

	it("lets keen reach the save and the injury but not the DC (p303)", () => {
		expect(massiveDamageSave(22, 4)).toEqual({ dc: 11, severe: false, injury: 26 });
	});

	it("reads the Table of Ouch (p334)", () => {
		expect(criticalInjury(30).key).toBe("bleeding");
		expect(criticalInjury(35).key).toBe("bleeding");
		expect(criticalInjury(36).key).toBe("brokenLimb");
		expect(criticalInjury(58)).toMatchObject({ key: "systemTrauma", surgery: 40, condition: "sickened" });
		expect(criticalInjury(70).key).toBe("spinalInjury");
		expect(criticalInjury(99).key).toBe("spinalInjury");
		expect(TABLE_OF_OUCH.map((row) => row.surgery)).toEqual([20, 20, 25, 30, 35, 40, 45, 50]);
	});

	it("takes an injury's attribute from the highest, ties by chance", () => {
		const rule = { from: ["str", "dex", "con"] };
		expect(injuredAttribute(rule, { str: 12, dex: 16, con: 10 })).toBe("dex");
		expect(injuredAttribute(rule, { str: 14, dex: 14, con: 10 }, () => 0.9)).toBe("dex");
		expect(injuredAttribute(rule, { str: 14, dex: 14, con: 10 }, () => 0)).toBe("str");
	});
});

describe("standard NPC Damage saves", () => {
	it("sets the DC from the scene's damage so far (p333–334's minion)", () => {
		expect(damageSaveDc(8)).toBe(14);
		expect(damageSaveDc(17)).toBe(18);
	});

	it("counts extra failures for blast damage (p334)", () => {
		expect(failedSaves({ dc: 34, result: 16, blast: true })).toBe(2);
		expect(failedSaves({ dc: 34, result: 16 })).toBe(1);
		expect(failedSaves({ dc: 14, result: 14 })).toBe(0);
	});

	it("adds a critical hit's dice (p334's rocket launcher)", () => {
		const failures = failedSaves({ dc: 40, result: 18, blast: true });
		expect(standardDamageOutcome({ failures, criticalDice: 2 }).failures).toBe(5);
	});

	it("kills on lethal damage and knocks out on subdual or stress", () => {
		expect(standardDamageOutcome({ failures: 1 }).outcome).toBe("dead");
		expect(standardDamageOutcome({ failures: 1, type: "subdual" }).outcome).toBe("unconscious");
		expect(standardDamageOutcome({ failures: 1, type: "stress" }).outcome).toBe("unconscious");
		expect(standardDamageOutcome({ failures: 0 }).outcome).toBeNull();
	});

	it("lets tough shrug off failures once each per scene (p453)", () => {
		expect(standardDamageOutcome({ failures: 1, tough: 1 })).toMatchObject({ absorbed: 1, toughUsed: 1, outcome: null });
		expect(standardDamageOutcome({ failures: 1, tough: 1, toughUsed: 1 })).toMatchObject({ absorbed: 0, outcome: "dead" });
		expect(standardDamageOutcome({ failures: 3, tough: 2 })).toMatchObject({ absorbed: 2, outcome: "dead" });
	});
});

describe("items", () => {
	it("lowers the save by AP and doubles it against weaker muscle (p226)", () => {
		expect(itemSaveBonus({ bonus: 9, ap: 4 })).toBe(5);
		expect(itemSaveBonus({ bonus: 25, muscle: true, strength: 14 })).toBe(50);
		expect(itemSaveBonus({ bonus: 10, muscle: true, strength: 14 })).toBe(10);
		expect(itemSaveBonus({ bonus: 25, strength: 14 })).toBe(25);
	});

	it("doubles failures on a critical hit (p226's rocket launcher)", () => {
		expect(itemFailedSaves({ dc: 40, result: 18, blast: true, critical: true })).toBe(6);
	});

	it("breaks and destroys by Size (p226)", () => {
		expect(breakingPoint("M")).toBe(1);
		expect(breakingPoint("")).toBe(1);
		expect(breakingPoint("L")).toBe(3);
		expect(breakingPoint("V")).toBe(18);
		expect(itemCondition(0, "M")).toBe("intact");
		expect(itemCondition(1, "M")).toBe("broken");
		expect(itemCondition(2, "M")).toBe("destroyed");
		expect(itemCondition(5, "L")).toBe("broken");
		expect(itemCondition(6, "L")).toBe("destroyed");
	});

	it("prices a critical hit by Size (p226)", () => {
		expect(["M", "L", "H", "G", "C", "E", "V"].map(itemCriticalCost)).toEqual([1, 1, 2, 2, 3, 3, 4]);
	});
});

describe("stress and subdual thresholds", () => {
	it("counts multiples exceeded", () => {
		expect(thresholdsExceeded(12, 12)).toBe(0);
		expect(thresholdsExceeded(13, 12)).toBe(1);
		expect(thresholdsExceeded(28, 12)).toBe(2);
		expect(thresholdsExceeded(200, 12)).toBe(5);
	});

	it("sets the Will save's DC by the highest threshold (p341's example)", () => {
		expect(thresholdSave({ total: 28, score: 12, track: "stress" })).toMatchObject({ dc: 16, level: 2 });
		expect(thresholdSave({ total: 28, score: 12, track: "stress" }).row.condition).toBe("shaken2");
		expect(thresholdSave({ total: 10, score: 12, track: "stress" })).toBeNull();
		expect(thresholdSave({ total: 61, score: 12, track: "stress" }).row.condition).toBe("drained");
	});

	it("forces a save on a critical hit (p341–342)", () => {
		expect(thresholdSave({ total: 5, score: 12, track: "stress", critical: true })).toMatchObject({ dc: 16, level: 0 });
		expect(thresholdSave({ total: 28, score: 12, track: "stress", critical: true }).dc).toBe(20);
	});

	it("sets the Fortitude save for subdual damage (p342's example)", () => {
		expect(thresholdSave({ total: 18, score: 10, track: "subdual" })).toMatchObject({ dc: 12, level: 1 });
		expect(thresholdSave({ total: 18, score: 10, track: "subdual", dcBonus: 2 }).dc).toBe(14);
	});

	it("knocks a character out for the unit × half the margin", () => {
		const { row } = thresholdSave({ total: 25, score: 10, track: "subdual" });
		expect(knockoutTime(row, 16, 11)).toEqual({ count: 3, unit: "minute" });
		expect(knockoutTime(null, 16, 15)).toEqual({ count: 1, unit: "round" });
	});
});

describe("buildUpTracks", () => {
	it("sets stress against Wis and subdual against Con, with the thresholds passed (p341)", () => {
		expect(buildUpTracks({ stress: 28, subdual: 5, wis: 12, con: 14 })).toEqual({
			stressThreshold: 12, subdualThreshold: 14, stressLevel: 2, subdualLevel: 0
		});
		expect(buildUpTracks({ wis: 10, con: 10 })).toMatchObject({ stressLevel: 0, subdualLevel: 0 });
	});
});

describe("ruggedBonus", () => {
	it("gives +2 up to Medium and 2 more per Size above (p304)", () => {
		expect(ruggedBonus("S")).toBe(2);
		expect(ruggedBonus("M")).toBe(2);
		expect(ruggedBonus("")).toBe(2);
		expect(ruggedBonus("L")).toBe(4);
		expect(ruggedBonus("V")).toBe(14);
	});
});

describe("resisting sneak attack damage (sneakTaken, p174, p187, p190)", () => {
	it("takes none while immune, half rounded up, then less a resistance", () => {
		expect(sneakTaken(7, null)).toBe(7);
		expect(sneakTaken(7, { sneakImmune: true })).toBe(0);
		expect(sneakTaken(7, { sneakHalved: true })).toBe(4);
		expect(sneakTaken(7, { sneakResistance: 6 })).toBe(1);
		expect(sneakTaken(7, { sneakHalved: true, sneakResistance: 6 })).toBe(0);
		expect(sneakTaken(0, {})).toBe(0);
	});
});

describe("woundConditions (p69, p342)", () => {
	it("leaves out a fatigue already held, and unconscious with Must Complete the Mission", () => {
		expect(woundConditions(["fatigued", "unconscious"])).toEqual(["fatigued", "unconscious"]);
		expect(woundConditions(["fatigued", "unconscious"], { held: ["exhausted"] })).toEqual(["unconscious"]);
		expect(woundConditions(["fatigued", "unconscious"], { held: ["fatigued"], consciousAtZero: true })).toEqual([]);
		expect(woundConditions(["fatigued", "dying"], { consciousAtZero: true })).toEqual(["fatigued", "dying"]);
	});
});

describe("dyingHealedOut (p343; F-021)", () => {
	it("ends dying once wounds are back to 0 or more, by any healing", () => {
		expect(dyingHealedOut(0, ["dying"])).toBe(true);
		expect(dyingHealedOut(4, new Set(["dying", "fatigued"]))).toBe(true);
	});
	it("leaves it while wounds are still below 0, and does nothing for one who isn't dying", () => {
		expect(dyingHealedOut(-1, ["dying"])).toBe(false);
		expect(dyingHealedOut(-6, ["dying"])).toBe(false);
		expect(dyingHealedOut(3, ["unconscious"])).toBe(false);
		expect(dyingHealedOut(Number.NaN, ["dying"])).toBe(false);
	});
});

describe("typedHealth (p333; F-021)", () => {
	it("stops vitality at 0 and sends the rest to wounds", () => {
		// 36 vitality, typed down to −4: 36 off vitality, 4 off wounds.
		expect(typedHealth("vitality", -4, { max: 36, woundsDamage: 0 })).toEqual({ vitality: 36, wounds: 4 });
		expect(typedHealth("vitality", -3, { max: 36, woundsDamage: 2 })).toEqual({ vitality: 36, wounds: 5 });
	});

	it("sets vitality and wounds within their maximums otherwise, wounds below 0 too", () => {
		expect(typedHealth("vitality", 20, { max: 36, woundsDamage: 0 })).toEqual({ vitality: 16 });
		expect(typedHealth("vitality", 0, { max: 36, woundsDamage: 0 })).toEqual({ vitality: 36 });
		expect(typedHealth("vitality", 50, { max: 36, woundsDamage: 0 })).toEqual({ vitality: 0 });
		expect(typedHealth("vitality", -5, { max: 36 }), "no wounds to take it").toEqual({ vitality: 36 });
		expect(typedHealth("wounds", -2, { max: 10 })).toEqual({ wounds: 12 });
	});
});

describe("changedHealthTracks (F-021)", () => {
	const current = { vitality: { value: 5 }, wounds: { value: 10 } };
	it("passes over a track sent as it stands, so it can't write back what a vitality below 0 spilt into wounds", () => {
		expect(changedHealthTracks({ vitality: -4, wounds: 10 }, current)).toEqual(["vitality"]);
		expect(changedHealthTracks({ vitality: 5, wounds: 7 }, current)).toEqual(["wounds"]);
		expect(changedHealthTracks({ vitality: 5, wounds: 10 }, current)).toEqual([]);
	});
	it("takes vitality first, and leaves out what isn't a number or a track the character hasn't got", () => {
		expect(changedHealthTracks({ wounds: 3, vitality: 1 }, current)).toEqual(["vitality", "wounds"]);
		expect(changedHealthTracks({ vitality: Number.NaN, wounds: "4" }, current)).toEqual([]);
		expect(changedHealthTracks({ vitality: 2, wounds: 3 }, { wounds: { value: 10 } })).toEqual(["wounds"]);
	});
});

describe("Evasion (p39; F-198, F-200)", () => {
	it("leaves none on a made save at stage I, half on a failed one at stage II, unless flat-footed", () => {
		expect(reflexShare({ saved: true })).toBe("half");
		expect(reflexShare({ saved: false })).toBe("full");
		expect(reflexShare({ saved: true, evasion: 1 })).toBe("none");
		expect(reflexShare({ saved: false, evasion: 1 })).toBe("full");
		expect(reflexShare({ saved: false, evasion: 2 })).toBe("half");
		expect(reflexShare({ saved: true, evasion: 3, flatFooted: true })).toBe("half");
		expect(reflexShare({ saved: false, evasion: 3, flatFooted: true })).toBe("full");
		expect([sharedDamage(33, "none"), sharedDamage(33, "half"), sharedDamage(33, "full")]).toEqual([0, 16, 33]);
	});

	it("takes 10 with a save rolled with no dialog only where it may and 10 makes it", () => {
		expect(takesTenOnSave({ allowed: true, bonus: 16, dc: 16 })).toBe(true);
		expect(takesTenOnSave({ allowed: true, bonus: 5, dc: 16 })).toBe(false);
		expect(takesTenOnSave({ allowed: false, bonus: 16, dc: 16 })).toBe(false);
		expect(takesTenOnSave({ allowed: true, bonus: 16, dc: null })).toBe(false);
		expect(takesTenOnSave({ allowed: true, bonus: 16, dc: 16, barred: true })).toBe(false);
	});
});
