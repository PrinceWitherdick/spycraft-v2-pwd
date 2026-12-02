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
 * @property {boolean} [round]    A round's look rather than a weapon's (M159): no weapon is of this kind.
 * @property {"range"|"melee"|"ontoken"} menu A-A's menu.
 * @property {object} free        The clip with the free JB2A.
 * @property {object} [patreon]   The clip with the Patreon JB2A, where it has better.
 * @property {object} [fallback]  What plays when a custom path isn't in the installed JB2A.
 * @property {string} path        The free JB2A's Sequencer path for the same look.
 * @property {object} [options]   The primary section's options past A-A's defaults.
 * @property {object} [secondary] What plays where a launched or thrown charge lands, when no blast Region is drawn there
 *   (M163; A-A's entries leave it off, since the system draws the blast where its Region goes down, M157).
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
		label: "Shotgun (shot)", spread: true, menu: "range", free: bullet("1"), path: "jb2a.bullet.01.orange",
		options: { repeat: 4, repeatDelay: 30, randomOffset: true }
	},
	machineGun: { label: "Machine Gun", menu: "range", free: bullet("2"), path: "jb2a.bullet.02.orange", options: { repeat: 3, repeatDelay: 120 } },
	// A gadget's Attack Mechanism by the damage type chosen (p281; M162): a laser's beam, electricity's arc.
	laser: { label: "Laser", menu: "range", free: custom("range", "jb2a.lasershot.red"), fallback: bullet("1"), path: "jb2a.lasershot.red" },
	electric: { label: "Electric Arc", menu: "range", free: custom("range", "jb2a.electric_arc.01"), fallback: bolt(), path: "jb2a.electric_arc.01" },
	// Rounds that change a gun's look whatever the gun (M159, AMMO_LOOKS): a tracer's bright track (p323), and flechette's
	// spread of darts (p322).
	tracerRound: {
		label: "Tracer Round", round: true, menu: "range", free: custom("range", "jb2a.bullet.03.blue"), fallback: bullet("1"), path: "jb2a.bullet.03.blue"
	},
	flechetteRound: {
		label: "Flechette Round", round: true, spread: true, menu: "range", free: bullet("1"), path: "jb2a.bullet.01.orange",
		options: { repeat: 3, repeatDelay: 30, randomOffset: true }
	},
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
	// A set charge's detonator: the blast itself goes off where its Region goes down (M157), sized to the charge.
	explosive: {
		label: "Explosive", menu: "ontoken", free: custom("static", "jb2a.impact.fire.01.orange"), fallback: EXPLOSION, path: "jb2a.impact.fire.01.orange",
		options: { size: 0.5 }
	},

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
	knife: {
		label: "Knife", menu: "melee", free: meleeWeapon("dagger"), path: "jb2a.dagger.melee.02.white", thrown: { free: thrownDagger() },
		thrownPath: "jb2a.dagger.throw.01.white"
	},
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
function usableClip(clipFor, row, hasPath) {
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

/* -------------------------------------------- */
/*  What the system draws itself (M157)          */
/* -------------------------------------------- */

// What A-A can't aim at or isn't told: a blast where its Region goes down, a cone along its Region, the shots that
// go into a square, and the fire, smoke and gas a blast leaves. module/actions/effects.js plays these with Sequencer
// and the free JB2A's paths (tests/fixtures/jb2a-free-paths.json), in either setup.

/**
 * A blast's size by its dice's highest roll, so a pipe bomb and a satchel charge differ in more than their radius.
 * A fragmentation grenade (4d10, p254) is small; a satchel charge (5d10) large; past 60, huge.
 */
const BLAST_SCALES = Object.freeze([
	{ scale: "small", upTo: 40 },
	{ scale: "large", upTo: 60 },
	{ scale: "huge", upTo: Infinity }
]);

/**
 * @param {number} maximum The blast's dice at their highest; its rolled damage when the dice aren't known.
 * @returns {"small"|"large"|"huge"}
 */
export function blastScale(maximum) {
	const most = Math.max(0, Number(maximum) || 0);
	return BLAST_SCALES.find((band) => most <= band.upTo).scale;
}

/** How hard a blast shakes the screen, by its scale; a small one doesn't. */
const SHAKE = Object.freeze({ small: 0, large: 8, huge: 16 });

/** What's left on the ground after a huge blast, and for how long, in ms. */
const SCORCH = Object.freeze({ path: "jb2a.scorched_earth.black", duration: 8000 });

/** A blast's picture by what it is. `flash` marks one that's only light, which a photosensitive viewer sees as smoke. */
export const BLAST_LOOKS = Object.freeze({
	explosion: { path: "jb2a.explosion.01.orange" },
	fire: { path: "jb2a.fireball.explosion.orange" },
	smoke: { path: "jb2a.smoke.puff.centered.grey" },
	gas: { path: "jb2a.smoke.puff.centered.grey", tint: "#c8d6a0" },
	flash: { path: "jb2a.explosion.04.blue", flash: true },
	// A cluster's bomblets: several small explosions across its radius.
	cluster: { path: "jb2a.explosion.01.orange", count: 6 }
});

/**
 * Which blast look an area is (module/actions/area.js attackArea): fire for one that leaves fire, a flash for a
 * flash/bang's light, else an explosion. Smoke and gas come from module/actions/hazards.js's clouds.
 * @param {{kind?: string, fire?: boolean}} area
 * @param {string[]} [types] The damage types.
 * @returns {string} A key of BLAST_LOOKS.
 */
export function blastLookKey(area, types = []) {
	if (area?.kind === "cluster") return "cluster";
	if (area?.fire || types.includes("fire")) return "fire";
	if (types.includes("flash")) return "flash";
	return "explosion";
}

/**
 * Everything a blast plays.
 * @param {object} input
 * @param {string} input.look A key of BLAST_LOOKS.
 * @param {number} input.maximum As for blastScale.
 * @param {boolean} [input.calm=false] The viewer wants no shaking or flashes (their setting, or photosensitive mode).
 * @returns {{path: string, tint: string|null, count: number, shake: number, scorch: {path: string, duration: number}|null}}
 */
export function blastPlan({ look, maximum, calm = false }) {
	const row = BLAST_LOOKS[look] ?? BLAST_LOOKS.explosion;
	// Light alone, for a viewer who wants none, is the smoke it leaves.
	const shown = calm && row.flash ? BLAST_LOOKS.smoke : row;
	const scale = blastScale(maximum);
	const explodes = look === "explosion" || look === "fire";
	return {
		path: shown.path,
		tint: shown.tint ?? null,
		count: shown.count ?? 1,
		shake: calm || !explodes ? 0 : SHAKE[scale],
		scorch: explodes && scale === "huge" ? { ...SCORCH } : null
	};
}

/**
 * How far a blast's picture reaches past Ground Zero's middle, in squares: Ground Zero is an increment across and
 * each ring adds an increment (p346), so the picture matches the shaded squares.
 * @param {number} increment Squares.
 * @param {number} rings The last ring it reaches.
 * @returns {number}
 */
export const blastReach = (increment, rings) => Math.max(0.5, Math.max(1, increment) * (Math.max(0, rings) + 0.5));

/** A cone's picture: fire as one jet, anything else (a beehive round, a directional mine) as a spray of rounds. */
export const CONE_LOOKS = Object.freeze({
	fire: { path: "jb2a.breath_weapons.fire.cone.orange.01", count: 1 },
	shrapnel: { path: "jb2a.bullet.01.orange", count: 7 }
});

/**
 * @param {string[]} [types] The cone's damage types.
 * @returns {string} A key of CONE_LOOKS.
 */
export const coneLookKey = (types = []) => (types.includes("fire") ? "fire" : "shrapnel");

/**
 * Where a cone's picture aims: one point at its far edge straight ahead for a single jet, or points spread evenly
 * across its 90° for a spray (p322).
 * @param {{x: number, y: number}} origin In pixels.
 * @param {number} rotation Degrees, as Foundry's cone shape takes it (0 east, clockwise on the canvas).
 * @param {number} length In pixels.
 * @param {number} count
 * @returns {{x: number, y: number}[]}
 */
export function conePoints(origin, rotation, length, count) {
	const total = Math.max(1, Math.trunc(count));
	return Array.from({ length: total }, (_, index) => {
		const angle = ((rotation + (total === 1 ? 0 : -45 + (90 * index) / (total - 1))) * Math.PI) / 180;
		return { x: origin.x + Math.cos(angle) * length, y: origin.y + Math.sin(angle) * length };
	});
}

/**
 * Points spread over a square or circle, for rounds fired into a zone and a cluster's bomblets. Given the same
 * random numbers, the same points.
 * @param {{x: number, y: number}} center In pixels.
 * @param {number} reach Half the square's side, or the circle's radius, in pixels.
 * @param {number} count
 * @param {() => number} [random=Math.random]
 * @returns {{x: number, y: number}[]}
 */
export function scatter(center, reach, count, random = Math.random) {
	return Array.from({ length: Math.max(0, Math.trunc(count)) }, () => {
		const angle = random() * Math.PI * 2;
		const distance = Math.sqrt(random()) * reach;
		return { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance };
	});
}

/**
 * The squares a Strafe sweeps between its targets (p363): for each pair of targets in a row, a point in each square
 * between them, spread evenly along the line.
 * @param {{point: {x: number, y: number}, square: number}[]} targets In the order strafed, each with the square it's in.
 * @returns {{x: number, y: number}[]}
 */
export function strafeGaps(targets) {
	const sorted = [...targets].sort((a, b) => a.square - b.square);
	const gaps = [];
	for (let index = 1; index < sorted.length; index++) {
		const from = sorted[index - 1];
		const to = sorted[index];
		const between = Math.max(0, Math.trunc(to.square - from.square) - 1);
		for (let step = 1; step <= between; step++) {
			const share = step / (between + 1);
			gaps.push({ x: from.point.x + (to.point.x - from.point.x) * share, y: from.point.y + (to.point.y - from.point.y) * share });
		}
	}
	return gaps;
}

/** The most rounds drawn going into a zone; Suppressive Fire's 5 (p363) are all shown. */
export const ZONE_ROUNDS = 5;

/** What a fire, smoke or gas Region shows while it lasts. */
export const LINGER_LOOKS = Object.freeze({
	fire: { path: "jb2a.flames.04.loop.orange", perSquare: true },
	smoke: { path: "jb2a.smoke.plumes_loop.01.grey", perSquare: false, opacity: 0.8 },
	gas: { path: "jb2a.fog_cloud.01.white", perSquare: false, opacity: 0.7, tint: "#c8d6a0" }
});

/**
 * Where a lingering effect plays on a Region: one in each square of a fire's rectangles, one across a cloud's circle.
 * Sizes are in squares.
 * @param {object[]} shapes The Region's shapes, in pixels.
 * @param {number} gridSize Pixels in a square.
 * @param {boolean} perSquare
 * @returns {{x: number, y: number, size: number}[]}
 */
export function lingerSpots(shapes, gridSize, perSquare) {
	const size = gridSize || 1;
	return (shapes ?? []).flatMap((shape) => {
		if (shape.type === "rectangle" && perSquare) {
			const spots = [];
			for (let x = shape.x; x < shape.x + shape.width - 1; x += size) {
				for (let y = shape.y; y < shape.y + shape.height - 1; y += size) spots.push({ x: x + size / 2, y: y + size / 2, size: 1 });
			}
			return spots;
		}
		if (shape.type === "rectangle") return [{ x: shape.x + shape.width / 2, y: shape.y + shape.height / 2, size: Math.max(shape.width, shape.height) / size }];
		if (shape.type === "circle") return [{ x: shape.x, y: shape.y, size: (shape.radius * 2) / size }];
		return [];
	});
}

/**
 * A weapon kind's projectile for the system to fly itself: to a spot on the map or into a square.
 * @param {string|null} kind A key of EFFECT_ROWS.
 * @returns {string|null} A free JB2A Sequencer path.
 */
export const projectilePath = (kind) => {
	const row = EFFECT_ROWS[kind];
	return row && row.menu === "range" ? row.path : null;
};

/** What a deviated miss bounces as, from where it was aimed to where it went off, when its weapon isn't known. */
export const HOP_PATH = "jb2a.throwable.throw.bomb.01.black";

/* -------------------------------------------- */
/*  Everything else that animates (M162)         */
/* -------------------------------------------- */

/** Healing on a patient: First Aid (p144), a medkit's or a gadget's, a strike that heals. `scale` of the token. */
export const HEALING_LOOK = Object.freeze({ path: "jb2a.healing_generic.200px.green", scale: 1.2 });

/**
 * What a condition shows on a token while it lasts, by status. A stunned character (p344), as a bang's failed save
 * (p336) or a blast's Fortitude save (p338) leaves them, sees stars; one on fire (p339) is in flames. `scale` of the
 * token; `below` under it.
 */
export const CONDITION_LOOKS = Object.freeze({
	stunned: { path: "jb2a.dizzy_stars.200px.blueorange", scale: 1, opacity: 0.9 },
	burning: { path: "jb2a.flames.04.loop.orange", scale: 1.1, opacity: 0.85 }
});

/**
 * The conditions a token should show, by its statuses.
 * @param {Iterable<string>|undefined} statuses
 * @returns {string[]} Keys of CONDITION_LOOKS.
 */
export function shownConditions(statuses) {
	const held = new Set(statuses ?? []);
	return Object.keys(CONDITION_LOOKS).filter((key) => held.has(key));
}

/**
 * A vehicle's hits as an item (p226): each failed Damage save, a crash's or a collision's too (p336–337, p367), bursts
 * on it; destroyed, it goes up and smoke rises from the wreck while it stays so.
 */
export const VEHICLE_LOOKS = Object.freeze({
	hit: { path: "jb2a.explosion.01.orange", scale: 0.7 },
	destroyed: { path: "jb2a.explosion.01.orange", scale: 1.8 },
	wreck: { path: "jb2a.smoke.plumes_loop.01.grey", scale: 1.2, opacity: 0.8 }
});

/**
 * What a change to a vehicle plays: a hit when its failed saves rose, a blast when it became destroyed.
 * @param {{failedSaves?: number, state?: string}} before
 * @param {{failedSaves?: number, state?: string}} after
 * @returns {{hit: boolean, destroyed: boolean}}
 */
export function vehicleChange(before, after) {
	const destroyed = after?.state === "destroyed" && before?.state !== "destroyed";
	return { hit: !destroyed && (Number(after?.failedSaves) || 0) > (Number(before?.failedSaves) || 0), destroyed };
}

/** A set charge's countdown (p314–315): a light blinking red on its square, for those who can see the charge. */
export const CHARGE_MARKER = Object.freeze({ path: "jb2a.markers.light.loop.blue", size: 1, tint: "#ff3b30", opacity: 0.85 });

/**
 * Whether a charge blinks: armed on a timer, on this scene, at a point.
 * @param {{status?: string, trigger?: string, scene?: string|null, point?: object|null}|null} state A charge card's state.
 * @param {string} sceneId
 * @returns {boolean}
 */
export const chargeBlinks = (state, sceneId) => Boolean(state && state.status === "armed" && state.trigger === "timer" && state.point && state.scene === sceneId);

/** The ground cracking where a fall lands (p338) or scenery breaks (p118, p226). `size` in squares. */
export const GROUND_CRACK = Object.freeze({ path: "jb2a.impact.ground_crack.orange.01", size: 1.5 });

/* -------------------------------------------- */
/*  Ammunition (M159)                            */
/* -------------------------------------------- */

/** A small fire where an incendiary round hits. */
const FIRE_IMPACT = Object.freeze({ path: "jb2a.impact.fire.01.orange", scale: 0.6, delay: 350 });
/** Sparks where an armor-piercing round hits. */
const SPARK_IMPACT = Object.freeze({ path: "jb2a.impact.006.yellow", scale: 0.6, delay: 350 });
/** A blow with no blood-coloured strike, for a non-lethal round. */
const BLUNT_IMPACT = Object.freeze({ path: "jb2a.impact.004.blue", scale: 0.5, delay: 350 });
/** A flare that hangs over the target while it burns down. */
const FLARE = Object.freeze({ path: "jb2a.dancing_light.yellow", scale: 1.5, delay: 400, duration: 6000 });

/**
 * What a round loaded changes in a gun's look (Special Ammunition, p322–323), by AMMO_KINDS key (module/rules/ammo.js).
 * Only rounds the book's ammunition lists name, by what they do, not by the weapon's name:
 * - `kind`: a kind whose projectile plays in place of the gun's (its A-A entry is tried after the weapon's own name);
 * - `impact`: the strike on a target hit, in place of a bullet's; null for none;
 * - `projectile: false`: nothing flies (a blank, p322: "no projectile — nothing but noise and muzzle flash");
 * - `glow`: what hangs at the target (an illumination round's light, p323).
 * Any other round looks like ball (FMJ, p322).
 */
export const AMMO_LOOKS = Object.freeze({
	// A tracer's track is seen (p323).
	tracer: { kind: "tracerRound" },
	// Several dozen small darts that spread out (p322).
	flechette: { kind: "flechetteRound" },
	// Lead balls, or a shell of rock salt (p323), spray as shot.
	shot: { kind: "shotgunShot" },
	rockSalt: { kind: "shotgunShot" },
	// An incendiary charge behind the tip (p322).
	api: { impact: FIRE_IMPACT },
	armorPiercing: { impact: SPARK_IMPACT },
	apds: { impact: SPARK_IMPACT },
	sabotBullet: { impact: SPARK_IMPACT },
	// Rubber-coated balls, a beanbag or powdered metal (p323).
	nonLethal: { impact: BLUNT_IMPACT },
	blank: { projectile: false, impact: null },
	illumination: { glow: FLARE }
});

/**
 * A round's look for a gun of a kind: none for a weapon that isn't a gun, since only a gun fires these rounds as shots
 * (a launcher's illumination round aside, which lights up wherever it's fired).
 * @param {string} ammo A key of AMMO_KINDS ("standard" for ball).
 * @param {string|null} kind The weapon's kind.
 * @returns {{kind?: string, impact?: object|null, projectile?: boolean, glow?: object}}
 */
export function ammoLook(ammo, kind) {
	const look = AMMO_LOOKS[ammo];
	if (!look) return {};
	if (FIREARMS.includes(kind)) return look;
	return look.glow && EFFECT_ROWS[kind]?.menu === "range" ? { glow: look.glow } : {};
}

/* -------------------------------------------- */
/*  Attacks without A-A (M163)                   */
/* -------------------------------------------- */

/** The free JB2A's path for a row's fallback look, played without A-A where the installed JB2A lacks the row's own. */
const PATH_FALLBACKS = Object.freeze({
	flamethrower: "jb2a.fire_bolt.orange",
	rocketLauncher: "jb2a.fire_bolt.orange",
	explosive: "jb2a.explosion.01.orange",
	rock: "jb2a.dagger.throw.01.white",
	spray: "jb2a.bolt.physical.orange",
	stunGun: "jb2a.impact.004.blue",
	chainsaw: "jb2a.greatsword.melee.standard.white",
	scythe: "jb2a.glaive.melee.01.white",
	whip: "jb2a.mace.melee.01.white"
});

/** And past that, something of the same sort. */
const MENU_FALLBACKS = Object.freeze({
	range: "jb2a.bullet.01.orange",
	melee: "jb2a.unarmed_strike.physical.01.blue",
	ontoken: "jb2a.impact.004.blue"
});

/**
 * What a kind plays without A-A: its row's Sequencer path (or a fallback the installed JB2A has), the menu that says
 * how it plays (a projectile, a swing, an effect on the token), a melee weapon's throw past reach, and the options its
 * A-A entry has past A-A's defaults.
 * @param {string|null} kind A key of EFFECT_ROWS.
 * @param {object} [options]
 * @param {(path: string) => boolean} [options.hasPath] Whether the installed JB2A has a Sequencer path.
 * @returns {{menu: "range"|"melee"|"ontoken", path: string, thrownPath: string|null, options: object}|null}
 */
export function ownLook(kind, { hasPath = () => true } = {}) {
	const row = EFFECT_ROWS[kind];
	if (!row) return null;
	const path = [row.path, PATH_FALLBACKS[kind], MENU_FALLBACKS[row.menu]].find((each) => each && hasPath(each)) ?? row.path;
	return { menu: row.menu, path, thrownPath: row.thrownPath && hasPath(row.thrownPath) ? row.thrownPath : null, options: { ...(row.options ?? {}) } };
}

/**
 * Squares between two tokens' middles, counted as the grid counts a diagonal (each a square): 1 when they're side by
 * side, so a melee weapon reaches a target `1 + reach` squares off.
 * @param {{x: number, y: number}} a In pixels.
 * @param {{x: number, y: number}} b
 * @param {number} gridSize Pixels in a square.
 * @returns {number}
 */
export const squaresBetween = (a, b, gridSize) => Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / (gridSize || 1));

