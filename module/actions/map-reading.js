import { t } from "../i18n.js";
import { blastMovement } from "../rules/areas.js";
import { harmless } from "../rules/movement.js";
import { TERRAINS } from "../rules/npc-qualities.js";
import { ambientLight, coverFromCorners, cornered, lightFor, oddsRatio } from "../rules/map-reading.js";
import { SYSTEM_ID } from "../system-id.js";
import { safeSetting } from "../settings.js";
import { tokenCenter, tokenSquares } from "./area.js";
import { currentStance } from "./feat-rules.js";
import { combatantOf } from "./initiative.js";
import { actorToken } from "./scene.js";

/**
 * Reading the map (M22): cover from walls, blasts that walls stop, how
 * characters moved before a blast, the terrain a Region or scene names, the
 * ambient light (Table 5.14), a side's
 * numerical advantage, squares taken by others, and whether a terrified
 * character has anywhere to flee. Each is a world setting the GC may turn
 * off, and each only starts the dialogs off: the player or GC may change
 * what the map says. The pure parts are in module/rules/map-reading.js.
 */

/** The parts of the map the system reads, each with its world setting. */
export const MAP_FEATURES = Object.freeze(["cover", "blastWalls", "blastMoves", "terrain", "light", "occupancy", "odds", "fleeing"]);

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

/**
 * Whether a wall stands between two points, for sight or movement.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {"sight"|"move"} [type="sight"]
 * @returns {boolean}
 */
function walled(from, to, type = "sight") {
	try {
		return Boolean(CONFIG.Canvas.polygonBackends[type].testCollision(from, to, { type, mode: "any" }));
	} catch {
		return false;
	}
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
 * The terrain at a point: the first Region there that names one, else the scene's own (p208–209).
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @returns {string} A TERRAINS key or "urban"; "" when none is set.
 */
export function terrainAtPoint(scene, point) {
	for (const region of scene?.regions ?? []) {
		const terrain = region.getFlag(SYSTEM_ID, "terrain");
		if (!terrain) continue;
		try {
			const inside = region.testPoint ? region.testPoint({ ...point, elevation: 0 }) : region.object?.testPoint?.(point, 0);
			if (inside) return terrain;
		} catch {
			// A Region that can't say counts as elsewhere.
		}
	}
	return scene?.getFlag(SYSTEM_ID, "terrain") ?? "";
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
	const darkness = canvas.environment?.darknessLevel ?? canvas.scene?.environment?.darknessLevel ?? 0;
	return ambientLight({ darkness, lit });
}

/**
 * A character's token on the canvas, if they have one.
 * @param {Actor} actor
 * @returns {Token|null}
 */
function tokenFor(actor) {
	if (!canvas.ready || !actor) return null;
	return actorToken(actor)?.object ?? null;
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
	if (readsMap("terrain")) {
		const terrain = terrainAtPoint(canvas.scene, center);
		if (terrain) context.terrain = terrain;
	}
	if (readsMap("light")) context.light = lightAtPoint(center);
	if (readsMap("odds")) context.odds = oddsFor(token);
	return context;
}

/**
 * What the light around a target does to the Defense it has against an attacker who sees by light (Table 5.14):
 * low-light vision ignores all but pitch black (p450).
 * @param {Actor} attacker
 * @param {Token|TokenDocument|null} target
 * @returns {number}
 */
export function lightDefense(attacker, target) {
	if (!readsMap("light") || !target || !canvas.ready) return 0;
	const lowLight = Boolean(attacker?.system?.traits?.includes?.("lowLightVision"));
	return lightFor(lightAtPoint(tokenCenter(target)), lowLight).defense;
}

/**
 * What the light where a character stands does to their Vision-tagged checks (Table 5.14).
 * @param {Actor} actor
 * @returns {number}
 */
export function lightCheck(actor) {
	if (!readsMap("light")) return 0;
	const token = tokenFor(actor);
	if (!token) return 0;
	const lowLight = Boolean(actor.system?.traits?.includes?.("lowLightVision"));
	return lightFor(lightAtPoint(tokenCenter(token)), lowLight).check;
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
	const tokens = canvas.tokens.placeables.filter(able);
	const own = tokens.filter((other) => other.document.disposition === side).length;
	const opposed = tokens.filter((other) => other.document.disposition === (side === FRIENDLY ? HOSTILE : FRIENDLY)).length;
	return oddsRatio(own, opposed);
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
 * Stop a player ending a move in a square someone able already holds (p328), unless their Closed Stance lets them
 * share an opponent's (p186). The GC moves freely. Tokens the GC has hidden don't count, and one the player can't
 * see isn't named.
 * @param {TokenDocument} doc
 * @param {object} movement The pending TokenMovementOperation.
 * @returns {boolean|void}
 */
function onPreMoveToken(doc, movement) {
	if (game.user.isGM || !readsMap("occupancy") || !doc.parent?.grid || doc.parent.grid.type !== CONST.GRID_TYPES.SQUARE) return;
	const end = movement.destination ?? movement.pending?.waypoints?.at(-1);
	if (!end) return;
	const mine = new Set(tokenSquares(doc, end).map(({ x, y }) => `${x},${y}`));
	const stance = currentStance(doc.actor)?.key;
	const blocker = doc.parent.tokens.find((other) => other !== doc && other.actor && !other.hidden && !harmless(other.actor)
		&& tokenSquares(other).some(({ x, y }) => mine.has(`${x},${y}`))
		&& !(stance === "closedStance" && other.disposition !== doc.disposition));
	if (!blocker) return;
	const seen = blocker.object?.visible ?? false;
	ui.notifications.warn(seen ? t("spycraft.mapReading.occupied", { name: doc.name, other: blocker.name })
		: t("spycraft.mapReading.occupiedUnseen", { name: doc.name }));
	return false;
}

/**
 * A terrain select for a Region's or scene's sheet, so Terrain feats and the map read it (p208–209).
 * @param {Scene|RegionDocument} target The scene or Region being configured.
 * @param {HTMLElement} html
 */
function addTerrainField(target, html) {
	if (!game.user.isGM || !(html instanceof HTMLElement) || html.querySelector(".spycraft-terrain-field")) return;
	const form = html.querySelector("form") ?? (html.tagName === "FORM" ? html : null);
	const anchor = form?.querySelector(".form-group:last-of-type, fieldset:last-of-type");
	if (!anchor) return;
	const current = target.getFlag(SYSTEM_ID, "terrain") ?? "";
	const options = ["", ...TERRAINS, "urban"].map((key) => `<option value="${key}"${key === current ? " selected" : ""}>${key ? t(`spycraft.npc.terrains.${key}`) : "—"}</option>`).join("");
	const group = document.createElement("div");
	group.className = "form-group spycraft-terrain-field";
	group.innerHTML = `<label>${t("spycraft.mapReading.terrain")}</label><div class="form-fields"><select name="flags.${SYSTEM_ID}.terrain">${options}</select></div>`
		+ `<p class="hint">${t("spycraft.mapReading.terrainHint")}</p>`;
	anchor.after(group);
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
	Hooks.on("renderRegionConfig", (app, html) => addTerrainField(app.document, html));
	Hooks.on("renderSceneConfig", (app, html) => addTerrainField(app.document, html));
}
