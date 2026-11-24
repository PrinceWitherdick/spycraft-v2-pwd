/**
 * What each kind of weapon looks like when it attacks: one row per kind, holding both the Automated Animations
 * database key its A-A entry plays (module/rules/animation-preset.js builds the entries from these rows) and the
 * Sequencer path the system plays itself without A-A (M163). One table, so the two setups can't drift apart.
 * Pure data, no Foundry globals.
 *
 * A row's `free` clip is from A-A's free JB2A database; `patreon`, where the Patreon JB2A has better, from its own.
 * A clip with a custom path names a Sequencer path instead; when the installed JB2A lacks it, the row's `fallback`
 * plays. `path` is the free JB2A's Sequencer path for the same look (tests/fixtures/jb2a-free-paths.json).
 */

/**
 * A JB2A animation as A-A's database names it.
 * @param {string} dbSection
 * @param {string} menuType
 * @param {string} animation
 * @param {string} variant
 * @param {string} color
 * @returns {object}
 */
export const clip = (dbSection, menuType, animation, variant, color) => ({ dbSection, menuType, animation, variant, color, enableCustom: false, customPath: "" });

/** The database keys a custom path keeps under it, so A-A's menu still shows a valid pick, by section. */
const CUSTOM_BASE = {
	range: () => clip("range", "weapon", "bullet", "1", "orange"),
	melee: () => clip("melee", "weapon", "sword", "01", "white"),
	static: () => clip("static", "generic", "explosion", "01", "orange")
};

/**
 * A Sequencer path A-A plays in place of a database pick.
 * @param {"range"|"melee"|"static"} dbSection
 * @param {string} path
 * @returns {object}
 */
export const custom = (dbSection, path) => ({ ...CUSTOM_BASE[dbSection](), enableCustom: true, customPath: path });

/** The explosion a launched or thrown charge ends in; the free and Patreon JB2A both have it. */
export const EXPLOSION = clip("static", "generic", "explosion", "01", "orange");

/** What a smoke or gas grenade lets out where it lands, and a flash/bang's flash. */
const SMOKE_PUFF = custom("static", "jb2a.smoke.puff.centered.grey");
const FLASH = custom("static", "jb2a.explosion.04.blue");
const FIRE_BURST = custom("static", "jb2a.explosion.side_fracture.flask.01");

const bullet = (variant) => clip("range", "weapon", "bullet", variant, "orange");
const thrownDagger = () => clip("range", "weapon", "dagger", "01", "white");
const bomb = () => clip("range", "weapon", "bomb", "01", "black");
const flask = () => clip("range", "weapon", "flask", "01", "orange");
const bolt = () => clip("range", "weapon", "bolt", "physical", "orange");
const patreonRange = (animation, variant = "01", color = "white") => clip("range", "weapon", animation, variant, color);
const meleeWeapon = (animation, variant = "01") => clip("melee", "weapon", animation, variant, "white");

/**
 * @typedef {object} EffectRow
 * @property {string} label       The A-A entry's label after the system's prefix.
 * @property {"range"|"melee"|"ontoken"} menu A-A's menu.
 * @property {object} free        The clip with the free JB2A.
 * @property {object} [patreon]   The clip with the Patreon JB2A, where it has better.
 * @property {object} [fallback]  What plays when a custom path isn't in the installed JB2A.
 * @property {string} path        The free JB2A's Sequencer path for the same look.
 * @property {object} [options]   The primary section's options past A-A's defaults.
 * @property {object} [secondary] What plays where a launched or thrown charge lands.
 * @property {{free?: object, patreon?: object}} [thrown] A melee weapon's throw past reach; none keeps the swing.
 */

