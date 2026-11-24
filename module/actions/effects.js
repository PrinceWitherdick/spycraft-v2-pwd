import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	BLAST_LOOKS, CONE_LOOKS, HOP_PATH, LINGER_LOOKS, blastPlan, blastReach, conePoints, lingerSpots, projectilePath, scatter
} from "../rules/effect-catalogue.js";
import { RINGS_FLAG, shapeCenter } from "./area-rings.js";
import { TRAIL_FLAG } from "./area-trail.js";

/**
 * The system's own Sequencer layer (M157): what Automated Animations can't aim at or isn't told. A charge thrown at
 * a spot on the map, the blast where its Region goes down, a cone along its Region, rounds fired into a square, and
 * the fire, smoke and gas a blast leaves while they last. Which file plays is pure data in
 * module/rules/effect-catalogue.js. Nothing else in the system uses Sequencer; without it and a JB2A module, every
 * function here returns at once. A failure is logged, never thrown.
 *
 * Blasts and cones are played by every client for itself (Sequencer's locally()), from the Region's creation, so
 * each viewer's own "Shake and Flash" setting and Foundry's photosensitive mode decide what they see. What lingers is
 * persisted by the active GM, named after its Region, and ended when the Region goes.
 */

/** Region flag on an area the system draws a blast or cone for: {look, maximum, kind}. */
export const EFFECT_FLAG = "effect";

/** The Region flag holding a hazard (module/actions/hazards.js FLAG). */
const HAZARD_FLAG = "hazards";

/** Starts the name of every lingering effect; the Region's id follows. */
const LINGER_PREFIX = `${SYSTEM_ID}-linger-`;

/** The JB2A modules, free and Patreon. */
const JB2A_MODULES = Object.freeze(["JB2A_DnD5e", "jb2a_patreon"]);

/** @returns {boolean} Whether Sequencer and a JB2A module are active. */
export function effectsReady() {
	if (!game.modules.get("sequencer")?.active || typeof globalThis.Sequence !== "function") return false;
	return JB2A_MODULES.some((id) => game.modules.get(id)?.active);
}

/**
 * @returns {boolean} Whether this viewer wants no shaking or flashes: their own setting, or Foundry's photosensitive
 *   mode, which wins whatever ours says.
 */
export function calmViewer() {
	let photosensitive = false;
	try {
		photosensitive = Boolean(game.settings.get("core", "photosensitiveMode"));
	} catch {
		// An older Foundry without the setting.
	}
	return photosensitive || getSetting(SETTINGS.effectsMotion) === false;
}

/**
 * Build and play one Sequence.
 * @param {string} what For the log.
 * @param {(sequence: Sequence) => void} build
 * @returns {Promise<void>}
 */
async function run(what, build) {
	if (!effectsReady()) return;
	try {
		const sequence = new globalThis.Sequence();
		build(sequence);
		await sequence.play();
	} catch (error) {
		console.error(`${SYSTEM_ID} | Sequencer failed for ${what}`, error);
	}
}

/**
 * Add one projectile to a Sequence.
 * @param {Sequence} sequence
 * @param {{x: number, y: number}} from In pixels.
 * @param {{x: number, y: number}} to In pixels.
 * @param {string} path
 * @param {object} [options]
 * @param {boolean} [options.locally=false]
 * @param {boolean} [options.wait=false] Wait for it to land before what follows.
 * @param {number} [options.delay=0] Ms before it starts.
 */
function addProjectile(sequence, from, to, path, { locally = false, wait = false, delay = 0 } = {}) {
	const effect = sequence.effect().file(path).atLocation(from).stretchTo(to);
	if (delay) effect.delay(delay);
	if (locally) effect.locally();
	if (wait) effect.waitUntilFinished(-150);
}

/**
 * Fly a projectile from one point to others: a thrown charge to where it was aimed, the rounds fired into a square.
 * @param {{x: number, y: number}} from In pixels.
 * @param {{x: number, y: number}[]} to In pixels, one projectile each.
 * @param {string} path A Sequencer path.
 * @param {object} [options]
 * @param {number} [options.spacing=120] Ms between one projectile and the next.
 * @returns {Promise<void>}
 */
export function projectile(from, to, path, { spacing = 120 } = {}) {
	if (!from || !to?.length || !path) return Promise.resolve();
	return run(path, (sequence) => to.forEach((point, index) => addProjectile(sequence, from, point, path, { delay: index * spacing })));
}

/**
 * Add a blast to a Sequence.
 * @param {Sequence} sequence
 * @param {{x: number, y: number}} at Ground Zero's middle, in pixels.
 * @param {number} reach Squares past it.
 * @param {ReturnType<typeof blastPlan>} plan
 * @param {number} gridSize
 */
