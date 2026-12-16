import { appendControls, flagState, flaggedMessages, postCard, postNote, renderCard } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askActiveGm, mayPlaceOn } from "../queries.js";
import {
	CLUSTER,
	HOT_CASING,
	INCENDIARY,
	RICOCHET_SAVE,
	SQUARE_FEET,
	areaKind,
	blastArea,
	blastDamage,
	blastFeet,
	blastIncrement,
	blastRings,
	blastSquares,
	blastStunRounds,
	casingHot,
	circleRing,
	clusterLeap,
	coneRing,
	containedDice,
	deviate,
	deviates,
	deviationDie,
	explosiveSaves,
	groundZero,
	hotCasing,
	ricochetDistance,
	safeRegionData,
	smothered,
	splashDamage,
	squaresOutline,
	stepOutOfRing,
	coneSquares
} from "../rules/areas.js";
import { measured, placeRegion, regionData as coreRegionData, regionShape } from "../foundry-compat.js";
import { squareKey } from "../rules/grapple.js";
import { placeTokens, squareOf, takenSquares } from "./token-moves.js";
import { cardOutcome } from "../rules/check-card.js";
import { foldsSave } from "../rules/apply-hits.js";
import { contagion, contagionIds } from "../rules/contagions.js";
import { SQUARE_DEFENSE, parseRange, rangePenalty } from "../rules/combat.js";
import { ACID_SHED, acidShed, damageSaveDc, reflexShare } from "../rules/damage.js";
import { ATTENTION_BLAST } from "../rules/events.js";
import { upgradeEffects } from "../rules/gear-rules.js";
import { weaponKind } from "../rules/animation-preset.js";
import { blastLookKey, coneLookKey } from "../rules/effect-catalogue.js";
import { SYSTEM_ID } from "../system-id.js";
import { refundRollerDice, spendRollerDice } from "./action-dice.js";
import { CONE_FLAG, RINGS_FLAG, registerAreaRings, shapeCenter } from "./area-rings.js";
import { TRAIL_FLAG, registerAreaTrails } from "./area-trail.js";
import { activeCampaign } from "./campaign.js";
import { askNumber, chooseOption, coverOptions, formDialog, num } from "./check.js";
import { addStatus, swapLines } from "./conditions.js";
import { applyDamage, isCharacter, postHitReport, registerSaveConsequence, targetKind } from "./damage.js";
import { addFluid, combatantOf } from "./initiative.js";
import { failedSaveFluid } from "../rules/initiative.js";
import { afterHit, contagionName, exposeTo, keyOf, startFire, startGas, startLight } from "./hazards.js";
import { flatSave, rollSave } from "./save.js";
import { actorToken } from "./scene.js";
import { hurtPrior, noteHurt } from "./standing.js";
import { blastCover, blastMoves, offCanvas, shieldedFrom } from "./map-reading.js";
import { ownCover } from "./cover-feats.js";
import { EFFECT_FLAG } from "./effects.js";
import { cachedHolders } from "./team-rules.js";
import { bookArtButton, diagramLink } from "../importer/book-art.js";

/**
 * Area attacks on the map (p322–323, p345–348): a blast placed as a Region,
 * the tokens it catches and the damage each takes by its ring, their Reflex
 * saves to halve explosive damage and Fortitude saves against being stunned,
 * a missed shot's deviation, a beehive's cone, cluster bomblets, shot's
 * splash and armor-piercing incendiary rounds. Blasts that leave fire, smoke
 * or gas behind hand over to module/actions/hazards.js. The GM applies the
 * damage from the area card, as from a damage card.
 */

/** Chat flag holding an area card's state. */
const AREA_FLAG = "area";

/** Chat flag on a damage card: the Reflex saves rolled against its acid, by actor uuid. */
const HALF_FLAG = "halfSaves";

/** GM query that places a Region for a player who may not. */
const REGION_QUERY = `${SYSTEM_ID}.region`;

/** Region colors by kind; "aim" is the marker that follows the mouse while aiming a cone. */
const COLORS = Object.freeze({ blast: "#ff6a00", cone: "#ff6a00", cluster: "#ff3300", gas: "#9aa0a6", fire: "#ff3d00", light: "#ffe082", aim: "#ffffff", doused: "#c9a227" });

/* -------------------------------------------- */
/*  Where things are                             */
/* -------------------------------------------- */

/**
 * A point in pixels as squares, fractions kept.
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @returns {{x: number, y: number}}
 */
export const toSquares = (scene, point) => ({ x: point.x / scene.grid.size, y: point.y / scene.grid.size });

/**
 * The squares a token covers, at least 1.
 * @param {TokenDocument} token
 * @param {{x: number, y: number}} [at] Its top-left corner, if not where it stands.
 * @returns {{x: number, y: number}[]}
 */
export function tokenSquares(token, at = token) {
	const size = token.parent.grid.size;
	const x = Math.round(at.x / size);
	const y = Math.round(at.y / size);
	const squares = [];
	for (let i = 0; i < Math.max(1, Math.ceil(token.width)); i++) {
		for (let j = 0; j < Math.max(1, Math.ceil(token.height)); j++) squares.push({ x: x + i, y: y + j });
	}
	return squares;
}

/**
 * The centre of a token in pixels.
 * @param {Token|TokenDocument} token
 * @param {{x: number, y: number}} [at] Its top-left corner, if not where it stands.
 * @returns {{x: number, y: number}}
 */
export function tokenCenter(token, at = token.document ?? token) {
	const doc = token.document ?? token;
	const size = doc.parent.grid.size;
	return { x: at.x + (doc.width * size) / 2, y: at.y + (doc.height * size) / 2 };
}

/**
 * The feet between two points on a scene, in a straight line.
 * @param {Scene} scene
 * @param {{x: number, y: number}} a
 * @param {{x: number, y: number}} b
 * @returns {number}
 */
export function feetBetween(scene, a, b) {
	return (Math.hypot(a.x - b.x, a.y - b.y) / scene.grid.size) * scene.grid.distance;
}

/**
 * Where an area went off, in pixels: the middle of a blast's Ground Zero, or its Region's first shape's centre or origin.
 * @param {RegionDocument|null} region
 * @returns {{x: number, y: number}|null}
 */
export const blastOrigin = (region) => shapeCenter(regionShape(region));

/**
 * A 90-degree cone's Region shape (p345–347): the squares coneRing puts in its rings, outlined along the grid lines
 * as blasts are (p346), not core's round cone, which Foundry 13 hasn't got. The polygon's origin is the cone's own
 * point, so blastOrigin and the Region's moves read it; the cone's numbers, in squares, go in the Region's flags
 * (CONE_FLAG), which areaShape reads, so the damage takes the very squares drawn.
 * @param {Scene} scene
 * @param {{x: number, y: number}} point Where it opens from, in pixels.
 * @param {object} cone
 * @param {number} cone.direction Degrees, 0 to the right, 90 down.
 * @param {number} cone.increment Squares.
 * @param {number} cone.rings The last ring it reaches.
 * @param {boolean} [cone.fromEdge=false] A weapon's cone, which starts in front of the weapon.
 * @returns {{shape: object, cone: object}}
 */
export function coneShape(scene, point, { direction, increment, rings, fromEdge = false }) {
	const size = scene.grid.size;
	const at = toSquares(scene, point);
	const cone = { origin: { x: Math.floor(at.x), y: Math.floor(at.y) }, direction, increment: Math.max(1, Math.trunc(increment)), rings: Math.max(0, Math.trunc(rings)), fromEdge };
	const points = squaresOutline(coneSquares(cone)).map((value) => value * size);
	return { shape: { type: "polygon", points, origin: { x: point.x, y: point.y } }, cone };
}

/**
 * The shape of an area, in squares, from its Region: a circle's Ground Zero
 * or a cone's origin and direction. A cone reads the numbers its Region was drawn from (coneShape); one placed as
 * core's round cone before M211 is read from that shape.
 * @param {RegionDocument} region
 * @param {number} increment
 * @param {boolean} [fromEdge=false]
 * @returns {{type: "circle", zero: object}|{type: "cone", cone: object}|null}
 */
export function areaShape(region, increment, fromEdge = false) {
	const shape = regionShape(region);
	if (!shape) return null;
	const scene = region.parent;
	const drawn = region.flags?.[SYSTEM_ID]?.[CONE_FLAG];
	// The `type` below is this function's own answer, read by tokenRing, not a Region shape's.
	if (drawn?.origin) {
		// eslint-disable-next-line no-restricted-syntax
		return { type: "cone", cone: { origin: { ...drawn.origin }, direction: drawn.direction ?? 0, increment: drawn.increment ?? increment, fromEdge: drawn.fromEdge ?? fromEdge } };
	}
	if (shape.type === "cone") {
		const origin = toSquares(scene, shape);
		// eslint-disable-next-line no-restricted-syntax
		return { type: "cone", cone: { origin: { x: Math.floor(origin.x), y: Math.floor(origin.y) }, direction: shape.rotation ?? 0, increment, fromEdge } };
	}
	const center = shapeCenter(shape);
	return center ? { type: "circle", zero: groundZero(toSquares(scene, center), increment) } : null;
}

/**
 * The ring a token stands in: the nearest of the squares it covers, since an
 * object across several squares saves once against the worst of them (p338).
 * @param {TokenDocument} token
 * @param {ReturnType<typeof areaShape>} shape
 * @returns {number|null} Null outside a cone.
 */
export function tokenRing(token, shape) {
	const rings = tokenSquares(token)
		.map((square) => (shape.type === "cone" ? coneRing(square, shape.cone) : circleRing(square, shape.zero)))
		.filter((ring) => ring !== null);
	return rings.length ? Math.min(...rings) : null;
}

/**
 * The tokens with actors that can be hurt on a region's scene.
 * @param {Scene} scene
 * @returns {TokenDocument[]}
 */
export const hurtableTokens = (scene) => scene.tokens.filter((token) => token.actor && targetKind(token.actor));

/** Whether a character is dead already, so a blast leaves them out: no saves, no damage, no line (F-043). */
const deadAlready = (actor) => Boolean(actor?.statuses?.has("dead"));

/**
 * Region data for an area, in v14's shape (module/foundry-compat.js regionData adapts it as it's written): a circle
 * reaching `radius` squares past Ground Zero's middle, or a cone of squares from an origin (coneShape, p345–347).
 * @param {object} input
 * @param {Scene} input.scene
 * @param {string} input.name
 * @param {string} input.kind
 * @param {{x: number, y: number}} input.center In pixels; a cone's origin.
 * @param {number} [input.radius] In squares, for a circle.
 * @param {{direction: number, increment: number, rings: number, fromEdge?: boolean}|null} [input.cone] For a cone.
 * @param {object} [input.flags]
 * @param {{x: number, y: number}|null} [input.aimed] Where a deviated shot was aimed, in pixels, for its trail.
 * @returns {object}
 */
