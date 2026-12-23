import { t } from "../i18n.js";
import { blastMovement } from "../rules/areas.js";
import { SURFACES, harmless, surfaceCost, walkedSquares } from "../rules/movement.js";
import { passesBySize, sharesLeftover, squareRoom } from "../rules/combat.js";
import { deathThreshold } from "../rules/damage.js";
import { TERRAINS, canOpenDoors } from "../rules/npc-qualities.js";
import {
	AMBIENT_NOISE, SENSE_WATER, SURFACE_REACH, ambientLight, coverFromCorners, cornered, depthBand, fromAbove, lightFor, senseCheck, senseConditions,
	senseIncrements, sideOdds
} from "../rules/map-reading.js";
import { SIGHTS, bestLight } from "../rules/field-gear.js";
import { DEFAULT_WALL_SAVE, xRaySees } from "../rules/gadgets.js";
import { nightVisual } from "../rules/senses.js";
import { LISTEN_FLAG, listeningHolds, lookingThrough } from "../rules/surveillance.js";
import { inFight } from "../rules/team.js";
import { WIND_DIRECTIONS } from "../rules/events.js";
import { HAZARD_GROUND, HAZARD_WEATHER, WEATHER_GROUPS, inSnow } from "../rules/vehicles.js";
import { SYSTEM_ID } from "../system-id.js";
import { safeSetting } from "../settings.js";
import { tokenCenter, tokenSquares } from "./area.js";
import { hiddenFrom } from "./conditions.js";
import { combatantOf } from "./initiative.js";
import { actorSize } from "./grapple.js";
import { tumbleFeetLeft } from "./body-outcomes.js";
import { actorToken, distanceBetween, placedToken } from "./scene.js";
import { sideEffect } from "./team-rules.js";
import { forcedMove } from "./token-moves.js";

/**
 * Reading the map (M22): cover from walls, blasts that walls stop, how
 * characters moved before a blast, the terrain a Region or scene names, the
 * special surfaces Regions name (Table 5.3), the ambient light (Table 5.14), a side's
 * numerical advantage, squares taken by others, whether a terrified
 * character has anywhere to flee, where grapples put their tokens
 * (module/actions/grapple.js), how a flier flies (module/actions/exertion.js),
 * the doors an animal can't open, and who owes a Morale check as a round starts
 * (module/actions/morale.js; M117). Each is a world setting the GC may turn
 * off, and each only starts the dialogs off: the player or GC may change
 * what the map says. The pure parts are in module/rules/map-reading.js.
 */

/** The parts of the map the system reads, each with its world setting. */
export const MAP_FEATURES = Object.freeze([
	"cover", "blastWalls", "blastMoves", "terrain", "surfaces", "light", "occupancy", "odds", "fleeing", "grapples", "flight", "doors", "sight",
	"senses", "morale"
]);

/** @param {string} feature @returns {string} */
const settingKey = (feature) => `mapReading${feature[0].toUpperCase()}${feature.slice(1)}`;

/**
 * Whether the system reads a part of the map.
 * @param {string} feature One of MAP_FEATURES.
 * @returns {boolean}
 */
export const readsMap = (feature) => Boolean(safeSetting(settingKey(feature), false));

/**
 * A token's document, whether given the placeable or the document.
 * @param {Token|TokenDocument} token
 * @returns {TokenDocument}
 */
const docOf = (token) => token?.document ?? token;

/**
 * Whether a token stands on the scene the canvas shows, whose walls are the ones walled() can test.
 * @param {Token|TokenDocument} token
 * @returns {boolean}
 */
const onCanvas = (token) => canvas.ready && Boolean(canvas.scene) && docOf(token)?.parent === canvas.scene;

/**
 * The four corners of a token's footprint, just inside it.
 * @param {Token|TokenDocument} token
 * @returns {{x: number, y: number}[]}
 */
function corners(token) {
	const doc = docOf(token);
	const size = doc.parent?.grid?.size ?? canvas.grid.size;
	const [left, top] = [doc.x + 1, doc.y + 1];
	const [right, bottom] = [doc.x + doc.width * size - 1, doc.y + doc.height * size - 1];
	return [{ x: left, y: top }, { x: right, y: top }, { x: left, y: bottom }, { x: right, y: bottom }];
}

/** The kinds of edge that mark where a scene and its padding end (core's canvas edges). */
const SCENE_EDGES = new Set(["innerBounds", "outerBounds"]);

/**
 * Whether a wall stands between two points, for sight, sound or movement.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {"sight"|"sound"|"move"} [type="sight"]
 * @returns {boolean}
 */
function walled(from, to, type = "sight") {
	try {
		const backend = CONFIG.Canvas.polygonBackends[type];
		if (!backend.testCollision(from, to, { type, mode: "any" })) return false;
		// The map's own edges aren't walls: a token parked in the scene's padding isn't behind total cover from one on
		// the map, though core ends sight there. Only something else in the way counts.
		const hits = backend.testCollision(from, to, { type, mode: "all" });
		if (!Array.isArray(hits)) return true;
		return hits.some((hit) => !hit.edges?.size || [...hit.edges].some((edge) => !SCENE_EDGES.has(edge.type)));
	} catch {
		return false;
	}
}

/** Scenes this client has been told it can't read, being on another (offCanvas). */
const toldOffCanvas = new Set();

/**
 * Whether a scene isn't the one on this client's canvas, whose walls and squares are the only ones it can read (M149).
 * The first time for a scene, the user is told the walls there were left out.
 * @param {Scene|null|undefined} scene
 * @returns {boolean}
 */
export function offCanvas(scene) {
	if (!scene || (canvas.ready && canvas.scene === scene)) return false;
	if (!toldOffCanvas.has(scene.id)) {
		toldOffCanvas.add(scene.id);
		ui.notifications.info(t("spycraft.combat.offCanvas", { scene: scene.name }));
	}
	return true;
}

/**
 * Whether a wall stops movement between two points on a scene. Only the scene on the canvas has walls to test.
 * @param {Scene} scene
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {boolean}
 */
export const moveWalled = (scene, from, to) => canvas.ready && canvas.scene === scene && walled(from, to, "move");

/**
 * Whether a wall that blocks sight stands between two points on the viewed scene (a scenery stash, p163; M126).
 * @param {Scene} scene
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {boolean}
 */
