import { describe, expect, it } from "vitest";
import {
	BOOSTED_POWER_MAX, BOOST_FLAG, BOOST_PERIODS, REQUEST_POWERS, REQUEST_POWER_CATEGORIES, TEAM_DICE_MAX, WAR_CHEST_CASH,
	activeBoost, heldPower, stackedBoost, autoSuccessPrice, boostedPower, cipherComputer, codePowerFor, codeRequestCaliber, deviceBoost, dossierCut,
	housingMax, missionFeatures, ownGear, ownedNumbers, pickFeatures, possessionSave, requestFeatures, signalOf,
	warChestCash
} from "../../module/rules/gear-feats.js";
import { MISSION_SOURCES } from "../../module/rules/gear.js";

// Unit tests of module/rules/gear-feats.js's pure functions. tests/rules/feats/m44-gear.test.js and m44-wiring.test.js
// cover the same functions through the feat and ability rules that produce their effects; these pin the arithmetic,
// the bounds and the empty inputs directly.

describe("constants", () => {
	it("caps boosted Power Ratings at 10 and keeps boosts for a scene or a mission (p37–38, p76)", () => {
		expect(BOOSTED_POWER_MAX).toBe(10);
		expect(BOOST_FLAG).toBe("powerBoosts");
		expect(BOOST_PERIODS).toEqual(["scene", "mission"]);
		expect(Object.isFrozen(BOOST_PERIODS)).toBe(true);
	});

	it("adds 3 starting dice at most from Improved Fortune (p43) and pays $500 a point for War Chest (p79)", () => {
		expect(TEAM_DICE_MAX).toBe(3);
		expect(WAR_CHEST_CASH).toBe(500);
	});

	it("lists each Caliber's highest code and software Power Rating, I to V (Tables 4.9 and 4.15)", () => {
		expect(REQUEST_POWERS.code).toEqual([1, 2, 4, 6, 8]);
		expect(REQUEST_POWERS.software).toEqual([2, 4, 5, 6, 7]);
		for (const powers of Object.values(REQUEST_POWERS)) {
			expect(powers).toHaveLength(5);
			expect([...powers].sort((a, b) => a - b)).toEqual([...powers]);
			expect(Object.isFrozen(powers)).toBe(true);
		}
		expect(REQUEST_POWER_CATEGORIES).toEqual({ code: "T", software: "E" });
	});
});

describe("ownGear (p219, p224)", () => {
	it("counts Possessions and every mission-gear source", () => {
		expect(ownGear("possession")).toBe(true);
		for (const source of MISSION_SOURCES) expect(ownGear(source)).toBe(true);
	});

	it("doesn't count found gear, the Lifestyle vehicle or an item with no source", () => {
		for (const source of ["field", "lifestyle", "", undefined, null, "Possession"]) expect(ownGear(source)).toBe(false);
	});
});

describe("signalOf (Electronic Warrior, p199)", () => {
	const effects = { signalBoost: 2, electronicRange: 25 };

	it("raises an owned item's Signal Rating, and an Electronic one's increment by 25% rounded up", () => {
		expect(signalOf({ power: 4, increment: 50, source: "possession", category: "E" }, effects)).toEqual({ power: 6, increment: 63 });
		expect(signalOf({ power: 4, increment: 100, source: "mission", category: "E" }, effects)).toEqual({ power: 6, increment: 125 });
	});

	it("leaves a non-Electronic item's increment alone, but still raises its rating", () => {
		expect(signalOf({ power: 3, increment: 50, source: "possession", category: "T" }, effects)).toEqual({ power: 5, increment: 50 });
	});

	it("leaves a missing increment as it is", () => {
		expect(signalOf({ power: 3, increment: null, source: "possession", category: "E" }, effects)).toEqual({ power: 5, increment: null });
		expect(signalOf({ power: 3, increment: 0, source: "possession", category: "E" }, effects)).toEqual({ power: 5, increment: 0 });
	});

	it("does nothing for gear that isn't the owner's, or without effects", () => {
		expect(signalOf({ power: 4, increment: 50, source: "field", category: "E" }, effects)).toEqual({ power: 4, increment: 50 });
		expect(signalOf({ power: 4, increment: 50 }, effects)).toEqual({ power: 4, increment: 50 });
		expect(signalOf({ power: 4, increment: 50, source: "possession", category: "E" })).toEqual({ power: 4, increment: 50 });
	});

	it("ignores effects that aren't numbers", () => {
		expect(signalOf({ power: 4, increment: 50, source: "possession", category: "E" }, { signalBoost: "x", electronicRange: null }))
			.toEqual({ power: 4, increment: 50 });
	});
});