export function regionData({ scene, name, kind, center, radius = 0.5, cone = null, flags = {}, aimed = null }) {
	const size = scene.grid.size;
	const drawn = cone ? coneShape(scene, center, cone) : null;
	const shape = drawn?.shape ?? { type: "circle", x: center.x, y: center.y, radius: Math.max(0.5, radius) * size };
	const own = drawn ? { ...flags, [CONE_FLAG]: drawn.cone } : flags;
	// A cone's measurements along every step of its outline would only clutter it, as a blast's would.
	return measured({
		name,
		color: COLORS[kind] ?? "#ff6a00",
		shapes: [shape],
		visibility: CONST.REGION_VISIBILITY.ALWAYS,
		flags: { [SYSTEM_ID]: aimed ? { ...own, [TRAIL_FLAG]: { x: Math.round(aimed.x), y: Math.round(aimed.y) } } : own }
	}, !drawn);
}

/**
 * A circular blast's shape: the squares it reaches, outlined along the grid
 * as the book's diagrams draw it (p346), with the middle of Ground Zero as
 * the polygon's origin, so it moves with the Region.
 * @param {Scene} scene
 * @param {{x: number, y: number}} center The middle of Ground Zero, in pixels.
 * @param {number} increment Squares.
 * @param {number} rings The last ring it reaches.
 * @returns {object}
 */
export function blastShape(scene, center, increment, rings) {
	const size = scene.grid.size;
	const zero = groundZero(toSquares(scene, center), increment);
	const points = squaresOutline(blastSquares(zero, Math.max(0, rings))).map((value) => value * size);
	return { type: "polygon", points, origin: { x: center.x, y: center.y } };
}

/**
 * Region data for a circular blast, its rings shaded by module/actions/area-rings.js.
 * @param {object} input
 * @param {Scene} input.scene
 * @param {string} input.name
 * @param {string} [input.kind="blast"]
 * @param {{x: number, y: number}} input.center The middle of Ground Zero, in pixels.
 * @param {number} input.increment Squares.
 * @param {number} input.rings The last ring it reaches.
 * @param {number|null} [input.amount] The damage at Ground Zero, printed in each square; null before it's rolled.
 * @param {object} [input.flags]
 * @param {{x: number, y: number}|null} [input.aimed] Where a deviated shot was aimed, in pixels, for its trail.
 * @param {number} [input.fullRings=1] Increments that take the full amount (Cyclone II, p80; M88).
 * @returns {object}
 */
export function blastRegionData({ scene, name, kind = "blast", center, increment, rings, amount = null, flags = {}, aimed = null, fullRings = 1 }) {
	const ringsFlag = { increment, rings: Math.max(0, rings), amount, ...(fullRings > 1 ? { fullRings } : {}) };
	const data = regionData({ scene, name, kind, center, radius: 0.5, flags: { ...flags, [RINGS_FLAG]: ringsFlag }, aimed });
	// The shades show how far each ring reaches; measurements along every step of the outline would only clutter it.
	return measured({ ...data, shapes: [blastShape(scene, center, increment, rings)] }, false);
}

/**
 * Create a Region, asking the active GM when this user may not. The data is in v14's shape; the client that writes it
 * adapts it to its own core (module/foundry-compat.js regionData), so a player's ask carries v14's shape too.
 * @param {Scene} scene
 * @param {object} data
 * @returns {Promise<string|null>} The Region's uuid.
 */
export async function createRegion(scene, data) {
	if (game.user.isGM || game.user.can("REGION_CREATE")) {
		const [region] = await scene.createEmbeddedDocuments("Region", [coreRegionData(data)]);
		return region?.uuid ?? null;
	}
	return askActiveGm(REGION_QUERY, { scene: scene.id, data });
}

/**
 * Create a one-square Region only the GC sees, on the square holding a point: a scenery stash, a spoiled square.
 * @param {Scene} scene
 * @param {{x: number, y: number}} point In pixels.
 * @param {{name: string, color: string, flags: object}} data
 * @returns {Promise<string|null>} The Region's uuid.
 */
export function createSquareRegion(scene, point, { name, color, flags }) {
	const size = scene.grid.size;
	const corner = scene.grid.getTopLeftPoint(point);
	return createRegion(scene, measured({
		name,
		color,
		shapes: [{ type: "rectangle", x: corner.x, y: corner.y, width: size, height: size }],
		visibility: CONST.REGION_VISIBILITY.GAMEMASTER,
		flags
	}, false));
}

/**
 * The middle of a Region's first shape, read as a rectangle (createSquareRegion's), in pixels.
 * @param {RegionDocument} region
 * @returns {{x: number, y: number}|null} Null for a Region with no shape.
 */
export function squareMiddle(region) {
	const shape = regionShape(region);
	return shape ? { x: shape.x + (shape.width ?? 0) / 2, y: shape.y + (shape.height ?? 0) / 2 } : null;
}

/**
 * The Regions on a scene that carry a system flag, such as scenery stashes and spoiled squares, each with its flag,
 * its square's middle and its feet from a point.
 * @param {Scene} scene
 * @param {{x: number, y: number}|null} from In pixels; with none, every distance is Infinity.
 * @param {string} key The flag.
 * @param {(flag: object) => boolean} keep Which flags count.
 * @returns {{region: RegionDocument, flag: object, to: {x: number, y: number}|null, distance: number}[]}
 */
export function flaggedSquares(scene, from, key, keep) {
	return scene.regions.reduce((found, region) => {
		const flag = region.getFlag(SYSTEM_ID, key);
		if (!flag || !keep(flag)) return found;
		const to = squareMiddle(region);
		found.push({ region, flag, to, distance: from && to ? scene.grid.measurePath([from, to]).distance : Infinity });
		return found;
	}, []);
}

/**
 * File a failed save's cost to the count when it has no card to do it (Table 5.2, p326; M150).
 * @param {Actor} actor
 * @param {{event: string, value: number}} fluid From failedSaveFluid.
 * @returns {Promise<boolean>}
 */
const fileFailedSave = (actor, fluid) => addFluid(actor, fluid.event, fluid.value);

/**
 * The GM's side of createRegion. Players may only place the system's own areas.
 * @param {{scene: string, data: object}} input
 * @param {{user: User}} [context]
 * @returns {Promise<string|null>}
 */
async function onRegionQuery({ scene, data, remove = null }, { user } = {}) {
	const document = game.scenes.get(scene);
	// Only someone with a token on the scene, and only a Region the system itself would draw (M149).
	if (!mayPlaceOn(user, document)) return null;
	// A doused square set alight goes (M146); no other Region may be removed this way.
	if (document && remove) {
		const region = document.regions.get(remove);
		if (region?.getFlag(SYSTEM_ID, "doused")) await region.delete();
		return null;
	}
	const clean = safeRegionData(data, { flagKey: SYSTEM_ID, visibilities: Object.values(CONST.REGION_VISIBILITY) });
	if (!clean) return null;
	const [region] = await document.createEmbeddedDocuments("Region", [coreRegionData(clean)]);
	return region?.uuid ?? null;
}

/**
 * Let the user pick a point on the map, starting at a suggestion.
 * @param {string} name
 * @param {number} radius Squares, for the preview.
 * @param {string} [kind="blast"] The preview's look, as regionData takes it.
 * @param {string} [hint="spycraft.area.placeHint"] The notification's key.
 * @returns {Promise<{x: number, y: number}|null>} In pixels.
 */
export async function pickPoint(name, radius, kind = "blast", hint = "spycraft.area.placeHint") {
	if (!canvas.ready) return null;
	ui.notifications.info(t(hint));
	const placed = await placeRegion(regionData({ scene: canvas.scene, name, kind, center: { x: 0, y: 0 }, radius }), {
		create: false, allowRotation: false
	});
	const shape = placed?.shapes?.[0];
	return shape ? { x: shape.x, y: shape.y } : null;
}

/**
 * Let the user put a circular blast down on the map, its squares and rings
 * following the mouse, always snapped so Ground Zero sits on the grid.
 * @param {string} name
 * @param {number} increment Squares.
 * @param {number} rings The last ring it reaches.
 * @param {object} [options]
 * @param {number|null} [options.amount=null] The damage, to print in each square; null before it's rolled.
 * @param {string} [options.hint="spycraft.area.placeHint"] The notification's key.
 * @returns {Promise<{x: number, y: number}|null>} The middle of Ground Zero, in pixels.
 */
export async function pickBlast(name, increment, rings, { amount = null, hint = "spycraft.area.placeHint" } = {}) {
	if (!canvas.ready) return null;
	ui.notifications.info(t(hint));
	const scene = canvas.scene;
	// The outline is only worked out again once the mouse reaches another Ground Zero.
	let last = null;
	const placed = await placeRegion(blastRegionData({ scene, name, center: { x: 0, y: 0 }, increment, rings, amount }), {
		create: false,
		allowRotation: false,
		onMove: ({ shape, position }) => {
			const zero = snapToZero(scene, position, increment);
			if (zero.x !== last?.x || zero.y !== last?.y) shape.updateSource(blastShape(scene, zero, increment, rings));
			last = zero;
			return false;
		}
	});
	return shapeCenter(placed?.shapes?.[0]);
}

/**
 * Ping a point for everyone viewing the scene. A ping is only a pointer, so a failed one is let go.
 * @param {{x: number, y: number}} point In pixels.
 * @param {"PULSE"|"ALERT"} [style="PULSE"]
 */
export function pingPoint(point, style = "PULSE") {
	if (!canvas.ready) return;
	canvas.ping(point, { style: CONFIG.Canvas.pings.types[style], pull: false })?.catch?.(() => null);
}

/**
 * How far an area could reach at most, in squares from its middle, for the
 * circle that follows the mouse while aiming: a cloud's Ground Zero, bomblets'
 * scatter.
 * @param {AttackArea} area
 * @returns {number}
 */
function aimReach(area) {
	if (area.kind === "cluster") return (area.feet ?? 5) / 5;
	if (area.kind === "gas") return area.increment / 2;
	return 0.5;
}

/**
 * Damage dice at their highest roll.
 * @param {string|null|undefined} formula
 * @param {*} fallback What's given when there are no dice, or they don't parse.
 * @returns {Promise<number|*>}
 */
export async function maxRoll(formula, fallback) {
	return formula && Roll.validate(formula) ? (await new Roll(formula).evaluate({ maximize: true })).total : fallback;
}

/**
 * The last ring a blast could reach, at its dice's highest roll (p345).
 * @param {string} formula The damage dice.
 * @returns {Promise<number>}
 */
async function aimRings(formula) {
	const most = await maxRoll(formula, null);
	return most == null ? 0 : Math.max(0, blastRings(Math.max(0, most)));
}

/**
 * Aim an area attack at a spot on the map before its check, as one thrown or
 * fired at a square rather than at someone (p331, p348). A blast that
 * follows the mouse shows its rings as far as its dice could reach. The spot is pinged
 * for the table and kept on the attack card: a hit goes off there and a miss
 * deviates from it.
 * @param {string} name
 * @param {AttackArea} area
 * @param {string} [formula=""] The damage dice, for the blast's reach.
 * @returns {Promise<{x: number, y: number, scene: string}|null>} Null when the user skips aiming.
 */
export async function aimArea(name, area, formula = "") {
	if (!canvas.ready || !area?.kind) return null;
	const point = area.kind === "blast"
		? await pickBlast(name, area.increment, await aimRings(formula), { hint: "spycraft.area.aimHint" })
		: await pickPoint(name, aimReach(area), area.kind === "cone" ? "aim" : area.kind, "spycraft.area.aimHint");
	if (!point) return null;
	pingPoint(point);
	return { x: Math.round(point.x), y: Math.round(point.y), scene: canvas.scene.id };
}