/* -------------------------------------------- */
/*  Flash, impact, movement and marks (M158)     */
/* -------------------------------------------- */

// Played by module/actions/effects.js in either setup. Automated Animations 7.1's source section can't turn toward the
// target, its target section plays on a miss as well as a hit, and it has no token movement, so none of these goes
// through its entries.

/** The kinds that fire a round with a flash at the muzzle and a strike where it hits. */
const FIREARMS = Object.freeze(["pistol", "smg", "rifle", "sniperRifle", "shotgun", "shotgunShot", "machineGun"]);

/** Long guns and heavy weapons, which kick back as they fire. */
const RECOILS = Object.freeze(["rifle", "sniperRifle", "shotgun", "shotgunShot", "machineGun", "grenadeLauncher", "rocketLauncher", "artillery"]);

/** A firearm's muzzle flash: small, at the barrel's end, turned toward the target. `size` in squares. */
export const MUZZLE_FLASH = Object.freeze({ path: "jb2a.muzzle_flash.single.01.yellow", size: 0.6 });

/** A round striking a target it hit: small, on the token. `scale` of the token; `delay` ms after the shot, as it lands. */
export const BULLET_IMPACT = Object.freeze({ path: "jb2a.impact.010.orange", scale: 0.6, delay: 350 });

/** The marks on a card's activated critical hit (on the target) and error (on the attacker). `scale` of the token. */
export const MARKS = Object.freeze({
	critical: { path: "jb2a.ui.critical.red", scale: 1.2 },
	error: { path: "jb2a.ui.critical_miss.red", scale: 1.2 }
});

