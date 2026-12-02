/**
 * The Automated Animations entries the system ships (module/actions/animations.js):
 * one per kind of weapon, so a Glock 17, 9mm and a Colt M1911, .45 both
 * animate as pistols without an entry of their own. Pure data, no Foundry
 * globals.
 *
 * Each entry's label starts with LABEL_PREFIX, which no weapon's name
 * contains; a weapon reaches its entry only through the names
 * animationNames() gives A-A, after its own name has had the first chance.
 */

import { canonical } from "./canonical.js";
import { strafeHits } from "./combat.js";
import { EFFECT_KINDS, EFFECT_ROWS, ammoLook, clip, kindLook } from "./effect-catalogue.js";

/** Starts every label the system adds to A-A's menus. */
export const LABEL_PREFIX = "Spycraft";

/**
 * Bumped whenever the entries change. A world with an older set gets the new entries, and its older ones a GC hasn't
 * edited are replaced (planPresetUpdate).
 */
export const PRESET_VERSION = 6;

/** The version of A-A's menus (its SCHEMA_VERSION, Automated Animations 7.0.0) these entries were written for. */
export const AA_SCHEMA_VERSION = 5;

/** Personal weapon categories (WEAPON_CATEGORIES, module/rules/weapons.js) by the kind they animate as. */
const CATEGORY_KINDS = Object.freeze({
	backupPistol: "pistol",
	holdoutPistol: "pistol",
	servicePistol: "pistol",
	serviceRevolver: "pistol",
	backupRevolver: "pistol",
	huntingRevolver: "pistol",
	lightSmg: "smg",
	heavySmg: "smg",
	semiAutoRifle: "rifle",
	assaultRifle: "rifle",
	boltActionRifle: "sniperRifle",
	breakActionShotgun: "shotgun",
	pumpActionShotgun: "shotgun",
	semiAutoShotgun: "shotgun",
	saw: "machineGun",
	gpmg: "machineGun",
	hmg: "machineGun",
	flamethrower: "flamethrower",
	explosive: "explosive",
	mortar: "artillery",
	grenadeLauncher: "grenadeLauncher",
	missileLauncher: "rocketLauncher",
	rocketLauncher: "rocketLauncher",
	unarmed: "unarmed",
	// A gadget's Attack Mechanism (p281) fires like a gun.
	gadget: "pistol"
});

/** Melee and hurled sub-categories (p227) by kind. */
const SUB_CATEGORY_KINDS = Object.freeze({
	KN: "knife",
	SW: "sword",
	AX: "axe",
	CL: "club",
	HM: "hammer",
	ST: "staff",
	FL: "flail",
	WP: "whip",
	SP: "spear",
	PA: "polearm",
	// Personal defense: knuckles and punch gloves land like a blow; sprays, stun guns and garrotes name their own kind.
	PD: "unarmed",
	BW: "bow",
	TW: "thrown",
	HG: "grenade",
	MG: "grenade"
});

/** A melee or hurled weapon with no sub-category, by its category. */
const MELEE_FALLBACK = Object.freeze({
	blunt: "club",
	exoticBlunt: "club",
	edged: "sword",
	exoticEdged: "sword",
	hurled: "thrown",
	exoticHurled: "thrown"
});

/** Vehicle weapon types (VEHICLE_WEAPON_TYPES, module/rules/weapons.js) by kind. */
const VEHICLE_KINDS = Object.freeze({
	artillery: "artillery",
	cannon: "artillery",
	bomb: "explosive",
	torpedo: "explosive",
	flamethrower: "flamethrower",
	grenadeLauncher: "grenadeLauncher",
	machineGun: "machineGun",
	missileLauncher: "rocketLauncher",
	rocketLauncher: "rocketLauncher"
});