/**
 * The point an attack card was aimed at, if it's on this scene.
 * @param {Scene|null|undefined} scene
 * @param {{x: number, y: number, scene: string}|null|undefined} aim
 * @returns {{x: number, y: number}|null}
 */
export const aimedPoint = (scene, aim) => (aim && scene && aim.scene === scene.id ? { x: aim.x, y: aim.y } : null);

/**
 * Snap a point to the middle of the Ground Zero it gives.
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @param {number} increment
 * @returns {{x: number, y: number}}
 */
export function snapToZero(scene, point, increment) {
	const zero = groundZero(toSquares(scene, point), increment);
	const size = scene.grid.size;
	return { x: (zero.x + zero.size / 2) * size, y: (zero.y + zero.size / 2) * size };
}

/* -------------------------------------------- */
/*  What an attack fills                         */
/* -------------------------------------------- */

/**
 * @typedef {object} AttackArea  The area part of an attack's damage (module/actions/attack.js).
 * @property {string} kind        "blast", "cone", "cluster", "gas" or "light".
 * @property {number} increment   The blast increment in squares.
 * @property {number|null} feet   The blast quality's feet, for a cluster's radius or a light's.
 * @property {boolean} deviates
 * @property {string} category
 * @property {boolean} fire       It leaves a fire.
 * @property {boolean} smoke      It leaves smoke.
 * @property {string|null} contagion A contagion id it releases, "any" to choose one.
 * @property {boolean} splash     Shot: half to the rest of the target's square.
 * @property {boolean} incendiary Armor-piercing incendiary.
 * @property {string} burn        An illumination round's burn dice.
 * @property {string} lasting     A fire that lasts in its own way: "thermite" or "phosphorus" (module/rules/weapon-quirks.js, M81).
 */

/**
 * The area an attack fills, from the weapon and the round loaded (p303,
 * p322–323, p345). Null for an attack that fills none and needs no area
 * button.
 * @param {object} input
 * @param {Item|null} input.weapon
 * @param {{code: string, param?: string}[]} input.qualities The weapon's and the round's.
 * @param {import("./ammo.js").AmmoProfile} input.profile
 * @param {string[]} input.types
 * @param {string} [input.formula=""] The round's damage dice, for an illumination round's burn.
 * @param {object} [input.effects={}] The attack's effects: caltrops' squareOnly (p307), and a gadget's coneBlast, which
 *   spreads from the attacker as beehive rounds do (p281).
 * @returns {AttackArea|null}
 */
export function attackArea({ weapon, qualities, profile, types, formula = "", effects = {} }) {
	const blast = qualities.find((quality) => quality.code === "BLS");
	const smokeQuality = qualities.find((quality) => /^smoke/i.test(quality.code) || /^smoke/i.test(quality.name ?? ""));
	const found = areaKind({
		ammo: profile.kind, types, blast: Boolean(blast), name: weapon?.name ?? "",
		smokeQuality: Boolean(smokeQuality) || /smoke \(/i.test(weapon?.system.qualities ?? ""),
		squareOnly: Boolean(effects.squareOnly), cone: Boolean(effects.coneBlast)
	});
	const splash = Boolean(profile.effects?.shot);
	const incendiary = profile.kind === "api";
	if (!found && !splash && !incendiary) return null;
	const param = blast?.param ?? smokeQuality?.param ?? (weapon?.system.qualities ?? "").match(/smoke \(([^)]*)\)/i)?.[1] ?? "";
	const category = weapon?.system.category ?? "";
	// A hurled smoke grenade prints the radius its cloud reaches, 5 increments out (p254, p348).
	const radius = !blast && /radius/i.test(param) ? blastFeet(param) : null;
	return {
		kind: found?.kind ?? "",
		increment: radius ? Math.max(1, Math.round(radius / 25)) : blastIncrement(param, { scale: activeCampaign().blastIncrement ?? 1 }),
		feet: blastFeet(param),
		// Any hurled weapon that fills an area deviates, a smoke grenade as much as a fragmentation one.
		deviates: Boolean(found) && deviates({ category, subCategory: weapon?.system.subCategory ?? "", blast: true }),
		category,
		fire: Boolean(found?.fire),
		smoke: Boolean(found?.smoke),
		contagion: found?.contagion ? (found.blinding ? "gas.blisterAgent" : found.contagion === "any" ? "any" : `basic.${found.contagion}`) : null,
		splash,
		incendiary,
		burn: found?.kind === "light" ? formula : "",
		// Thermite's fire, which nothing lowers, and white phosphorus', which rolling doesn't (p307, p315; M81).
		lasting: found?.fire ? weapon?.system.quirks?.lastingFire ?? "" : "",
		// A smoke or white phosphorus grenade's casing, hot for a round after it goes off (p306–307; M146).
		...(casingOf(weapon) ? { casing: casingOf(weapon) } : {})
	};
}

/**
 * A grenade's hot casing, from its own rules' `hotCasing` effect (p306–307; M146).
 * @param {Item|null} weapon
 * @returns {{dice: string, rounds: number}|null}
 */
const casingOf = (weapon) => (weapon?.system?.rules?.length ? hotCasing(upgradeEffects([], { own: weapon.system.rules }).hotCasing) : null);

/* -------------------------------------------- */
/*  The area card                                */
/* -------------------------------------------- */

/**
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
const areaState = (message) => flagState(message, AREA_FLAG);

/**
 * What an area card waits on, for the list at the head of the combat tracker (module/chat/waiting.js, M152): a target
 * with damage not yet applied, until the card is applied.
 * @param {ChatMessage} _message
 * @param {object} state The card's area flag.
 * @returns {import("../chat/waiting.js").WaitingEntry}
 */
export function areaWaiting(_message, state) {
	return {
		kind: "area",
		pending: !state.applied && (state.targets ?? []).some((entry) => entry.amount > 0 && !entry.applied),
		label: () => t("spycraft.waiting.area", { name: state.name ?? "" })
	};
}

/**
 * The line an area card shows for one target.
 * @param {object} state
 * @param {object} entry
 * @returns {object}
 */
function targetLine(state, entry) {
	const save = (part) => {
		if (!part) return "";
		if (part.autoFail) return t("spycraft.area.autoFail");
		const success = saveSuccess(part);
		if (success === null) return part.message ? t("spycraft.area.saveRolled") : "";
		return t(success ? "spycraft.area.saveMade" : "spycraft.area.saveFailed", { result: part.result ?? saveResult(part) ?? "?", dc: part.dc });
	};
	return {
		name: entry.name,
		ring: entry.ring === 0 ? t("spycraft.area.groundZero") : t("spycraft.area.ring", { ring: entry.ring }),
		amount: entry.amount,
		attack: entry.attack ? t(entry.attack.hit ? "spycraft.area.bomblet" : "spycraft.area.bombletMiss", entry.attack) : "",
		reflex: save(entry.reflex),
		fortitude: save(entry.fortitude),
		applied: entry.applied
	};
}

/**
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderAreaCard(state) {
	return renderCard("area-card", {
		title: state.name,
		kind: t(`spycraft.area.kinds.${state.kind}`),
		types: state.types.map((type) => t(`spycraft.damageTypes.${type}`)).join(", "),
		ap: state.ap ? `AP ${state.ap}` : "",
		amount: state.amount,
		increment: t("spycraft.area.increment", { feet: state.increment * 5 }),
		deviation: state.deviation ? t("spycraft.area.deviated", state.deviation) : "",
		// Every user sees the card, so whether a diagram can be shown is decided on the click (registerBookArtButtons).
		diagrams: [
			...(["blast", "cone"].includes(state.kind) ? ["diagram.blast"] : []),
			...(state.deviation ? ["diagram.deviation"] : [])
		].map(bookArtButton),
		leaves: [state.fire ? t("spycraft.area.leavesFire") : "", state.smoke ? t("spycraft.area.leavesSmoke") : ""].filter(Boolean).join(" "),
		targets: state.targets.map((entry) => targetLine(state, entry)),
		empty: !state.targets.length,
		applied: state.applied
	});
}

/**
 * Save a new state to an area card (the GM, or the card's author).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function saveArea(message, state) {
	if (!message.isOwner) return;
	await message.update({ content: await renderAreaCard(state), [`flags.${SYSTEM_ID}.${AREA_FLAG}`]: state });
}

/**
 * The outcome of a save part: a check card's, which boosts can change, or one
 * rolled on the spot for a standard NPC.
 * @param {object} part
 * @returns {boolean|null}
 */
function saveSuccess(part) {
	if (part.autoFail) return false;
	if (part.message) {
		const state = cardState(game.messages.get(part.message));
		return state ? cardOutcome(state).success ?? null : null;
	}
	return part.success ?? null;
}

/**
 * @param {object} part
 * @returns {number|null}
 */
function saveResult(part) {
	const state = part.message ? cardState(game.messages.get(part.message)) : null;
	return state ? cardOutcome(state).result : null;
}

/**
 * Whether any square a token covers has its middle inside a circular Region.
 * @param {TokenDocument} token
 * @param {RegionDocument} region
 * @returns {boolean}
 */
function inCircle(token, region) {
	const shape = regionShape(region);
	if (shape?.type !== "circle") return false;
	const size = region.parent.grid.size;
	return tokenSquares(token).some((square) => Math.hypot((square.x + 0.5) * size - shape.x, (square.y + 0.5) * size - shape.y) <= shape.radius);
}

/**
 * Who a blast catches, and the damage in each one's ring (p345–346).
 * @param {RegionDocument} region
 * @param {object} state
 * @returns {object[]}
 */
function areaTargets(region, state) {
	const shape = areaShape(region, state.increment, state.kind === "cone");
	if (!shape) return [];
	const attacker = state.attackerToken;
	const cluster = state.kind === "cluster";
	// Where it goes off, for the walls that shield those behind them (module/actions/map-reading.js).
	const origin = blastOrigin(region);
	return hurtableTokens(region.parent).flatMap((token) => {
		if (!cluster && shieldedFrom(origin, token)) return [];
		// A weapon's cone starts in front of it; a thrower caught in their own blast takes it like anyone.
		if (state.kind === "cone" && token.uuid === attacker) return [];
		if (state.excluded?.includes(token.uuid)) return [];
		if (deadAlready(token.actor)) return [];
		// A cluster's bomblets fall anywhere in its radius; each one's damage is rolled by clusterAttacks.
		if (cluster && !inCircle(token, region)) return [];
		const ring = tokenRing(token, shape);
		const amount = ring === null ? 0 : cluster ? 1 : blastDamage(state.amount, ring, state.fullRings ?? 1);
		if (!amount) return [];
		return [{
			actor: token.actor.uuid, token: token.uuid, name: token.name, kind: targetKind(token.actor),
			ring, amount, reflex: null, fortitude: null, attack: null, applied: false
		}];
	});
}

/**
 * Post an area card for a region on the map, catching the tokens in it.
 * @param {Actor|null} actor
 * @param {object} state Without targets.
 * @param {RegionDocument} region
 * @param {Roll[]} [rolls]
 * @returns {Promise<ChatMessage>}
 */