describe("possessionSave (Mother Hen, p199)", () => {
	it("raises a Possession's Damage save bonus only", () => {
		expect(possessionSave(2, "possession", { possessionSave: 4 })).toBe(6);
		expect(possessionSave(2, "mission", { possessionSave: 4 })).toBe(2);
		expect(possessionSave(2, "field", { possessionSave: 4 })).toBe(2);
	});

	it("leaves the save as printed without the effect", () => {
		expect(possessionSave(2, "possession")).toBe(2);
		expect(possessionSave(-1, "possession", {})).toBe(-1);
	});
});

describe("deviceBoost (Trap Master, p200)", () => {
	const effects = { devicePower: 2, trapPerDie: 1 };

	it("raises an owned device's Power Rating by 2 and a trap's damage by 1 a die", () => {
		expect(deviceBoost(5, effects)).toEqual({ power: 7, perDie: 1 });
		expect(deviceBoost(5, effects, "request")).toEqual({ power: 7, perDie: 1 });
	});

	it("gives a device found in the field neither", () => {
		expect(deviceBoost(5, effects, "field")).toEqual({ power: 5, perDie: 0 });
	});

	it("truncates the printed rating and never counts it below 0", () => {
		expect(deviceBoost(4.8, {})).toEqual({ power: 4, perDie: 0 });
		expect(deviceBoost(-3, {})).toEqual({ power: 0, perDie: 0 });
		expect(deviceBoost(-3, effects)).toEqual({ power: 2, perDie: 1 });
		expect(deviceBoost(null, {})).toEqual({ power: 0, perDie: 0 });
		expect(deviceBoost(Number.NaN)).toEqual({ power: 0, perDie: 0 });
	});
});

describe("ownedNumbers", () => {
	it("works out the signal, device and save numbers together", () => {
		const effects = { signalBoost: 2, electronicRange: 25, devicePower: 2, trapPerDie: 1, possessionSave: 4 };
		expect(ownedNumbers({ power: 3, increment: 10, source: "possession", category: "E" }, effects)).toEqual({
			signal: { power: 5, increment: 13 },
			device: { power: 5, perDie: 1 },
			saveBonus: 4
		});
		expect(ownedNumbers({ power: 3, increment: 10, source: "team", category: "S" }, effects)).toEqual({
			signal: { power: 5, increment: 10 },
			device: { power: 5, perDie: 1 },
			saveBonus: 0
		});
	});

	it("is the printed numbers without effects, and for gear that isn't the owner's", () => {
		const printed = { signal: { power: 3, increment: 10 }, device: { power: 3, perDie: 0 }, saveBonus: 0 };
		expect(ownedNumbers({ power: 3, increment: 10, source: "possession", category: "E" })).toEqual(printed);
		expect(ownedNumbers({ power: 3, increment: 10 }, { signalBoost: 2, devicePower: 2, possessionSave: 4 })).toEqual(printed);
	});
});

describe("codePowerFor (Cryptographer, p210)", () => {
	it("counts a code 2 lower for its breaker", () => {
		expect(codePowerFor(6, { codePowerCut: 2 })).toBe(4);
		expect(codePowerFor(6)).toBe(6);
	});

	it("never counts below 0, and truncates the rating", () => {
		expect(codePowerFor(1, { codePowerCut: 2 })).toBe(0);
		expect(codePowerFor(2, { codePowerCut: 2 })).toBe(0);
		expect(codePowerFor(5.9, {})).toBe(5);
		expect(codePowerFor(undefined, { codePowerCut: 2 })).toBe(0);
	});
});

describe("cipherComputer (Living Cipher, p211)", () => {
	it("leaves the computer as it is without the feat, a missing one included", () => {
		expect(cipherComputer(5)).toBe(5);
		expect(cipherComputer(null)).toBe(null);
		expect(cipherComputer(5, { codePowerCut: 2 })).toBe(5);
	});

	it("counts the Intelligence modifier, at least 0, without a computer", () => {
		expect(cipherComputer(null, { cipherPower: 3 })).toBe(3);
		expect(cipherComputer(undefined, { cipherPower: 2 })).toBe(2);
		expect(cipherComputer(null, { cipherPower: -1 })).toBe(0);
		expect(cipherComputer(null, { cipherPower: 0 })).toBe(0);
	});

	it("counts a computer 1 higher, 10 at most, and never lowers one above 10", () => {
		expect(cipherComputer(0, { cipherPower: 3 })).toBe(1);
		expect(cipherComputer(6, { cipherPower: 3 })).toBe(7);
		expect(cipherComputer(9, { cipherPower: 3 })).toBe(10);
		expect(cipherComputer(10, { cipherPower: 3 })).toBe(10);
		expect(cipherComputer(12, { cipherPower: 3 })).toBe(12);
	});
});

