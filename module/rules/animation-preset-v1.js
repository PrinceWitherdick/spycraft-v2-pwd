/**
 * Version 1 of the system's Automated Animations entries, frozen as they shipped, so the updater
 * (module/actions/animations.js) can tell a version 1 entry a GC hasn't edited from one they have. Never change this
 * file: a world that installed version 1 holds exactly what it builds (after A-A's readEntry filled it in).
 * Pure data, no Foundry globals.
 */

const LABEL_PREFIX = "Spycraft";
const PRESET_VERSION = 1;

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

const ANIMATION_KINDS = Object.keys(KINDS);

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
		label: `${LABEL_PREFIX} ${KINDS[kind].label}`,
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
 * Version 1's entries, as presetMenu built them.
 * @param {boolean} patreon Whether the Patreon JB2A was installed.
 * @returns {object[]}
 */
export function v1Entries(patreon) {
	return ANIMATION_KINDS.map((kind) => entry(kind, patreon));
}