async function postArea(actor, state, region, rolls = []) {
	state.targets = areaTargets(region, state);
	if (state.kind === "cluster") await clusterAttacks(state, rolls);
	return postCard(actor, await renderAreaCard(state), { rolls, flags: { [AREA_FLAG]: state } });
}

/**
 * Each target of a cluster munition is attacked by its own bomblet, a
 * fragmentation grenade, at the heavy weapon's attack bonus against the
 * square's Defense (p322, p331).
 * @param {object} state
 * @param {Roll[]} rolls
 */
async function clusterAttacks(state, rolls) {
	for (const entry of state.targets) {
		const attack = await new Roll(`1d20 + ${state.attackBonus ?? 0}`).evaluate();
		rolls.push(attack);
		entry.attack = { result: attack.total, dc: SQUARE_DEFENSE, hit: attack.total >= SQUARE_DEFENSE };
		if (!entry.attack.hit) {
			entry.amount = 0;
			continue;
		}
		const damage = await new Roll(CLUSTER.damage).evaluate();
		rolls.push(damage);
		entry.amount = damage.total;
	}
}

/* -------------------------------------------- */
/*  Placing an area                              */
/* -------------------------------------------- */

/**
 * Ask how a blast goes off: a contained space's extra dice, underwater, and a
 * harder Reflex save (an airburst, Indirect Fire's +2).
 * @param {string} name
 * @param {Actor|null} [smotherer]
 * @param {boolean} [underwater=false] Whether the box starts ticked: the attacker is underwater (p351).
 * @returns {Promise<{contained: number, underwater: boolean, dcBonus: number}|null>}
 */
async function askBlast(name, smotherer = null, underwater = false) {
	// The book's blast diagram, when the GC imported it or (for a GC) the rulebook can open at its page.
	const diagram = await diagramLink("diagram.blast");
	const form = await formDialog("area", { smotherer: smotherer?.name ?? "", underwater, diagram }, t("spycraft.area.placeTitle", { name }), {
		label: t("spycraft.area.place"), icon: "fa-solid fa-burst", okIcon: "fa-solid fa-location-crosshairs", width: 420
	});
	if (!form) return null;
	return {
		contained: Math.max(0, Math.trunc(num(form.contained))), underwater: Boolean(form.underwater), dcBonus: Math.trunc(num(form.dcBonus)),
		smother: Boolean(smotherer && form.smother)
	};
}

/**
 * The character who might throw themselves on a blast: the GC's or player's
 * selected token, if it's a character.
 * @returns {Token|null}
 */
function selectedSmotherer() {
	return canvas.tokens?.controlled.find((token) => isCharacter(token.actor)) ?? null;
}

/**
 * An explosive with no attacker going off where it lies (a trap, a hazard): its damage rolled now, its blast on the map.
 * @param {object} input
 * @param {string} input.name
 * @param {{x: number, y: number}} input.point
 * @param {string} input.formula
 * @param {number} input.increment In squares.
 * @returns {Promise<ChatMessage|null>}
 */
export async function placeBlast({ name, point, formula, increment }) {
	const roll = await new Roll(formula).evaluate();
	return placeArea({
		actor: null, area: blastArea(increment), damage: { formula, types: ["explosive"], ap: null, qualities: [] },
		amount: roll.total, name, point, fixed: true, rolls: [roll]
	});
}

/**
 * Put an attack's area on the map and post its card, or hand gas, smoke,
 * light and fire to module/actions/hazards.js.
 * @param {object} input
 * @param {Actor|null} input.actor     The attacker.
 * @param {AttackArea} input.area
 * @param {object} input.damage       The damage part: types, ap, qualities.
 * @param {number} input.amount       The blast's rolled damage.
 * @param {string} input.name
 * @param {{x: number, y: number}|null} input.point Where it lands, in pixels; null to let the user place it.
 * @param {boolean} [input.fixed=false] A deviated shot lands where it lands.
 * @param {string} [input.source=""]  The card it came from.
 * @param {number} [input.attackBonus=0] For cluster bomblets.
 * @param {object|null} [input.deviation]
 * @param {Roll[]} [input.rolls]
 * @param {{x: number, y: number}|null} [input.origin] Where a cone starts, when not at the attacker: a directional mine (p314).
 * @param {string[]} [input.noReflex] Actors who may not make the Reflex save, such as one carrying a susceptible explosive (p304).
 * @param {{x: number, y: number}|null} [input.aimed] Where a deviated shot was aimed, for the trail to where it landed.
 * @param {number} [input.saveDcBonus=0] Added to its Reflex save DC: an Explosive Basics holder's placed explosive (p176).
 * @param {string[]} [input.spare] Tokens it leaves untouched, by uuid: a cyclone attack's Raptor and teammates (p80; M88).
 * @param {number} [input.fullRings=1] Increments, Ground Zero first, that take the full damage (Cyclone II's 2, p80).
 * @param {boolean} [input.ask=true] Whether to ask how a blast goes off (contained, underwater, a harder save); a
 *   cyclone attack's spin isn't an explosion.
 * @param {{target: string, dice: number}|null} [input.critical] A critical hit's dice and the actor it was scored on,
 *   which a vehicle or other item hit takes with the blast (p226, p291; M121).
 * @param {string|null} [input.effectKind] The weapon's kind (module/rules/animation-preset.js weaponKind), for what a
 *   deviated miss bounces as on the map (module/actions/effects.js).
 * @returns {Promise<ChatMessage|null>}
 */
export async function placeArea({
	actor, area, damage, amount, name, point, fixed = false, source = "", attackBonus = 0, deviation = null, rolls = [], origin: from = null, noReflex = [],
	aimed = null, saveDcBonus = 0, spare = [], fullRings = 1, ask = true, critical = null, effectKind = null
}) {
	if (!canvas.ready) return warn("spycraft.area.noScene");
	const scene = canvas.scene;
	const attackerToken = actorToken(actor);

	if (area.kind === "light") return startLight({ scene, name, point: point ?? (await pickPoint(name, 1)), feet: area.feet, burn: area.burn, rounds: amount });
	if (area.kind === "gas") {
		const at = fixed ? point : await pickPoint(name, area.increment / 2);
		if (!at) return null;
		const released = await startGas({
			scene, name, point: snapToZero(scene, at, area.increment), increment: area.increment, smoke: area.smoke, contagion: area.contagion, aimed
		});
		// A smoke grenade's casing is hot for a round where it lands (p306; M146).
		if (area.casing) await postCasing(actor, name, area.casing);
		return released;
	}

	// A character may smother a blast with their body, if its dice are known (p345).
	const smotherer = ask && area.kind === "blast" && damage?.formula ? selectedSmotherer() : null;
	const options = ask && (area.kind === "blast" || area.kind === "cluster") ? await askBlast(name, smotherer, Boolean(actor?.statuses?.has("underwater"))) : { contained: 0, underwater: false, dcBonus: 0 };
	if (!options) return null;
	const increment = options.underwater ? area.increment * 2 : area.increment;
	let full = Math.max(0, Math.trunc(amount));
	const excluded = [...spare];
	const wholeRings = Math.max(1, Math.trunc(fullRings) || 1);
	// The dice at their highest, read once: what a smotherer takes, and what the map shows.
	const most = await maxRoll(damage?.formula, null);
	if (options.smother && smotherer) {
		const smothering = smothered({ maximum: most ?? full, rolled: full, con: smotherer.actor.system.attributes?.con?.value ?? 10 });
		await applyDamage(smotherer.actor, {
			amounts: [smothering.smothering], types: damage.types, ap: damage.ap ?? null, against: "ranged", blast: true,
			reason: t("spycraft.area.smothering", { name }), source: `${source || "blast"}-smother`
		});
		full = smothering.spreads;
		excluded.push(smotherer.document.uuid);
	}
	// Blockbuster: an explosion's damage doesn't grow when its increments are interrupted (p408).
	if (options.contained && activeCampaign().interruptedBlasts !== false) {
		const extra = await new Roll(containedDice(options.contained)).evaluate();
		rolls.push(extra);
		full += extra.total;
	}

	// What the map shows as it goes down (module/actions/effects.js): by its look, and by its dice at their highest, so
	// a pipe bomb and a satchel charge differ in more than their radius.
	const types = area.kind === "cluster" ? [...CLUSTER.types] : damage.types ?? [];
	const maximum = most ?? full;
	const effect = (look) => ({ [EFFECT_FLAG]: { look, maximum: Math.max(full, maximum), ...(effectKind ? { kind: effectKind } : {}) } });

	let regionUuid;
	if (area.kind === "cone") {
		// A beehive round spreads like a directional mine, from the weapon toward the target (p322).
		const origin = from ?? (attackerToken ? tokenCenter(attackerToken) : point);
		const toward = point ?? origin;
		if (!origin) return null;
		const rotation = (Math.atan2(toward.y - origin.y, toward.x - origin.x) * 180) / Math.PI;
		// Drawn as the squares it reaches to its last ring with damage, the very squares areaTargets reads (p345–347).
		const cone = { direction: rotation, increment, rings: blastRings(full, wholeRings), fromEdge: true };
		regionUuid = await createRegion(scene, regionData({
			scene, name, kind: "cone", center: origin, cone, flags: { [AREA_FLAG]: true, ...effect(coneLookKey(types)) }
		}));
	} else if (area.kind === "cluster") {
		const radius = (area.feet ?? 5) / 5;
		const at = fixed ? point : await pickPoint(name, radius);
		if (!at) return null;
		regionUuid = await createRegion(scene, regionData({
			scene, name, kind: area.kind, center: at, radius, flags: { [AREA_FLAG]: true, ...effect(blastLookKey(area, types)) }, aimed
		}));
	} else {
		// The squares a blast reaches, ring by ring, as the diagrams draw them (p346).
		const rings = blastRings(full, wholeRings);
		const at = fixed ? point : await pickBlast(name, increment, rings, { amount: full });
		if (!at) return null;
		regionUuid = await createRegion(scene, blastRegionData({
			scene, name, kind: area.kind, center: snapToZero(scene, at, increment), increment, rings, amount: full,
			flags: { [AREA_FLAG]: true, ...effect(blastLookKey(area, types)) }, aimed,
			fullRings: wholeRings
		}));
	}
	const region = regionUuid ? fromUuidSync(regionUuid) : null;
	if (!region) return warn("spycraft.area.noRegion");

	const state = {
		kind: area.kind,
		name,
		attacker: actor?.uuid ?? null,
		attackerToken: attackerToken?.uuid ?? null,
		source,
		region: region.uuid,
		amount: full,
		types,
		ap: area.kind === "cluster" ? null : damage.ap ?? null,
		qualities: damage.qualities ?? [],
		// A cluster's bomblets are fragmentation grenades with their own 10-ft. increment (p322, p254).
		increment: area.kind === "cluster" ? CLUSTER.increment : increment,
		// Bombard makes the Reflex save against its blasts 2 harder (p182), and Explosive Basics those its holder placed (p176).
		dcBonus: options.dcBonus + (damage?.reduceDcBonus ?? 0) + (Math.trunc(Number(saveDcBonus)) || 0),
		attackBonus,
		deviation,
		fire: area.fire,
		...(area.lasting ? { lasting: area.lasting } : {}),
		smoke: area.smoke,
		// A character who smothered it has taken their share already (p345); a cyclone spares its Raptor's side (p80).
		excluded,
		...(wholeRings > 1 ? { fullRings: wholeRings } : {}),
		...(critical?.dice > 0 && critical.target ? { critical: { target: critical.target, dice: Math.trunc(critical.dice) } } : {}),
		noReflex,
		applied: false,
		targets: []
	};
	const card = await postArea(actor, state, region, rolls);
	// A white phosphorus grenade's casing burns hot as it releases (p307; M146).
	if (area.casing) await postCasing(actor, name, area.casing);
	return card;
}

