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

/** Starts every label the system adds to A-A's menus. */
export const LABEL_PREFIX = "Spycraft";

/** Bumped when entries are added, so a world that has the old set gets the new ones (existing labels are kept). */
export const PRESET_VERSION = 1;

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

// The pieces below copy the shape A-A's menu gives a new entry, so the menu can open and edit these.

const sound = () => ({ enable: false, delay: 0, file: undefined, repeat: 1, repeatDelay: 250, startTime: 0, volume: 0.75 });

/** What A-A's menu puts in a section that's switched off. */
const unusedClip = () => clip("static", "spell", "curewounds", "01", "blue");

const levels3d = () => {
	const particles = {
		alpha: undefined, color01: "#FFFFFF", color02: "#FFFFFF", emittersize: undefined, gravity: undefined, life: undefined,
		mass: undefined, rate: undefined, scale: undefined, speed: undefined, spritePath: "modules/levels-3d-preview/assets/particles/dust.png"
	};
	return {
		type: "explosion",
		data: { ...particles, arc: undefined, delay: undefined, repeat: undefined },
		sound: { enable: false },
		secondary: { enable: false, data: particles }
	};
};

const effectOptions = (extra = {}) => ({
	addTokenWidth: false, anchor: "0.5", contrast: 0, delay: 0, elevation: 1000, fadeIn: 250, fadeOut: 500, isMasked: false,
	isRadius: false, opacity: 1, repeat: 1, repeatDelay: 250, saturate: 0, size: 1, tint: false, tintColor: "#FFFFFF", zIndex: 1, ...extra
});

const PRIMARY_OPTIONS = {
	melee: () => ({
		contrast: 0, delay: 0, elevation: 1000, isWait: false, opacity: 1, playbackRate: 1, repeat: 1, repeatDelay: 250, saturate: 0, size: 1,
		tint: false, tintColor: "#FFFFFF", zIndex: 1
	}),
	range: () => ({
		contrast: 0, delay: 0, elevation: 1000, isReturning: false, isWait: false, onlyX: false, opacity: 1, playbackRate: 1, repeat: 1,
		repeatDelay: 250, saturate: 0, tint: false, tintColor: "#FFFFFF", zIndex: 1
	}),
	ontoken: () => effectOptions({ isWait: false, persistent: false, playbackRate: 1, playOn: "default", unbindAlpha: false, unbindVisibility: false })
};

/**
 * One kind's A-A entry.
 * @param {string} kind
 * @param {boolean} patreon
 * @returns {object}
 */
function entry(kind, patreon) {
	const { menu, video, options = {}, explodes = false } = KINDS[kind];
	return {
		label: kindLabel(kind),
		levels3d: levels3d(),
		macro: { enable: false, name: undefined, args: undefined, playWhen: undefined },
		...(menu === "melee" ? {
			// A thrown knife switches to the ranged dagger past reach; A-A does that by the animation's name.
			meleeSwitch: { video: clip("range", "weapon", "arrow", "regular", "regular"), sound: sound(), options: { detect: "automatic", range: 2, returning: false, switchType: "on" } }
		} : {}),
		menu,
		metaData: { name: LABEL_PREFIX, version: PRESET_VERSION },
		primary: { video: video(patreon), sound: sound(), options: { ...PRIMARY_OPTIONS[menu](), ...options } },
		// A launched or thrown charge explodes where it lands.
		secondary: {
			enable: explodes,
			video: explodes ? EXPLOSION : unusedClip(),
			sound: sound(),
			options: effectOptions({ isRadius: true, isWait: false, size: 1.5 })
		},
		soundOnly: { sound: sound() },
		source: { enable: false, video: unusedClip(), sound: sound(), options: effectOptions({ isWait: true }) },
		target: { enable: false, video: unusedClip(), sound: sound(), options: effectOptions({ persistent: false, unbindAlpha: false, unbindVisibility: false }) }
	};
}

/**
 * The system's entries as an A-A menu export, for its AutorecManager.mergeMenus.
 * @param {object} options
 * @param {boolean} options.patreon Whether the Patreon JB2A is installed.
 * @param {number} options.version The version of A-A's menus now.
 * @returns {object}
 */
export function presetMenu({ patreon, version }) {
	const menu = { melee: [], range: [], ontoken: [], templatefx: [], aura: [], preset: [], aefx: [], version };
	for (const kind of ANIMATION_KINDS) menu[KINDS[kind].menu].push(entry(kind, patreon));
	return menu;
}