/**
 * A hurled grenade's or bomb's kind from what it does: fire, a flash, smoke, or a blast. Tear gas and concussion
 * grenades carry no data of their own that says so; tear gas names its kind (`system.animation`).
 * @param {{subCategory?: string, damage?: string, qualities?: string}} system
 * @returns {string}
 */
function charge(system) {
	const damage = String(system.damage ?? "").toLowerCase();
	if (/\bfire\b/.test(damage)) return system.subCategory === "MG" ? "molotov" : "incendiaryGrenade";
	if (/\bflash\b/.test(damage)) return "flashbang";
	if (/\bsmoke\b/i.test(system.qualities ?? "")) return "smokeGrenade";
	return system.subCategory === "MG" ? "pipeBomb" : "grenade";
}

/**
 * The kind a weapon animates as: its own `animation` key when it names one (set in the packs where the category
 * can't tell, a blowgun from a bola), else its category and sub-category.
 * @param {{category?: string, subCategory?: string, animation?: string, damage?: string, qualities?: string}|null|undefined} system
 *   A weapon's system data; null for unarmed.
 * @returns {string|null} A key of EFFECT_ROWS, or null for none.
 */
export function weaponKind(system) {
	if (!system) return "unarmed";
	if (system.animation && EFFECT_ROWS[system.animation]) return system.animation;
	const category = system.category ?? "";
	const sub = system.subCategory ?? "";
	if (category === "vehicle") return VEHICLE_KINDS[sub] ?? null;
	// A gadget's Attack Mechanism fires its damage type (p281; M162): a laser or an electric arc, else a gun's round.
	if (category === "gadget") {
		const damage = String(system.damage ?? "").toLowerCase();
		if (/\blaser\b/.test(damage)) return "laser";
		if (/\belectric\b/.test(damage)) return "electric";
	}
	if (category.endsWith("urled") && (sub === "HG" || sub === "MG")) return charge(system);
	return CATEGORY_KINDS[category] ?? SUB_CATEGORY_KINDS[sub] ?? MELEE_FALLBACK[category] ?? null;
}

/**
 * The kind a weapon animates as, and its round's look (M159): a shotgun's shot, a tracer's or flechette's own kind.
 * @param {{category?: string, subCategory?: string, animation?: string}|null|undefined} system
 * @param {{shot: boolean, ammo: string}} options As animationNames takes them.
 * @returns {{base: string|null, kind: string|null, round: object}} The weapon's own kind, and the one it plays as.
 */
export function attackKind(system, { shot, ammo }) {
	const base = weaponKind(system);
	const round = ammoLook(shot && ammo === "standard" ? "shot" : ammo, base);
	// Shot is a shotgun's alone.
	const kind = round.kind && (round.kind !== "shotgunShot" || base === "shotgun") ? round.kind : base;
	return { base, kind, round };
}

/**
 * The names A-A tries after a weapon's own: its kind's entry.
 * @param {{category?: string, subCategory?: string, animation?: string}|null|undefined} system
 * @param {object} [options]
 * @param {boolean} [options.shot=false] Whether the round fired is shot (module/rules/ammo.js), which a shotgun sprays.
 * @param {string} [options.ammo="standard"] The round loaded's kind (AMMO_KINDS): a tracer's or flechette's own entry
 *   comes first (M159, AMMO_LOOKS). After the weapon's own name, so a GC's entry for the weapon still wins.
 * @returns {string[]}
 */
export function animationNames(system, { shot = false, ammo = "standard" } = {}) {
	const { base, kind } = attackKind(system, { shot, ammo });
	return base ? [...new Set([kindLabel(kind), kindLabel(base)])] : [];
}

/**
 * @param {string} kind
 * @returns {string} The label of a kind's entry.
 */
const kindLabel = (kind) => `${LABEL_PREFIX} ${EFFECT_ROWS[kind].label}`;

// Every entry below has exactly the keys A-A 7's data models give it (src/data/entries.js and fields.js), with their
// defaults where we don't set them, so the menu opens and saves them unchanged. Colours are lower case, as Foundry's
// ColorField stores them.