/* -------------------------------------------- */
/*  Hot casings (p306–307; M146)                 */
/* -------------------------------------------- */

/** Chat flag on a hot casing's note: {weapon, dice, rounds, combat, round, time}. */
const CASING_FLAG = "casing";

/**
 * When something happens, for casingHot: the started fight's round, and the game clock.
 * @returns {{combat: string|null, round: number|null, time: number}}
 */
function casingNow() {
	const combat = game.combat?.started ? game.combat : null;
	return { combat: combat?.id ?? null, round: combat?.round ?? null, time: game.time.worldTime };
}

/**
 * Post the note of a grenade's hot casing, whose GC button burns whoever touches it while it's hot.
 * @param {Actor|null} actor The thrower.
 * @param {string} weapon
 * @param {{dice: string, rounds: number}} casing
 * @returns {Promise<ChatMessage>}
 */
async function postCasing(actor, weapon, casing) {
	return postNote(actor, t("spycraft.area.casingNote", { weapon, formula: casing.dice }), {
		flags: { [CASING_FLAG]: { weapon, dice: casing.dice, rounds: casing.rounds, ...casingNow() } }
	});
}

/**
 * The casing burns the targeted token: a fire damage card for the GC to apply (p306–307).
 * @param {ChatMessage} message The casing's note.
 */
async function burnFromCasing(message) {
	const casing = flagState(message, CASING_FLAG);
	if (!casing) return;
	if (!casingHot(casing, casingNow())) return warn("spycraft.area.casingCold", { weapon: casing.weapon });
	const target = game.user.targets.first()?.actor ?? null;
	if (!target) return warn("spycraft.area.casingPick");
	const formula = Roll.validate(casing.dice) ? casing.dice : HOT_CASING.dice;
	const roll = await new Roll(formula).evaluate();
	const { postDamageCard } = await import("../chat/damage-card.js");
	return postDamageCard(null, {
		target: target.uuid, targetName: game.user.targets.first()?.name ?? target.name, weapon: t("spycraft.area.casingName", { weapon: casing.weapon }),
		formula, hits: [{ total: Math.max(0, roll.total), boosted: false }], types: [...HOT_CASING.types], against: "melee"
	}, [roll]);
}

/**
 * The GC's Casing button on a hot casing's note, while it's hot.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCasing(message, html) {
	const casing = flagState(message, CASING_FLAG);
	if (!casing || !game.user.isGM || !casingHot(casing, casingNow())) return;
	appendControls(html, [{ action: "casing", label: t("spycraft.area.casingButton", { formula: casing.dice }), icon: "fa-solid fa-temperature-high" }],
		"areaAction", () => burnFromCasing(game.messages.get(message.id) ?? message));
}

/* -------------------------------------------- */
/*  Doused squares (p315; M146)                  */
/* -------------------------------------------- */

/** Region flag on a doused square: {weapon, formula, attacker, card}. */
const DOUSED_FLAG = "doused";

/**
 * The square a damage card's hit landed in: its target's, or the spot it was aimed at.
 * @param {object} state
 * @returns {{x: number, y: number}|null} In pixels.
 */
function hitPoint(state) {
	const token = actorToken(state.target ? fromUuidSync(state.target) : null);
	if (token && token.parent === canvas.scene) return tokenCenter(token);
	return aimedPoint(canvas.scene, state.aim);
}

/**
 * Douse the square of a flamethrower's unlit spray (p315): a Region on it, which the damage card can then set alight.
 * @param {ChatMessage} message The damage card.
 */
async function douse(message) {
	const state = flagState(message, "damage");
	if (!state?.unlit || !canvas.ready) return;
	const point = hitPoint(state);
	if (!point) return warn("spycraft.damage.noTargets");
	const scene = canvas.scene;
	const size = scene.grid.size;
	const corner = scene.grid.getTopLeftPoint(point);
	const uuid = await createRegion(scene, measured({
		name: t("spycraft.area.dousedName", { weapon: state.weapon }),
		color: COLORS.doused,
		shapes: [{ type: "rectangle", x: corner.x, y: corner.y, width: size, height: size }],
		visibility: CONST.REGION_VISIBILITY.ALWAYS,
		flags: { [SYSTEM_ID]: { [DOUSED_FLAG]: { weapon: state.weapon, formula: state.fireFormula ?? state.formula, attacker: state.attacker, card: message.id } } }
	}, false));
	if (!uuid) return warn("spycraft.area.noRegion");
	if (message.isOwner) await message.setFlag(SYSTEM_ID, DOUSED_FLAG, { region: uuid, lit: false });
	await postNote(state.attacker ? fromUuidSync(state.attacker) : null, t("spycraft.area.doused", { weapon: state.weapon }));
}

/**
 * Set a doused square alight at once (p315): the weapon's fire in that square, its damage the weapon's dice rolled now.
 * @param {ChatMessage} message The damage card.
 */
async function ignite(message) {
	const doused = message.getFlag(SYSTEM_ID, DOUSED_FLAG);
	const region = doused?.region ? fromUuidSync(doused.region) : null;
	if (!region) return warn("spycraft.area.dousedGone");
	const fuel = region.getFlag(SYSTEM_ID, DOUSED_FLAG) ?? {};
	const formula = Roll.validate(fuel.formula ?? "") ? fuel.formula : "1d6";
	const roll = await new Roll(formula).evaluate();
	const scene = region.parent;
	const shape = regionShape(region);
	const square = { x: Math.floor(shape.x / scene.grid.size), y: Math.floor(shape.y / scene.grid.size) };
	if (message.isOwner) await message.setFlag(SYSTEM_ID, DOUSED_FLAG, { ...doused, lit: true });
	await postNote(fuel.attacker ? fromUuidSync(fuel.attacker) : null, t("spycraft.area.ignited", { weapon: fuel.weapon ?? "" }), { rolls: [roll] });
	await startFire({ scene, name: fuel.weapon ?? region.name, squares: [square], damage: Math.max(1, roll.total) });
	if (region.isOwner || game.user.isGM) await region.delete();
	else await askActiveGm(REGION_QUERY, { scene: scene.id, remove: region.id });
}

/* -------------------------------------------- */
/*  Saves and damage                             */
/* -------------------------------------------- */

/**
 * Ask for each target's cover and movement before the saves (p338, p347),
 * starting from the walls between them and the blast and the moves their
 * combatants kept, as far as the GC lets the map be read.
 * @param {object[]} targets
 * @param {object} state The area card's state.
 * @returns {Promise<object|null>}
 */
async function askSaveOptions(targets, state) {
	// A cluster's bomblets fall anywhere in its radius, so its centre says nothing of the walls or the way moved.
	const origin = state.kind === "cluster" ? null : blastOrigin(state.region ? fromUuidSync(state.region) : null);
	const holders = cachedHolders();
	return formDialog("area-saves", {
		targets: targets.map((entry, index) => {
			const token = entry.token ? fromUuidSync(entry.token) : null;
			const moves = token ? blastMoves(origin, token) : null;
			const walls = (token ? blastCover(origin, token) : null) ?? 0;
			const actor = entry.actor ? fromUuidSync(entry.actor) : null;
			return {
				index, name: entry.name,
				// The walls between them and the blast, with their own and their side's cover and its likely rises (p347; M89).
				cover: actor ? ownCover(actor, token?.object ?? null, walls, holders) : walls,
				moved: moves?.moved ?? "none",
				toward: moves?.toward ?? false,
				// A made save moves them out a ring, if they can move (p338; M150).
				moveOut: Boolean(token) && !actor?.system?.conditionEffects?.immobile
			};
		}),
		coverOptions: coverOptions(),
		moveOptions: ["none", "half", "full"].map((value) => ({ value, label: t(`spycraft.area.moved.${value}`) }))
	}, t("spycraft.area.savesTitle"), { label: t("spycraft.area.rollSaves"), icon: "fa-solid fa-person-running", width: 560 });
}

/**
 * Whether a special character's blast save folds into a line on the area card (M152; module/rules/apply-hits.js).
 * @param {object} card The save card as it would post.
 * @returns {boolean}
 */
const foldPassed = (card) => foldsSave(cardOutcome(card), card.save);

/**
 * An area card's record of one save: its card, or the result of one folded into the area card.
 * @param {number} dc
 * @param {ChatMessage|{folded: object}|null} rolled
 * @returns {object}
 */
function savePart(dc, rolled) {
	if (rolled?.folded) return { dc, result: cardOutcome(rolled.folded).result, success: true, folded: true };
	return { dc, message: rolled?.id ?? null };
}

/**
 * Roll every target's saves against an explosion (p338): Reflex to halve the
 * damage and Fortitude against being stunned. Agents and special NPCs roll
 * check cards they may boost; standard NPCs roll now.
 * @param {ChatMessage} message
 */