function addBurst(sequence, at, reach, plan, gridSize) {
	if (plan.scorch) {
		sequence.effect().file(plan.scorch.path).atLocation(at).size(reach * 2, { gridUnits: true }).belowTokens()
			.duration(plan.scorch.duration).fadeIn(250).fadeOut(2000).locally();
	}
	// A cluster's bomblets go off across its radius, each a square or so across; anything else is one blast its size.
	const spots = plan.count > 1 ? scatter(at, reach * gridSize, plan.count) : [at];
	const size = plan.count > 1 ? 1.5 : reach * 2;
	spots.forEach((spot, index) => {
		const effect = sequence.effect().file(plan.path).atLocation(spot).size(size, { gridUnits: true }).locally();
		if (plan.tint) effect.tint(plan.tint);
		if (index) effect.delay(index * 140);
	});
	if (plan.shake && typeof sequence.canvasPan === "function") {
		// Only this screen shakes: every client plays the blast for itself, by its own viewer's settings.
		const pan = sequence.canvasPan();
		if (typeof pan.forUsers === "function") pan.forUsers([game.user.id]);
		pan.shake({ duration: 700, strength: plan.shake, rotation: false });
	}
}

/**
 * A blast going off: its picture sized to the squares it reaches, on this client.
 * @param {{x: number, y: number}} at In pixels.
 * @param {number} reach Squares past it.
 * @param {string} look A key of BLAST_LOOKS.
 * @param {object} [options]
 * @param {number} [options.maximum=0] Its dice at their highest, for its scale.
 * @param {{x: number, y: number}|null} [options.hop] Where a deviated miss was aimed: it bounces from there first.
 * @param {string} [options.hopPath] What bounces.
 * @returns {Promise<void>}
 */
export function burst(at, reach, look, { maximum = 0, hop = null, hopPath = HOP_PATH } = {}) {
	if (!at || !BLAST_LOOKS[look]) return Promise.resolve();
	const plan = blastPlan({ look, maximum, calm: calmViewer() });
	return run(`a ${look} blast`, (sequence) => {
		if (hop) addProjectile(sequence, hop, at, hopPath, { locally: true, wait: true });
		addBurst(sequence, at, reach, plan, canvas.grid?.size ?? 100);
	});
}

/**
 * A cone along its Region, on this client: a jet of fire, or a spray of rounds across it.
 * @param {{x: number, y: number}} from In pixels.
 * @param {number} rotation Degrees, as the Region's cone shape has it.
 * @param {number} length In pixels.
 * @param {string} look A key of CONE_LOOKS.
 * @returns {Promise<void>}
 */
export function cone(from, rotation, length, look) {
	const row = CONE_LOOKS[look];
	if (!from || !row) return Promise.resolve();
	return run(`a ${look} cone`, (sequence) => conePoints(from, rotation, length, row.count)
		.forEach((point, index) => addProjectile(sequence, from, point, row.path, { locally: true, delay: index * 40 })));
}

/**
 * A brief mark on a token: a garrote's, and (M158) a critical hit's.
 * @param {Token} token
 * @param {string} path
 * @param {number} [scale=1] Of the token.
 * @returns {Promise<void>}
 */
export function mark(token, path, scale = 1) {
	if (!token || !path) return Promise.resolve();
	return run(path, (sequence) => sequence.effect().file(path).attachTo(token).scaleToObject(scale));
}

/* -------------------------------------------- */
/*  What a blast leaves                          */
/* -------------------------------------------- */

/**
 * @param {RegionDocument} region
 * @returns {string} The name of its lingering effects.
 */
const lingerName = (region) => `${LINGER_PREFIX}${region.id}`;

/**
 * Which lingering look a Region's hazard has.
 * @param {object|undefined} hazard
 * @returns {string|null} A key of LINGER_LOOKS.
 */
function lingerLook(hazard) {
	if (hazard?.kind === "fire") return "fire";
	if (hazard?.kind === "gas") return hazard.smoke ? "smoke" : "gas";
	return null;
}

/** @returns {boolean} Whether this client keeps the lingering effects: the active GM's, with the world's setting on. */
const keepsLingering = () => game.users.activeGM === game.user && effectsReady();

/**
 * End a Region's lingering effects.
 * @param {string} name
 */
async function endLinger(name) {
	try {
		await globalThis.Sequencer?.EffectManager?.endEffects({ name });
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't end ${name}`, error);
	}
}

/**
 * Show a fire's flames in each of its squares, or a cloud across its circle, persisted on the scene until the Region
 * goes. Run again when its squares or radius change, it starts over.
 * @param {RegionDocument} region
 * @returns {Promise<void>}
 */
