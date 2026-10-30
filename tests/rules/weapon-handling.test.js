import { describe, expect, it } from "vitest";
import { AMMO_KINDS, SHOT_FEAT, roundEffects } from "../../module/rules/ammo.js";
import { rangePenalty, vehicleDefense } from "../../module/rules/combat.js";
import { areaKind, deviates } from "../../module/rules/areas.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import {
	CALTROPS,
	afterThrow,
	bareName,
	caltropsSpeed,
	fullReloads,
	hardpointsNeeded,
	missingQualities,
	mountedPrice,
	mountedStreetValue,
	mountsFor,
	qualitiesRequired,
	rangeStep,
	readiedSingly,
	weaponAttackTime
} from "../../module/rules/weapon-handling.js";

describe("launchers and heavy vehicle weapons (p299–300, p316–317)", () => {
	it("take a full action for a Standard Attack", () => {
		expect(weaponAttackTime({ category: "rocketLauncher", action: "standardAttack" })).toBe("full");
		expect(weaponAttackTime({ category: "missileLauncher", action: "standardAttack" })).toBe("full");
		for (const type of ["artillery", "bomb", "cannon", "missileLauncher", "rocketLauncher", "torpedo"]) {
			expect(weaponAttackTime({ category: "vehicle", subCategory: type, action: "standardAttack" }), type).toBe("full");
		}
		// Vehicle machine guns, flamethrowers and grenade launchers follow their personal rules.
		for (const type of ["machineGun", "flamethrower", "grenadeLauncher"]) {
			expect(weaponAttackTime({ category: "vehicle", subCategory: type, action: "standardAttack" }), type).toBeNull();
		}
		expect(weaponAttackTime({ category: "grenadeLauncher", action: "standardAttack" })).toBeNull();
		expect(weaponAttackTime({ category: "mortar", action: "standardAttack" })).toBeNull();
		// Other actions keep their own time.
		expect(weaponAttackTime({ category: "rocketLauncher", action: "autofire" })).toBeNull();
	});

	it("mortars and rocket launchers take −3 an increment past the first (p300, p317)", () => {
		expect(rangeStep({ category: "rocketLauncher" })).toBe(3);
		expect(rangeStep({ category: "mortar" })).toBe(3);
		expect(rangeStep({ category: "vehicle", subCategory: "rocketLauncher" })).toBe(3);
		expect(rangeStep({ category: "missileLauncher" })).toBe(2);
		expect(rangeStep({ category: "vehicle", subCategory: "cannon" })).toBe(2);
		expect(rangeStep({})).toBe(2);
		// 4th increment: −6 as standard, −9 at −3 an increment.
		expect(rangePenalty(160, 50)).toEqual({ penalty: -6, increments: 4 });
		expect(rangePenalty(160, 50, 3)).toEqual({ penalty: -9, increments: 4 });
		expect(rangePenalty(40, 50, 3)).toEqual({ penalty: 0, increments: 1 });
	});
});

describe("grenades readied one at a time (p306)", () => {
	it("are the hand grenades, molotov cocktails and thrown bombs", () => {
		expect(readiedSingly({ category: "hurled", subCategory: "HG" })).toBe(true);
		expect(readiedSingly({ category: "hurled", subCategory: "MG" })).toBe(true);
		expect(readiedSingly({ category: "hurled", subCategory: "TW" })).toBe(false);
		expect(readiedSingly({ category: "exoticHurled", subCategory: "TW" })).toBe(false);
		expect(readiedSingly(null)).toBe(false);
	});

	it("leave one fewer after each throw", () => {
		expect(bareName("Grenade, fragmentation (×3)")).toBe("Grenade, fragmentation");
		expect(afterThrow({ name: "Grenade, fragmentation (×3)", quantity: 3 })).toEqual({ quantity: 2, name: "Grenade, fragmentation (×2)", gone: false });
		expect(afterThrow({ name: "Grenade, fragmentation (×2)", quantity: 2 })).toEqual({ quantity: 1, name: "Grenade, fragmentation", gone: false });
		expect(afterThrow({ name: "Bomb, propane", quantity: 1 })).toEqual({ quantity: 0, name: "Bomb, propane", gone: true });
	});
});

describe("caltrops (p307)", () => {
	it("save at DC 12 or take 1d4 lethal and 5 ft. of Speed to the end of the scene", () => {
		expect(CALTROPS).toMatchObject({ save: "reflex", dc: 12, damage: "1d4", speed: 5, clearRounds: 5 });
		expect(caltropsSpeed("4", "4")).toBe(5);
		expect(caltropsSpeed(4, "4")).toBe(5);
		expect(caltropsSpeed("3", "4")).toBe(0);
		expect(caltropsSpeed(undefined, "4")).toBe(0);
	});

	it("cover a square and deviate on a miss", () => {
		// The caltrops item's squareOnly effect makes the area, whatever the item is called.
		expect(areaKind({ squareOnly: true, name: "Homebrew spikes" })).toMatchObject({ kind: "caltrops" });
		expect(areaKind({ name: "Caltrops, 1 set (×3)" }), "the name alone makes no area").toBeNull();
		expect(deviates({ category: "exoticHurled", blast: true })).toBe(true);
	});
});

