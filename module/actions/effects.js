import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	BLAST_LOOKS, CONE_LOOKS, HOP_PATH, LINGER_LOOKS, MOTIONS, MUZZLE_FLASH, barrelPoint, blastPlan, blastReach, conePoints, lingerSpots, motionOffset,
	projectilePath, scatter, squaresBetween
} from "../rules/effect-catalogue.js";
import { CONE_FLAG, RINGS_FLAG, shapeCenter } from "./area-rings.js";
import { coneReach } from "../rules/areas.js";
import { regionShape } from "../foundry-compat.js";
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

/** Region, light and actor flag holding a hazard's state (module/actions/hazards.js). */
export const HAZARD_FLAG = "hazards";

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
 * A brief mark on a token: a garrote's, and (M158) a critical hit's or an error's.
 * @param {Token} token
 * @param {string} path
 * @param {number} [scale=1] Of the token.
 * @returns {Promise<void>}
 */
export const mark = (token, path, scale = 1) => onToken([token], path, scale);

/* -------------------------------------------- */
/*  Attacks without Automated Animations (M163)  */
/* -------------------------------------------- */

// What A-A's range and melee animations do (its 7.1.0 rangeAnimation and meleeAnimation), so an attack looks the same
// in both setups: a projectile stretched from the attacker to each target, a swing at the attacker turned toward the
// target and sized by the attacker's token, and a target not hit sees it go past (Sequencer's missed()).

/**
 * Add one projectile per target.
 * @param {Sequence} sequence
 * @param {Token} source
 * @param {Token[]} targets
 * @param {string} path
 * @param {object} options
 * @param {Token[]} options.hits
 * @param {number} options.rounds
 * @param {number} options.spacing
 * @param {object} [options.look] The row's A-A options: randomOffset, tint.
 */
function addShots(sequence, source, targets, path, { hits, rounds, spacing, look = {} }) {
	for (const target of targets) {
		const effect = sequence.effect().file(path).atLocation(source)
			.stretchTo(target, look.randomOffset ? { randomOffset: 0.6 } : {}).randomizeMirrorY().missed(!hits.includes(target));
		if (rounds > 1) effect.repeats(rounds, spacing);
		if (look.tint) effect.tint(look.tintColor);
	}
}

/**
 * A ranged attack's rounds, from the attacker to each target.
 * @param {Token} source
 * @param {Token[]} targets
 * @param {string} path A Sequencer path.
 * @param {object} [options]
 * @param {Token[]} [options.hits] The targets hit; the rest are missed. Every target when not given.
 * @param {number} [options.rounds=1] Rounds at each target.
 * @param {number} [options.spacing=250] Ms between rounds.
 * @param {object} [options.look] The row's options (randomOffset, tint, tintColor).
 * @returns {Promise<void>}
 */
export function shot(source, targets, path, { hits = targets, rounds = 1, spacing = 250, look = {} } = {}) {
	const aimed = (targets ?? []).filter(Boolean);
	if (!source || !aimed.length || !path) return Promise.resolve();
	return run(path, (sequence) => addShots(sequence, source, aimed, path, { hits, rounds, spacing, look }));
}

/**
 * A melee attack: the weapon's swing at the attacker, turned toward each target within reach and sized by the
 * attacker's token (its width in squares × 5, as A-A sizes a weapon's swing). Past reach, a weapon that can be thrown
 * flies at the target; any other swings toward it.
 * @param {Token} source
 * @param {Token[]} targets
 * @param {string} path A Sequencer path.
 * @param {object} [options]
 * @param {Token[]} [options.hits] The targets hit.
 * @param {number} [options.reach=0] Squares of reach past the first.
 * @param {string|null} [options.thrownPath] What flies past reach.
 * @param {number} [options.rounds=1] Swings at each target (a chainsaw's three).
 * @param {number} [options.spacing=250]
 * @param {number} [options.size=1] Of the swing, past the token's.
 * @returns {Promise<void>}
 */