export const sightWalled = (scene, from, to) => canvas.ready && canvas.scene === scene && walled(from, to, "sight");

/**
 * Whether one token can see another on the canvas: no wall that blocks sight stands between their centers. Used by
 * the conditions that end out of sight (module/actions/condition-play.js, p343–344).
 * @param {Token|TokenDocument} from
 * @param {Token|TokenDocument} to
 * @returns {boolean}
 */
export function inSight(from, to) {
	if (!onCanvas(from) || !onCanvas(to)) return false;
	const [start, end] = [tokenCenter(docOf(from)), tokenCenter(docOf(to))];
	if (!walled(start, end, "sight")) return true;
	// X-ray vision sees through walls whose Damage saves add up to no more than its limit (p283; M122).
	const limit = Number(docOf(from).actor?.system?.featEffects?.xRaySees) || 0;
	return limit > 0 && xRaySees(limit, sightWallsBetween(start, end).map(wallSave));
}

/** The wall flag holding its Damage save bonus, which the GC sets in the wall's config (Table 4.8, p226; M122). */
export const WALL_SAVE_FLAG = "damageSave";

/**
 * A wall's Damage save bonus: the GC's, or drywall 4–7 in. thick (+10).
 * @param {WallDocument} wall
 * @returns {number}
 */
export function wallSave(wall) {
	const value = wall?.getFlag?.(SYSTEM_ID, WALL_SAVE_FLAG);
	return value !== null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : DEFAULT_WALL_SAVE;
}

/**
 * The walls on the canvas's scene that block sight across a line: any that sight doesn't pass, but an open door.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {WallDocument[]}
 */
function sightWallsBetween(from, to) {
	const { NONE } = CONST.WALL_SENSE_TYPES;
	return (canvas.scene?.walls ?? []).filter((wall) => wall.sight !== NONE && !(wall.door && wall.ds === CONST.WALL_DOOR_STATES.OPEN)
		&& foundry.utils.lineSegmentIntersects(from, to, { x: wall.c[0], y: wall.c[1] }, { x: wall.c[2], y: wall.c[3] }));
}

/**
 * Whether one token can hear another on the canvas: no wall that blocks sound stands between their centers (p352;
 * M75, module/actions/senses.js).
 * @param {Token|TokenDocument} from
 * @param {Token|TokenDocument} to
 * @returns {boolean}
 */
export function inHearing(from, to) {
	if (!onCanvas(from) || !onCanvas(to)) return false;
	return !walled(tokenCenter(docOf(from)), tokenCenter(docOf(to)), "sound");
}

/**
 * The cover walls give a target against an attacker (p347): corner to corner, as coverFromCorners counts it.
 * @param {Token|TokenDocument|null} from
 * @param {Token|TokenDocument|null} to
 * @returns {number|null} A cover step, or null when the map isn't read.
 */
export function wallCover(from, to) {
	if (!readsMap("cover") || !from || !to || !onCanvas(from) || !onCanvas(to)) return null;
	const targets = corners(to);
	return coverFromCorners(corners(from).map((corner) => targets.filter((point) => walled(corner, point)).length));
}

/**
 * The cover walls give a character against a blast (p338, p347): how many of their token's corners a wall hides
 * from the point it went off.
 * @param {{x: number, y: number}|null} origin
 * @param {Token|TokenDocument|null} token
 * @returns {number|null} A cover step, or null when the map isn't read.
 */
export function blastCover(origin, token) {
	if (!readsMap("cover") || !origin || !token || !onCanvas(token)) return null;
	return coverFromCorners([corners(token).filter((point) => walled(origin, point)).length]);
}

/**
 * How a character moved in their most recent Initiative Count, and whether it was toward a blast (p338), from the
 * moves their combatant kept (module/actions/exertion.js).
 * @param {{x: number, y: number}|null} origin
 * @param {TokenDocument} token
 * @returns {{moved: "none"|"half"|"full", toward: boolean}|null} Null when the map isn't read or they aren't fighting.
 */
export function blastMoves(origin, token) {
	if (!readsMap("blastMoves") || !token?.actor) return null;
	const combatant = game.combats.filter((combat) => combat.started).flatMap((combat) => [...combat.combatants])
		.find((entry) => entry.tokenId === token.id && entry.sceneId === token.parent?.id) ?? combatantOf(token.actor);
	if (!combatant?.combat?.started) return null;
	const system = combatant.system;
	return blastMovement({
		round: { kind: system.moveKind, from: system.moveFrom },
		last: system.lastMove,
		counted: system.counted || combatant.combat.combatant?.id === combatant.id,
		origin,
		at: tokenCenter(token)
	});
}

/**
 * Whether a wall shields a token from a blast's centre, so the blast doesn't reach it (p345).
 * @param {{x: number, y: number}|null} origin
 * @param {TokenDocument} token
 * @returns {boolean}
 */
export function shieldedFrom(origin, token) {
	if (!readsMap("blastWalls") || !origin || !onCanvas(token)) return false;
	return walled(origin, tokenCenter(token), "move");
}

/**
 * A flag of the first Region at a point that sets it.
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @param {string} key The flag, under the system's scope.
 * @returns {string} "" when no Region there sets it.
 */
function regionFlagAt(scene, point, key) {
	for (const region of scene?.regions ?? []) {
		const value = region.getFlag(SYSTEM_ID, key);
		if (!value) continue;
		try {
			const inside = region.testPoint ? region.testPoint({ ...point, elevation: 0 }) : region.object?.testPoint?.(point, 0);
			if (inside) return value;
		} catch {
			// A Region that can't say counts as elsewhere.
		}
	}
	return "";
}

/**
 * The terrain at a point: the first Region there that names one, else the scene's own (p208–209).
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @returns {string} A TERRAINS key or "urban"; "" when none is set.
 */
export function terrainAtPoint(scene, point) {
	return regionFlagAt(scene, point, "terrain") || (scene?.getFlag(SYSTEM_ID, "terrain") ?? "");
}

/**
 * What Table 4.76 reads where a vehicle is (p294–295): the terrain, the ground's terrain modifier (the first Region
 * there that names one, else the scene's) and the scene's weather; and whether there's snow there, for snow tires.
 * @param {Scene|null} scene
 * @param {{x: number, y: number}|null} point Null for the scene as a whole.
 * @returns {{terrain: string, ground: string, weather: Record<string, string>, snow: boolean}}
 */
