import { blastDamage, blastSquares, groundZero } from "../rules/areas.js";
import { SYSTEM_ID } from "../system-id.js";
import { regionShape } from "../foundry-compat.js";

/**
 * A blast's rings on the map, drawn as the book's blast diagrams draw them
 * (p346): palest at Ground Zero, deepening a step each increment out to the
 * last ring the damage reaches, with the damage printed in each square once
 * it's rolled. The blast's Region carries its increment, rings and damage as a
 * flag, so every client draws them, the placement preview as much as the
 * placed Region, and they go when the Region does. The Region's own flat tint
 * is hidden under them.
 */

/** Region flag: a blast's {increment, rings, amount}; amount is null before the damage is rolled. */
export const RINGS_FLAG = "rings";

/** Region flag: a cone's {origin, direction, increment, rings, fromEdge}, in squares (module/actions/area.js coneShape). */
export const CONE_FLAG = "cone";

/** The shades from Ground Zero out to the last ring, as on the diagrams. */
const SHADES = Object.freeze([0xfff4dc, 0xffd27a, 0xffa53a, 0xe8550c]);

/** The lines between squares and round Ground Zero, and the numbers' ink. */
const EDGE = 0x8a2b00;

/** How strongly the shades cover the map, as a Region's own tint does. */
const ALPHA = 0.55;

/**
 * What's drawn for each Region object, placement previews included: the
 * container on the Regions' highlights, the drawing's key, and one text per
 * number, whose texture every square with that number shares.
 * @type {WeakMap<Region, {container: PIXI.Container, key: string, labels: Map<number, PIXI.Text>}>}
 */
const drawn = new WeakMap();

/**
 * The rings drawn for a Region object, if any, for tests: a container holding
 * the shaded squares (a Graphics) and a sprite for each square's number.
 * @param {Region} object
 * @returns {PIXI.Container|null}
 */
export const ringsOf = (object) => drawn.get(object)?.container ?? null;

/**
 * Where a Region's area went off, in pixels: a blast polygon's origin, else its first shape's centre.
 * @param {object|null|undefined} shape
 * @returns {{x: number, y: number}|null}
 */
export function shapeCenter(shape) {
	if (!shape) return null;
	if (shape.type === "polygon") return shape.origin ? { x: shape.origin.x, y: shape.origin.y } : null;
	return { x: shape.x, y: shape.y };
}

/**
 * Mix two colors.
 * @param {number} from
 * @param {number} to
 * @param {number} share Of `to`, 0 to 1.
 * @returns {number}
 */