/** @type {Readonly<Record<string, EffectRow>>} */
export const EFFECT_ROWS = Object.freeze({
	// Firearms.
	pistol: { label: "Pistol", menu: "range", free: bullet("1"), path: "jb2a.bullet.01.orange" },
	smg: { label: "SMG", menu: "range", free: bullet("1"), path: "jb2a.bullet.01.orange" },
	rifle: { label: "Rifle", menu: "range", free: bullet("2"), path: "jb2a.bullet.02.orange" },
	sniperRifle: {
		label: "Sniper Rifle", menu: "range", free: clip("range", "weapon", "snipe", "01", "blue"), patreon: clip("range", "weapon", "snipe", "01", "orange"),
		path: "jb2a.bullet.Snipe.blue"
	},
	// A slug is one heavy round; shot, a spread of small ones (the round loaded decides, module/rules/ammo.js).
	shotgun: { label: "Shotgun", menu: "range", free: bullet("2"), path: "jb2a.bullet.02.orange" },
	shotgunShot: {
		label: "Shotgun (shot)", menu: "range", free: bullet("1"), path: "jb2a.bullet.01.orange",
		options: { repeat: 4, repeatDelay: 30, randomOffset: true }
	},
	machineGun: { label: "Machine Gun", menu: "range", free: bullet("2"), path: "jb2a.bullet.02.orange", options: { repeat: 3, repeatDelay: 120 } },
	// Dart guns, blowguns and darts: the Patreon JB2A's dart, the free one's bolt.
	dart: { label: "Dart", menu: "range", free: bolt(), patreon: patreonRange("dart"), path: "jb2a.bolt.physical.orange" },
	flamethrower: {
		label: "Flamethrower", menu: "range", free: custom("range", "jb2a.fire_jet.orange"), fallback: clip("range", "spell", "firebolt", "01", "orange"),
		path: "jb2a.fire_jet.orange"
	},
	grenadeLauncher: {
		label: "Grenade Launcher", menu: "range", free: bomb(), patreon: clip("range", "weapon", "grenadelaunch", "01", "green"),
		path: "jb2a.throwable.throw.bomb.01.black", secondary: EXPLOSION
	},
	// A rocket or missile; a fire bolt where the installed JB2A has no missile.
	rocketLauncher: {
		label: "Rocket Launcher", menu: "range", free: custom("range", "jb2a.throwable.launch.missile.01.blue"),
		fallback: clip("range", "spell", "firebolt", "01", "orange"), path: "jb2a.throwable.launch.missile.01.blue", secondary: EXPLOSION
	},
	artillery: {
		label: "Artillery", menu: "range", free: clip("range", "weapon", "cannonball", "01", "black"), path: "jb2a.throwable.launch.cannon_ball.01.black",
		secondary: EXPLOSION
	},
	explosive: { label: "Explosive", menu: "ontoken", free: EXPLOSION, path: "jb2a.explosion.01.orange", options: { size: 2 } },

	// Grenades and bombs, by what they do where they land (M157 draws the blast itself).
	grenade: {
		label: "Grenade", menu: "range", free: bomb(), patreon: patreonRange("grenade", "01", "green"), path: "jb2a.throwable.throw.bomb.01.black",
		secondary: EXPLOSION
	},
	flashbang: {
		label: "Flash-Bang", menu: "range", free: bomb(), patreon: patreonRange("grenade", "02", "blackyellow"), path: "jb2a.throwable.throw.bomb.01.black",
		secondary: FLASH
	},
	smokeGrenade: {
		label: "Smoke Grenade", menu: "range", free: bomb(), patreon: patreonRange("grenade", "03", "blackblue"), path: "jb2a.throwable.throw.bomb.01.black",
		secondary: SMOKE_PUFF
	},
	gasGrenade: {
		label: "Gas Grenade", menu: "range", free: bomb(), patreon: patreonRange("grenade", "03", "blackblue"), path: "jb2a.throwable.throw.bomb.01.black",
		secondary: SMOKE_PUFF
	},
	incendiaryGrenade: {
		label: "Incendiary Grenade", menu: "range", free: bomb(), patreon: patreonRange("grenade", "01", "green"), path: "jb2a.throwable.throw.bomb.01.black",
		secondary: FIRE_BURST
	},
	molotov: { label: "Molotov", menu: "range", free: flask(), path: "jb2a.throwable.throw.flask.01.orange", secondary: FIRE_BURST },
	pipeBomb: { label: "Pipe Bomb", menu: "range", free: bomb(), path: "jb2a.throwable.throw.bomb.01.black", secondary: EXPLOSION },

	// Hurled weapons.
	thrown: { label: "Thrown Weapon", menu: "range", free: thrownDagger(), path: "jb2a.dagger.throw.01.white" },
	bow: { label: "Bow", menu: "range", free: clip("range", "weapon", "arrow", "regular", "regular"), path: "jb2a.arrow.physical.white.01" },
	crossbow: { label: "Crossbow", menu: "range", free: bolt(), path: "jb2a.bolt.physical.orange" },
	rock: {
		label: "Rock", menu: "range", free: custom("range", "jb2a.boulder.toss.02.01.stone.brown"), patreon: patreonRange("boulder"),
		fallback: thrownDagger(), path: "jb2a.boulder.toss.02.01.stone.brown"
	},
	// Comes back to the thrower: the Patreon JB2A's chakram, the free one's dagger.
	boomerang: {
		label: "Boomerang", menu: "range", free: thrownDagger(), patreon: patreonRange("chakram"), path: "jb2a.dagger.return.01.white",
		options: { isReturning: true }
	},
	javelin: { label: "Javelin", menu: "range", free: thrownDagger(), patreon: patreonRange("javelin"), path: "jb2a.dagger.throw.01.white" },
	throwingAxe: { label: "Throwing Axe", menu: "range", free: thrownDagger(), patreon: patreonRange("handaxe"), path: "jb2a.dagger.throw.01.white" },

	// Personal defense.
	spray: {
		label: "Spray", menu: "range", free: custom("range", "jb2a.breath_weapons.poison.cone.green"), fallback: bolt(),
		path: "jb2a.breath_weapons.poison.cone.green", options: { tint: true, tintColor: "#e8a33c" }
	},
	stunGun: {
		label: "Stun Gun", menu: "ontoken", free: custom("static", "jb2a.static_electricity.01.blue"), fallback: EXPLOSION,
		path: "jb2a.static_electricity.01.blue", options: { playOn: "target", size: 1 }
	},
	garrote: {
		label: "Garrote", menu: "ontoken", free: custom("static", "jb2a.impact.004.blue"), fallback: EXPLOSION, path: "jb2a.impact.004.blue",
		options: { playOn: "target", size: 0.6 }
	},

	// Melee weapons.
	knife: { label: "Knife", menu: "melee", free: meleeWeapon("dagger"), path: "jb2a.dagger.melee.02.white", thrown: { free: thrownDagger() } },
	sword: { label: "Sword", menu: "melee", free: meleeWeapon("sword"), path: "jb2a.sword.melee.01.white" },
	chainsaw: {
		label: "Chainsaw", menu: "melee", free: custom("melee", "jb2a.melee_generic.slash.01.orange"), fallback: meleeWeapon("greatsword"),
		path: "jb2a.melee_generic.slash.01.orange", options: { repeat: 3, repeatDelay: 120 }
	},
	scythe: {
		label: "Scythe", menu: "melee", free: custom("melee", "jb2a.melee_attack.05.scythe.01"), fallback: meleeWeapon("glaive"),
		path: "jb2a.melee_attack.05.scythe.01"
	},
	axe: { label: "Axe", menu: "melee", free: meleeWeapon("handaxe"), path: "jb2a.handaxe.melee.standard.white", thrown: { patreon: patreonRange("handaxe") } },
	club: { label: "Club", menu: "melee", free: meleeWeapon("club"), path: "jb2a.club.melee.01.white" },
	hammer: { label: "Hammer", menu: "melee", free: meleeWeapon("hammer"), path: "jb2a.hammer.melee.01.white", thrown: { patreon: patreonRange("hammer") } },
	// The free JB2A's quarterstaff is catalogued oddly in A-A's database; its great club swings the same way.
	staff: {
		label: "Staff", menu: "melee", free: meleeWeapon("greatclub"), patreon: meleeWeapon("quarterstaff"), path: "jb2a.quarterstaff.melee.01.white"
	},
	flail: { label: "Flail", menu: "melee", free: meleeWeapon("mace"), path: "jb2a.mace.melee.01.white" },
	// No JB2A has a whip; a swing's trail with no weapon in it reads as a lash.
	whip: {
		label: "Whip", menu: "melee", free: custom("melee", "jb2a.melee_attack.03.trail.01.01.blueyellow"), fallback: meleeWeapon("mace", "02"),
		path: "jb2a.melee_attack.03.trail.01.01.blueyellow"
	},
	spear: { label: "Spear", menu: "melee", free: meleeWeapon("spear"), path: "jb2a.spear.melee.01.white", thrown: { patreon: patreonRange("spear") } },
	polearm: { label: "Polearm", menu: "melee", free: meleeWeapon("halberd"), path: "jb2a.halberd.melee.01.white" },
	unarmed: { label: "Unarmed", menu: "melee", free: clip("melee", "weapon", "unarmedstrike", "physical", "blue"), path: "jb2a.unarmed_strike.physical.01.blue" }
});