export async function linger(region) {
	const key = lingerLook(region.getFlag(SYSTEM_ID, HAZARD_FLAG));
	if (!key || !keepsLingering()) return;
	const name = lingerName(region);
	await endLinger(name);
	if (!getSetting(SETTINGS.lingeringEffects)) return;
	const look = LINGER_LOOKS[key];
	const spots = lingerSpots(region.shapes, region.parent.grid.size, look.perSquare);
	if (!spots.length) return;
	await run(`${key} on ${region.name}`, (sequence) => {
		for (const spot of spots) {
			const effect = sequence.effect().file(look.path).atLocation({ x: spot.x, y: spot.y }).size(spot.size, { gridUnits: true })
				.persist().name(name).fadeIn(500).fadeOut(1000);
			if (look.opacity) effect.opacity(look.opacity);
			if (look.tint) effect.tint(look.tint);
			// Flames stand among the tokens; a cloud drifts over them.
			if (look.perSquare) effect.belowTokens();
		}
	});
}

/**
 * Bring the scene's lingering effects in line with its hazards and the world's setting: end those whose Region is
 * gone (deleted while no GM was on), and start or end the rest.
 * @returns {Promise<void>}
 */
export async function refreshLingering() {
	if (!canvas?.ready || !keepsLingering()) return;
	const scene = canvas.scene;
	const names = new Set((globalThis.Sequencer?.EffectManager?.effects ?? []).map((effect) => effect.data?.name).filter((name) => name?.startsWith(LINGER_PREFIX)));
	for (const name of names) {
		if (!scene.regions.get(name.slice(LINGER_PREFIX.length)) || !getSetting(SETTINGS.lingeringEffects)) await endLinger(name);
	}
	if (!getSetting(SETTINGS.lingeringEffects)) return;
	for (const region of scene.regions) {
		if (lingerLook(region.getFlag(SYSTEM_ID, HAZARD_FLAG)) && !names.has(lingerName(region))) await linger(region);
	}
}

/* -------------------------------------------- */
/*  Where an area goes down                      */
/* -------------------------------------------- */

/**
 * Play an area's picture as its Region goes down: a cone along it, or the blast at Ground Zero sized to its rings,
 * after a deviated miss's bounce from where it was aimed.
 * @param {RegionDocument} region
 * @returns {Promise<void>}
 */
export function playArea(region) {
	const flags = region.flags?.[SYSTEM_ID] ?? {};
	const effect = flags[EFFECT_FLAG];
	const shape = region.shapes?.[0];
	if (!effect || !shape) return Promise.resolve();
	const size = region.parent.grid.size;
	if (shape.type === "cone") return cone({ x: shape.x, y: shape.y }, shape.rotation ?? 0, shape.radius, effect.look);
	const at = shapeCenter(shape);
	const rings = flags[RINGS_FLAG];
	const reach = rings ? blastReach(rings.increment, rings.rings) : (shape.radius ?? size / 2) / size;
	const aimed = flags[TRAIL_FLAG];
	return burst(at, reach, effect.look, {
		maximum: effect.maximum ?? 0,
		hop: aimed ? { x: aimed.x, y: aimed.y } : null,
		hopPath: projectilePath(effect.kind) ?? HOP_PATH
	});
}

/**
 * A cloud let out where a smoke or gas grenade lands: a puff its size, on this client.
 * @param {RegionDocument} region
 * @returns {Promise<void>}
 */
function puff(region) {
	const hazard = region.getFlag(SYSTEM_ID, HAZARD_FLAG);
	const shape = region.shapes?.[0];
	if (hazard?.kind !== "gas" || shape?.type !== "circle") return Promise.resolve();
	return burst({ x: shape.x, y: shape.y }, shape.radius / region.parent.grid.size, hazard.smoke ? "smoke" : "gas");
}

/** Called during init. */
export function registerEffects() {
	// Every client plays a new area for itself; a Region moved or redrawn later doesn't play again.
	Hooks.on("createRegion", (region) => {
		if (!effectsReady() || region.parent !== canvas?.scene) return;
		void playArea(region);
		void puff(region);
		void linger(region);
	});
	Hooks.on("updateRegion", (region, changes) => {
		if (changes.shapes && region.parent === canvas?.scene) void linger(region);
	});
	Hooks.on("deleteRegion", (region) => {
		if (keepsLingering() && lingerLook(region.getFlag(SYSTEM_ID, HAZARD_FLAG))) void endLinger(lingerName(region));
	});
	Hooks.on("canvasReady", () => void refreshLingering());
}