describe("housingMax (Micro-Miniaturized, p199)", () => {
	it("fits 1 more Mechanism with the feat", () => {
		expect(housingMax(3, { extraMechanisms: 1 })).toBe(4);
		expect(housingMax(0, { extraMechanisms: 1 })).toBe(1);
		expect(housingMax(3)).toBe(3);
	});

	it("keeps a Housing with no limit unlimited", () => {
		expect(housingMax(null, { extraMechanisms: 1 })).toBe(null);
		expect(housingMax(undefined, { extraMechanisms: 1 })).toBe(null);
	});
});

describe("dossierCut (p236, p288)", () => {
	it("takes the dossier's Power Rating off, plus Permanent Record's and the Wisdom modifier's", () => {
		expect(dossierCut(3)).toBe(3);
		expect(dossierCut(3, { dossierPower: 1 })).toBe(4);
		expect(dossierCut(3, { dossierPower: 1, coverCut: 2 })).toBe(6);
	});

	it("takes nothing off without a dossier, whatever the holder's effects", () => {
		expect(dossierCut(0, { dossierPower: 1, coverCut: 2 })).toBe(0);
		expect(dossierCut(-2, { dossierPower: 1, coverCut: 2 })).toBe(0);
		expect(dossierCut(null, { coverCut: 2 })).toBe(0);
		expect(dossierCut(0.5, { coverCut: 2 })).toBe(0);
	});

	it("truncates a fractional rating", () => {
		expect(dossierCut(2.9)).toBe(2);
	});
});

describe("requestFeatures and autoSuccessPrice (p38, p68, p72, p77, p78, p210, p211)", () => {
	it("reads every Request effect", () => {
		expect(requestFeatures({ categoryRequestBonus: 7, requestDiceRolled: true, caliberVRequests: 1, codeRequestCut: 2, gearAutoSuccess: 1, requestTake10: true }))
			.toEqual({ bonus: 7, rollDice: true, caliberV: true, codeCut: 2, softwareCut: 0, autoSuccess: 1, take10: true });
	});

	it("is nothing without effects", () => {
		const none = { bonus: 0, rollDice: false, caliberV: false, codeCut: 0, softwareCut: 0, autoSuccess: 0, take10: false };
		expect(requestFeatures()).toEqual(none);
		expect(requestFeatures({})).toEqual(none);
		expect(requestFeatures({ categoryRequestBonus: "x", codeRequestCut: null })).toEqual(none);
	});

	it("prices Technophile's outright success in action dice, 0 for none and never negative", () => {
		expect(autoSuccessPrice({ gearAutoSuccess: 1 })).toBe(1);
		expect(autoSuccessPrice({ gearAutoSuccess: 2 })).toBe(2);
		expect(autoSuccessPrice({ gearAutoSuccess: -1 })).toBe(0);
		expect(autoSuccessPrice()).toBe(0);
	});
});

describe("codeRequestCaliber (Master Key, p38; Cryptographer, p210)", () => {
	it("asks for the Caliber asked for without a cut", () => {
		for (const caliber of [1, 2, 3, 4, 5]) {
			expect(codeRequestCaliber("code", caliber, 0)).toBe(caliber);
			expect(codeRequestCaliber("software", caliber, undefined)).toBe(caliber);
			expect(codeRequestCaliber("code", caliber, -2)).toBe(caliber);
		}
	});

	it("drops a code to the lowest Caliber whose Power Rating reaches the lowered one", () => {
		// Codes are 1, 2, 4, 6, 8 by Caliber.
		expect(codeRequestCaliber("code", 5, 2)).toBe(4);
		expect(codeRequestCaliber("code", 5, 4)).toBe(3);
		expect(codeRequestCaliber("code", 4, 2)).toBe(3);
		expect(codeRequestCaliber("code", 3, 2)).toBe(2);
		expect(codeRequestCaliber("code", 3, 1)).toBe(3);
		expect(codeRequestCaliber("code", 2, 1)).toBe(1);
	});

	it("drops software the same way by its own table", () => {
		// Software is 2, 4, 5, 6, 7 by Caliber.
		expect(codeRequestCaliber("software", 5, 1)).toBe(4);
		expect(codeRequestCaliber("software", 5, 2)).toBe(3);
		expect(codeRequestCaliber("software", 4, 2)).toBe(2);
		expect(codeRequestCaliber("software", 3, 1)).toBe(2);
	});

	it("never goes below Caliber I", () => {
		expect(codeRequestCaliber("code", 1, 2)).toBe(1);
		expect(codeRequestCaliber("code", 5, 20)).toBe(1);
		expect(codeRequestCaliber("software", 2, 9)).toBe(1);
	});

	it("keeps the Caliber asked for between I and V", () => {
		expect(codeRequestCaliber("code", 0, 0)).toBe(1);
		expect(codeRequestCaliber("code", Number.NaN, 0)).toBe(1);
		expect(codeRequestCaliber("code", 9, 0)).toBe(5);
		expect(codeRequestCaliber("code", 9, 2)).toBe(4);
		expect(codeRequestCaliber("code", 3.7, 0)).toBe(3);
	});
});