/**
 * The marks an update to an attack card sets off: a critical hit just activated, an error just activated.
 * @param {{critical?: boolean, criticalFailure?: boolean}} before The card's outcome before (cardOutcome).
 * @param {{critical?: boolean, criticalFailure?: boolean}} after And after.
 * @returns {{critical: boolean, error: boolean}}
 */
export const newMarks = (before, after) => ({
	critical: !before?.critical && Boolean(after?.critical),
	error: !before?.criticalFailure && Boolean(after?.criticalFailure)
});

/**
 * A token's movement, in squares and ms: a long gun's recoil away from the target, a melee attacker's lunge toward it,
 * and the shake of a target hit. A tenth of a square or so, so nothing seems to leave its square.
 */
export const MOTIONS = Object.freeze({
	recoil: { distance: 0.08, duration: 180 },
	lunge: { distance: 0.15, duration: 260 },
	shake: { distance: 0.05, duration: 320, shakes: 3 }
});

/**
 * What an attack with a kind plays besides its projectile or swing.
 * @param {string|null} kind A key of EFFECT_ROWS.
 * @param {object} [options]
 * @param {boolean} [options.suppressed=false] A suppressor is fitted or built in, which hides the flash.
 * @returns {{flash: boolean, impact: object|null, motion: "recoil"|"lunge"|null}}
 */
