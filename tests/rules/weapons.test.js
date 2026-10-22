import { describe, expect, it } from "vitest";
import { PROFICIENCIES } from "../../module/config.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import {
	FIREARM_CATEGORIES,
	OPPOSED_WEAPON_QUALITIES,
	VEHICLE_WEAPON_TYPES,
	WEAPON_CATEGORIES,
	WEAPON_QUALITIES,
	attackBasics,
	fireModes,
	upgradeLocations,
	vehicleWeaponType
} from "../../module/rules/weapons.js";

describe("Table 4.77: weapon basics (p301)", () => {
	it("has the 29 personal categories plus unarmed, vehicle weapons and a gadget's attack", () => {
		expect(Object.keys(WEAPON_CATEGORIES)).toHaveLength(32);
	});

	it("names a real proficiency for every category", () => {
		for (const [key, row] of Object.entries(WEAPON_CATEGORIES)) {
			// A gadget's Attack Mechanism names none (p281).
			if (key === "gadget") continue;
			expect(PROFICIENCIES, key).toContain(row.proficiency);
			if (row.indirect) expect(PROFICIENCIES, key).toContain(row.indirect.proficiency);
		}
	});

	it("holds some rows to the book", () => {
		expect(WEAPON_CATEGORIES.mortar).toMatchObject({ proficiency: "indirectFire", attribute: "int", untrained: -12, save: 11 });
		expect(WEAPON_CATEGORIES.gpmg).toMatchObject({ proficiency: "tactical", untrained: -8, modes: ["B", "F"], suppressive: true });
		expect(WEAPON_CATEGORIES.saw.proficiency).toBe("rifle");
	});
});

describe("fire modes (p301, p304)", () => {
	it("uses the category's, unless NFM overrides them", () => {
		expect(fireModes("assaultRifle")).toEqual(["S", "B", "F"]);
		expect(fireModes("servicePistol", parseQualities("NFM (S/B)"))).toEqual(["S", "B"]);
		expect(fireModes("blunt")).toEqual([]);
	});
});

describe("upgrade locations (Table 4.80, p317)", () => {
	it("covers the 17 firearm categories: handguns, submachine guns, rifles, shotguns and machine guns", () => {
		expect(FIREARM_CATEGORIES).toHaveLength(17);
		for (const key of FIREARM_CATEGORIES) expect(Object.keys(WEAPON_CATEGORIES)).toContain(key);
	});

	it("reads the table, with NUL overriding it", () => {
		expect(upgradeLocations("servicePistol")).toEqual({ optics: 1, rail: 1, underbarrel: 0 });
		expect(upgradeLocations("assaultRifle", parseQualities("NUL (2R/1U)"))).toEqual({ optics: 1, rail: 2, underbarrel: 1 });
		expect(upgradeLocations("edged")).toBeNull();
	});
});

describe("attacks (Table 4.77, p301–304)", () => {
	it("applies the untrained penalty without the proficiency", () => {
		expect(attackBasics("servicePistol", { proficiencies: ["handgun"] })).toMatchObject({ attribute: "dex", trained: true, penalty: 0 });
		expect(attackBasics("servicePistol", { proficiencies: [] })).toMatchObject({ trained: false, penalty: -4, allowed: true });
	});

	it("makes quirky weapons worse untrained and trained-only ones impossible", () => {
		expect(attackBasics("edged", { proficiencies: [], qualities: parseQualities("QKY") }).penalty).toBe(-8);
		expect(attackBasics("edged", { proficiencies: [], qualities: parseQualities("TRO") }).allowed).toBe(false);
	});

	it("switches a grenade launcher to Indirect with Int out of sight", () => {
		expect(attackBasics("grenadeLauncher", { proficiencies: ["indirectFire"], indirect: true }))
			.toMatchObject({ proficiency: "indirectFire", attribute: "int", trained: true });
		expect(attackBasics("grenadeLauncher", { proficiencies: [], indirect: true }).penalty).toBe(-10);
	});

	it("takes a vehicle weapon's proficiency and penalty from its type (p299–300)", () => {
		expect(attackBasics("vehicle", { proficiencies: [], subCategory: "cannon" })).toMatchObject({ attribute: "dex", trained: false, penalty: -12 });
		expect(attackBasics("vehicle", { proficiencies: ["indirectFire"], subCategory: "artillery", indirect: true }))
			.toMatchObject({ attribute: "int", trained: true, penalty: 0 });
		expect(attackBasics("vehicle", { proficiencies: [], subCategory: "torpedo" })).toMatchObject({ proficiency: "guided", penalty: -14 });
		expect(attackBasics("vehicle", { proficiencies: [], subCategory: "machineGun" }).penalty).toBe(-8);
	});
});

describe("vehicle weapons (p299–300)", () => {
	it("names a real proficiency for every type", () => {
		for (const [key, row] of Object.entries(VEHICLE_WEAPON_TYPES)) {
			expect(PROFICIENCIES, key).toContain(row.proficiency);
			if (row.indirect) expect(PROFICIENCIES, key).toContain(row.indirect.proficiency);
		}
	});

	it("reads the type from Table 4.29's names", () => {
		expect(vehicleWeaponType("Cannon, 90mm")).toBe("cannon");
		expect(vehicleWeaponType("Gatling gun, 20mm")).toBe("machineGun");
		expect(vehicleWeaponType("Missile launcher, light IR-guided anti-air")).toBe("missileLauncher");
		expect(vehicleWeaponType("Pistol")).toBe("");
	});
});

describe("qualities (p303–304)", () => {
	it("pairs only known opposites", () => {
		for (const pair of OPPOSED_WEAPON_QUALITIES) for (const code of pair) expect(WEAPON_QUALITIES).toHaveProperty(code);
	});
});
