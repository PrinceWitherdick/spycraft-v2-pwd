import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	ANIMATION_KINDS, LABEL_PREFIX, PRESET_VERSION, animationNames, entryHash, hitUuids, installedPreset, planPresetUpdate, presetEntries,
	stampEntry, weaponKind
} from "../../module/rules/animation-preset.js";
import { v1Entries } from "../../module/rules/animation-preset-v1.js";
import { VEHICLE_WEAPON_TYPES, WEAPON_CATEGORIES } from "../../module/rules/weapons.js";
import { ROOT, readPack } from "../../scripts/files.js";

const { packs } = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));

/** Every weapon in the compendium sources, NPCs' own among them. */
const weapons = packs.flatMap((pack) => [...readPack(pack.name)].map(([, doc]) => doc))
	.flatMap((doc) => [doc, ...(doc.items ?? [])])
	.filter((doc) => doc.type === "weapon");

/** How A-A compares names: without spaces, in lower case. */
const rinse = (name) => name.replace(/\s+/g, "").toLowerCase();

const free = presetEntries({ patreon: false });
const patreon = presetEntries({ patreon: true });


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
		const labels = free.map((entry) => entry.label);
		expect(labels).toHaveLength(ANIMATION_KINDS.length);
		expect(new Set(labels.map(rinse)).size).toBe(labels.length);
		for (const label of labels) expect(label.startsWith(`${LABEL_PREFIX} `)).toBe(true);
	});

	it("uses labels no weapon's own name matches, so a weapon's name never lands on another kind", () => {
		const labels = free.map((entry) => rinse(entry.label));
		for (const weapon of weapons) for (const label of labels) expect(rinse(weapon.name).includes(label), weapon.name).toBe(false);
	});

	it("keeps each entry in the menu its animation plays from", () => {
		for (const entry of free) {
			const section = { melee: "melee", range: "range", ontoken: "static" }[entry.menu];
			expect(entry.primary.video.dbSection, entry.label).toBe(section);
		}
	});

	it("uses only the free JB2A's animations without the Patreon one", () => {
		const patreonOnly = ["grenade", "grenadelaunch", "quarterstaff"];
		for (const entry of free) expect(patreonOnly, entry.label).not.toContain(entry.primary.video.animation);
		const grenade = patreon.find((entry) => entry.label === `${LABEL_PREFIX} Grenade`);
		expect(grenade.primary.video.animation).toBe("grenade");
	});

	it("explodes launched and thrown charges where they land", () => {
		const exploding = free.filter((entry) => entry.secondary.enable).map((entry) => entry.label.slice(LABEL_PREFIX.length + 1));
		expect(exploding.sort()).toEqual(["Artillery", "Grenade", "Grenade Launcher", "Rocket Launcher"]);
	});

	it("marks each entry as the system's, of this version", () => {
		for (const entry of free) expect(entry.metaData).toEqual({ name: LABEL_PREFIX, version: PRESET_VERSION });
	});
});

// The keys A-A 7.0.0's data models give each menu's entries (src/data/entries.js and fields.js, read 2026-11-24),
// leaving out `id`, which A-A sets, and the optional ones (saturation, isEnabled, levels3d's particle data).
const SOUND = ["delay", "enable", "file", "repeat", "repeatDelay", "startTime", "volume"];
const VIDEO = ["animation", "color", "customPath", "dbSection", "enableCustom", "menuType", "variant"];
const TINT = ["contrast", "hue", "saturate", "tint", "tintColor"];
const EXTRA = [...TINT, "addTokenWidth", "anchor", "delay", "elevation", "fadeIn", "isMasked", "isRadius", "opacity", "playbackRate", "repeat", "size", "zIndex"];
const COMMON = [...TINT, "delay", "elevation", "isWait", "opacity", "playbackRate", "repeat", "repeatDelay", "zIndex"];
const SECTION = {
	source: [...EXTRA, "fadeOut", "isWait", "persistent", "repeatDelay"],
	secondary: [...EXTRA, "fadeOut", "isWait", "repeatDelay", "rotateSource"],
	target: [...EXTRA, "fadeOut", "isWait", "persistent", "repeatDelay", "rotateSource", "unbindAlpha", "unbindVisibility"]
};
const PRIMARY = {
	melee: [...COMMON, "size"],
	range: [...COMMON, "animationSource", "isReturning", "onlyX", "randomOffset", "reverse"],
	ontoken: [...COMMON, "addTokenWidth", "anchor", "fadeIn", "fadeOut", "isMasked", "isRadius", "persistent", "playOn", "size", "unbindAlpha", "unbindVisibility"]
};
const MOTION = ["color", "delay", "distance", "duration", "enable", "height", "opacity", "scale", "strength", "type"];
const TOP = ["advanced", "label", "levels3d", "macro", "menu", "metaData", "motion", "primary", "screenShake", "secondary", "soundOnly", "source", "target"];
const keys = (object) => Object.keys(object).sort();
const sorted = (list) => [...new Set(list)].sort();