export function attackExtras(kind, { suppressed = false } = {}) {
	const row = EFFECT_ROWS[kind];
	if (!row) return { flash: false, impact: null, motion: null };
	const firearm = FIREARMS.includes(kind);
	return {
		flash: firearm && !suppressed,
		impact: firearm ? BULLET_IMPACT : null,
		motion: RECOILS.includes(kind) ? "recoil" : row.menu === "melee" ? "lunge" : null
	};
}

/**
 * Where a barrel ends: from the shooter's middle toward the target, out to the edge of the shooter's token.
 * @param {{x: number, y: number}} from The shooter's middle, in pixels.
 * @param {{x: number, y: number}} to The target's middle.
 * @param {number} reach Pixels from the middle to the token's edge (half its width).
 * @returns {{x: number, y: number}}
 */
export function barrelPoint(from, to, reach) {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	if (!length) return { x: from.x, y: from.y };
	const share = Math.min(1, Math.max(0, reach) / length);
	return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

/**
 * A token's offset at a moment of its movement, in pixels: out and back once for a recoil or lunge (along `toward`,
 * away from it for a recoil), side to side for a shake.
 * @param {"recoil"|"lunge"|"shake"} motion A key of MOTIONS.
 * @param {number} progress 0 to 1.
 * @param {{x: number, y: number}} toward A direction, any length; none for a shake across the screen.
 * @param {number} gridSize Pixels in a square.
 * @returns {{x: number, y: number}}
 */
export function motionOffset(motion, progress, toward, gridSize) {
	const row = MOTIONS[motion];
	if (!row) return { x: 0, y: 0 };
	const t = Math.min(1, Math.max(0, progress));
	const length = Math.hypot(toward?.x ?? 0, toward?.y ?? 0);
	const unit = length ? { x: toward.x / length, y: toward.y / length } : { x: 1, y: 0 };
	if (motion === "shake") {
		// Across the blow's line, easing out as it ends.
		const amount = Math.sin(t * Math.PI * 2 * row.shakes) * (1 - t) * row.distance * gridSize;
		return { x: -unit.y * amount, y: unit.x * amount };
	}
	const amount = Math.sin(t * Math.PI) * row.distance * gridSize * (motion === "recoil" ? -1 : 1);
	return { x: unit.x * amount, y: unit.y * amount };
}