describe("warChestCash (War Chest, p79)", () => {
	it("pays $500 a point the dice roll", () => {
		expect(warChestCash(7)).toBe(3500);
		expect(warChestCash(1)).toBe(500);
	});

	it("pays nothing for nothing, and never a negative sum", () => {
		expect(warChestCash(0)).toBe(0);
		expect(warChestCash(-4)).toBe(0);
		expect(warChestCash(undefined)).toBe(0);
		expect(warChestCash(3.9)).toBe(1500);
	});
});

describe("pickFeatures (p39, p52, p74, p77, p80, p199, p211)", () => {
	it("is nothing without effects", () => {
		expect(pickFeatures()).toEqual({ extraPicks: [], favored: 0, favoredCaliber: 1, caliberUp: [], reserveItems: 0, reserveHeld: 0, teamCaliberRise: false, kindPossessions: [] });
	});

	it("reads Extra Gear's categories, one or many, dropping blanks", () => {
		expect(pickFeatures({ extraPicks: "E" }).extraPicks).toEqual(["E"]);
		expect(pickFeatures({ extraPicks: ["E", "", null, "S"] }).extraPicks).toEqual(["E", "S"]);
	});

	it("limits Favored Gear's Possession to ⅓ the career level, rounded up (p199)", () => {
		const caliberAt = (level) => pickFeatures({ favoredGear: 1 }, level).favoredCaliber;
		expect(pickFeatures({ favoredGear: 2 }).favored).toBe(2);
		expect(caliberAt(1)).toBe(1);
		expect(caliberAt(3)).toBe(1);
		expect(caliberAt(4)).toBe(2);
		expect(caliberAt(6)).toBe(2);
		expect(caliberAt(7)).toBe(3);
		expect(caliberAt(15)).toBe(5);
		expect(caliberAt(0)).toBe(1);
		expect(caliberAt(-5)).toBe(1);
		expect(caliberAt(Number.NaN)).toBe(1);
	});

	it("keeps only Caliber rises that raise at least 1 pick", () => {
		const up = [{ category: "V", picks: 1 }, { category: "", picks: 2 }, { category: "E", picks: 0 }, null];
		expect(pickFeatures({ caliberUpPicks: up }).caliberUp).toEqual([{ category: "V", picks: 1 }, { category: "", picks: 2 }]);
		expect(pickFeatures({ caliberUpPicks: { category: "T", picks: 1 } }).caliberUp).toEqual([{ category: "T", picks: 1 }]);
	});

	it("reads Utility Belt's Reserve items and Total Control's rise", () => {
		expect(pickFeatures({ extraReserveItems: 3, teamCaliberRise: true })).toMatchObject({ reserveItems: 3, teamCaliberRise: true });
	});
});

describe("missionFeatures (p77, p79, p210)", () => {
	it("is nothing without effects, War Chest none at all", () => {
		expect(missionFeatures()).toEqual({ missionReward: 0, warChest: null, coverImmunity: false, exposureHalf: false });
	});

	it("reads Career Agent's reward, Circumstantial Evidence and Shadow Cabinet", () => {
		expect(missionFeatures({ missionReward: 1, coverImmunity: true, exposureHalf: true }))
			.toEqual({ missionReward: 1, warChest: null, coverImmunity: true, exposureHalf: true });
	});

	it("reads War Chest's dice, never below 0, and whether the team shares in it from Level 7", () => {
		expect(missionFeatures({ warChest: 3 }).warChest).toEqual({ dice: 3, team: false });
		expect(missionFeatures({ warChest: 4, warChestTeam: true }).warChest).toEqual({ dice: 4, team: true });
		expect(missionFeatures({ warChest: -1 }).warChest).toEqual({ dice: 0, team: false });
		expect(missionFeatures({ warChest: 0 }).warChest).toEqual({ dice: 0, team: false });
	});
});