describe("the entries' shape (A-A 7's data models)", () => {
	it("gives every entry exactly the keys its menu's model has", () => {
		for (const entry of free) {
			expect(keys(entry), entry.label).toEqual(sorted([...TOP, ...(entry.menu === "melee" ? ["meleeSwitch"] : [])]));
			expect(keys(entry.macro)).toEqual(["args", "enable", "name", "playWhen"]);
			expect(keys(entry.soundOnly.sound)).toEqual(SOUND);
			expect(keys(entry.advanced)).toEqual(["exactMatch", "excludedTerms", "excludedType"]);
			expect(keys(entry.motion.source)).toEqual(sorted(MOTION));
			expect(keys(entry.motion.target)).toEqual(sorted([...MOTION, "onlyOnHit"]));
			expect(keys(entry.screenShake)).toEqual(["delay", "duration", "enable", "strength"]);
			expect(keys(entry.primary)).toEqual(["options", "sound", "video"]);
			expect(keys(entry.primary.video)).toEqual(VIDEO);
			expect(keys(entry.primary.options), entry.label).toEqual(sorted(PRIMARY[entry.menu]));
			for (const name of ["source", "secondary", "target"]) {
				expect(keys(entry[name])).toEqual(["enable", "options", "sound", "video"]);
				expect(keys(entry[name].video)).toEqual(VIDEO);
				expect(keys(entry[name].options), `${entry.label} ${name}`).toEqual(sorted(SECTION[name]));
			}
			expect(keys(entry.levels3d)).toEqual(["data", "enable", "secondary", "sound", "tokens", "type"]);
			if (entry.menu === "melee") expect(keys(entry.meleeSwitch.options)).toEqual(["detect", "isReturning", "range", "switchType"]);
		}
	});

	it("leaves no text unset, and plays the macro on its default", () => {
		const walk = (value, path) => {
			expect(value, path).not.toBeUndefined();
			expect(value, path).not.toBeNull();
			if (value && typeof value === "object") for (const [key, inner] of Object.entries(value)) walk(inner, `${path}.${key}`);
		};
		for (const entry of free) walk(entry, entry.label);
		for (const entry of free) expect(entry.macro.playWhen).toBe("0");
	});
});

describe("entryHash", () => {
	it("ignores the id, the system's mark and key order", () => {
		const [entry] = free;
		const { label, ...rest } = entry;
		expect(entryHash({ ...rest, label, id: "abc", metaData: { other: true } })).toBe(entryHash(entry));
	});

	it("changes with anything the entry plays", () => {
		const [entry] = free;
		expect(entryHash({ ...entry, primary: { ...entry.primary, options: { ...entry.primary.options, size: 2 } } })).not.toBe(entryHash(entry));
	});
});

describe("installedPreset", () => {
	const v1Labels = v1Entries(false).map((entry) => entry.label);

	it("reads a world that never had any", () => {
		expect(installedPreset(0, {}, v1Labels)).toEqual({ version: 0, labels: [] });
		expect(installedPreset(undefined, undefined, v1Labels)).toEqual({ version: 0, labels: [] });
	});

	it("moves version 1's number to a record of every label it added", () => {
		expect(installedPreset(1, {}, v1Labels)).toEqual({ version: 1, labels: v1Labels });
	});

	it("keeps the record once there is one", () => {
		expect(installedPreset(1, { version: 2, labels: ["Spycraft Pistol"] }, v1Labels)).toEqual({ version: 2, labels: ["Spycraft Pistol"] });
	});
});