const WHITE = "#ffffff";

const sound = () => ({ enable: false, file: "", delay: 0, startTime: 0, volume: 0.75, repeat: 1, repeatDelay: 250 });

/** A-A's default for a section that's switched off. */
const unusedClip = () => clip("static", "spell", "curewounds", "01", "blue");

const tint = () => ({ contrast: 0, hue: 0, saturate: 0, tint: false, tintColor: WHITE });

const extraOptions = () => ({
	...tint(), addTokenWidth: false, anchor: "0.5", delay: 0, elevation: 1000, fadeIn: 250, isMasked: false, isRadius: false, opacity: 1,
	playbackRate: 1, repeat: 1, size: 1, zIndex: 1
});

const SECTION_OPTIONS = {
	source: () => ({ ...extraOptions(), fadeOut: 500, isWait: true, persistent: false, repeatDelay: 1 }),
	secondary: () => ({ ...extraOptions(), fadeOut: 250, isWait: false, repeatDelay: 250, rotateSource: false, isRadius: true, size: 1.5 }),
	target: () => ({
		...extraOptions(), fadeOut: 250, isWait: false, persistent: false, repeatDelay: 250, rotateSource: false, unbindAlpha: false,
		unbindVisibility: false
	})
};

/**
 * @param {string} key "source", "secondary" or "target".
 * @param {object} [video]
 * @param {object} [options]
 */
const section = (key, video = null, options = {}) => ({
	enable: Boolean(video), video: video ?? unusedClip(), sound: sound(), options: { ...SECTION_OPTIONS[key](), ...options }
});

// Shots repeated for a burst keep A-A 6's quarter second between them; A-A 7's default of 1 ms fires them as one.
const common = () => ({ ...tint(), delay: 0, elevation: 1000, isWait: false, opacity: 1, playbackRate: 1, repeat: 1, repeatDelay: 250, zIndex: 1 });

const PRIMARY_OPTIONS = {
	melee: () => ({ ...common(), size: 1 }),
	range: () => ({ ...common(), animationSource: false, isReturning: false, onlyX: false, randomOffset: false, reverse: false }),
	ontoken: () => ({
		...common(), addTokenWidth: false, anchor: "0.5", fadeIn: 250, fadeOut: 500, isMasked: false, isRadius: false, persistent: false,
		playOn: "default", size: 1, unbindAlpha: false, unbindVisibility: false
	})
};

const motionSide = (type, extra = {}) => ({
	enable: false, type, strength: 5, distance: 0.5, color: "#ff0000", scale: 1.2, height: 10, opacity: 0.2, duration: 500, delay: 0, ...extra
});

const levels3d = () => ({
	enable: false,
	type: "explosion",
	data: {},
	tokens: { enable: false, source: false, sourceType: "twirl", sourcePlay: "both", target: false, targetType: "shake", targetPlay: "both" },
	secondary: { enable: false, data: {} },
	sound: sound()
});

/**
 * One kind's A-A entry, without the `id` A-A gives it.
 * @param {string} kind
 * @param {boolean} patreon
 * @param {(path: string) => boolean} hasPath
 * @returns {object}
 */