describe("activeBoost", () => {
	const now = { scene: "s2", mission: "m1" };

	it("adds the boosts put on in the current scene or mission", () => {
		expect(activeBoost({ a: { boost: 2, per: "scene", until: "s2" }, b: { boost: 3, per: "mission", until: "m1" } }, now)).toBe(5);
	});

	it("drops boosts from an earlier scene or mission", () => {
		expect(activeBoost({ a: { boost: 2, per: "scene", until: "s1" }, b: { boost: 3, per: "mission", until: "m1" } }, now)).toBe(3);
		expect(activeBoost({ a: { boost: 2, per: "mission", until: "m0" } }, now)).toBe(0);
	});

	it("skips boosts with another period, no epoch, or no entry", () => {
		expect(activeBoost({ a: { boost: 2, per: "round", until: "s2" } }, { ...now, round: "s2" })).toBe(0);
		expect(activeBoost({ a: { boost: 2, per: "scene", until: "" } }, { scene: "" })).toBe(0);
		expect(activeBoost({ a: { boost: 2, per: "scene" } }, now)).toBe(0);
		expect(activeBoost({ a: null, b: undefined }, now)).toBe(0);
	});

	it("matches an epoch given as a number to the same one as a string", () => {
		expect(activeBoost({ a: { boost: 1, per: "scene", until: 7 } }, { scene: "7" })).toBe(1);
	});

	it("counts negative boosts as 0 and truncates fractional ones", () => {
		expect(activeBoost({ a: { boost: -4, per: "scene", until: "s2" }, b: { boost: 2.7, per: "scene", until: "s2" } }, now)).toBe(2);
	});

	it("is 0 without boosts or without a current epoch", () => {
		expect(activeBoost(null, now)).toBe(0);
		expect(activeBoost(undefined, now)).toBe(0);
		expect(activeBoost({}, now)).toBe(0);
		expect(activeBoost({ a: { boost: 2, per: "scene", until: "s2" } }, null)).toBe(0);
	});
});

describe("boostedPower (p37–38, p76)", () => {
	it("adds the boost", () => {
		expect(boostedPower(3, 2)).toBe(5);
		expect(boostedPower(0, 4)).toBe(4);
	});

	it("never takes a boost past 10", () => {
		expect(boostedPower(8, 5)).toBe(BOOSTED_POWER_MAX);
		expect(boostedPower(10, 1)).toBe(10);
	});

	it("never lowers a rating, even one already above 10", () => {
		expect(boostedPower(12, 2)).toBe(12);
	});

	it("leaves the rating as it is without a boost or a rating", () => {
		expect(boostedPower(6, 0)).toBe(6);
		expect(boostedPower(6, undefined)).toBe(6);
		expect(boostedPower(null, 3)).toBe(null);
		expect(boostedPower(undefined, 3)).toBe(undefined);
	});
});

describe("stackedBoost (Perfect Cover, p76; F-228)", () => {
	const now = { scene: "s2", mission: "m1" };

	it("adds a second die to the first's this scene", () => {
		expect(stackedBoost({ boost: 7, per: "scene", until: "s2" }, 3, "scene", now)).toEqual({ boost: 10, per: "scene", until: "s2" });
	});

	it("starts afresh once the scene it was put on in is over, or with none", () => {
		expect(stackedBoost({ boost: 7, per: "scene", until: "s1" }, 3, "scene", now)).toEqual({ boost: 3, per: "scene", until: "s2" });
		expect(stackedBoost(null, 4, "scene", now)).toEqual({ boost: 4, per: "scene", until: "s2" });
	});
});

describe("heldPower (F-231)", () => {
	it("is the worked rating, and a dossier's 1 higher with Permanent Record at Level 7 (p76)", () => {
		expect(heldPower({ value: 10 })).toBe(10);
		expect(heldPower({ value: 3, dossier: true }, { dossierPower: 1 })).toBe(4);
		expect(heldPower({ value: 3 }, { dossierPower: 1 })).toBe(3);
		expect(heldPower({ value: 10, dossier: true }, { dossierPower: 1 })).toBe(10);
		expect(heldPower({ value: null })).toBeNull();
	});
});