async function rollAreaSaves(message) {
	const state = areaState(message);
	if (!state || !state.types.includes("explosive")) return;
	// One killed since the card went up saves nothing (F-043).
	const pending = state.targets.filter((entry) => !entry.reflex && !entry.applied && entry.amount > 0 && entry.kind !== "item"
		&& !deadAlready(fromUuidSync(entry.actor)));
	if (!pending.length) return;
	const form = await askSaveOptions(pending, state);
	if (!form) return;
	for (const [index, entry] of pending.entries()) {
		const actor = fromUuidSync(entry.actor);
		if (!actor) continue;
		const saves = explosiveSaves({
			damage: entry.amount,
			cover: num(form[`cover-${index}`]),
			moved: form[`moved-${index}`] ?? "none",
			toward: Boolean(form[`toward-${index}`]),
			trapped: Boolean(form[`trapped-${index}`]),
			dcBonus: state.dcBonus ?? 0
		});
		// One carrying a susceptible explosive that went off can't save against it (p304).
		if (state.noReflex?.includes(entry.actor)) saves.reflex.autoFail = true;
		// Whether a made Reflex save moves them out a ring (p338; M150): the GC's call, and not for anyone trapped.
		entry.moveOut = Boolean(form[`out-${index}`]) && !form[`trapped-${index}`];
		const reason = t("spycraft.area.saveReason", { name: state.name, amount: entry.amount });
		if (entry.kind === "standard") {
			// Against an explosion, as the cards below are, for the rules that read it (Table 5.2).
			entry.reflex = saves.reflex.autoFail ? { dc: saves.reflex.dc, autoFail: true }
				: { dc: saves.reflex.dc, ...(await flatSave(actor, "reflex", saves.reflex.dc, saves.reflex.bonus, { against: "explosive" })) };
			entry.fortitude = {
				dc: saves.fortitude.dc,
				...(await flatSave(actor, "fortitude", saves.fortitude.dc, saves.fortitude.bonus, { against: "explosive", consequence: { type: "blastStun" } }))
			};
			// Their saves have no cards to cost the count, so the failures are filed here (Table 5.2, p326; M150).
			if (entry.reflex.autoFail || entry.reflex.success === false) await fileFailedSave(actor, failedSaveFluid("explosive"));
			if (entry.fortitude.success === false) await fileFailedSave(actor, failedSaveFluid("explosive", { type: "blastStun" }));
			continue;
		}
		// A Reflex save that can't be made fails, with no card to cost the count (M150).
		if (saves.reflex.autoFail) await fileFailedSave(actor, failedSaveFluid("explosive"));
		// Cover is already in the Reflex bonus; the card shows it as its own line.
		// A save that passed with nothing left on it to do is a line on this card, not a card of its own (M152).
		const reflex = saves.reflex.autoFail ? null : await rollSave(actor, "reflex", {
			dc: saves.reflex.dc, reason, against: "explosive", cover: num(form[`cover-${index}`]),
			modifiers: { unnamed: saves.fortitude.bonus }, fold: foldPassed, take10: "whenMade"
		});
		const fortitude = await rollSave(actor, "fortitude", {
			dc: saves.fortitude.dc, reason, against: "explosive", modifiers: { unnamed: saves.fortitude.bonus },
			consequence: { type: "blastStun", ...(state.attacker ? { prompter: state.attacker } : {}) }, fold: foldPassed
		});
		entry.reflex = saves.reflex.autoFail ? { dc: saves.reflex.dc, autoFail: true } : savePart(saves.reflex.dc, reflex);
		entry.fortitude = savePart(saves.fortitude.dc, fortitude);
	}
	await saveArea(message, state);
}

/**
 * Apply an area card: each target takes the damage in its ring, halved when
 * its Reflex save succeeded (p338). A cluster bomblet still finds one who
 * saved on 8 or less on the GC's d20 (p322). Standard NPCs who failed the
 * Fortitude save are stunned now; special characters' cards are settled by
 * the GM. Fire, smoke and gas the blast leaves then take over the map.
 * @param {ChatMessage} message
 */
async function applyArea(message) {
	const state = areaState(message);
	if (!state || state.applied) return;
	const region = state.region ? fromUuidSync(state.region) : null;
	const shape = region ? areaShape(region, state.increment, state.kind === "cone") : null;
	// Standard NPCs' on-the-spot rolls go on one report for the blast, a line per character, not a card each (M152).
	const crowd = { lines: [], rolls: [], undo: [] };
	for (const [index, entry] of state.targets.entries()) {
		if (entry.applied || !entry.amount) continue;
		const actor = fromUuidSync(entry.actor);
		// One killed since the card went up takes nothing more (F-043).
		if (!actor || deadAlready(actor)) continue;
		const saved = entry.reflex ? saveSuccess(entry.reflex) === true : false;
		// Evasion, unless flat-footed: nothing on a made save, half on a failed one at its second stage (p39).
		const share = entry.reflex ? evasionShare(actor, saved) : "full";
		let half = share !== "full";
		if (half && state.kind === "cluster" && clusterLeap((await new Roll("1d20").evaluate()).total)) {
			half = false;
			entry.leapt = true;
		}
		const hit = {
			amounts: [entry.amount], types: state.types, ap: state.ap, against: "ranged", blast: true, half,
			qualities: state.qualities ?? [], reason: state.name, source: `${message.id}-${index}`, prompter: state.attacker || null,
			// The blast increment in feet, for the occupants a vehicle's occupant result reaches (p292; M121).
			blastFeet: Math.max(0, Number(state.increment) || 0) * SQUARE_FEET,
			// A critical hit scored on the attack's own target goes with its blast damage (p334's worked example; M150): on a
			// vehicle or other item it doubles the saves it fails, and rolls a vehicle's damage (p226, p291; M121).
			...(state.critical?.target === entry.actor ? { criticalDice: state.critical.dice } : {}),
			...(state.lasting ? { lasting: state.lasting } : {})
		};
		// Evasion leaves nothing at all on a successful save, unless a bomblet found them anyway (p39, p322).
		entry.evaded = share === "none" && !entry.leapt;
		const own = entry.kind === "standard" ? { lines: [], rolls: [], undo: [] } : null;
		if (own) Object.assign(hit, { silent: true, report: own });
		const hurtFrom = hurtPrior(actor);
		const landed = entry.evaded ? null : await applyDamage(actor, hit);
		if (own?.lines.length) {
			crowd.lines.push(t("spycraft.area.crowdLine", { name: entry.name || actor.name, lines: own.lines.join(" ") }));
			crowd.rolls.push(...own.rolls);
			crowd.undo.push(...own.undo);
		}
		// An attack that costs 5 vitality or a wound opens its target to the attacker's Threaten (p363).
		if (landed && state.attacker) await noteHurt(actor, state.attacker, hurtFrom);
		if (entry.kind === "standard" && entry.fortitude && entry.fortitude.success === false) {
			// Its rounds run to the count of whoever set the blast off (p338, p348).
			await addStatus(actor, "stunned", { rounds: blastStunRounds(entry.fortitude.margin), prompter: state.attacker || null });
		}
		if (!entry.evaded) await afterHit(actor, hit, landed);
		// A made Reflex save puts them in the nearest square of the next increment out (p338; M150).
		if (saved && entry.moveOut && !entry.leapt && shape) await stepOut(entry, shape).catch((error) => console.error(error));
		entry.applied = true;
	}
	state.applied = true;
	await saveArea(message, state);
	if (crowd.lines.length) await postHitReport(null, { title: t("spycraft.area.crowdTitle", { name: state.name }), reason: state.name, ...crowd });
	await leaveBehind(state);
	// A big enough blast this scene may draw Undesired Attention (p406; M125): logged for the event's trigger.
	const biggest = Math.max(0, ...state.targets.filter((entry) => entry.applied).map((entry) => Number(entry.amount) || 0));
	if (biggest >= ATTENTION_BLAST) {
		const { logEvent } = await import("./events.js");
		await logEvent("blasts", { damage: biggest });
	}
}

/**
 * Move a target who made their Reflex save out to the next increment (p338; M150), as a move the system makes.
 * @param {object} entry The area card's target.
 * @param {ReturnType<typeof areaShape>} shape
 */
async function stepOut(entry, shape) {
	const token = entry.token ? fromUuidSync(entry.token) : null;
	const scene = token?.parent;
	if (!scene?.grid || scene.grid.type === CONST.GRID_TYPES.GRIDLESS) return;
	const ring = tokenRing(token, shape);
	if (ring === null) return;
	const taken = takenSquares(scene, { except: [token] });
	const square = stepOutOfRing({
		from: squareOf(token), size: Math.max(1, Math.round(token.width)), ring,
		ringOf: (at) => (shape.type === "cone" ? coneRing(at, shape.cone) : circleRing(at, shape.zero)),
		blocked: (at) => taken.has(squareKey(at))
	});
	if (square) await placeTokens(scene, [{ token, square }], "blastSave");
}

/**
 * Fire, smoke or gas a blast leaves on the map (p307, p323, p339), then clear
 * the blast's own Region.
 * @param {object} state
 */
async function leaveBehind(state) {
	const region = fromUuidSync(state.region);
	if (!region) return;
	const scene = region.parent;
	const center = blastOrigin(region);
	if (center && state.fire && state.amount > 0) {
		const zero = groundZero(toSquares(scene, center), state.increment);
		const squares = [];
		for (let i = 0; i < zero.size; i++) for (let j = 0; j < zero.size; j++) squares.push({ x: zero.x + i, y: zero.y + j });
		await startFire({ scene, name: state.name, squares, damage: state.amount, lasting: state.lasting ?? "" });
	}
	if (center && state.smoke) await startGas({ scene, name: state.name, point: center, increment: state.increment, smoke: true, contagion: null });
	if (region.isOwner || game.user.isGM) await region.delete();
}

/**
 * Count the tokens again after the GM moves the area.
 * @param {ChatMessage} message
 */
async function recount(message) {
	const state = areaState(message);
	const region = state && fromUuidSync(state.region);
	if (!region) return warn("spycraft.area.noRegion");
	const done = new Map(state.targets.filter((entry) => entry.applied || entry.reflex).map((entry) => [entry.actor, entry]));
	const found = areaTargets(region, state);
	const rolls = [];
	const fresh = found.filter((entry) => !done.has(entry.actor));
	if (state.kind === "cluster") await clusterAttacks({ ...state, targets: fresh }, rolls);
	state.targets = [...done.values(), ...fresh];
	await saveArea(message, state);
}

/* -------------------------------------------- */
/*  Deviation                                    */
/* -------------------------------------------- */

/**
 * A miss that deviates (p348): roll the distance by range increments and the
 * direction on the diagram, stop at the first wall in the way, and put the
 * area down where it lands. A cone doesn't deviate; it's fired from the weapon.
 * @param {ChatMessage} message The attack card.
 * @param {object} [options]
 * @param {boolean} [options.hit=false] A hit with gas or bomblets, which lands where aimed.
 */