function mix(from, to, share) {
	const channel = (shift) => Math.round(((from >> shift) & 0xff) * (1 - share) + ((to >> shift) & 0xff) * share);
	return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/**
 * A ring's shade: Ground Zero's palest, the last ring's deepest, and those between spread evenly.
 * @param {number} ring
 * @param {number} rings The last ring.
 * @returns {number}
 */
export function ringShade(ring, rings) {
	const scaled = (rings > 0 ? ring / rings : 0) * (SHADES.length - 1);
	const index = Math.min(SHADES.length - 2, Math.floor(scaled));
	return mix(SHADES[index], SHADES[index + 1], scaled - index);
}

/**
 * Foundry's own highlight for a Region, under which the rings are drawn.
 * @param {Region} object
 * @returns {PIXI.DisplayObject|undefined}
 */
const highlightOf = (object) => object.layer?._highlights?.children.find((child) => child.region === object);

/**
 * Remove what's drawn for a Region object.
 * @param {Region} object
 */
function eraseRings(object) {
	const entry = drawn.get(object);
	if (!entry) return;
	drawn.delete(object);
	if (!entry.container.destroyed) entry.container.destroy({ children: true });
	for (const label of entry.labels.values()) label.destroy();
}

/**
 * A number's text, made once and kept for every square that shows it.
 * @param {{labels: Map<number, PIXI.Text>}} entry
 * @param {number} value
 * @param {number} size The grid's size in pixels.
 * @returns {PIXI.Texture}
 */
function labelTexture(entry, value, size) {
	let label = entry.labels.get(value);
	if (!label) {
		const Text = foundry.canvas.containers?.PreciseText ?? PIXI.Text;
		const style = Text.getTextStyle?.({ fontSize: Math.round(size * 0.36), fill: EDGE, stroke: 0xfff4dc, strokeThickness: Math.max(2, size / 25), fontWeight: "bold" })
			?? { fontSize: Math.round(size * 0.36), fill: EDGE, fontWeight: "bold" };
		label = new Text(String(value), style);
		label.updateText(false);
		entry.labels.set(value, label);
	}
	return label.texture;
}

/**
 * Draw a blast's squares, shades and numbers around Ground Zero's middle at
 * the container's origin, so moving the blast only moves the container.
 * @param {object} entry
 * @param {{increment: number, rings: number, amount?: number|null}} rings
 * @param {number} size The grid's size in pixels.
 */
function paint(entry, rings, size) {
	const { container } = entry;
	for (const child of container.removeChildren()) child.destroy();
	const zero = groundZero({ x: 0, y: 0 }, rings.increment);
	// Ground Zero's middle, from its top-left square.
	const middle = zero.x + zero.size / 2;
	const graphics = container.addChild(new PIXI.Graphics());
	const squares = blastSquares(zero, rings.rings);
	for (const square of squares) {
		graphics.lineStyle({ width: 1, color: EDGE, alpha: 0.35 });
		graphics.beginFill(ringShade(square.ring, rings.rings), ALPHA)
			.drawRect((square.x - middle) * size, (square.y - middle) * size, size, size).endFill();
	}
	// Ground Zero's middle, a diamond as on the diagrams.
	const half = size * 0.3;
	graphics.lineStyle({ width: Math.max(2, size / 25), color: EDGE, alpha: 0.8 });
	graphics.drawPolygon([0, -half, half, 0, 0, half, -half, 0]);
	// The damage in each square, once it's rolled.
	if (!Number.isFinite(rings.amount)) return;
	for (const square of squares) {
		const value = blastDamage(rings.amount, square.ring, rings.fullRings ?? 1);
		if (!value) continue;
		const sprite = container.addChild(new PIXI.Sprite(labelTexture(entry, value, size)));
		sprite.anchor.set(0.5);
		sprite.position.set((square.x - middle + 0.5) * size, (square.y - middle + 0.5) * size);
	}
}

/**
 * Draw a blast Region's rings, or only move them when nothing but where it went off has changed.
 * @param {Region} object
 */
function drawRings(object) {
	const document = object.document;
	const rings = document?.flags?.[SYSTEM_ID]?.[RINGS_FLAG];
	const center = shapeCenter(regionShape(document));
	if (!rings || !center) return eraseRings(object);
	const highlight = highlightOf(object);
	const parent = highlight?.parent ?? object.layer?._highlights;
	if (!parent) return;
	let entry = drawn.get(object);
	if (!entry || entry.container.destroyed) {
		const container = parent.addChild(new PIXI.Container());
		container.eventMode = "none";
		entry = { container, key: "", labels: new Map() };
		drawn.set(object, entry);
	}
	const size = document.parent?.grid.size ?? canvas.grid.size;
	const key = `${rings.increment}|${rings.rings}|${rings.amount ?? ""}|${size}`;
	if (entry.key !== key) {
		paint(entry, rings, size);
		entry.key = key;
	}
	// Ground Zero sits on the grid however the Region was dragged.
	const zero = groundZero({ x: center.x / size, y: center.y / size }, rings.increment);
	entry.container.position.set((zero.x + zero.size / 2) * size, (zero.y + zero.size / 2) * size);
	refreshRings(object);
}

/**
 * Keep a Region's rings in step with it: shown when it is, just above its own highlight, which they stand in for.
 * @param {Region} object
 */
function refreshRings(object) {
	const container = drawn.get(object)?.container;
	if (!container || container.destroyed) return;
	const highlight = highlightOf(object);
	if (highlight) highlight.alpha = 0;
	container.visible = object.visible && !object.destroyed;
	container.zIndex = highlight?.zIndex ?? object.zIndex ?? 0;
}

/** Called during init. */
export function registerAreaRings() {
	Hooks.on("drawRegion", drawRings);
	Hooks.on("refreshRegion", (object, flags) => {
		if (flags.refreshShapes || flags.refreshGeometry) drawRings(object);
		else refreshRings(object);
	});
	Hooks.on("destroyRegion", eraseRings);
}
