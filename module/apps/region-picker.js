/**
 * Foundry 13's stand-in for v14's `canvas.regions.placeRegion` (M211; module/foundry-compat.js `placeRegion`): a preview
 * of a Region's shapes drawn on the canvas, following the mouse, snapped to the middle of a square. A left click puts
 * it down; a right click or Escape calls it off. Nothing is created: the caller reads the shape it's given back.
 *
 * With `onMove`, each move hands it `{shape, position}`; `shape.updateSource(next)` replaces the preview's shape, and an
 * answer of `false` keeps the preview from being moved to the mouse as well (v14's contract, which pickBlast uses).
 * Draws on the canvas only, so no DOM layout rules apply.
 */

/**
 * A shape moved so that its centre (a circle's or ellipse's middle, a polygon's origin) is at a point.
 * @param {object} shape
 * @param {{x: number, y: number}} to
 * @returns {object}
 */
export function shapeAt(shape, to) {
	if (shape.type === "polygon") {
		const from = shape.origin ?? { x: shape.points[0], y: shape.points[1] };
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		return { ...shape, points: shape.points.map((value, i) => value + (i % 2 ? dy : dx)), origin: { x: to.x, y: to.y } };
	}
	if (shape.type === "rectangle") return { ...shape, x: to.x - (shape.width ?? 0) / 2, y: to.y - (shape.height ?? 0) / 2 };
	return { ...shape, x: to.x, y: to.y };
}

/**
 * Draw shapes as a preview.
 * @param {PIXI.Graphics} graphics
 * @param {object[]} shapes
 * @param {number} color
 */
function drawShapes(graphics, shapes, color) {
	graphics.clear();
	graphics.lineStyle(2, color, 0.9);
	for (const shape of shapes) {
		graphics.beginFill(color, 0.2);
		if (shape.type === "circle") graphics.drawCircle(shape.x, shape.y, shape.radius);
		else if (shape.type === "ellipse") graphics.drawEllipse(shape.x, shape.y, shape.radiusX, shape.radiusY);
		else if (shape.type === "rectangle") graphics.drawRect(shape.x, shape.y, shape.width, shape.height);
		else if (shape.type === "polygon") graphics.drawPolygon(shape.points);
		graphics.endFill();
	}
}

/**
 * Let the user put a Region's shapes down on the map.
 * @param {object} data Region data, v14-shaped, its first shape the one placed.
 * @param {{onMove?: (input: {shape: object, position: {x: number, y: number}}) => boolean|void}} [options]
 * @returns {Promise<{shapes: object[]}|null>}
 */
export function pickRegion(data, { onMove = null } = {}) {
	const view = canvas.app?.view;
	if (!canvas.ready || !view) return Promise.resolve(null);
	let shape = { ...data.shapes?.[0] };
	if (!shape.type) return Promise.resolve(null);
	const color = Number.parseInt(String(data.color ?? "#ff6a00").replace("#", ""), 16) || 0xff6a00;
	const graphics = canvas.controls.addChild(new PIXI.Graphics());
	const pointOf = (event) => {
		const raw = canvas.canvasCoordinatesFromClient?.({ x: event.clientX, y: event.clientY }) ?? canvas.mousePosition;
		return canvas.grid.getSnappedPoint({ x: raw.x, y: raw.y }, { mode: CONST.GRID_SNAPPING_MODES.CENTER });
	};
	const move = (position) => {
		let replaced = null;
		const handle = { ...shape, updateSource: (next) => { replaced = next; } };
		const answer = onMove?.({ shape: handle, position });
		if (replaced) shape = { ...replaced };
		if (answer !== false) shape = shapeAt(shape, position);
		drawShapes(graphics, [shape], color);
	};
	return new Promise((resolve) => {
		const stop = (event) => {
			event.preventDefault();
			event.stopPropagation();
		};
		const finish = (result) => {
			view.removeEventListener("pointermove", onPointerMove, true);
			view.removeEventListener("pointerdown", onPointerDown, true);
			view.removeEventListener("contextmenu", stop, true);
			document.removeEventListener("keydown", onKey, true);
			graphics.destroy();
			resolve(result);
		};
		// The snapped centre changes once a grid square, not with every pointer event.
		let last = null;
		const onPointerMove = (event) => {
			const position = pointOf(event);
			if (position.x === last?.x && position.y === last?.y) return;
			last = position;
			move(position);
		};
		const onPointerDown = (event) => {
			stop(event);
			if (event.button === 2) return finish(null);
			if (event.button !== 0) return;
			move(pointOf(event));
			finish({ shapes: [shape] });
		};
		const onKey = (event) => {
			if (event.key !== "Escape") return;
			stop(event);
			finish(null);
		};
		view.addEventListener("pointermove", onPointerMove, true);
		view.addEventListener("pointerdown", onPointerDown, true);
		view.addEventListener("contextmenu", stop, true);
		document.addEventListener("keydown", onKey, true);
		move(canvas.grid.getSnappedPoint(canvas.mousePosition ?? { x: 0, y: 0 }, { mode: CONST.GRID_SNAPPING_MODES.CENTER }));
	});
}