function entry(kind, patreon, hasPath) {
	const { menu, options = {} } = EFFECT_ROWS[kind];
	const look = kindLook(kind, { patreon, hasPath });
	return {
		label: kindLabel(kind),
		menu,
		macro: { enable: false, name: "", args: "", playWhen: "0" },
		soundOnly: { sound: sound() },
		advanced: { exactMatch: false, excludedTerms: [], excludedType: { enabled: false, path: "", property: "" } },
		motion: { source: motionSide("lunge"), target: motionSide("shake", { onlyOnHit: true }) },
		screenShake: { enable: false, strength: 20, duration: 250, delay: 0 },
		metaData: { name: LABEL_PREFIX, version: PRESET_VERSION },
		primary: { video: look.video, sound: sound(), options: { ...PRIMARY_OPTIONS[menu](), ...options } },
		source: section("source"),
		// A launched or thrown charge goes off where its blast's Region goes down, which the system draws itself
		// (module/actions/effects.js, M157), sized to the blast; A-A's explosion on arrival would be a second one.
		secondary: section("secondary"),
		target: section("target"),
		...(menu === "melee" ? {
			// Past reach, a weapon that can be thrown flies at the target as itself; any other keeps its swing, so a club
			// never turns into an arrow.
			meleeSwitch: {
				video: look.thrown ?? clip("range", "weapon", "arrow", "regular", "regular"), sound: sound(),
				options: { detect: "automatic", range: 2, isReturning: false, switchType: look.thrown ? "custom" : "off" }
			}
		} : {}),
		levels3d: levels3d()
	};
}

/**
 * The system's entries, one per kind.
 * @param {object} options
 * @param {boolean} options.patreon Whether the Patreon JB2A is installed.
 * @param {(path: string) => boolean} [options.hasPath] Whether the installed JB2A has a Sequencer path; a custom
 *   path it lacks gives way to the row's fallback.
 * @returns {object[]}
 */
export function presetEntries({ patreon, hasPath = () => true }) {
	return EFFECT_KINDS.map((kind) => entry(kind, patreon, hasPath));
}

/** The menus the system's entries go in. */
export const PRESET_MENUS = Object.freeze(["melee", "range", "ontoken"]);

/** How A-A compares labels: without spaces, in lower case. */
const rinse = (label) => String(label ?? "").replace(/\s+/g, "").toLowerCase();

/**
 * A short hash of what an entry plays, leaving out its `id` and `metaData`, which A-A and the system set; two entries
 * with the same hash are the same entry. cyrb53, as hex.
 * @param {object} entry
 * @returns {string}
 */