async function deviateMiss(message, { hit = false } = {}) {
	const state = cardState(message);
	const attack = state?.attack;
	const area = attack?.damage?.area;
	const actor = state && fromUuidSync(state.actor);
	if (!area || !actor || !canvas.ready) return;
	const scene = canvas.scene;
	const from = actorToken(actor);
	const target = attack.target ? fromUuidSync(attack.target.uuid) : null;
	const targetToken = actorToken(target);
	// A throw at a square was aimed on the map before its check; one aimed at nothing in particular is aimed now.
	const aimed = targetToken ? tokenCenter(targetToken) : aimedPoint(scene, attack.aim) ?? await pickPoint(attack.weapon.name, 0.5);
	if (!aimed) return;
	const rolls = [];
	let deviation = null;
	let point = aimed;
	let amount;
	if (area.kind !== "cone" && !hit) {
		const origin = from ? tokenCenter(from) : aimed;
		const weapon = actor.items.get(attack.weapon.id);
		// The card keeps the increment, since a thrown grenade is gone once it's thrown (p306).
		const increment = attack.rangeIncrement ?? weapon?.system.rangeIncrement ?? parseRange(weapon?.system.range).increment;
		const feet = Math.hypot(aimed.x - origin.x, aimed.y - origin.y) / scene.grid.size * scene.grid.distance;
		const increments = rangePenalty(feet, increment).increments;
		const rollDeviation = async () => {
			const distance = await new Roll(deviationDie(increments, area.category)).evaluate();
			const direction = await new Roll("1d8").evaluate();
			rolls.push(distance, direction);
			return { distance: distance.total, direction: direction.total };
		};
		let rolled = await rollDeviation();
		// Bombard and Guided Weapon Basics roll deviation twice, and the attacker keeps either (p182–183).
		if (attack.damage.deviationTwice) {
			const other = await rollDeviation();
			const label = (entry) => t("spycraft.area.deviationChoice", { squares: entry.distance, direction: entry.direction });
			const picked = await chooseOption({ title: t("spycraft.area.deviationTwice"), options: [rolled, other].map((entry, index) => ({ value: String(index), label: label(entry) })) });
			if (picked === "1") rolled = other;
		}
		const angle = (Math.atan2(aimed.y - origin.y, aimed.x - origin.x) * 180) / Math.PI;
		const start = toSquares(scene, aimed);
		// A GPS-guided miss goes 100 times as far (p302).
		const scale = attack.deviationScale ?? 1;
		const square = deviate({ x: Math.floor(start.x), y: Math.floor(start.y) }, { attackAngle: angle, distance: rolled.distance * scale, direction: rolled.direction });
		const size = scene.grid.size;
		// Carry the aimed point itself that far, so a 2 × 2 Ground Zero aimed on a grid corner lands on one too.
		const intended = { x: aimed.x + (square.x - Math.floor(start.x)) * size, y: aimed.y + (square.y - Math.floor(start.y)) * size };
		let landing = stopAtWalls(scene, aimed, intended);
		// A shot that hits an obstacle may ricochet off it (p348).
		if (landing.x !== intended.x || landing.y !== intended.y) {
			amount = await areaAmount(attack, rolls);
			if (amount === null) return;
			const travelled = Math.hypot(landing.x - aimed.x, landing.y - aimed.y) / size;
			landing = await ricochet({ scene, from: aimed, at: landing, remaining: rolled.distance * scale - travelled, damage: amount, rolls }) ?? landing;
		}
		const rect = scene.dimensions?.sceneRect;
		if (rect) landing = { x: Math.clamp(landing.x, rect.x, rect.x + rect.width - 1), y: Math.clamp(landing.y, rect.y, rect.y + rect.height - 1) };
		point = landing;
		deviation = rolled;
		// Show the table where it came down, before its blast's options are asked.
		pingPoint(landing, "ALERT");
	}
	// Caltrops cover the square they come down in, and hurt only whoever steps in (p307).
	if (area.kind === "caltrops") {
		const { dropCaltrops } = await import("./weapon-handling.js");
		await dropCaltrops({ actor, point, name: attack.weapon.name, message: message.id });
		return;
	}
	amount ??= await areaAmount(attack, rolls);
	if (amount === null) return;
	const thrown = actor.items.get(attack.weapon.id);
	await placeArea({
		actor, area, damage: attack.damage, amount, name: attack.weapon.name, point, fixed: true, source: message.id,
		attackBonus: state.bonus ?? 0, deviation, rolls, aimed: deviation ? aimed : null, effectKind: thrown ? weaponKind(thrown.system) : null
	});
}

/**
 * A critical miss's explosive dropped in the thrower's own square (Table 5.4, p332): its area goes down there, with no
 * deviation, and the card offers no other.
 * @param {ChatMessage} message The attack card.
 * @returns {Promise<boolean>} Whether it was placed.
 */
export async function blastAtThrower(message) {
	const state = cardState(message);
	const attack = state?.attack;
	const area = attack?.damage?.area;
	const actor = state ? fromUuidSync(state.actor) : null;
	const from = actorToken(actor);
	if (!area?.kind || area.kind === "cone" || !from || !canvas.ready) return false;
	const rolls = [];
	const amount = await areaAmount(attack, rolls);
	if (amount === null) return false;
	if (message.isOwner) await message.setFlag(SYSTEM_ID, "deviated", true);
	await placeArea({
		actor, area, damage: attack.damage, amount, name: attack.weapon.name, point: tokenCenter(from), fixed: true, source: message.id,
		attackBonus: state.bonus ?? 0, rolls
	});
	return true;
}

/**
 * The damage a missed area attack still deals where it lands, or an
 * illumination round's burn.
 * @param {object} attack
 * @param {Roll[]} rolls
 * @returns {Promise<number|null>}
 */
async function areaAmount(attack, rolls) {
	const area = attack.damage.area;
	const formula = area.kind === "light" ? area.burn : area.kind === "cluster" || area.kind === "gas" ? "" : attack.damage.formula;
	if (!formula) return 0;
	if (!Roll.validate(formula)) return null;
	const roll = await new Roll(formula).evaluate();
	rolls.push(roll);
	return Math.max(0, roll.total);
}

/**
 * A deviating shot that hits an obstacle (p348): if the obstacle's Damage save is +10 or better and it makes
 * the save against the shot's damage, the shot ricochets in a direction the Deviation Diagram gives, for half
 * the distance it had left (rounded down). The user says the obstacle's bonus, since the map doesn't know it.
 * @param {object} input
 * @param {Scene} input.scene
 * @param {{x: number, y: number}} input.from Where the shot was travelling from.
 * @param {{x: number, y: number}} input.at Where it hit the obstacle.
 * @param {number} input.remaining Squares it had left.
 * @param {number} input.damage
 * @param {Roll[]} input.rolls
 * @returns {Promise<{x: number, y: number}|null>} Where it lands after the ricochet, or null if it doesn't.
 */
async function ricochet({ scene, from, at, remaining, damage, rolls }) {
	const bonus = await askNumber({ title: t("spycraft.area.ricochetTitle"), label: t("spycraft.area.ricochetSave"), hint: t("spycraft.area.ricochetHint") });
	if (bonus === null || bonus < RICOCHET_SAVE) return null;
	const save = await new Roll(`1d20 + ${bonus}`).evaluate();
	rolls.push(save);
	if (save.total < damageSaveDc(damage)) return null;
	const direction = await new Roll("1d8").evaluate();
	rolls.push(direction);
	const angle = (Math.atan2(at.y - from.y, at.x - from.x) * 180) / Math.PI;
	const start = toSquares(scene, at);
	const square = deviate({ x: Math.floor(start.x), y: Math.floor(start.y) }, { attackAngle: angle, distance: ricochetDistance(remaining), direction: direction.total });
	const size = scene.grid.size;
	return stopAtWalls(scene, at, { x: (square.x + 0.5) * size, y: (square.y + 0.5) * size });
}

/**
 * Where a deviating shot stops: at the first wall between the square aimed at
 * and where it would land, which it hits instead (p348). Only the scene on the canvas has walls to read; on another,
 * the shot lands where it deviated to, and the user is told (M149).
 * @param {Scene} scene
 * @param {{x: number, y: number}} origin
 * @param {{x: number, y: number}} destination
 * @returns {{x: number, y: number}}
 */
function stopAtWalls(scene, origin, destination) {
	if (offCanvas(scene)) return destination;
	try {
		const collision = CONFIG.Canvas.polygonBackends.move.testCollision(origin, destination, { type: "move", mode: "closest" });
		if (!collision) return destination;
		// Just short of the wall, on the near side.
		const back = Math.hypot(destination.x - origin.x, destination.y - origin.y) || 1;
		const step = canvas.grid.size / 2;
		return { x: collision.x - ((destination.x - origin.x) / back) * step, y: collision.y - ((destination.y - origin.y) / back) * step };
	} catch {
		return destination;
	}
}

/* -------------------------------------------- */
/*  Damage cards: splash, incendiary, acid        */
/* -------------------------------------------- */

/**
 * Put a damage card's area on the map, with the hit's damage.
 * @param {ChatMessage} message
 */
async function placeFromDamage(message) {
	const state = flagState(message, "damage");
	const area = state?.area;
	if (!area) return;
	const actor = state.attacker ? fromUuidSync(state.attacker) : null;
	const target = state.target ? fromUuidSync(state.target) : null;
	const token = actorToken(target);
	const total = state.hits[0]?.total ?? 0;
	// An illumination round's hit deals twice its burn (p323).
	const amount = area.kind === "light" ? Math.floor(total / 2) : total;
	// A hit thrown at a square goes off where it was aimed (p345).
	const aimed = token ? null : aimedPoint(canvas.scene, state.aim);
	const posted = await placeArea({
		actor, area, damage: state, amount, name: state.weapon, point: token ? tokenCenter(token) : aimed, fixed: Boolean(aimed), source: message.id,
		// The attack's critical hit goes with the blast to the vehicle or item it was scored on (p226; M121).
		critical: state.criticalDice > 0 && state.target ? { target: state.target, dice: state.criticalDice } : null
	});
	if (posted && message.isOwner) await message.setFlag(SYSTEM_ID, "areaPlaced", true);
}

/**
 * Shot's splash (p323): everyone else in the target's square takes half the
 * damage the target did, rounded down.
 * @param {ChatMessage} message
 */
async function splash(message) {
	const state = flagState(message, "damage");
	const target = state?.target ? fromUuidSync(state.target) : null;
	const token = actorToken(target);
	if (!token) return warn("spycraft.damage.noTargets");
	const squares = new Set(tokenSquares(token).map(({ x, y }) => `${x},${y}`));
	const others = hurtableTokens(token.parent).filter((other) => other !== token && tokenSquares(other).some(({ x, y }) => squares.has(`${x},${y}`)));
	if (!others.length) return warn("spycraft.area.noSplash");
	const amounts = state.hits.map((hit) => splashDamage(hit.total)).filter((amount) => amount > 0);
	for (const other of others) {
		await applyDamage(other.actor, { amounts, types: state.types, ap: state.ap, against: state.against, reason: t("spycraft.area.splash"), source: `${message.id}-splash` });
	}
	if (message.isOwner) await message.setFlag(SYSTEM_ID, "splashed", true);
}

/**
 * Armor-piercing incendiary (p322): on a critical hit, 1 more action die turns
 * the damage to fire.
 * @param {ChatMessage} message
 */
async function incendiary(message) {
	const state = flagState(message, "damage");
	const actor = state?.attacker ? fromUuidSync(state.attacker) : null;
	if (!actor || !message.isOwner) return;
	const spent = await spendRollerDice(actor, INCENDIARY.dice);
	if (spent === false) return;
	const fresh = flagState(message, "damage");
	if (!fresh || fresh.applied.length || fresh.types.includes("fire")) {
		await refundRollerDice(actor, spent);
		return;
	}
	await message.update({ [`flags.${SYSTEM_ID}.damage.types`]: [...INCENDIARY.types] });
	// The card draws its types from its state, so draw it again.
	ui.chat?.updateMessage?.(message);
}

/**
 * Roll the Reflex save each target makes against acid before it lands (p335):
 * against the damage, and success halves it. The damage card reads the saves
 * when it's applied.
 * @param {ChatMessage} message
 * @param {Actor[]} actors
 */
async function acidSaves(message, actors) {
	const state = flagState(message, "damage");
	if (!state) return;
	const amount = state.hits.reduce((sum, hit) => sum + hit.total, 0);
	const saves = { ...(message.getFlag(SYSTEM_ID, HALF_FLAG) ?? {}) };
	for (const actor of actors) {
		const key = keyOf(actor.uuid);
		if (saves[key] || !actor.system.saves) continue;
		// First the character may shed their armor or an item for +1 a half action given up (p335). The half actions come
		// off their next count, so only a character in a started combat has any to give up.
		const shed = combatantOf(actor)?.combat?.started ? await askAcidShed(actor) : acidShed(0);
		if (shed.halves) await shedForAcid(actor, shed);
		const kept = shed.halves ? { shed: shed.what } : {};
		if (targetKind(actor) === "standard") {
			saves[key] = { success: (await flatSave(actor, "reflex", amount, shed.bonus)).success, ...kept };
			continue;
		}
		const card = await rollSave(actor, "reflex", { dc: amount, reason: t("spycraft.area.acidReason", { amount }), modifiers: { unnamed: shed.bonus }, take10: "whenMade" });
		saves[key] = { message: card?.id ?? null, ...kept };
	}
	await message.setFlag(SYSTEM_ID, HALF_FLAG, saves);
}