export function swing(source, targets, path, { hits = targets, reach = 0, thrownPath = null, rounds = 1, spacing = 250, size = 1 } = {}) {
	const aimed = (targets ?? []).filter((target) => target?.center);
	if (!source?.center || !aimed.length || !path) return Promise.resolve();
	const grid = canvas.grid?.size ?? 100;
	const across = ((source.w ?? grid) / grid) * 5 * size;
	return run(path, (sequence) => {
		for (const target of aimed) {
			const far = squaresBetween(source.center, target.center, grid) > 1 + Math.max(0, reach);
			if (far && thrownPath) {
				addShots(sequence, source, [target], thrownPath, { hits, rounds: 1, spacing });
				continue;
			}
			const effect = sequence.effect().file(path).atLocation(source).size(across, { gridUnits: true }).randomizeMirrorY()
				.missed(!hits.includes(target));
			if (far) effect.moveTowards(target);
			else effect.rotateTowards(target).anchor({ x: 0.4, y: 0.5 });
			if (rounds > 1) effect.repeats(rounds, spacing);
		}
	});
}

/**
 * An attack that plays on the token it lands on: a stun gun's static, a garrote's mark.
 * @param {Token[]} tokens
 * @param {string} path
 * @param {number} [scale=1] Of the token.
 * @returns {Promise<void>}
 */
export function onToken(tokens, path, scale = 1) {
	const marked = (tokens ?? []).filter(Boolean);
	if (!marked.length || !path) return Promise.resolve();
	return run(path, (sequence) => {
		for (const token of marked) sequence.effect().file(path).attachTo(token).scaleToObject(scale);
	});
}

/* -------------------------------------------- */
/*  What lasts on a token or a square (M162)     */
/* -------------------------------------------- */

/**
 * The names of the effects playing now, from Sequencer's effect manager.
 * @returns {Set<string>}
 */
export function playingNames() {
	return new Set((globalThis.Sequencer?.EffectManager?.effects ?? []).map((effect) => effect.data?.name).filter(Boolean));
}

/**
 * Keep an effect on a token until it's ended by name: a condition's, a wreck's smoke. Persisted on the scene, so it's
 * drawn for everyone who joins later; it goes with the token.
 * @param {Token} token
 * @param {{path: string, scale?: number, opacity?: number}} look
 * @param {string} name
 * @param {object} [options]
 * @param {boolean} [options.below=false] Under the token.
 * @returns {Promise<void>}
 */
export function persistOn(token, look, name, { below = false } = {}) {
	if (!token || !look?.path) return Promise.resolve();
	return run(name, (sequence) => {
		const effect = sequence.effect().file(look.path).attachTo(token).scaleToObject(look.scale ?? 1).persist().name(name).fadeIn(400).fadeOut(600);
		if (look.opacity) effect.opacity(look.opacity);
		if (below) effect.belowTokens();
	});
}

/** How long a point's effect plays before it ends of itself, in ms, should nothing end it by name. */
const AT_POINT_MS = 60 * 60 * 1000;

/**
 * Keep an effect at a point until it's ended by name, seen only by the users given: a set charge's blinking light.
 * It isn't persisted on the scene: in the smoke batch, after other persisted effects had come and gone, Sequencer
 * 4.2.3 never made a persisted effect at a point (2026-11-28). The active GM plays it again whenever a scene is drawn
 * (module/actions/table-effects.js refreshTableEffects), and it ends of itself after an hour.
 * @param {{x: number, y: number}} at In pixels.
 * @param {{path: string, size?: number, tint?: string, opacity?: number}} look
 * @param {string} name
 * @param {string[]} users Ids of the users who see it.
 * @returns {Promise<void>}
 */
export function persistAt(at, look, name, users) {
	if (!at || !look?.path || !users?.length) return Promise.resolve();
	return run(name, (sequence) => {
		const effect = sequence.effect().file(look.path).atLocation(at).size(look.size ?? 1, { gridUnits: true }).duration(AT_POINT_MS).name(name)
			.forUsers(users).belowTokens().fadeIn(300).fadeOut(300);
		if (look.tint) effect.tint(look.tint);
		if (look.opacity) effect.opacity(look.opacity);
	});
}

/**
 * A brief effect at a point: the ground cracking.
 * @param {{x: number, y: number}} at
 * @param {{path: string, size?: number}} look
 * @returns {Promise<void>}
 */
export function playAt(at, look) {
	if (!at || !look?.path) return Promise.resolve();
	return run(look.path, (sequence) => sequence.effect().file(look.path).atLocation(at).size(look.size ?? 1, { gridUnits: true }).belowTokens());
}

/* -------------------------------------------- */
/*  Flash, impact and movement (M158)            */
/* -------------------------------------------- */

/** What the system's socket carries: a token's movement, a muzzle flash and a strike, which Sequencer doesn't send. */
const SOCKET = `system.${SYSTEM_ID}`;

