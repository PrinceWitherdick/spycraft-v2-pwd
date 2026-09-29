import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANIMATION_KINDS, LABEL_PREFIX, animationNames, presetMenu, weaponKind } from "../../module/rules/animation-preset.js";
import { VEHICLE_WEAPON_TYPES, WEAPON_CATEGORIES } from "../../module/rules/weapons.js";
import { ROOT, readPack } from "../../scripts/files.js";

const { packs } = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));

/** Every weapon in the compendium sources, NPCs' own among them. */
const weapons = packs.flatMap((pack) => [...readPack(pack.name)].map(([, doc]) => doc))
	.flatMap((doc) => [doc, ...(doc.items ?? [])])
	.filter((doc) => doc.type === "weapon");

/** How A-A compares names: without spaces, in lower case. */
const rinse = (name) => name.replace(/\s+/g, "").toLowerCase();

const free = presetMenu({ patreon: false, version: 6 });
const patreon = presetMenu({ patreon: true, version: 6 });
const entries = (menu) => [...menu.melee, ...menu.range, ...menu.ontoken];

describe("weaponKind", () => {
	it("gives every weapon in the compendiums a kind with an entry", () => {
		expect(weapons.length).toBeGreaterThan(500);
		for (const weapon of weapons) expect(ANIMATION_KINDS, weapon.name).toContain(weaponKind(weapon.system));
	});

	it("gives every personal category and vehicle weapon type one", () => {
		for (const category of Object.keys(WEAPON_CATEGORIES).filter((key) => key !== "vehicle")) {
			expect(ANIMATION_KINDS, category).toContain(weaponKind({ category }));
		}
		for (const subCategory of Object.keys(VEHICLE_WEAPON_TYPES)) {
			expect(ANIMATION_KINDS, subCategory).toContain(weaponKind({ category: "vehicle", subCategory }));
		}
	});

	it("puts every handgun under pistol, whatever it fires", () => {
		for (const category of ["servicePistol", "backupPistol", "holdoutPistol", "serviceRevolver", "backupRevolver", "huntingRevolver"]) {
			expect(weaponKind({ category })).toBe("pistol");
		}
		expect(animationNames({ category: "servicePistol" })).toEqual([`${LABEL_PREFIX} Pistol`]);
	});

	it("tells melee and hurled weapons apart by sub-category", () => {
		expect(weaponKind({ category: "edged", subCategory: "KN" })).toBe("knife");
		expect(weaponKind({ category: "exoticEdged", subCategory: "SW" })).toBe("sword");
		expect(weaponKind({ category: "hurled", subCategory: "HG" })).toBe("grenade");
		expect(weaponKind({ category: "blunt", subCategory: "" })).toBe("club");
	});

	it("reads no weapon as unarmed", () => {
		expect(weaponKind(null)).toBe("unarmed");
		expect(animationNames(undefined)).toEqual([`${LABEL_PREFIX} Unarmed`]);
	});

	it("has nothing for a vehicle weapon of no known type", () => {
		expect(weaponKind({ category: "vehicle", subCategory: "" })).toBeNull();
		expect(animationNames({ category: "vehicle" })).toEqual([]);
	});
});

describe("presetMenu", () => {
	it("has one entry per kind, each under its own label", () => {
		const labels = entries(free).map((entry) => entry.label);
		expect(labels).toHaveLength(ANIMATION_KINDS.length);
		expect(new Set(labels.map(rinse)).size).toBe(labels.length);
		for (const label of labels) expect(label.startsWith(`${LABEL_PREFIX} `)).toBe(true);
	});

	it("uses labels no weapon's own name matches, so a weapon's name never lands on another kind", () => {
		const labels = entries(free).map((entry) => rinse(entry.label));
		for (const weapon of weapons) for (const label of labels) expect(rinse(weapon.name).includes(label), weapon.name).toBe(false);
	});

	it("keeps each entry in the menu its animation plays from", () => {
		for (const entry of entries(free)) {
			const section = { melee: "melee", range: "range", ontoken: "static" }[entry.menu];
			expect(entry.primary.video.dbSection, entry.label).toBe(section);
		}
	});

	it("uses only the free JB2A's animations without the Patreon one", () => {
		const patreonOnly = ["grenade", "grenadelaunch", "quarterstaff"];
		for (const entry of entries(free)) expect(patreonOnly, entry.label).not.toContain(entry.primary.video.animation);
		const grenade = entries(patreon).find((entry) => entry.label === `${LABEL_PREFIX} Grenade`);
		expect(grenade.primary.video.animation).toBe("grenade");
	});

	it("explodes launched and thrown charges where they land", () => {
		const exploding = entries(free).filter((entry) => entry.secondary.enable).map((entry) => entry.label.slice(LABEL_PREFIX.length + 1));
		expect(exploding.sort()).toEqual(["Artillery", "Grenade", "Grenade Launcher", "Rocket Launcher"]);
	});

	it("carries A-A's menu version, and empty menus it doesn't touch", () => {
		expect(free.version).toBe(6);
		expect(free.templatefx).toEqual([]);
	});
});