export function vehicleHazardsAt(scene, point) {
	const terrain = point ? terrainAtPoint(scene, point) : scene?.getFlag(SYSTEM_ID, "terrain") ?? "";
	const ground = (point ? regionFlagAt(scene, point, "vehicleGround") : "") || (scene?.getFlag(SYSTEM_ID, "vehicleGround") ?? "");
	const weather = sceneWeather(scene);
	// Snow underfoot or falling, for snow tires (p299; M146).
	const surface = point ? surfaceAtPoint(scene, point) : scene?.getFlag(SYSTEM_ID, "surface") ?? "";
	const known = ground in HAZARD_GROUND ? ground : "";
	const snow = inSnow({ surface, terrain, ground: known, weather, fall: scene?.getFlag(SYSTEM_ID, "weather.fall") ?? "" });
	return { terrain, ground: known, weather, snow };
}

/**
 * A scene's weather (Tables 4.76 and 5.14): each group the GC has set, with its level.
 * @param {Scene|null} scene
 * @returns {Record<string, string>}
 */
export function sceneWeather(scene) {
	return Object.fromEntries(WEATHER_GROUPS.map((group) => [group, scene?.getFlag(SYSTEM_ID, `weather.${group}`) ?? ""]).filter(([, level]) => level));
}

/**
 * The ambient noise at a point (Table 5.14): the first Region there that sets it, else the scene's.
 * @param {Scene|null} scene
 * @param {{x: number, y: number}|null} point
 * @returns {string} An AMBIENT_NOISE key, or "" when none is set.
 */
export function noiseAt(scene, point) {
	const noise = (point ? regionFlagAt(scene, point, "noise") : "") || (scene?.getFlag(SYSTEM_ID, "noise") ?? "");
	return noise in AMBIENT_NOISE ? noise : "";
}

/**
 * What the weather and noise do to a character's senses where they stand (Table 5.14), with the smoke they're in
 * counted once against fog.
 * @param {Actor} actor
 * @param {Token|null} token Theirs, on the canvas.
 * @returns {import("../rules/map-reading.js").SenseConditions}
 */
function senseConditionsAt(actor, token) {
	const scene = canvas.scene;
	return senseConditions({
		weather: sceneWeather(scene), snow: scene?.getFlag(SYSTEM_ID, "weather.fall") === "snow",
		noise: noiseAt(scene, token ? tokenCenter(token) : null), smoke: actor?.system?.conditionEffects?.smoke ?? 0,
		// Firefighter Training: smoke's visual range penalty at half (p208).
		halveSmoke: halvesSense(actor, "smoke"),
		// Under the water, its clarity and depth (Table 5.14, p353; M115).
		water: waterAt(actor, token)
	});
}

/**
 * The water a character underwater is in (Table 5.14, p353; M115): the clarity the first Region there names, else the
 * scene's, else common water; and the depth of the character's dive (module/actions/environment.js), else the Region's
 * or scene's band, else 1–30 ft. Null for a character not underwater.
 * @param {Actor|null} actor
 * @param {Token|null} token
 * @returns {{clarity: string, depth: string|number}|null}
 */
export function waterAt(actor, token) {
	if (!actor?.statuses?.has("underwater")) return null;
	const scene = canvas.scene;
	const point = token ? tokenCenter(token) : null;
	const read = (key) => (point ? regionFlagAt(scene, point, key) : "") || (scene?.getFlag(SYSTEM_ID, key) ?? "");
	const clarity = read("water.clarity");
	const band = read("water.depth");
	const dived = actor.getFlag(SYSTEM_ID, "dive")?.depth;
	return {
		clarity: clarity in SENSE_WATER.clarity ? clarity : "common",
		depth: Number(dived) > 0 ? Number(dived) : SENSE_WATER.depth.some((row) => row.key === band) ? band : "to30"
	};
}

/**
 * The light a character under the water sees by (p353 †): within 30 ft. of the surface the light above counts at half,
 * deeper not at all, its row's numbers halved toward nothing. Pitch black stays pitch black within reach of the surface.
 * @param {{check: number, defense: number, visual: number|null}} entry
 * @param {{depth: string|number}|null} water
 * @returns {{check: number, defense: number, visual: number|null}}
 */
function lightUnderwater(entry, water) {
	if (!water) return entry;
	const near = depthBand(water.depth).upTo <= SURFACE_REACH;
	return {
		check: fromAbove(entry.check, near), defense: fromAbove(entry.defense, near),
		visual: entry.visual === null && near ? null : fromAbove(entry.visual ?? 0, near)
	};
}

/**
 * Whether a character's feats halve one of their sense penalties (module/rules/senses.js HALVED_SENSES; M75).
 * @param {Actor|null|undefined} actor
 * @param {string} key
 * @returns {boolean}
 */
const halvesSense = (actor, key) => (actor?.system?.featEffects?.senseHalved ?? []).includes(key);

/**
 * The special surface at a point: the first Region there that names one, which may name plain ground, else the
 * scene's own (Table 5.3, p327).
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @returns {string} A SURFACES key; "" for plain ground.
 */
export function surfaceAtPoint(scene, point) {
	const surface = regionFlagAt(scene, point, "surface") || (scene?.getFlag(SYSTEM_ID, "surface") ?? "");
	return surface in SURFACES ? surface : "";
}

/**
 * The costliest special surface under a token's footprint with its top-left corner in a square: one a character
 * must climb before any other (Table 5.3, p327).
 * @param {TokenDocument} token
 * @param {{x: number, y: number}} square
 * @returns {string|null} A SURFACES key, or null for plain ground.
 */
function footprintSurface(token, square) {
	const scene = token.parent;
	const size = scene.grid.size;
	const cost = (key) => SURFACES[key].cost ?? Infinity;
	let found = null;
	for (const { x, y } of tokenSquares(token, { x: square.x * size, y: square.y * size })) {
		const key = surfaceAtPoint(scene, { x: (x + 0.5) * size, y: (y + 0.5) * size });
		if (key && (!found || cost(key) > cost(found))) found = key;
	}
	return found;
}

