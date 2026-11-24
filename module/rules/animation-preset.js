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

import { strafeHits } from "./combat.js";

/** Starts every label the system adds to A-A's menus. */
export const LABEL_PREFIX = "Spycraft";

/**
 * Bumped whenever the entries change. A world with an older set gets the new entries, and its older ones a GC hasn't
 * edited are replaced (planPresetUpdate).
 */
export const PRESET_VERSION = 2;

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
	// Personal defense: knuckles, garrotes, sprays and stun guns land like a blow.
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
 * The kind a weapon animates as.
 * @param {{category?: string, subCategory?: string}|null|undefined} system A weapon's system data; null for unarmed.
 * @returns {string|null} A key of KINDS, or null for none.
 */
export function weaponKind(system) {
	if (!system) return "unarmed";
	const category = system.category ?? "";
	const sub = system.subCategory ?? "";
	if (category === "vehicle") return VEHICLE_KINDS[sub] ?? null;
	return CATEGORY_KINDS[category] ?? SUB_CATEGORY_KINDS[sub] ?? MELEE_FALLBACK[category] ?? null;
}

/**
 * The names A-A tries after a weapon's own: its kind's entry.
 * @param {{category?: string, subCategory?: string}|null|undefined} system
 * @returns {string[]}
 */
export function animationNames(system) {
	const kind = weaponKind(system);
	return kind ? [kindLabel(kind)] : [];
}

/**
 * @param {string} kind
 * @returns {string} The label of a kind's entry.
 */
const kindLabel = (kind) => `${LABEL_PREFIX} ${KINDS[kind].label}`;

/**
 * A JB2A animation as A-A's database names it.
 * @param {string} dbSection
 * @param {string} menuType
 * @param {string} animation
 * @param {string} variant
 * @param {string} color
 */
const clip = (dbSection, menuType, animation, variant, color) => ({ dbSection, menuType, animation, variant, color, enableCustom: false, customPath: "" });

/** The explosion a launched or thrown charge ends in; the free and Patreon JB2A both have it. */
const EXPLOSION = clip("static", "generic", "explosion", "01", "orange");

/**
 * Each kind: its label, A-A menu, the animation (a function of whether the
 * Patreon JB2A is installed, where the free one lacks it), and any options
 * beyond the menu's defaults. Grenades and launched grenades are Patreon's
 * alone; the free JB2A throws a bomb instead.
 */