/** @param {string[]} uuids @returns {Token[]} Those on this client's canvas. */
const tokensOf = (uuids) => (uuids ?? []).map((uuid) => globalThis.fromUuidSync?.(uuid)?.object).filter(Boolean);

/**
 * A muzzle flash on this client, which a viewer who wants no flashes doesn't see (calmViewer).
 * @param {Token} source
 * @param {Token[]} aimed
 * @param {{rounds: number, spacing: number}} options
 * @returns {Promise<void>}
 */
function showFlash(source, aimed, { rounds, spacing }) {
	if (calmViewer() || !source?.center || !aimed.length) return Promise.resolve();
	const reach = (source.w ?? canvas.grid?.size ?? 100) / 2;
	return run("a muzzle flash", (sequence) => {
		for (const target of aimed) {
			const effect = sequence.effect().file(MUZZLE_FLASH.path).atLocation(barrelPoint(source.center, target.center, reach))
				.rotateTowards(target.center).anchor({ x: 0.1, y: 0.5 }).size(MUZZLE_FLASH.size, { gridUnits: true }).locally();
			if (rounds > 1) effect.repeats(rounds, spacing);
		}
	});
}

/**
 * A firearm's muzzle flash at the end of its barrel, turned toward each target, once a round, for everyone watching:
 * each client plays it for itself, so a viewer who wants no flashes sees none.
 * @param {Token} source
 * @param {Token[]} targets
 * @param {object} [options]
 * @param {number} [options.rounds=1]
 * @param {number} [options.spacing=250] Ms between rounds.
 * @returns {Promise<void>}
 */
export function flash(source, targets, { rounds = 1, spacing = 250 } = {}) {
	const aimed = (targets ?? []).filter((target) => target?.center);
	if (!source?.center || !aimed.length || !effectsReady()) return Promise.resolve();
	const uuids = [source, ...aimed].map((token) => token.document?.uuid);
	if (uuids.every(Boolean)) game.socket?.emit(SOCKET, { action: "flash", source: uuids[0], targets: uuids.slice(1), rounds, spacing });
	return showFlash(source, aimed, { rounds, spacing });
}

/**
 * A strike on tokens on this client. A viewer who wants no flashes sees no strike, only a light that hangs (`steady`).
 * @param {Token[]} hit
 * @param {object} look As for impact.
 * @param {{rounds: number, spacing: number}} options
 * @returns {Promise<void>}
 */
function showImpact(hit, look, { rounds, spacing }) {
	if (!hit.length || (calmViewer() && !look.steady)) return Promise.resolve();
	return run(look.path, (sequence) => {
		for (const token of hit) {
			const effect = sequence.effect().file(look.path).attachTo(token).scaleToObject(look.scale ?? 1).randomRotation().locally();
			if (look.delay) effect.delay(look.delay);
			// A light that hangs (an illumination round's, M159) burns for a while and fades.
			if (look.duration) effect.duration(look.duration).fadeOut(1000);
			if (rounds > 1) effect.repeats(rounds, spacing);
		}
	});
}

/**
 * A strike on each target hit, as the round lands, for everyone watching: each client plays it for itself, so a viewer
 * who wants no flashes sees none.
 * @param {Token[]} targets The tokens hit.
 * @param {{path: string, scale: number, delay: number, duration?: number, steady?: boolean}} look `steady`: a light
 *   that hangs rather than a strike, which a calm viewer sees too.
 * @param {object} [options]
 * @param {number} [options.rounds=1]
 * @param {number} [options.spacing=250] Ms between rounds.
 * @returns {Promise<void>}
 */
export function impact(targets, look, { rounds = 1, spacing = 250 } = {}) {
	const hit = (targets ?? []).filter(Boolean);
	if (!hit.length || !look?.path || !effectsReady()) return Promise.resolve();
	const uuids = hit.map((token) => token.document?.uuid);
	if (uuids.every(Boolean)) game.socket?.emit(SOCKET, { action: "impact", targets: uuids, look, rounds, spacing });
	return showImpact(hit, look, { rounds, spacing });
}

/** The movements playing, by token, so a second one waits for none and two never fight over the token. */
const moving = new WeakSet();

/**
 * Play a token's movement on this client, by moving its picture only: the token itself doesn't move, so nothing that
 * watches movement (Suppressive Fire, traps, cover) sees it. A viewer who wants no shaking sees none.
 * @param {string} uuid The token's document.
 * @param {string} motion A key of MOTIONS.
 * @param {{x: number, y: number}|null} toward
 */