/**
 * What the special surfaces cost a token's move (Table 5.3, p327), from the squares its footprint enters on the way.
 * Square grids only.
 * @param {TokenDocument} token
 * @param {{x: number, y: number}[]|null} path The squares its top-left corner walks through, the starting one first.
 * @returns {ReturnType<typeof surfaceCost>|null} Null when the map isn't read.
 */
export function moveSurfaces(token, path) {
	const scene = token?.parent;
	if (!readsMap("surfaces") || !scene?.grid || scene.grid.type !== CONST.GRID_TYPES.SQUARE || !(path?.length >= 2)) return null;
	const [from, ...entered] = path.map((square) => footprintSurface(token, square));
	const diagonal = path.slice(1).map((square, index) => square.x !== path[index].x && square.y !== path[index].y);
	return surfaceCost(entered, { step: scene.grid.distance, from, diagonal });
}

/**
 * The ambient light at a point (Table 5.14): the light sources reaching it, else the scene's darkness.
 * @param {{x: number, y: number}} point
 * @returns {string} An AMBIENT_LIGHT key.
 */
export function lightAtPoint(point) {
	let lit = null;
	try {
		for (const source of canvas.effects?.lightSources ?? []) {
			if (!source.active || source.isPreview || !source.shape?.contains?.(point.x, point.y)) continue;
			const reach = Math.hypot(point.x - source.x, point.y - source.y);
			lit = reach <= (source.data?.bright ?? 0) ? "bright" : lit ?? "dim";
			if (lit === "bright") break;
		}
	} catch {
		lit = null;
	}
	return ambientLight({ darkness: sceneDarkness(), lit });
}

/** @returns {number} The viewed scene's darkness level, 0 to 1, as the canvas has it now. */
export const sceneDarkness = () => canvas.environment?.darknessLevel ?? canvas.scene?.environment?.darknessLevel ?? 0;

/**
 * A character's token on the canvas, if they have one.
 * @param {Actor} actor
 * @returns {Token|null}
 */
function tokenFor(actor) {
	return canvas.ready && actor ? placedToken(actor) : null;
}

/** The `when` conditions read from the map, which only the rules that use them pay for. */
const MAP_CONDITIONS = Object.freeze(["terrain", "terrainOrUnderwater", "notTerrain", "light", "odds"]);

/**
 * Whether any of these rules has a `when` condition read from the map (mapContext).
 * @param {object[]} rules
 * @returns {boolean}
 */
export const rulesReadMap = (rules) => rules.some((rule) => MAP_CONDITIONS.some((key) => key in (rule.when ?? {})));

/**
 * The terrain a character stands in, if the GC lets the system read it; "" otherwise.
 * @param {Actor} actor
 * @returns {string}
 */
export function mapTerrain(actor) {
	const token = tokenFor(actor);
	return token && readsMap("terrain") ? terrainAtPoint(canvas.scene, tokenCenter(token)) : "";
}

/**
 * What the map says about a roller for their rules (module/actions/feat-rules.js rollerContext): the terrain they
 * stand in, the light there and their side's numerical advantage. Only what the GC lets the system read.
 * @param {Actor} actor
 * @returns {{terrain?: string, light?: string, odds?: number}}
 */
export function mapContext(actor) {
	const token = tokenFor(actor);
	if (!token) return {};
	const context = {};
	const center = tokenCenter(token);
	const terrain = mapTerrain(actor);
	if (terrain) context.terrain = terrain;
	if (readsMap("light")) context.light = lightAtPoint(center);
	if (readsMap("odds")) context.odds = oddsFor(token);
	return context;
}

/**
 * What helps a character see in the dark (module/rules/field-gear.js SIGHTS): low-light vision (p450), goggles worn
 * and switched on with night vision or thermal imaging (p279), and the night vision or thermal sight on the weapon they
 * attack with (p319, p321).
 * @param {Actor|null} actor
 * @param {Item|null} [weapon]
 * @returns {string[]}
 */
export function sightsOf(actor, weapon = null) {
	const sights = new Set(weapon?.system?.handling?.sights ?? []);
	// An NPC's trait, or an agent's ability (Low-Light Vision: the Scout's Huntsman, p45, and the Sniper's Perfect Killer, p82).
	if (actor?.system?.traits?.includes?.("lowLightVision") || actor?.system?.featEffects?.lowLightVision) sights.add("lowLight");
	for (const item of actor?.items ?? []) {
		const system = item.system;
		if (item.type !== "gear" || system.itemKind !== "goggles" || !system.optics?.size || !system.power?.on || system.idle || system.carried === false) continue;
		if (system.condition && system.condition !== "intact") continue;
		for (const optic of system.optics) if (SIGHTS.includes(optic)) sights.add(optic);
	}
	return [...sights];
}

/**
 * What the light around a target does to the Defense it has against an attacker who sees by light (Table 5.14):
 * low-light vision ignores all but pitch black (p450), night vision only faint light (p319), and a thermal sight all
 * darkness, since a character is warmer than the scenery (p321).
 * @param {Actor} attacker
 * @param {Token|TokenDocument|null} target
 * @param {Item|null} [weapon] The weapon attacking, whose sights count.
 * @param {string[]} [sights] sightsOf(attacker, weapon), when read once for many targets.
 * @param {object} [options]
 * @param {boolean} [options.closeSight=false] The attacker is never blinded against this target, so pitch black adds
 *   nothing (Night Training within 10 ft., p209; M75).
 * @returns {number}
 */
export function lightDefense(attacker, target, weapon = null, sights = null, { closeSight = false } = {}) {
	if (!readsMap("light") || !target || !canvas.ready) return 0;
	const light = bestLight(lightAtPoint(tokenCenter(target)), sights ?? sightsOf(attacker, weapon));
	if (closeSight && light === "none") return 0;
	return lightFor(light).defense;
}

/**
 * What the light where a character stands does to their Vision-tagged checks (Table 5.14), through what they see the
 * dark with: a thermal sight only when the check is aimed at a character, who's warmer than the scenery (p321).
 * @param {Actor} actor
 * @param {object} [options]
 * @param {Actor|null} [options.aimedAt]
 * @returns {number}
 */
export function lightCheck(actor, { aimedAt = null } = {}) {
	if (!readsMap("light")) return 0;
	const token = tokenFor(actor);
	if (!token) return 0;
	return lightSeen(actor, token, aimedAt).check;
}