/**
 * Ask whether a character hit by acid sheds their armor or an item before the save (p335), giving up 1 or both half
 * actions of their next count for +1 each. Armor is offered only to a character wearing some.
 * @param {Actor} actor
 * @returns {Promise<ReturnType<typeof acidShed>>}
 */
async function askAcidShed(actor) {
	const armored = Boolean(actor.system.combat?.armorType) || Boolean(actor.system.combat?.armorDr);
	const options = [{ value: "", label: t("spycraft.area.acidShed.none") }];
	for (const what of ACID_SHED.what.filter((each) => each !== "armor" || armored)) {
		for (let halves = 1; halves <= ACID_SHED.maxHalves; halves++) {
			options.push({ value: `${what}:${halves}`, label: t(`spycraft.area.acidShed.${what}`, { count: halves, bonus: halves * ACID_SHED.perHalf }) });
		}
	}
	const picked = await chooseOption({ title: t("spycraft.area.acidShed.title", { name: actor.name }), options });
	const [what = "", halves = 0] = String(picked ?? "").split(":");
	return acidShed(Number(halves), what);
}

/**
 * Give up the half actions shed gear costs from the character's next count (p335), and say so.
 * @param {Actor} actor
 * @param {ReturnType<typeof acidShed>} shed
 */
async function shedForAcid(actor, shed) {
	const { forfeitNextHalves } = await import("./combat-actions.js");
	await forfeitNextHalves(actor, shed.halves);
	await postCard(actor, await renderCard("dice-note", {
		text: t(`spycraft.area.acidShed.done.${shed.what}`, { name: actor.name, count: shed.halves, bonus: shed.bonus })
	}));
}

/**
 * Whether a character took their armor off against a damage card's acid (p335), so its DR doesn't count, for
 * module/chat/damage-card.js.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @returns {boolean}
 */
export const shedArmor = (message, actor) => message.getFlag(SYSTEM_ID, HALF_FLAG)?.[keyOf(actor.uuid)]?.shed === "armor";

/**
 * What's left of a damage card's acid for an actor, by their Reflex save against it (p335) and their Evasion (p39;
 * F-198), for module/chat/damage-card.js: all of it when no save was rolled.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @returns {"none"|"half"|"full"}
 */
export function acidShare(message, actor) {
	const part = message.getFlag(SYSTEM_ID, HALF_FLAG)?.[keyOf(actor.uuid)];
	if (!part) return "full";
	return evasionShare(actor, saveSuccess(part) === true);
}

/**
 * What's left of damage a character's Reflex save reduces, with their Evasion unless flat-footed (p39; F-198).
 * @param {Actor} actor
 * @param {boolean} saved
 * @returns {"none"|"half"|"full"}
 */
export const evasionShare = (actor, saved) => reflexShare({
	saved, evasion: actor.system?.featEffects?.evasion ?? 0, flatFooted: Boolean(actor.statuses?.has("flatFooted"))
});

/**
 * Expose a damage card's target, or the selected tokens, to a contagion the
 * GM picks (p337): a weapon or syringe carries whichever was loaded.
 * @param {ChatMessage} message
 */
async function exposeFromDamage(message) {
	const state = flagState(message, "damage");
	const target = state?.target ? fromUuidSync(state.target) : null;
	const selected = canvas.tokens?.controlled.map((token) => token.actor).filter(Boolean) ?? [];
	const actors = selected.length ? selected : target ? [target] : [];
	if (!actors.length) return warn("spycraft.damage.noTargets");
	const form = await formDialog("contagion", {
		contagionOptions: contagionIds().map((value) => ({ value, label: contagionName(value) }))
	}, t("spycraft.area.exposeButton"), { label: t("spycraft.area.exposeButton"), icon: "fa-solid fa-biohazard", okIcon: "fa-solid fa-biohazard", width: 400 });
	if (!form || !contagion(form.contagion)) return;
	const lines = [];
	for (const actor of actors) {
		const line = await exposeTo(actor, form.contagion, state.weapon, "contact");
		if (line) lines.push(line);
	}
	if (lines.length) await postCard(null, await renderCard("round-summary", { title: t("spycraft.area.contagionTitle"), lines }), { mode: "gm" });
}

/* -------------------------------------------- */
/*  Buttons                                      */
/* -------------------------------------------- */

/**
 * The buttons an attack card gets for its area: deviate a miss, or fire a
 * beehive's cone whatever the roll.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateAttackCard(message, html) {
	const state = cardState(message);
	const area = state?.attack?.damage?.area;
	if (!area?.kind || !message.isContentVisible) return;
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return;
	const outcome = cardOutcome(state);
	if (outcome.success === null || message.getFlag(SYSTEM_ID, "deviated")) return;
	// A hit with gas or bomblets goes down where aimed; its damage card, if any, has nothing to roll (p322).
	const place = outcome.success === true && ["gas", "cluster", "caltrops"].includes(area.kind);
	if (outcome.success === true && !place) return;
	if (!place && !area.deviates && area.kind !== "cone") return;
	const label = place ? t(`spycraft.area.placeKind.${area.kind}`) : area.kind === "cone" ? t("spycraft.area.fireCone") : t("spycraft.area.deviate");
	appendControls(html, [{ action: "deviate", label, icon: "fa-solid fa-shuffle" }], "areaAction", async () => {
		await deviateMiss(message, { hit: place });
		if (message.isOwner) await message.setFlag(SYSTEM_ID, "deviated", true);
	});
}

/**
 * The buttons a damage card gets: place its area, splash the square, turn an
 * incendiary critical to fire, and roll the Reflex saves against acid.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDamageCard(message, html) {
	const state = flagState(message, "damage");
	if (!state) return;
	const attacker = state.attacker ? fromUuidSync(state.attacker) : null;
	const controls = [];
	const area = state.area;
	const mine = game.user.isGM || attacker?.isOwner;
	if (area?.kind && mine && !message.getFlag(SYSTEM_ID, "areaPlaced")) {
		controls.push({ action: "place", label: t(`spycraft.area.placeKind.${area.kind}`), icon: "fa-solid fa-location-crosshairs" });
	}
	if (area?.splash && game.user.isGM && !message.getFlag(SYSTEM_ID, "splashed")) {
		controls.push({ action: "splash", label: t("spycraft.area.splashButton"), icon: "fa-solid fa-people-arrows" });
	}
	if (area?.incendiary && state.criticalDice > 0 && attacker?.isOwner && message.isOwner && !state.types.includes("fire") && !state.applied.length) {
		controls.push({ action: "incendiary", label: t("spycraft.area.incendiary"), icon: "fa-solid fa-fire" });
	}
	if (state.types.includes("acid") && game.user.isGM && !state.applied.length) {
		controls.push({ action: "acid", label: t("spycraft.area.acidSaves"), icon: "fa-solid fa-flask" });
	}
	if (state.types.includes("contagion") && game.user.isGM) {
		controls.push({ action: "expose", label: t("spycraft.area.exposeButton"), icon: "fa-solid fa-biohazard" });
	}
	// A flamethrower's unlit spray douses the square, which may then be set alight at once (p315; M146).
	const doused = message.getFlag(SYSTEM_ID, DOUSED_FLAG);
	if (state.unlit && mine && !doused) controls.push({ action: "douse", label: t("spycraft.area.douse"), icon: "fa-solid fa-droplet" });
	if (state.unlit && mine && doused && !doused.lit) controls.push({ action: "ignite", label: t("spycraft.area.igniteFuel"), icon: "fa-solid fa-fire" });
	if (!controls.length) return;
	appendControls(html, controls, "areaAction", async (button) => {
		switch (button.dataset.areaAction) {
			case "place": return placeFromDamage(message);
			case "douse": return douse(message);
			case "ignite": return ignite(message);
			case "expose": return exposeFromDamage(message);
			case "splash": return splash(message);
			case "incendiary": return incendiary(message);
			case "acid": {
				const target = state.target ? fromUuidSync(state.target) : null;
				const selected = canvas.tokens?.controlled.map((token) => token.actor).filter(Boolean) ?? [];
				return acidSaves(message, selected.length ? selected : target ? [target] : []);
			}
		}
	});
}

/**
 * The GM's buttons on an area card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateAreaCard(message, html) {
	const state = areaState(message);
	if (!state || !game.user.isGM || state.applied) return;
	const controls = [];
	if (state.types.includes("explosive") && state.targets.some((entry) => !entry.reflex && entry.kind !== "item" && entry.amount > 0)) {
		controls.push({ action: "saves", label: t("spycraft.area.rollSaves"), icon: "fa-solid fa-person-running" });
	}
	controls.push({ action: "apply", label: t("spycraft.area.apply"), icon: "fa-solid fa-heart-crack" });
	controls.push({ action: "recount", label: t("spycraft.area.recount"), icon: "fa-solid fa-arrows-rotate" });
	appendControls(html, controls, "areaAction", async (button) => {
		switch (button.dataset.areaAction) {
			case "saves": return rollAreaSaves(message);
			case "apply": return applyArea(message);
			case "recount": return recount(message);
		}
	});
}

/**
 * Add the area buttons to whichever card is rendering.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCards(message, html) {
	if (flagState(message, CASING_FLAG)) return activateCasing(message, html);
	if (areaState(message)) return activateAreaCard(message, html);
	if (flagState(message, "damage")) return activateDamageCard(message, html);
	if (cardState(message)?.attack) return activateAttackCard(message, html);
}

/**
 * Draw an area card again when one of its save cards changes, so a boosted
 * save shows (the active GM's client).
 * @param {ChatMessage} message
 */
async function onSaveChange(message) {
	if (!game.users.activeGM?.isSelf || !cardState(message)?.save) return;
	const card = flaggedMessages(AREA_FLAG).findLast((other) => areaState(other).targets
		.some((entry) => entry.reflex?.message === message.id || entry.fortitude?.message === message.id));
	if (card) await card.update({ content: await renderAreaCard(areaState(card)) });
}

/**
 * The explosive Fortitude save's failure: stunned for a quarter of the margin (p338).
 * @param {Actor} actor
 * @param {object} consequence
 * @param {{margin: number, lines: string[]}} context
 */
async function resolveBlastStun(actor, consequence, { margin, lines }) {
	const rounds = blastStunRounds(margin);
	await addStatus(actor, "stunned", { rounds, prompter: consequence?.prompter ?? null });
	lines.push(t("spycraft.area.stunnedFor", { count: rounds }), ...swapLines(actor, ["stunned"]));
}

/** Called during init. */
export function registerAreas() {
	CONFIG.queries[REGION_QUERY] = onRegionQuery;
	Hooks.on("renderChatMessageHTML", activateCards);
	Hooks.on("updateChatMessage", onSaveChange);
	registerSaveConsequence("blastStun", resolveBlastStun);
	registerAreaTrails();
	registerAreaRings();
}