const KINDS = Object.freeze({
	pistol: { label: "Pistol", menu: "range", video: () => clip("range", "weapon", "bullet", "1", "orange") },
	smg: { label: "SMG", menu: "range", video: () => clip("range", "weapon", "bullet", "1", "orange") },
	rifle: { label: "Rifle", menu: "range", video: () => clip("range", "weapon", "bullet", "2", "orange") },
	sniperRifle: { label: "Sniper Rifle", menu: "range", video: (patreon) => clip("range", "weapon", "snipe", "01", patreon ? "orange" : "blue") },
	shotgun: { label: "Shotgun", menu: "range", video: () => clip("range", "weapon", "bullet", "2", "orange"), options: { repeat: 2, repeatDelay: 60 } },
	machineGun: { label: "Machine Gun", menu: "range", video: () => clip("range", "weapon", "bullet", "2", "orange"), options: { repeat: 3, repeatDelay: 120 } },
	flamethrower: {
		label: "Flamethrower", menu: "range",
		video: () => ({ ...clip("range", "weapon", "bullet", "1", "orange"), enableCustom: true, customPath: "jb2a.fire_jet.orange" })
	},
	grenadeLauncher: {
		label: "Grenade Launcher", menu: "range", explodes: true,
		video: (patreon) => (patreon ? clip("range", "weapon", "grenadelaunch", "01", "green") : clip("range", "weapon", "bomb", "01", "black"))
	},
	rocketLauncher: { label: "Rocket Launcher", menu: "range", explodes: true, video: () => clip("range", "spell", "firebolt", "01", "orange") },
	artillery: { label: "Artillery", menu: "range", explodes: true, video: () => clip("range", "weapon", "cannonball", "01", "black") },
	grenade: {
		label: "Grenade", menu: "range", explodes: true,
		video: (patreon) => (patreon ? clip("range", "weapon", "grenade", "01", "green") : clip("range", "weapon", "bomb", "01", "black"))
	},
	explosive: { label: "Explosive", menu: "ontoken", video: () => EXPLOSION, options: { size: 2 } },
	thrown: { label: "Thrown Weapon", menu: "range", video: () => clip("range", "weapon", "dagger", "01", "white") },
	bow: { label: "Bow", menu: "range", video: () => clip("range", "weapon", "arrow", "regular", "regular") },
	knife: { label: "Knife", menu: "melee", video: () => clip("melee", "weapon", "dagger", "01", "white") },
	sword: { label: "Sword", menu: "melee", video: () => clip("melee", "weapon", "sword", "01", "white") },
	axe: { label: "Axe", menu: "melee", video: () => clip("melee", "weapon", "handaxe", "01", "white") },
	club: { label: "Club", menu: "melee", video: () => clip("melee", "weapon", "club", "01", "white") },
	hammer: { label: "Hammer", menu: "melee", video: () => clip("melee", "weapon", "hammer", "01", "white") },
	// The free JB2A's quarterstaff is catalogued oddly in A-A's database; its great club swings the same way.
	staff: {
		label: "Staff", menu: "melee",
		video: (patreon) => (patreon ? clip("melee", "weapon", "quarterstaff", "01", "white") : clip("melee", "weapon", "greatclub", "01", "white"))
	},
	flail: { label: "Flail", menu: "melee", video: () => clip("melee", "weapon", "mace", "01", "white") },
	whip: { label: "Whip", menu: "melee", video: () => clip("melee", "weapon", "mace", "02", "white") },
	spear: { label: "Spear", menu: "melee", video: () => clip("melee", "weapon", "spear", "01", "white") },
	polearm: { label: "Polearm", menu: "melee", video: () => clip("melee", "weapon", "halberd", "01", "white") },
	unarmed: { label: "Unarmed", menu: "melee", video: () => clip("melee", "weapon", "unarmedstrike", "physical", "blue") }
});

/** The kinds, for tests. */
export const ANIMATION_KINDS = Object.freeze(Object.keys(KINDS));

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
 * @returns {object}
 */
function entry(kind, patreon) {
	const { menu, video, options = {}, explodes = false } = KINDS[kind];
	return {
		label: kindLabel(kind),
		menu,
		macro: { enable: false, name: "", args: "", playWhen: "0" },
		soundOnly: { sound: sound() },
		advanced: { exactMatch: false, excludedTerms: [], excludedType: { enabled: false, path: "", property: "" } },
		motion: { source: motionSide("lunge"), target: motionSide("shake", { onlyOnHit: true }) },
		screenShake: { enable: false, strength: 20, duration: 250, delay: 0 },
		metaData: { name: LABEL_PREFIX, version: PRESET_VERSION },
		primary: { video: video(patreon), sound: sound(), options: { ...PRIMARY_OPTIONS[menu](), ...options } },
		source: section("source"),
		// A launched or thrown charge explodes where it lands.
		secondary: section("secondary", explodes ? EXPLOSION : null),
		target: section("target"),
		...(menu === "melee" ? {
			// A thrown knife switches to the ranged dagger past reach; A-A does that by the animation's name.
			meleeSwitch: {
				video: clip("range", "weapon", "arrow", "regular", "regular"), sound: sound(),
				options: { detect: "automatic", range: 2, isReturning: false, switchType: "on" }
			}
		} : {}),
		levels3d: levels3d()
	};
}

/**
 * The system's entries, one per kind.
 * @param {object} options
 * @param {boolean} options.patreon Whether the Patreon JB2A is installed.
 * @returns {object[]}
 */
export function presetEntries({ patreon }) {
	return ANIMATION_KINDS.map((kind) => entry(kind, patreon));
}

/** The menus the system's entries go in. */
export const PRESET_MENUS = Object.freeze(["melee", "range", "ontoken"]);

/** How A-A compares labels: without spaces, in lower case. */
const rinse = (label) => String(label ?? "").replace(/\s+/g, "").toLowerCase();

/**
 * @param {*} value
 * @returns {string} JSON with every object's keys sorted and undefined values left out.
 */
function canonical(value) {
	if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? "null" : canonical(item))).join(",")}]`;
	if (value && typeof value === "object") {
		const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
		return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
	}
	return JSON.stringify(value) ?? "null";
}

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