/**
 * The light where a character stands, as what they see the dark with leaves it (Table 5.14).
 * @param {Actor} actor
 * @param {Token} token
 * @param {Actor|null} aimedAt
 * @returns {{check: number, defense: number, visual: number|null}}
 */
function lightSeen(actor, token, aimedAt) {
	const light = bestLight(lightAtPoint(tokenCenter(token)), sightsOf(actor), { warm: Boolean(aimedAt?.system?.isCharacter) });
	const entry = lightFor(light);
	// Night Training: the visual range penalty at dawn, dusk and night at half (p209).
	const seen = { ...entry, visual: nightVisual(entry.visual, light, halvesSense(actor, "nightLight")) };
	// Under the water the light above counts at half near the surface, not at all deeper (p353 †; M115).
	return readsMap("senses") ? lightUnderwater(seen, waterAt(actor, token)) : seen;
}

/**
 * What the light, weather, noise and distance do to a Vision- or Hearing-tagged check (Table 5.14, p352–353). The
 * weather is the scene's and the noise is where the roller stands; the distance counts for a check aimed at someone
 * with a token on the canvas, in the roller's visual and hearing range increments (Wis × 10 ft. and × 5 ft., or an
 * improved sense's, p450). With the senses not read, only the light counts, on a Vision-tagged check.
 * @param {Actor} actor
 * @param {object} options
 * @param {string[]} options.tags The check's tags.
 * @param {Actor|null} [options.aimedAt]
 * @param {boolean} [options.range=true] Whether the distance to them counts; not where the check's table counts it.
 * @param {string|null} [options.skill] The check's skill: Wind Rider halves a Notice check's visual range penalty (p195).
 * @param {number|null} [options.visualIncrement] The visual range increment of a device looked through, in feet (a
 *   fiberscope's 5 ft., p288; module/rules/surveillance.js lookingThrough).
 * @param {number[]} [options.ignoredVisual] Visual range increments whose penalty doesn't count (binoculars' 2nd and
 *   4th, p214; M120).
 * @returns {{modifier: number, out: boolean, sense: string|null, feet: number|null}}
 */
export function senseModifier(actor, { tags, aimedAt = null, range = true, skill = null, visualIncrement = null, ignoredVisual = [] }) {
	const token = tokenFor(actor);
	const light = token && readsMap("light") ? lightSeen(actor, token, aimedAt) : null;
	if (!readsMap("senses") || !token) return { modifier: tags.includes("VIS") ? light?.check ?? 0 : 0, out: false, sense: null, feet: null };
	const conditions = senseConditionsAt(actor, token);
	const other = range && aimedAt && aimedAt !== actor ? tokenFor(aimedAt) : null;
	const feet = other ? distanceBetween(token, other) : null;
	const increments = lookingThrough(incrementsFor(actor, light, conditions), visualIncrement);
	const halveVisualRange = skill === "notice" && halvesSense(actor, "noticeRange");
	// Looking through a device that sets its own increment, the check is made by sight alone (a fiberscope, p288).
	const senses = visualIncrement > 0 ? tags.filter((tag) => tag !== "HER") : tags;
	// A laser microphone's listening point: hearing is measured from there (p279; M145).
	const listen = other && senses.includes("HER") ? listeningPoint(actor) : null;
	const hearingFeet = listen ? distanceBetween(listen, other) : undefined;
	return { ...senseCheck({ tags: senses, conditions, increments, feet, light: light?.check ?? 0, halveVisualRange, ignoredVisual, hearingFeet }), feet };
}

/**
 * Where a character hears from, when it isn't where they stand (p279; M145): a laser microphone's listening point on the
 * scene the canvas shows, while its user keeps still (their token where it was as they aimed) and, in a fight, keeps
 * concentrating, with the microphone still theirs. Null otherwise.
 * @param {Actor|null} actor
 * @returns {{x: number, y: number}|null}
 */
export function listeningPoint(actor) {
	const point = actor?.getFlag?.(SYSTEM_ID, LISTEN_FLAG);
	if (!point || !canvas?.ready || point.scene !== canvas.scene?.id || !actor.items?.has(point.item)) return null;
	const token = tokenFor(actor);
	const document = token?.document ?? token;
	const fighting = Boolean(combatantOf(actor)?.combat?.started);
	const holds = listeningHolds(point, document ? { scene: document.parent?.id ?? null, x: document.x, y: document.y } : null, {
		fighting, concentrating: Boolean(actor.statuses?.has("concentrating"))
	});
	return holds ? { x: point.point.x, y: point.point.y } : null;
}

/**
 * Whether sound reaches a token from a point on the canvas: no wall that blocks sound between them (a laser
 * microphone's listening point, p279; M145).
 * @param {{x: number, y: number}} point
 * @param {Token|TokenDocument} to
 * @returns {boolean}
 */
export function heardAt(point, to) {
	if (!point || !onCanvas(to)) return false;
	return !walled(point, tokenCenter(docOf(to)), "sound");
}

/**
 * A character's visual and hearing range increments where they stand (p352, Table 5.14), as senseModifier reads them.
 * @param {Actor} actor
 * @param {{visual: number|null}|null} light lightSeen's, or null when the light isn't read.
 * @param {import("../rules/map-reading.js").SenseConditions} conditions
 * @returns {{visual: number|null, hearing: number}}
 */
function incrementsFor(actor, light, conditions) {
	const senses = actor.system.senses ?? {};
	return senseIncrements({
		wis: actor.system.attributes?.wis?.value ?? 0, vision: senses.vision ?? 0, hearing: senses.hearing ?? 0, extra: senses.extra ?? 0,
		light: light ? light.visual : 0, conditions
	});
}

/**
 * A character's range increments on the map, for whether they can see or hear someone (module/actions/senses.js; M75):
 * null when the senses aren't read or they have no token there.
 * @param {Actor} actor
 * @returns {{visual: number|null, hearing: number}|null}
 */
export function rangeIncrements(actor) {
	const token = tokenFor(actor);
	if (!readsMap("senses") || !token) return null;
	const light = readsMap("light") ? lightSeen(actor, token, null) : null;
	return incrementsFor(actor, light, senseConditionsAt(actor, token));
}

/**
 * What the weather around a target adds to its Defense (Table 5.14, p353): the scene's, with the smoke either side
 * stands in counted once against fog, as sightDefense counts it.
 * @param {Actor} attacker
 * @param {Actor} target
 * @returns {number}
 */
