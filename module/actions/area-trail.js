import { SYSTEM_ID } from "../system-id.js";
import { shapeCenter } from "./area-rings.js";
import { regionShape } from "../foundry-compat.js";

/**
 * A deviated shot's trail on the map (p348): a crosshair on the spot it was
 * aimed at and a dashed line to where its area went off. The area's Region
 * carries the aimed point as a flag, so every client draws the trail, and it
 * goes when the Region does.
 */

/** Region flag: where a deviated shot was aimed, in pixels. */
export const TRAIL_FLAG = "aimed";

/** The trail's color. */
const COLOR = 0xffffff;

/** The container on the interface group holding the trails, while a canvas is up. */
let layer = null;

/** The trail drawn for each Region, by id. */
const drawn = new Map();

/**
 * The trail drawn for a Region, if any, for tests.
 * @param {string} id
 * @returns {PIXI.Graphics|null}
 */
export const trailOf = (id) => drawn.get(id) ?? null;

/**
 * Remove a Region's trail.
 * @param {string} id
 */
function eraseTrail(id) {
	const graphics = drawn.get(id);
	if (!graphics) return;
	drawn.delete(id);
	graphics.destroy();
}

/**
 * A dashed line from one point to another.
 * @param {PIXI.Graphics} graphics
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} dash
 * @param {number} gap
 */
function dashedLine(graphics, from, to, dash, gap) {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	if (!length) return;
	const dx = (to.x - from.x) / length;
	const dy = (to.y - from.y) / length;
	for (let at = 0; at < length; at += dash + gap) {
		const end = Math.min(length, at + dash);
		graphics.moveTo(from.x + dx * at, from.y + dy * at).lineTo(from.x + dx * end, from.y + dy * end);
	}
}

/**
 * Draw a Region's trail, if it has one, replacing any drawn before.
 * @param {RegionDocument} region
 */
function drawTrail(region) {
	eraseTrail(region.id);
	if (!layer || region.parent !== canvas.scene || (region.hidden && !game.user.isGM)) return;
	const from = region.getFlag(SYSTEM_ID, TRAIL_FLAG);
	const landed = shapeCenter(regionShape(region));
	if (!from || !landed) return;
	const size = canvas.grid.size;
	const graphics = new PIXI.Graphics();
	graphics.lineStyle({ width: Math.max(2, size / 20), color: COLOR, alpha: 0.9, cap: PIXI.LINE_CAP.ROUND });
	dashedLine(graphics, from, landed, size / 4, size / 6);
	// Crosshairs on the spot aimed at.
	const ring = size * 0.3;
	graphics.drawCircle(from.x, from.y, ring);
	graphics.moveTo(from.x - ring * 1.5, from.y).lineTo(from.x + ring * 1.5, from.y);
	graphics.moveTo(from.x, from.y - ring * 1.5).lineTo(from.x, from.y + ring * 1.5);
	layer.addChild(graphics);
	drawn.set(region.id, graphics);
}

/** Called during init. */
export function registerAreaTrails() {
	Hooks.on("canvasReady", () => {
		layer = canvas.interface.addChild(new PIXI.Container());
		layer.eventMode = "none";
		for (const region of canvas.scene?.regions ?? []) drawTrail(region);
	});
	Hooks.on("canvasTearDown", () => {
		for (const id of [...drawn.keys()]) eraseTrail(id);
		layer?.destroy({ children: true });
		layer = null;
	});
	for (const hook of ["createRegion", "updateRegion"]) Hooks.on(hook, (region) => drawTrail(region));
	Hooks.on("deleteRegion", (region) => eraseTrail(region.id));
}