/** The kinds. */
export const EFFECT_KINDS = Object.freeze(Object.keys(EFFECT_ROWS));

/**
 * A row's clip for the installed JB2A.
 * @param {object} clipFor A clip, or nothing.
 * @param {EffectRow} row
 * @param {(path: string) => boolean} hasPath Whether the installed JB2A has a Sequencer path.
 * @returns {object|null}
 */
export function usableClip(clipFor, row, hasPath) {
	if (!clipFor) return null;
	if (!clipFor.enableCustom || hasPath(clipFor.customPath)) return clipFor;
	return row.fallback ?? clipFor;
}

/**
 * A kind's look with the installed JB2A.
 * @param {string} kind
 * @param {object} options
 * @param {boolean} options.patreon Whether the Patreon JB2A is installed.
 * @param {(path: string) => boolean} [options.hasPath] Whether the installed JB2A has a Sequencer path.
 * @returns {{video: object, secondary: object|null, thrown: object|null}}
 */
export function kindLook(kind, { patreon, hasPath = () => true }) {
	const row = EFFECT_ROWS[kind];
	const pick = (pair) => (patreon && pair?.patreon) || pair?.free || null;
	return {
		video: usableClip(pick(row), row, hasPath),
		secondary: row.secondary ? (row.secondary.enableCustom && !hasPath(row.secondary.customPath) ? EXPLOSION : row.secondary) : null,
		thrown: pick(row.thrown)
	};
}