export function weatherDefense(attacker, target) {
	if (!readsMap("senses") || !canvas.ready) return 0;
	const smoke = Math.max(attacker?.system?.conditionEffects?.smoke ?? 0, target?.system?.conditionEffects?.smoke ?? 0);
	const scene = canvas.scene;
	// The water either side is under counts instead, at the murkier and deeper of the two (Table 5.14, p353; M115).
	const conditions = (actor) => senseConditions({
		weather: sceneWeather(scene), snow: scene?.getFlag(SYSTEM_ID, "weather.fall") === "snow", smoke, water: actor ? waterAt(actor, tokenFor(actor)) : null
	}).defense;
	return Math.max(conditions(null), ...[attacker, target].filter((actor) => actor?.statuses?.has("underwater")).map(conditions));
}

/**
 * Whether a character's visual range increment has fallen below 0 ft. where they stand, which blinds them until it
 * improves (Table 5.14 *, p353; M115). Only with the senses read, and a token on the canvas.
 * @param {Actor|null} actor
 * @returns {boolean}
 */
export function sightGone(actor) {
	if (!actor || !canvas?.ready) return false;
	return Boolean(rangeIncrements(actor)?.blinded);
}

/** Whether a token is able to fight: not dead, helpless, unconscious or the like. */
const able = (token) => Boolean(token.actor) && !harmless(token.actor);

/**
 * A token's side's numerical advantage on its scene: able allies for each able opponent (p174).
 * @param {Token} token
 * @returns {number}
 */
export function oddsFor(token) {
	const side = token.document.disposition;
	const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
	if (side !== FRIENDLY && side !== HOSTILE) return 0;
	// Those physically in the fight count (p174): a flat-footed or stunned character still does, a fallen one doesn't.
	const tokens = canvas.tokens.placeables.filter((other) => other.actor && inFight(other.actor.statuses));
	const ours = tokens.filter((other) => other.document.disposition === side);
	const theirs = tokens.filter((other) => other.document.disposition === (side === FRIENDLY ? HOSTILE : FRIENDLY));
	// A side with Tactical Advantage counts each member twice (p177); one with Ten Against Ten Thousand can't be
	// outnumbered (p84). Their rules are read without the map, whose odds these make.
	const holds = (members, key) => Boolean(sideEffect(null, key, { members, map: false }));
	return sideOdds({
		own: ours.length, opposed: theirs.length, ownDouble: holds(ours, "sideCountsDouble"), opposedDouble: holds(theirs, "sideCountsDouble"),
		opposedUnoutnumbered: holds(theirs, "sideNeverOutnumbered")
	});
}

/**
 * Whether a terrified character is cornered (p344): every square around them is walled off or taken.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function isCornered(actor) {
	if (!readsMap("fleeing") || !actor?.statuses?.has("terrified")) return false;
	const token = tokenFor(actor);
	if (!token || canvas.grid.isGridless) return false;
	const doc = token.document;
	const size = canvas.grid.size;
	const taken = new Set(canvas.tokens.placeables.filter((other) => other !== token && able(other))
		.flatMap((other) => tokenSquares(other.document)).map(({ x, y }) => `${x},${y}`));
	const from = tokenCenter(doc);
	const open = [];
	for (const [di, dj] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
		const at = { x: doc.x + di * size * doc.width, y: doc.y + dj * size * doc.height };
		const squares = tokenSquares(doc, at);
		open.push(!squares.some(({ x, y }) => taken.has(`${x},${y}`)) && !walled(from, tokenCenter(doc, at), "move"));
	}
	return cornered(open);
}

/**
 * An opponent's square a move passes through on the way (p328), when nothing lets it: the mover isn't Tiny or smaller
 * nor 3 Size categories apart from them (passesBySize), isn't tumbling (p111), and no feat lets them pass (Equilibrium
 * Supremacy, p196). Allies' squares may always be passed through.
 * @param {TokenDocument} doc
 * @param {object} movement
 * @param {Map<string, TokenDocument[]>} held The able tokens in each square, by "x,y".
 * @param {string} size The mover's Size.
 * @returns {TokenDocument|null}
 */
function passedThrough(doc, movement, held, size) {
	if (doc.actor?.system?.featEffects?.passOpponents || tumbleFeetLeft(doc.actor) > 0) return null;
	const grid = doc.parent.grid;
	const points = [movement.origin ?? doc, ...(movement.passed?.waypoints ?? []), ...(movement.pending?.waypoints ?? [])].filter(Boolean);
	const path = walkedSquares(points.map((point) => ({ x: Math.floor(point.x / grid.size), y: Math.floor(point.y / grid.size) })));
	for (const square of path.slice(1, -1)) {
		const through = tokenSquares(doc, { x: square.x * grid.size, y: square.y * grid.size }).map(({ x, y }) => `${x},${y}`);
		for (const key of through) {
			const foe = (held.get(key) ?? []).find((other) => other.disposition !== doc.disposition
				&& other.disposition !== CONST.TOKEN_DISPOSITIONS.NEUTRAL && !passesBySize(size, actorSize(other.actor)));
			if (foe) return foe;
		}
	}
	return null;
}

/**
 * Stop a player ending a move in a square someone already holds (p328), unless their Closed Stance or Equilibrium
 * Supremacy lets them share an opponent's (p186, p196), or there's room for them by Size (squareRoom, p351); and moving
 * through an opponent's square without a Tumble or the Size to pass (passedThrough). A bound, flat-footed, helpless,
 * stunned, unconscious or dead occupant may be passed through but still fills their square (F-161). The GC moves
 * freely, and so does a move the system makes, which picked its square by its own rules: a trick's move through an
 * opponent, a shift to their far side, a pull into a holder's square (token-moves.js FORCED_MOVE; F-120, F-158).
 * Tokens the GC has hidden don't count, nor those hidden from the mover, and one the player can't see isn't named.
 * @param {TokenDocument} doc
 * @param {object} movement The pending TokenMovementOperation.
 * @param {object} [operation] The update's options.
 * @returns {boolean|void}
 */