function showMotion(uuid, motion, toward) {
	const token = globalThis.fromUuidSync?.(uuid)?.object;
	const row = MOTIONS[motion];
	if (!token?.mesh || !row || calmViewer() || moving.has(token)) return;
	const ticker = canvas.app?.ticker;
	if (!ticker) return;
	const start = globalThis.performance.now();
	const size = canvas.grid?.size ?? 100;
	const tick = () => {
		const done = token.destroyed || !token.mesh || (globalThis.performance.now() - start) / row.duration >= 1;
		if (done) {
			ticker.remove(tick);
			moving.delete(token);
			if (!token.destroyed) token.renderFlags?.set({ refreshPosition: true });
			return;
		}
		const offset = motionOffset(motion, (globalThis.performance.now() - start) / row.duration, toward, size);
		token.mesh.position.set(token.center.x + offset.x, token.center.y + offset.y);
	};
	moving.add(token);
	ticker.add(tick);
}

/**
 * A token's movement for everyone watching: a recoil, a lunge or a hit's shake (MOTIONS).
 * @param {Token} token
 * @param {string} motion A key of MOTIONS.
 * @param {object} [options]
 * @param {Token|null} [options.toward] Who it's aimed at, or struck by.
 * @param {number} [options.delay=0] Ms before it starts, so a hit shakes as the blow lands.
 */
export function move(token, motion, { toward = null, delay = 0 } = {}) {
	if (!token?.document || !MOTIONS[motion] || !effectsReady()) return;
	const direction = toward?.center && token.center ? { x: toward.center.x - token.center.x, y: toward.center.y - token.center.y } : null;
	const data = { action: "motion", uuid: token.document.uuid, motion, toward: direction };
	const send = () => {
		game.socket?.emit(SOCKET, data);
		showMotion(data.uuid, motion, direction);
	};
	if (delay > 0) setTimeout(send, delay);
	else send();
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

/** @returns {boolean} Whether this client keeps the effects that last: the active GM's, with Sequencer and a JB2A. */
export const keepsEffects = () => game.users.activeGM === game.user && effectsReady();

/**
 * End the effects with a name.
 * @param {string} name
 * @returns {Promise<void>}
 */
export async function endNamed(name) {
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
	if (!key || !keepsEffects()) return;
	const name = lingerName(region);
	await endNamed(name);
	if (!getSetting(SETTINGS.lingeringEffects)) return;
	const look = LINGER_LOOKS[key];
	const spots = lingerSpots(region.shapes.map((_shape, index) => regionShape(region, index)), region.parent.grid.size, look.perSquare);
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
	if (!canvas?.ready || !keepsEffects()) return;
	const scene = canvas.scene;
	const names = new Set([...playingNames()].filter((name) => name.startsWith(LINGER_PREFIX)));
	for (const name of names) {
		if (!scene.regions.get(name.slice(LINGER_PREFIX.length)) || !getSetting(SETTINGS.lingeringEffects)) await endNamed(name);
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
	const shape = regionShape(region);
	if (!effect || !shape) return Promise.resolve();
	const size = region.parent.grid.size;
	// A cone drawn as its squares (module/actions/area.js coneShape) opens from its polygon's origin as far as its rings.
	const drawn = flags[CONE_FLAG];
	if (drawn && shape.origin) return cone({ x: shape.origin.x, y: shape.origin.y }, drawn.direction ?? 0, coneReach(drawn) * size, effect.look);
	// One placed as core's round cone before M211.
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
	const shape = regionShape(region);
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
		if (keepsEffects() && lingerLook(region.getFlag(SYSTEM_ID, HAZARD_FLAG))) void endNamed(lingerName(region));
	});
	Hooks.on("canvasReady", () => void refreshLingering());
	// Another client's token movement (move), muzzle flash (flash) or strike (impact), which each viewer plays for themself.
	game.socket?.on(SOCKET, (data) => {
		if (!effectsReady()) return;
		const shown = { rounds: data?.rounds ?? 1, spacing: data?.spacing ?? 250 };
		if (data?.action === "motion") showMotion(data.uuid, data.motion, data.toward ?? null);
		else if (data?.action === "flash") void showFlash(tokensOf([data.source])[0], tokensOf(data.targets), shown);
		else if (data?.action === "impact" && data.look?.path) void showImpact(tokensOf(data.targets), data.look, shown);
	});
}