describe("planPresetUpdate", () => {
	// A stand-in for A-A's readEntry: it gives each entry an id.
	let ids = 0;
	const normalize = (entry) => ({ id: `id${++ids}`, ...structuredClone(entry) });
	const shipped = free.map((entry) => stampEntry(normalize(entry)));
	const v1Hashes = new Set([false, true].flatMap((flag) => v1Entries(flag).map((entry) => entryHash(normalize(entry)))));
	const v1Stored = (flag = false) => v1Entries(flag).map(normalize);
	const byMenu = (list) => ({ melee: list.filter((e) => e.menu === "melee"), range: list.filter((e) => e.menu === "range"), ontoken: list.filter((e) => e.menu === "ontoken") });
	const none = { version: 0, labels: [] };
	const find = (plan, label) => Object.values(plan.menus).flat().find((entry) => entry.label === label);

	it("adds every entry to empty menus, keeping A-A's own", () => {
		const own = { id: "aa1", label: "Sword", menu: "melee", metaData: { default: true } };
		const plan = planPresetUpdate({ menus: { melee: [own], range: [], ontoken: [] }, installed: none, shipped, v1Hashes });
		expect(plan.added).toHaveLength(ANIMATION_KINDS.length);
		expect(plan.replaced).toEqual([]);
		expect(plan.menus.melee[0]).toBe(own);
		expect(plan.labels).toHaveLength(ANIMATION_KINDS.length);
	});

	it("replaces version 1's entries a GC hasn't touched, keeping their ids", () => {
		for (const flag of [false, true]) {
			const stored = v1Stored(flag);
			const plan = planPresetUpdate({ menus: byMenu(stored), installed: installedPreset(1, {}, stored.map((e) => e.label)), shipped, v1Hashes });
			expect(plan.replaced).toHaveLength(ANIMATION_KINDS.length);
			const pistol = find(plan, `${LABEL_PREFIX} Pistol`);
			expect(pistol.id).toBe(stored.find((e) => e.label === pistol.label).id);
			expect(pistol.metaData.version).toBe(PRESET_VERSION);
		}
	});

	it("keeps one a GC edited", () => {
		const stored = v1Stored();
		const pistol = stored.find((e) => e.label === `${LABEL_PREFIX} Pistol`);
		pistol.primary.video.color = "green";
		const plan = planPresetUpdate({ menus: byMenu(stored), installed: installedPreset(1, {}, stored.map((e) => e.label)), shipped, v1Hashes });
		expect(plan.replaced).not.toContain(pistol.label);
		expect(find(plan, pistol.label).primary.video.color).toBe("green");
	});

	it("keeps one a GC edited after a hashed version shipped it", () => {
		const edited = shipped.map((entry) => ({ ...structuredClone(entry), metaData: { ...entry.metaData, version: 1 } }));
		edited[0].primary.options.size = 3;
		const plan = planPresetUpdate({ menus: byMenu(edited), installed: { version: 1, labels: edited.map((e) => e.label) }, shipped, v1Hashes });
		expect(plan.replaced).not.toContain(edited[0].label);
		expect(plan.replaced).toHaveLength(ANIMATION_KINDS.length - 1);
	});

	it("keeps one deleted deleted", () => {
		const stored = v1Stored().filter((e) => e.label !== `${LABEL_PREFIX} Whip`);
		const plan = planPresetUpdate({ menus: byMenu(stored), installed: installedPreset(1, {}, v1Entries(false).map((e) => e.label)), shipped, v1Hashes });
		expect(plan.added).toEqual([]);
		expect(find(plan, `${LABEL_PREFIX} Whip`)).toBeUndefined();
	});

	it("leaves an entry of the same label the GC made", () => {
		const own = { id: "gm", label: `${LABEL_PREFIX} Pistol`, menu: "range", primary: {} };
		const plan = planPresetUpdate({ menus: { melee: [], range: [own], ontoken: [] }, installed: none, shipped, v1Hashes });
		expect(plan.added).not.toContain(own.label);
		expect(plan.replaced).not.toContain(own.label);
		expect(plan.labels).toContain(own.label);
	});

	it("changes nothing once the menus have this version", () => {
		const plan = planPresetUpdate({ menus: byMenu(shipped), installed: { version: PRESET_VERSION, labels: [] }, shipped, v1Hashes });
		expect(plan.menus).toEqual({});
	});
});

describe("hitUuids", () => {
	const attack = (extra) => ({ attack: { target: { uuid: "Actor.a" }, ...extra } });

	it("hits the target of an attack that succeeded, and misses it otherwise", () => {
		expect(hitUuids(attack(), { success: true })).toEqual(["Actor.a"]);
		expect(hitUuids(attack(), { success: false })).toEqual([]);
	});

	it("hits each Strafe target its result beat", () => {
		const targets = [{ uuid: "Actor.a", square: 1, defense: 10 }, { uuid: "Actor.b", square: 3, defense: 10 }];
		// Each square along the chain adds 2 to the Defense (p363): DC 12 and 16.
		expect(hitUuids(attack({ targets }), { success: true, result: 14 })).toEqual(["Actor.a"]);
		expect(hitUuids(attack({ targets }), { success: true, result: 20 })).toEqual(["Actor.a", "Actor.b"]);
		expect(hitUuids(attack({ targets }), { success: false, result: 5 })).toEqual([]);
	});

	it("counts everything as hit with no attack roll", () => {
		expect(hitUuids(null, null)).toBeNull();
		expect(hitUuids({}, { success: true })).toBeNull();
	});
});

// The free JB2A's Sequencer paths: JB2A_DnD5e 0.9.4's dev/dist/animations_flat.json, read 2026-11-24, with the
// stretched files' range suffixes (.05ft … .90ft) folded. docs/testing.md says how to refresh it.
const JB2A_FREE = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/jb2a-free-paths.json"), "utf8"));

/**
 * Whether Sequencer finds a path in the free JB2A: a file, or a group it picks one from.
 * @param {string} path
 */
const inFreeJb2a = (path) => JB2A_FREE.paths.some((known) => known === path || known.startsWith(`${path}.`));

describe("the free JB2A's paths", () => {
	it("is the list the test was written against", () => {
		expect(JB2A_FREE.jb2a).toBe("0.9.4");
		expect(JB2A_FREE.paths.length).toBeGreaterThan(1000);
	});

	it("has every custom path the free entries use", () => {
		const custom = free.flatMap((entry) => [entry.primary, entry.source, entry.secondary, entry.target, entry.meleeSwitch])
			.filter((part) => part?.video.enableCustom).map((part) => part.video.customPath);
		expect(custom.length).toBeGreaterThan(0);
		for (const path of custom) expect(inFreeJb2a(path), path).toBe(true);
	});
});