function onPreMoveToken(doc, movement, operation) {
	if (game.user.isGM || forcedMove(operation) || !readsMap("occupancy") || !doc.parent?.grid || doc.parent.grid.type !== CONST.GRID_TYPES.SQUARE) return;
	const end = movement.destination ?? movement.pending?.waypoints?.at(-1);
	if (!end) return;
	const sharesOpponents = Boolean(doc.actor?.system?.featEffects?.shareOpponentSquare);
	const size = actorSize(doc.actor);
	// Those on the map the mover would meet, apart from a feat that lets them share an opponent's square.
	const there = doc.parent.tokens.filter((other) => other !== doc && other.actor && !other.hidden && !hiddenFrom(other.actor, doc.actor)
		&& !(sharesOpponents && other.disposition !== doc.disposition));
	const bySquare = (tokens) => {
		const map = new Map();
		for (const other of tokens) for (const { x, y } of tokenSquares(other)) map.set(`${x},${y}`, [...(map.get(`${x},${y}`) ?? []), other]);
		return map;
	};
	// Every occupant fills their square; only those able to stop the mover bar the way through.
	const filled = bySquare(there);
	const held = bySquare(there.filter((other) => !harmless(other.actor, { hidden: false })));
	// A square holds one Medium or bigger character, 2 Small, 4 Tiny and so on (p328, p351).
	const mine = tokenSquares(doc, end).map(({ x, y }) => `${x},${y}`);
	const crowded = mine.find((key) => filled.has(key) && !squareRoom([size, ...filled.get(key).map((other) => actorSize(other.actor))]));
	const through = crowded ? null : passedThrough(doc, movement, held, size);
	const blocker = crowded ? filled.get(crowded)[0] : through;
	if (!blocker) return;
	const seen = blocker.object?.visible ?? false;
	// Passing through is refused in its own words: the mover wasn't ending there (F-158).
	const key = through ? (seen ? "passedThrough" : "passedThroughUnseen") : (seen ? "occupied" : "occupiedUnseen");
	ui.notifications.warn(t(`spycraft.mapReading.${key}`, { name: doc.name, other: blocker.name }));
	return false;
}

/**
 * Stop a door opening while every token the user controls is an animal without open doors (p450). Closing one is
 * always allowed, and so is opening one with no token controlled.
 * @param {WallDocument} wall
 * @param {object} changes
 * @param {object} _options
 * @param {string} userId
 * @returns {boolean|void}
 */
function onPreUpdateWall(wall, changes, _options, userId) {
	const { OPEN } = CONST.WALL_DOOR_STATES;
	if (userId !== game.user.id || !readsMap("doors") || changes.ds !== OPEN || wall.ds === OPEN) return;
	const controlled = canvas.ready ? canvas.tokens.controlled.filter((token) => token.actor) : [];
	if (!controlled.length || controlled.some((token) => canOpenDoors(token.actor.system))) return;
	ui.notifications.warn(t("spycraft.npc.cantOpenDoor", { name: controlled[0].name }));
	return false;
}

/**
 * Add a field for one of the system's flags to a document's sheet, after its last field. GC only, and only once.
 * @param {HTMLElement} html
 * @param {object} field
 * @param {string} field.marker  The class that marks it.
 * @param {string} field.label
 * @param {string} field.hint
 * @param {() => string} field.control The input's HTML.
 */
function addFlagField(html, { marker, label, hint, control }) {
	if (!game.user.isGM || !(html instanceof HTMLElement) || html.querySelector(`.${marker}`)) return;
	const form = html.querySelector("form") ?? (html.tagName === "FORM" ? html : null);
	const anchor = form?.querySelector(".form-group:last-of-type, fieldset:last-of-type");
	if (!anchor) return;
	const group = document.createElement("div");
	group.className = `form-group ${marker}`;
	group.innerHTML = `<label>${label}</label><div class="form-fields">${control()}</div><p class="hint">${hint}</p>`;
	anchor.after(group);
}

/**
 * Add a select for one of the system's flags to a Region's or scene's sheet, after its last field.
 * @param {Scene|RegionDocument} target The scene or Region being configured.
 * @param {HTMLElement} html
 * @param {object} field
 * @param {string} field.key     The flag, perhaps nested; its select is marked spycraft-<key>-field.
 * @param {string[]} field.keys  Its choices; "" for none comes first.
 * @param {(key: string) => string} field.label The label of each choice.
 * @param {string} [field.hint]  The hint's localization key, spycraft.mapReading.<key>Hint by default.
 */
function addFlagSelect(target, html, { key, keys, label, hint = `spycraft.mapReading.${key}Hint` }) {
	// A nested flag ("weather.fog") is marked spycraft-weather-fog-field.
	addFlagField(html, {
		marker: `spycraft-${key.replaceAll(".", "-")}-field`, label: t(`spycraft.mapReading.${key}`), hint: t(hint),
		control: () => {
			const current = target.getFlag(SYSTEM_ID, key) ?? "";
			const options = ["", ...keys].map((choice) => `<option value="${choice}"${choice === current ? " selected" : ""}>${choice ? label(choice) : "—"}</option>`).join("");
			return `<select name="flags.${SYSTEM_ID}.${key}">${options}</select>`;
		}
	});
}

/**
 * A terrain select for a Region's or scene's sheet, so Terrain feats and the map read it (p208–209).
 * @param {Scene|RegionDocument} target
 * @param {HTMLElement} html
 */
const addTerrainField = (target, html) => addFlagSelect(target, html, {
	key: "terrain", keys: [...TERRAINS, "urban"], label: (key) => t(`spycraft.npc.terrains.${key}`)
});

/**
 * A special surface select for a Region's sheet, for the Speed moves across it use (Table 5.3, p327). A Region may
 * name plain ground, to clear the scene's surface where it lies.
 * @param {RegionDocument} region
 * @param {HTMLElement} html
 */
const addSurfaceField = (region, html) => addFlagSelect(region, html, {
	key: "surface", keys: ["plain", ...Object.keys(SURFACES)], label: (key) => t(`spycraft.mapReading.surfaces.${key}`)
});

/**
 * A special surface select for a scene's sheet: the ground everywhere a Region doesn't say otherwise.
 * @param {Scene} scene
 * @param {HTMLElement} html
 */
const addSceneSurfaceField = (scene, html) => addFlagSelect(scene, html, {
	key: "surface", keys: Object.keys(SURFACES), label: (key) => t(`spycraft.mapReading.surfaces.${key}`), hint: "spycraft.mapReading.sceneSurfaceHint"
});