describe("towable and tripod-mountable vehicle weapons (p304)", () => {
	it("may be acquired towed for 25% more, or on a tripod for 10% more, rounded up", () => {
		expect(mountsFor(parseQualities("IMP, INA (–6), SLD (30), TOW"))).toEqual(["towed"]);
		expect(mountsFor(parseQualities("TPD, TOW"))).toEqual(["towed", "tripod"]);
		expect(mountsFor(parseQualities("IMP"))).toEqual([]);
		expect(mountedPrice(2, "towed")).toBe(3);
		expect(mountedPrice(4, "towed")).toBe(5);
		expect(mountedPrice(2, "tripod")).toBe(3);
		expect(mountedPrice(10, "tripod")).toBe(11);
		expect(mountedPrice(2, "")).toBe(2);
		expect(mountedStreetValue("R$10,000", "towed")).toBe("R$12,500");
		expect(mountedStreetValue("$15,000", "tripod")).toBe("$16,500");
		expect(mountedStreetValue("—", "towed")).toBe("—");
	});
});

describe("hardpoint-mounted weapons (p303)", () => {
	it("take a hardpoint and 1 more for each full reload installed", () => {
		const hdm = parseQualities("BLS (20 ft.), GUI (radar), HDM, IMP");
		expect(hardpointsNeeded({ qualities: hdm })).toBe(1);
		expect(hardpointsNeeded({ qualities: hdm, reloads: 3 })).toBe(4);
		// A cruise missile takes 2 hardpoints, and so does each reload (p300).
		expect(hardpointsNeeded({ qualities: hdm, each: 2 })).toBe(2);
		expect(hardpointsNeeded({ qualities: hdm, reloads: 1, each: 2 })).toBe(4);
		expect(hardpointsNeeded({ qualities: parseQualities("IMP") })).toBeNull();
		// An internal supply's loose shots count in whole fills; a magazine's reloads as they stand (p225).
		expect(fullReloads({ type: "S", shots: 4, reloads: 4 })).toBe(1);
		expect(fullReloads({ type: "S", shots: 2, reloads: 3 })).toBe(1);
		expect(fullReloads({ type: "M", shots: 30, reloads: 5 })).toBe(5);
		expect(fullReloads(null)).toBe(0);
	});
});

describe("upgrades a weapon's quality allows (p304, Table 4.60)", () => {
	it("read the quality an upgrade needs", () => {
		expect(qualitiesRequired("any firearm with the TBR quality")).toEqual(["TBR"]);
		expect(qualitiesRequired("any rifle with the TBR quality")).toEqual(["TBR"]);
		// "Without" a quality is a different restriction.
		expect(qualitiesRequired("any firearm without the ACC quality")).toEqual([]);
		expect(qualitiesRequired("any firearm")).toEqual([]);
	});

	it("find a suppressor on a weapon without a threaded barrel", () => {
		expect(missingQualities("any firearm with the TBR quality", parseQualities("CLS"))).toEqual(["TBR"]);
		expect(missingQualities("any firearm with the TBR quality", parseQualities("CLS, TBR"))).toEqual([]);
		expect(missingQualities("any firearm with the TBR quality", ["TBR"])).toEqual([]);
	});
});

describe("anti-aircraft weapons (p303, p291)", () => {
	it("take an aircraft's Acceleration lead away, but not its Turning lead", () => {
		const input = { base: 10, vehicle: { acceleration: 6, turning: 4 }, attacker: { acceleration: 1, turning: 1 } };
		expect(vehicleDefense(input)).toBe(18);
		expect(vehicleDefense({ ...input, antiAircraft: true })).toBe(13);
	});
});

describe("special ammunition (p322–323)", () => {
	it("applies what were reminders", () => {
		expect(AMMO_KINDS.lowExplosive.singleFailure).toBe(true);
		expect(AMMO_KINDS.nonLethal.lethalOnError).toBe(2);
		expect(AMMO_KINDS.flashBang.reminder).toBeUndefined();
		expect(AMMO_KINDS.tracer.reminder).toBe("tracer");
	});

	it("lends shot's Sharpshooter Basics to an attacker without the feat", () => {
		expect(roundEffects(AMMO_KINDS.shot, false)).toMatchObject({ attack: 1, ...SHOT_FEAT.effects });
		expect(roundEffects(AMMO_KINDS.shot, true).coverStep).toBeUndefined();
		expect(roundEffects(AMMO_KINDS.standard, false)).toBe(AMMO_KINDS.standard);
	});
});
