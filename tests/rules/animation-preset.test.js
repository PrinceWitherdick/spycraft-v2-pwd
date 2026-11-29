import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	LABEL_PREFIX, PRESET_VERSION, animationNames, entryHash, hitUuids, installedPreset, planPresetReset, planPresetUpdate, presetEntries,
	stampEntry, weaponKind
} from "../../module/rules/animation-preset.js";
import { v1Entries } from "../../module/rules/animation-preset-v1.js";
import { EFFECT_KINDS, EFFECT_ROWS, kindLook } from "../../module/rules/effect-catalogue.js";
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
		for (const weapon of weapons) expect(EFFECT_KINDS, weapon.name).toContain(weaponKind(weapon.system));
	});

	it("gives every personal category and vehicle weapon type one", () => {
		for (const category of Object.keys(WEAPON_CATEGORIES).filter((key) => key !== "vehicle")) {
			expect(EFFECT_KINDS, category).toContain(weaponKind({ category }));
		}
		for (const subCategory of Object.keys(VEHICLE_WEAPON_TYPES)) {
			expect(EFFECT_KINDS, subCategory).toContain(weaponKind({ category: "vehicle", subCategory }));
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
		expect(labels).toHaveLength(EFFECT_KINDS.length);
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

	it("leaves a charge's explosion to the blast the system draws where its Region goes down (M157)", () => {
		for (const entry of free) expect(entry.secondary.enable, entry.label).toBe(false);
		// A set charge's entry is only its detonator's flash.
		const explosive = free.find((entry) => entry.label === `${LABEL_PREFIX} Explosive`);
		expect(explosive.primary.video.customPath).toBe("jb2a.impact.fire.01.orange");
		expect(explosive.primary.options.size).toBe(0.5);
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
		expect(plan.added).toHaveLength(EFFECT_KINDS.length);
		expect(plan.replaced).toEqual([]);
		expect(plan.menus.melee[0]).toBe(own);
		expect(plan.labels).toHaveLength(EFFECT_KINDS.length);
	});

	it("replaces version 1's entries a GC hasn't touched, keeping their ids, and adds the kinds since", () => {
		for (const flag of [false, true]) {
			const stored = v1Stored(flag);
			const plan = planPresetUpdate({ menus: byMenu(stored), installed: installedPreset(1, {}, stored.map((e) => e.label)), shipped, v1Hashes });
			expect(plan.replaced).toHaveLength(stored.length);
			expect(plan.added).toHaveLength(EFFECT_KINDS.length - stored.length);
			expect(plan.added).toContain(`${LABEL_PREFIX} Molotov`);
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
		edited[0].primary.options.opacity = 0.5;
		const plan = planPresetUpdate({ menus: byMenu(edited), installed: { version: 1, labels: edited.map((e) => e.label) }, shipped, v1Hashes });
		expect(plan.replaced).not.toContain(edited[0].label);
		expect(plan.replaced).toHaveLength(EFFECT_KINDS.length - 1);
	});

	it("keeps one deleted deleted", () => {
		const stored = v1Stored().filter((e) => e.label !== `${LABEL_PREFIX} Whip`);
		const plan = planPresetUpdate({ menus: byMenu(stored), installed: installedPreset(1, {}, v1Entries(false).map((e) => e.label)), shipped, v1Hashes });
		expect(plan.added).not.toContain(`${LABEL_PREFIX} Whip`);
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

// The kind each category and sub-category pair in the packs animates as, before a weapon's own `animation` key.
// Listed by hand, so a pair new to the packs fails until it's given one here.
const PAIR_KINDS = {
	"assaultRifle/": "rifle", "backupPistol/": "pistol", "backupRevolver/": "pistol", "blunt/CL": "club", "blunt/HM": "hammer", "blunt/PD": "unarmed",
	"boltActionRifle/": "sniperRifle", "breakActionShotgun/": "shotgun", "edged/AX": "axe", "edged/KN": "knife", "edged/SW": "sword",
	"exoticBlunt/FL": "flail", "exoticBlunt/ST": "staff", "exoticBlunt/WP": "whip", "exoticEdged/KN": "knife", "exoticEdged/PA": "polearm",
	"exoticEdged/SP": "spear", "exoticEdged/SW": "sword", "exoticHurled/BW": "bow", "exoticHurled/TW": "thrown", "explosive/": "explosive",
	"flamethrower/": "flamethrower", "gpmg/": "machineGun", "grenadeLauncher/": "grenadeLauncher", "heavySmg/": "smg", "hmg/": "machineGun",
	"holdoutPistol/": "pistol", "huntingRevolver/": "pistol", "hurled/HG": "grenade", "hurled/MG": "pipeBomb", "hurled/TW": "thrown",
	"lightSmg/": "smg", "missileLauncher/": "rocketLauncher", "mortar/": "artillery", "pumpActionShotgun/": "shotgun", "rocketLauncher/": "rocketLauncher",
	"saw/": "machineGun", "semiAutoRifle/": "rifle", "semiAutoShotgun/": "shotgun", "servicePistol/": "pistol", "serviceRevolver/": "pistol",
	"vehicle/artillery": "artillery", "vehicle/bomb": "explosive", "vehicle/cannon": "artillery", "vehicle/flamethrower": "flamethrower",
	"vehicle/grenadeLauncher": "grenadeLauncher", "vehicle/machineGun": "machineGun", "vehicle/missileLauncher": "rocketLauncher",
	"vehicle/rocketLauncher": "rocketLauncher", "vehicle/torpedo": "explosive"
};

describe("weaponKind for M156's kinds", () => {
	const named = (name) => weapons.find((weapon) => weapon.name === name);

	it("gives every category and sub-category pair in the packs its kind", () => {
		const pairs = new Map();
		for (const weapon of weapons) {
			const pair = `${weapon.system.category}/${weapon.system.subCategory ?? ""}`;
			if (!pairs.has(pair) && !weapon.system.animation && !["HG", "MG"].includes(weapon.system.subCategory)) pairs.set(pair, weapon);
		}
		for (const [pair, weapon] of pairs) expect(weaponKind(weapon.system), `${pair} (${weapon.name})`).toBe(PAIR_KINDS[pair]);
		expect(pairs.size).toBeGreaterThanOrEqual(48);
	});

	it("reads a weapon's own animation key first, and ignores one that names no kind", () => {
		for (const [name, kind] of [
			["Blowgun", "dart"], ["Dan-Inject IM, 13mm dart", "dart"], ["Crossbow, light", "crossbow"], ["Rock, light", "rock"],
			["Boomerang", "boomerang"], ["Atlatl", "javelin"], ["Axe, throwing", "throwingAxe"], ["Pepper spray", "spray"],
			["Stun gun, ranged", "stunGun"], ["Garrote", "garrote"], ["Chainsaw, heavy", "chainsaw"], ["Scythe", "scythe"]
		]) expect(weaponKind(named(name).system), name).toBe(kind);
		expect(weaponKind({ category: "edged", subCategory: "KN", animation: "laserSword" })).toBe("knife");
	});

	it("tells grenades and bombs apart by what they do", () => {
		for (const [name, kind] of [
			["Grenade, fragmentation (×3)", "grenade"], ["Grenade, concussive (×3)", "grenade"], ["Grenade, flash/bang (×3)", "flashbang"],
			["Grenade, smoke (×5)", "smokeGrenade"], ["Grenade, tear gas (×3)", "gasGrenade"], ["Grenade, thermite (×2)", "incendiaryGrenade"],
			["Grenade, white phosphorus (×2)", "incendiaryGrenade"], ["Molotov cocktail (×2)", "molotov"], ["Bomb, pipe (×4)", "pipeBomb"],
			["Bomb, propane", "pipeBomb"]
		]) expect(weaponKind(named(name).system), name).toBe(kind);
	});

	it("sprays a shotgun's shot and fires its slug as one round", () => {
		// Shot's entry first, the shotgun's own after it (M159).
		expect(animationNames({ category: "pumpActionShotgun" }, { shot: true })).toEqual([`${LABEL_PREFIX} Shotgun (shot)`, `${LABEL_PREFIX} Shotgun`]);
		expect(animationNames({ category: "pumpActionShotgun" }, { ammo: "rockSalt" })[0]).toBe(`${LABEL_PREFIX} Shotgun (shot)`);
		expect(animationNames({ category: "pumpActionShotgun" })).toEqual([`${LABEL_PREFIX} Shotgun`]);
		expect(animationNames({ category: "servicePistol" }, { shot: true })).toEqual([`${LABEL_PREFIX} Pistol`]);
		const shot = free.find((entry) => entry.label === `${LABEL_PREFIX} Shotgun (shot)`);
		expect(shot.primary.options).toMatchObject({ repeat: 4, randomOffset: true });
		expect(free.find((entry) => entry.label === `${LABEL_PREFIX} Shotgun`).primary.options.repeat).toBe(1);
	});

	it("tries a tracer's or flechette round's own entry before the gun's kind, and only for a gun (M159)", () => {
		expect(animationNames({ category: "assaultRifle" }, { ammo: "tracer" })).toEqual([`${LABEL_PREFIX} Tracer Round`, `${LABEL_PREFIX} Rifle`]);
		expect(animationNames({ category: "lightSmg" }, { ammo: "flechette" })[0]).toBe(`${LABEL_PREFIX} Flechette Round`);
		expect(animationNames({ category: "servicePistol" }, { ammo: "armorPiercing" })).toEqual([`${LABEL_PREFIX} Pistol`]);
		expect(animationNames({ category: "hurled", subCategory: "BW" }, { ammo: "tracer" })).toEqual([`${LABEL_PREFIX} Bow`]);
		const tracer = free.find((entry) => entry.label === `${LABEL_PREFIX} Tracer Round`);
		expect(tracer.primary.video).toMatchObject({ enableCustom: true, customPath: "jb2a.bullet.03.blue" });
	});
});

describe("presetEntries for M156's kinds", () => {
	const find = (list, label) => list.find((entry) => entry.label === `${LABEL_PREFIX} ${label}`);

	it("throws a knife past reach, and keeps a club's swing", () => {
		expect(find(free, "Knife").meleeSwitch.options.switchType).toBe("custom");
		expect(find(free, "Knife").meleeSwitch.video.animation).toBe("dagger");
		for (const label of ["Club", "Sword", "Axe", "Unarmed"]) expect(find(free, label).meleeSwitch.options.switchType, label).toBe("off");
		// The Patreon JB2A can throw an axe, a hammer and a spear.
		for (const label of ["Axe", "Hammer", "Spear"]) {
			expect(find(patreon, label).meleeSwitch.options.switchType, label).toBe("custom");
			expect(find(patreon, label).meleeSwitch.video.dbSection, label).toBe("range");
		}
	});

	it("flies a rocket as a missile, or a fire bolt where the installed JB2A has none", () => {
		expect(find(free, "Rocket Launcher").primary.video.customPath).toBe("jb2a.throwable.launch.missile.01.blue");
		const without = presetEntries({ patreon: false, hasPath: () => false });
		expect(find(without, "Rocket Launcher").primary.video).toMatchObject({ enableCustom: false, animation: "firebolt" });
		// Every custom path has somewhere to fall back to.
		for (const entry of without) expect(entry.primary.video.enableCustom, entry.label).toBe(false);
	});

	it("throws a Molotov as a flask, and keeps what each charge lets out where it lands, for M163", () => {
		expect(find(free, "Molotov").primary.video.animation).toBe("flask");
		expect(kindLook("smokeGrenade", { patreon: false }).secondary.customPath).toMatch(/^jb2a\.smoke\./);
		expect(kindLook("grenade", { patreon: false }).secondary.animation).toBe("explosion");
	});

	it("brings a boomerang back", () => {
		expect(find(free, "Boomerang").primary.options.isReturning).toBe(true);
		expect(find(patreon, "Boomerang").primary.video.animation).toBe("chakram");
	});
});

describe("the effect catalogue", () => {
	it("gives every kind a free JB2A Sequencer path", () => {
		for (const kind of EFFECT_KINDS) expect(inFreeJb2a(EFFECT_ROWS[kind].path), `${kind}: ${EFFECT_ROWS[kind].path}`).toBe(true);
	});

	it("names only custom paths the free JB2A has, in every section", () => {
		const paths = Object.values(EFFECT_ROWS).flatMap((row) => [row.free, row.patreon, row.fallback, row.secondary, row.thrown?.free, row.thrown?.patreon])
			.filter((part) => part?.enableCustom).map((part) => part.customPath);
		for (const path of paths) expect(inFreeJb2a(path), path).toBe(true);
	});

	it("keeps no kind's free clip to the Patreon JB2A", () => {
		const patreonOnly = ["grenade", "grenadelaunch", "quarterstaff", "dart", "boulder", "chakram", "javelin"];
		for (const kind of EFFECT_KINDS) expect(patreonOnly, kind).not.toContain(EFFECT_ROWS[kind].free.animation);
	});
});

describe("planPresetReset (M161)", () => {
	const shipped = [
		{ id: "new-1", label: `${LABEL_PREFIX} Pistol`, menu: "range", primary: { video: { color: "orange" } } },
		{ id: "new-2", label: `${LABEL_PREFIX} Knife`, menu: "melee", primary: { video: { color: "white" } } }
	];

	it("puts back an edited entry, keeping its id, brings back a deleted one, and leaves the GC's own", () => {
		const edited = { id: "kept", label: `${LABEL_PREFIX} Pistol`, menu: "range", primary: { video: { color: "green" } } };
		const own = { id: "gc", label: "Crossbow", menu: "range" };
		const plan = planPresetReset({ menus: { range: [own, edited], melee: [] }, shipped });
		expect(plan.menus.range).toEqual([own, { ...shipped[0], id: "kept" }]);
		expect(plan.menus.melee).toEqual([shipped[1]]);
		expect(plan.replaced).toEqual([`${LABEL_PREFIX} Pistol`]);
		expect(plan.added).toEqual([`${LABEL_PREFIX} Knife`]);
		expect(plan.labels).toEqual(shipped.map((entry) => entry.label));
	});
});

describe("a gadget's attack by its damage type (M162)", () => {
	it("fires a laser as a beam and electricity as an arc, and anything else as a round (p281)", () => {
		expect(weaponKind({ category: "gadget", damage: "3d6 laser" })).toBe("laser");
		expect(weaponKind({ category: "gadget", damage: "2d6 electric" })).toBe("electric");
		expect(weaponKind({ category: "gadget", damage: "3d6" })).toBe("pistol");
		expect(weaponKind({ category: "servicePistol", damage: "2d6 laser" })).toBe("pistol");
	});
});