/**
 * A terrain modifier select for vehicles (Table 4.76, p295), on a Region's or scene's sheet.
 * @param {Scene|RegionDocument} target
 * @param {HTMLElement} html
 */
const addVehicleGroundField = (target, html) => addFlagSelect(target, html, {
	key: "vehicleGround", keys: Object.keys(HAZARD_GROUND), label: (key) => t(`spycraft.vehicleHazards.ground.${key}`)
});

/**
 * The scene's weather for vehicles, one select for each kind (Table 4.76, p295).
 * @param {Scene} scene
 * @param {HTMLElement} html
 */
function addWeatherFields(scene, html) {
	for (const group of WEATHER_GROUPS) {
		addFlagSelect(scene, html, {
			key: `weather.${group}`, keys: Object.keys(HAZARD_WEATHER[group].levels),
			label: (level) => t(`spycraft.vehicleHazards.weather.${group}.${level}`), hint: "spycraft.vehicleHazards.weatherHint"
		});
	}
	// Rain or snow: only rain drowns out sound (Table 5.14, p353).
	addFlagSelect(scene, html, { key: "weather.fall", keys: ["rain", "snow"], label: (key) => t(`spycraft.mapReading.falls.${key}`), hint: "spycraft.mapReading.fallHint" });
	// Which way the wind blows (M144).
	addFlagSelect(scene, html, {
		key: "weather.windTo", keys: WIND_DIRECTIONS,
		label: (key) => t("spycraft.events.weather.toward", { direction: t(`spycraft.events.weather.directions.${key}`) })
	});
}

/**
 * The water's clarity and depth band for a Region's or scene's sheet (Table 5.14, p353; M115), for a character under
 * the water there. A diver's own depth (the Hazards tool's) counts over the band.
 * @param {Scene|RegionDocument} target
 * @param {HTMLElement} html
 */
function addWaterFields(target, html) {
	addFlagSelect(target, html, { key: "water.clarity", keys: Object.keys(SENSE_WATER.clarity), label: (key) => t(`spycraft.mapReading.waterClarity.${key}`), hint: "spycraft.mapReading.water.clarityHint" });
	addFlagSelect(target, html, { key: "water.depth", keys: SENSE_WATER.depth.map((row) => row.key), label: (key) => t(`spycraft.mapReading.waterDepths.${key}`), hint: "spycraft.mapReading.water.depthHint" });
}

/**
 * An ambient noise select for a Region's or scene's sheet (Table 5.14, p353), for Hearing-tagged checks made there.
 * @param {Scene|RegionDocument} target
 * @param {HTMLElement} html
 */
const addNoiseField = (target, html) => addFlagSelect(target, html, {
	key: "noise", keys: Object.keys(AMBIENT_NOISE), label: (key) => t(`spycraft.mapReading.noises.${key}`)
});

/**
 * When a Small or smaller character is killed, the damage left over goes to another random character in their square
 * (Table 5.13 ∆∆, p351): a note to the GC names who, and how much when the wounds say (a special character's past
 * their death threshold). Dealing it is the GC's. The active GC.
 * @param {ActiveEffect} effect
 */
async function onKilled(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses?.has("dead")) return;
	const size = actorSize(actor);
	if (!sharesLeftover(size)) return;
	const token = actorToken(actor);
	if (!token?.parent?.grid) return;
	const squares = new Set(tokenSquares(token).map(({ x, y }) => `${x},${y}`));
	const others = token.parent.tokens.filter((other) => other !== token && other.actor && other.actor !== actor
		&& !other.actor.statuses?.has("dead") && tokenSquares(other).some(({ x, y }) => squares.has(`${x},${y}`)));
	if (!others.length) return;
	const pick = others[Math.floor(Math.random() * others.length)];
	const wounds = actor.system.wounds?.value;
	const leftover = Number.isFinite(wounds) ? Math.max(0, deathThreshold(size) - wounds) : 0;
	const { postNote } = await import("../chat/cards.js");
	await postNote(actor, t(leftover ? "spycraft.mapReading.leftover" : "spycraft.mapReading.leftoverAny", { name: token.name, other: pick.name, amount: leftover }), { mode: "gm" });
}

/**
 * A wall's Damage save bonus on its sheet (Table 4.8, p226), which X-ray vision reads (p283; M122). Left blank, a
 * wall is drywall 4–7 in. thick.
 * @param {WallDocument} wall
 * @param {HTMLElement} html
 */
function addWallSaveField(wall, html) {
	addFlagField(html, {
		marker: "spycraft-wall-save-field", label: t("spycraft.mapReading.wallSave"), hint: t("spycraft.mapReading.wallSaveHint", { save: DEFAULT_WALL_SAVE }),
		control: () => {
			const value = wall.getFlag(SYSTEM_ID, WALL_SAVE_FLAG);
			return `<input type="number" step="1" name="flags.${SYSTEM_ID}.${WALL_SAVE_FLAG}" value="${Number.isFinite(value) ? value : ""}" placeholder="${DEFAULT_WALL_SAVE}">`;
		}
	});
}

/** Called during init. */
export function registerMapReading() {
	for (const feature of MAP_FEATURES) {
		game.settings.register(SYSTEM_ID, settingKey(feature), {
			name: `spycraft.mapReading.settings.${feature}.name`,
			hint: `spycraft.mapReading.settings.${feature}.hint`,
			scope: "world",
			config: true,
			type: Boolean,
			default: true
		});
	}
	Hooks.on("preMoveToken", onPreMoveToken);
	Hooks.on("createActiveEffect", (effect) => onKilled(effect).catch((error) => console.error(error)));
	Hooks.on("preUpdateWall", onPreUpdateWall);
	Hooks.on("renderWallConfig", (app, html) => addWallSaveField(app.document, html));
	Hooks.on("renderRegionConfig", (app, html) => {
		addTerrainField(app.document, html);
		addSurfaceField(app.document, html);
		addVehicleGroundField(app.document, html);
		addNoiseField(app.document, html);
		addWaterFields(app.document, html);
	});
	Hooks.on("renderSceneConfig", (app, html) => {
		addTerrainField(app.document, html);
		addSceneSurfaceField(app.document, html);
		addVehicleGroundField(app.document, html);
		addWeatherFields(app.document, html);
		addNoiseField(app.document, html);
		addWaterFields(app.document, html);
	});
}
