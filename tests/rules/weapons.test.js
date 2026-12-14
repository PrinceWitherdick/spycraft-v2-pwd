import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ATTRIBUTES, PROFICIENCIES } from "../../module/config.js";
import { readPack } from "../../scripts/files.js";
import { attackKindOf } from "../../module/rules/combat.js";
import { upgradeEffects } from "../../module/rules/gear-rules.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import {
	CAMOUFLAGED_BONUS,
	FIREARM_CATEGORIES,
	camouflagedRules,
	MODULAR_KEPT_FIELDS,
	modularConfigurations,
	modularName,
	modularStatLine,
	nonStandardCategory,
	OPPOSED_WEAPON_QUALITIES,
	VEHICLE_WEAPON_TYPES,
	WEAPON_CATEGORIES,
	WEAPON_QUALITIES,
	WEAPON_SUB_CATEGORIES,
	attackAsOf,
	attackBasics,
	fireModes,
	upgradeLocations,
	vehicleWeaponType,
	weaponTypeKey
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

describe("weapons attacked with by their own proficiency (M137, p252)", () => {
	const known = { proficiencies: PROFICIENCIES, attributes: ATTRIBUTES };
	const own = (file, switched = false) => {
		const doc = readPack("weapons").get(`${file}.json`);
		return attackAsOf(upgradeEffects([], { caliber: doc.system.caliber, own: doc.system.rules, context: { switched } }).attackAs, known);
	};

	it("pepper spray uses Handgun with Dex, −2 untrained, in melee", () => {
		const as = own("pepper-spray-cal1");
		expect(as).toMatchObject({ proficiency: "handgun", attribute: "dex", untrained: -2, ranged: false });
		expect(attackBasics("blunt", { proficiencies: ["handgun"], as })).toMatchObject({ attribute: "dex", trained: true, penalty: 0 });
		expect(attackBasics("blunt", { proficiencies: ["blunt"], as })).toMatchObject({ trained: false, penalty: -2 });
	});

	it("the ranged stun gun uses Blunt in melee and Handgun fired, both with Dex at −4, fired 4 increments at most", () => {
		expect(own("stun-gun-ranged-cal2")).toMatchObject({ proficiency: "blunt", attribute: "dex", untrained: -4, ranged: false });
		const fired = own("stun-gun-ranged-cal2", true);
		expect(fired).toMatchObject({ proficiency: "handgun", attribute: "dex", untrained: -4, ranged: true, maxIncrements: 4 });
		expect(attackKindOf({ category: "blunt", attackAs: fired })).toBe("firearm");
		expect(attackKindOf({ category: "blunt", attackAs: own("stun-gun-ranged-cal2") })).toBe("melee");
		expect(attackBasics("blunt", { proficiencies: [], as: fired })).toMatchObject({ attribute: "dex", penalty: -4 });
	});

	it("ignores an override that names no known proficiency or attribute", () => {
		expect(attackAsOf({ proficiency: "lasso", attribute: "dex" }, known)).toBeNull();
		expect(attackAsOf(undefined, known)).toBeNull();
		expect(attackBasics("blunt", { proficiencies: [], as: null })).toMatchObject({ attribute: "str", penalty: -2 });
	});
});
describe("weaponTypeKey: what kind of weapon a row says it is (p227, p301)", () => {
	const lang = JSON.parse(readFileSync(join(import.meta.dirname, "../../languages/en.json"), "utf8"));
	const words = (key) => key.split(".").reduce((node, part) => node?.[part], lang);

	it("names a firearm or explosive by its category", () => {
		expect(weaponTypeKey({ category: "holdoutPistol" })).toBe("spycraft.weaponCategories.holdoutPistol");
		expect(weaponTypeKey({ category: "explosive", subCategory: "" })).toBe("spycraft.weaponCategories.explosive");
	});

	it("names a melee or hurled weapon by its sub-category, whatever its case", () => {
		expect(weaponTypeKey({ category: "edged", subCategory: "KN" })).toBe("spycraft.weaponSubCategories.KN");
		expect(weaponTypeKey({ category: "hurled", subCategory: " hg " })).toBe("spycraft.weaponSubCategories.HG");
		expect(weaponTypeKey({ category: "exoticEdged", subCategory: "XX" })).toBe("spycraft.weaponCategories.exoticEdged");
	});

	it("names no type for Unarmed, a vehicle weapon (its name is its type) or an unknown category", () => {
		expect(weaponTypeKey({ category: "unarmed" })).toBe("");
		expect(weaponTypeKey({ category: "vehicle", subCategory: "cannon" })).toBe("");
		expect(weaponTypeKey({ category: "toString" })).toBe("");
		expect(weaponTypeKey()).toBe("");
	});

	it("has words in en.json for every category and sub-category", () => {
		for (const category of Object.keys(WEAPON_CATEGORIES)) {
			const key = weaponTypeKey({ category });
			if (key) expect(typeof words(key), key).toBe("string");
		}
		for (const sub of WEAPON_SUB_CATEGORIES) expect(typeof words(`spycraft.weaponSubCategories.${sub}`), sub).toBe("string");
	});

	it("knows every sub-category the weapons pack uses", () => {
		const used = new Set([...readPack("weapons").values()].map((doc) => doc.system?.category === "vehicle" ? "" : doc.system?.subCategory).filter(Boolean));
		for (const sub of used) expect(WEAPON_SUB_CATEGORIES, sub).toContain(sub);
	});
});