export function entryHash(entry) {
	const { id: _id, metaData: _meta, ...rest } = entry ?? {};
	const text = canonical(rest);
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let index = 0; index < text.length; index++) {
		const code = text.charCodeAt(index);
		h1 = Math.imul(h1 ^ code, 2654435761);
		h2 = Math.imul(h2 ^ code, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/**
 * What the system has put in A-A's menus, from its two settings: the number version 1 kept, and the record since.
 * @param {number|undefined} legacy The old `animationPreset` setting: the version installed, 0 for none.
 * @param {{version?: number, labels?: string[]}|undefined} stored The `animationEntries` setting.
 * @param {string[]} v1Labels The labels version 1 added.
 * @returns {{version: number, labels: string[]}}
 */
export function installedPreset(legacy, stored, v1Labels) {
	if (stored?.version > 0) return { version: stored.version, labels: [...(stored.labels ?? [])] };
	// Version 1 added every label it had; any now missing a GC deleted.
	if (legacy >= 1) return { version: legacy, labels: [...v1Labels] };
	return { version: 0, labels: [] };
}

/**
 * How to bring A-A's menus up to the shipped entries. Each shipped entry is added when its label is missing and
 * the system never added it (one a GC deleted stays deleted). One already there is replaced when it's the system's,
 * from an older set, and unchanged from what that set shipped; one a GC edited, or made themselves, is left alone.
 * @param {object} options
 * @param {Record<string, object[]>} options.menus A-A's menus now, by name (PRESET_MENUS at least).
 * @param {{version: number, labels: string[]}} options.installed installedPreset's record.
 * @param {object[]} options.shipped The entries to ship (presetEntries), each as A-A will store it.
 * @param {Set<string>} options.v1Hashes The hashes of version 1's entries as A-A stored them (they carry none).
 * @returns {{menus: Record<string, object[]>, labels: string[], added: string[], replaced: string[]}} The menus that
 *   change, whole; the labels to record; and what was added and replaced.
 */
export function planPresetUpdate({ menus, installed, shipped, v1Hashes }) {
	const deleted = new Set(installed.labels.map(rinse));
	const next = Object.fromEntries(Object.entries(menus).map(([menu, entries]) => [menu, [...(entries ?? [])]]));
	const touched = new Set();
	const added = [];
	const replaced = [];
	const labels = new Set(installed.labels);
	for (const item of shipped) {
		const menu = (next[item.menu] ??= []);
		const index = menu.findIndex((entry) => rinse(entry.label) === rinse(item.label));
		const found = menu[index];
		if (found) {
			labels.add(item.label);
			const meta = found.metaData ?? {};
			const hash = entryHash(found);
			const unchanged = meta.hash ? meta.hash === hash : v1Hashes.has(hash);
			if (meta.name !== LABEL_PREFIX || !((meta.version ?? 0) < PRESET_VERSION) || !unchanged) continue;
			menu[index] = { ...item, id: found.id ?? item.id };
			replaced.push(item.label);
		} else {
			if (deleted.has(rinse(item.label))) continue;
			menu.push(item);
			added.push(item.label);
			labels.add(item.label);
		}
		touched.add(item.menu);
	}
	return { menus: Object.fromEntries([...touched].map((menu) => [menu, next[menu]])), labels: [...labels], added, replaced };
}

/**
 * How to put back the system's entries as shipped, which the GC asks for (M161): each shipped entry replaces the one
 * under its label, whoever made or edited it, keeping its id, and one the GC deleted comes back. Other entries stay.
 * @param {object} options
 * @param {Record<string, object[]>} options.menus A-A's menus now, by name.
 * @param {object[]} options.shipped The entries to ship (presetEntries), each as A-A will store it.
 * @returns {{menus: Record<string, object[]>, labels: string[], replaced: string[], added: string[]}}
 */
export function planPresetReset({ menus, shipped }) {
	const next = Object.fromEntries(Object.entries(menus).map(([menu, entries]) => [menu, [...(entries ?? [])]]));
	const touched = new Set();
	const replaced = [];
	const added = [];
	for (const item of shipped) {
		const menu = (next[item.menu] ??= []);
		const index = menu.findIndex((entry) => rinse(entry.label) === rinse(item.label));
		if (index >= 0) {
			menu[index] = { ...item, id: menu[index].id ?? item.id };
			replaced.push(item.label);
		} else {
			menu.push(item);
			added.push(item.label);
		}
		touched.add(item.menu);
	}
	return { menus: Object.fromEntries([...touched].map((menu) => [menu, next[menu]])), labels: shipped.map((item) => item.label), replaced, added };
}

/**
 * Stamp an entry with the system's mark and the hash of what it plays, once A-A has filled it in.
 * @param {object} entry
 * @returns {object}
 */
export const stampEntry = (entry) => ({ ...entry, metaData: { name: LABEL_PREFIX, version: PRESET_VERSION, hash: entryHash(entry) } });

/**
 * The uuids of the actors an attack card hit, for A-A's misses (`hitTargets`): each Strafe target its one result
 * beat (p363), or the one target when the attack succeeded. A card with no roll to miss (a held check, a note) hits.
 * @param {object|null} state The attack card's state (cardState).
 * @param {{success?: boolean, result?: number}|null} outcome cardOutcome of it.
 * @returns {string[]|null} null when everything aimed at counts as hit.
 */
export function hitUuids(state, outcome) {
	const attack = state?.attack;
	if (!attack || !outcome) return null;
	if (attack.targets?.length) {
		const hits = strafeHits(outcome.result, attack.targets, { gatling: attack.gatling, step: attack.strafeStep ?? undefined });
		return attack.targets.filter((_, index) => hits[index]?.hit).map((target) => target.uuid);
	}
	return outcome.success && attack.target?.uuid ? [attack.target.uuid] : [];
}