describe("camouflaged weapons (CMF, This Is My Gun p3; F-063)", () => {
	it("offer +1 to hide the weapon in the scenery and to ambush with it, in its terrain", () => {
		const [rule] = camouflagedRules([{ name: "Smoke rifle", qualities: parseQualities("CMF (jungle), DEP") }, { name: "Plain", qualities: parseQualities("DEP") }]);
		expect(rule).toMatchObject({ kind: "modifier", roll: "skill", value: CAMOUFLAGED_BONUS, when: { check: ["sneak.stashItemScenery", "tactics.ambush"], ask: true } });
		expect(rule.text).toContain("jungle");
		expect(camouflagedRules([{ name: "Plain", qualities: parseQualities("DEP") }])).toEqual([]);
	});
});

describe("modular weapons (MOD, This Is My Gun p3; F-063)", () => {
	const names = ["FN S.C.A.R.-L (Mk. 16), 5.56×45mm NATO, Standard", "FN S.C.A.R.-L (Mk. 16), 5.56×45mm NATO, Sniper", "FN S.C.A.R.-H (Mk. 17), 7.62×51mm NATO, Sniper", "Glock 17"];
	it("read a configuration from the name, and find the weapon's others", () => {
		expect(modularName(names[1])).toEqual({ base: "FN S.C.A.R.-L (Mk. 16), 5.56×45mm NATO", configuration: "Sniper" });
		expect(modularConfigurations(names[0], names)).toEqual([names[1]]);
		expect(modularConfigurations("Glock 17", names)).toEqual([]);
	});
	it("find every configuration of each modular weapon in the pack", () => {
		const weapons = [...readPack("weapons").values()].filter((doc) => /\bMOD\b/.test(doc.system?.qualities ?? ""));
		const all = [...readPack("weapons").values()].map((doc) => doc.name);
		const lonely = weapons.filter((doc) => !modularConfigurations(doc.name, all).length).map((doc) => doc.name);
		expect(lonely).toEqual([]);
	});
	it("take the configuration's stat line and keep the weapon's own rounds, readiness and harm", () => {
		const line = modularStatLine({
			damage: "2d8", range: "80 ft.", qualities: "MOD (1 min.)", shots: null, reloads: null, loadedAmmo: "", ready: "stowed",
			failedSaves: 0, pick: { source: "" }, carried: true, heat: null
		});
		expect(line).toEqual({ damage: "2d8", range: "80 ft.", qualities: "MOD (1 min.)" });
	});
	it("keep only fields the item data models have", () => {
		const schema = readFileSync(join(import.meta.dirname, "../../module/data-models/gear.js"), "utf8");
		const missing = MODULAR_KEPT_FIELDS.filter((key) => !new RegExp(`\\b${key}: `).test(schema));
		expect(missing).toEqual([]);
	});
});

describe("non-standard proficiencies (NSP, This Is My Rifle p4; F-063)", () => {
	it("handle the weapon as the category its brackets name", () => {
		expect(nonStandardCategory("assaultRifle", "tactical")).toBe("gpmg");
		expect(nonStandardCategory("grenadeLauncher", "tactical/indirect"), "already one").toBeNull();
		expect(nonStandardCategory("assaultRifle", "tactical/indirect")).toBe("grenadeLauncher");
		expect(nonStandardCategory("assaultRifle", "nonsense")).toBeNull();
		const basics = attackBasics("assaultRifle", { proficiencies: ["rifle"], qualities: parseQualities("NSP (tactical)") });
		expect(basics).toMatchObject({ proficiency: "tactical", trained: false, penalty: -8 });
	});
});
