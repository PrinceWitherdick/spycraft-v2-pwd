import { seededRandom } from "../../rules/briefing.js";
import { EARTH_KM, circleWithin, clampBetween, discLine, discRing, placesNear, spreadLabels, toVector, turn, unproject, viewMatrix } from "../../rules/globe.js";
import { CITY_SCALE, GLOBE_FILL } from "../../rules/locator.js";

/**
 * The mission globe, drawn on a canvas (module/apps/LocatorViewer.js, module/apps/LocationEditor.js): the world's
 * coasts and borders as a field terminal would trace them, a country lit, a place pinned, and the look of a picture
 * being enhanced. It reads no Foundry global, so it can be drawn anywhere there's a canvas.
 *
 * Every colour comes from the ops look's tokens (styles/ops.css), read off the canvas's own element.
 */

/** The tokens the globe is drawn in, by the name the drawing code uses. */
const TOKENS = Object.freeze({
	void: "--spycraft-ops-void",
	sea: "--spycraft-ops-panel",
	seaLit: "--spycraft-ops-panel-raised",
	coast: "--spycraft-ops-phosphor",
	border: "--spycraft-ops-edge",
	grid: "--spycraft-ops-edge-dim",
	mark: "--spycraft-ops-amber",
	text: "--spycraft-ops-dim",
	font: "--spycraft-ops-font-readout"
});

/**
 * The look's colours as an element has them.
 * @param {Element} element Something inside an ops surface.
 * @returns {Record<keyof typeof TOKENS, string>}
 */
function globeColours(element) {
	const style = getComputedStyle(element);
	return Object.fromEntries(Object.entries(TOKENS).map(([key, token]) => [key, style.getPropertyValue(token).trim()]));
}

/** How far apart the grid's lines are, in degrees, for a globe drawn at up to each scale. */
const GRID_STEPS = [[2.5, 30], [7, 10], [30, 5], [120, 1], [Infinity, 0.5]];

/** The rings drawn round a pinned place, by their radius in km: the largest that fits a quarter of the view is used. */
const RANGE_KM = [1000, 500, 250, 100, 50, 25, 10, 5, 2];

/** A grid line's 49 points, written afresh for each line: one list for every globe, since a drawing is never interrupted. */
const SWEEP = new Float32Array(49 * 3);

/**
 * @typedef {object} GlobeView What to draw.
 * @property {number} lat The place facing the viewer.
 * @property {number} lon
 * @property {number} [scale=1] How many times the whole globe's size.
 * @property {number} [blocks=1] Draw in blocks this many pixels across: an enhance not yet resolved.
 * @property {number} [glitch=0] 0 to 1: torn bands and ghosts over the picture.
 * @property {number} [time=0] Ms: what the glitch's tearing is drawn from, so it changes as time passes.
 * @property {number} [country=-1] The index of the country to light.
 * @property {number} [countryLit=1] How lit, 0 to 1.
 * @property {{lat: number, lon: number, amount?: number}|null} [pin] A pinned place; `amount` is how far its reticle
 *   has closed on it, 0 to 1.
 * @property {{lat: number, lon: number, amount: number}|null} [ring] A ring closing on a place from the edge of the
 *   view: `amount` is how far it has closed, 0 to 1.
 * @property {boolean} [ranges=false] Draw range rings round the pin.
 * @property {boolean} [cities=true] Name the cities in a close view.
 */

export class GlobeRenderer {
	/**
	 * @param {HTMLCanvasElement} canvas
	 * @param {object} data
	 * @param {import("../../rules/globe.js").World} data.world
	 * @param {import("../../rules/globe.js").Place[]} [data.places]
	 * @param {[number, number]} [data.centre] Where on the canvas the globe's middle sits, as fractions of its size.
	 */
	constructor(canvas, { world, places = [], centre = [0.5, 0.5] }) {
		this.canvas = canvas;
		this.context = canvas.getContext("2d");
		this.world = world;
		this.places = places;
		this.centre = centre;
		this.colours = globeColours(canvas);
		/** The picture drawn small, to be enlarged in blocks. */
		this.small = document.createElement("canvas");
		/** @type {number[]} A ring's points on the disc, written afresh for each ring drawn. */
		this.scratch = [];
		this.width = 0;
		this.height = 0;
		this.ratio = 1;
		/** @type {GlobeView|null} The last view drawn. */
		this.view = null;
		this.nearKey = "";
		this.near = [];
	}

	/** Match the canvas's pixels to its size on the page. @returns {boolean} Whether there's anything to draw on. */
	fit() {
		const width = this.canvas.clientWidth;
		const height = this.canvas.clientHeight;
		const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
		if (width !== this.width || height !== this.height || ratio !== this.ratio) {
			this.width = width;
			this.height = height;
			this.ratio = ratio;
			this.canvas.width = Math.max(1, Math.round(width * ratio));
			this.canvas.height = Math.max(1, Math.round(height * ratio));
		}
		return width > 0 && height > 0;
	}

	/** The globe's radius on the page at a scale, in px. @param {number} [scale=1] */
	radius(scale = 1) {
		return GLOBE_FILL * Math.min(this.width, this.height) * scale;
	}

	/** Where the globe's middle sits on the canvas, in px. @returns {[number, number]} */
	middle() {
		return [this.width * this.centre[0], this.height * this.centre[1]];
	}

	/**
	 * The place under a point of the canvas, in the last view drawn.
	 * @param {number} x Px from the canvas's left.
	 * @param {number} y Px from its top.
	 * @returns {{lat: number, lon: number}|null} Null off the globe.
	 */
	pick(x, y) {
		if (!this.view) return null;
		const [cx, cy] = this.middle();
		const radius = this.radius(this.view.scale ?? 1);
		return unproject(viewMatrix(this.view.lat, this.view.lon), (x - cx) / radius, -(y - cy) / radius);
	}

	/**
	 * Where a place shows on the canvas in the last view drawn.
	 * @param {number} lat
	 * @param {number} lon
	 * @returns {{x: number, y: number, shown: boolean}|null}
	 */
	locate(lat, lon) {
		if (!this.view) return null;
		const [cx, cy] = this.middle();
		const radius = this.radius(this.view.scale ?? 1);
		const [x, y, z] = turn(viewMatrix(this.view.lat, this.view.lon), toVector(lat, lon));
		return { x: cx + x * radius, y: cy - y * radius, shown: z >= 0 };
	}

	/**
	 * Draw a view.
	 * @param {GlobeView} view
	 */
	draw(view) {
		this.view = view;
		if (!this.fit()) return;
		const blocks = Math.max(1, Math.round(view.blocks ?? 1));
		const main = this.context;
		main.setTransform(1, 0, 0, 1, 0, 0);
		main.clearRect(0, 0, this.canvas.width, this.canvas.height);
		if (blocks === 1) {
			main.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
			this.#scene(main, view, 1 / this.ratio);
		} else {
			// Drawn small and enlarged with hard edges: each of its pixels becomes a block.
			const small = this.small;
			const across = blocks * this.ratio;
			const width = Math.max(1, Math.ceil(this.canvas.width / across));
			const height = Math.max(1, Math.ceil(this.canvas.height / across));
			const context = small.getContext("2d");
			// Setting a canvas's size, even to the same, throws its pixels away and makes new ones: only when it changes.
			if (small.width !== width || small.height !== height) {
				small.width = width;
				small.height = height;
			} else {
				context.setTransform(1, 0, 0, 1, 0, 0);
				context.clearRect(0, 0, width, height);
			}
			context.setTransform(1 / blocks, 0, 0, 1 / blocks, 0, 0);
			this.#scene(context, view, blocks);
			main.imageSmoothingEnabled = false;
			main.drawImage(small, 0, 0, small.width, small.height, 0, 0, small.width * across, small.height * across);
			main.imageSmoothingEnabled = true;
		}
		if ((view.glitch ?? 0) > 0) this.#glitch(main, view);
	}

	/**
	 * The picture itself, in page px.
	 * @param {CanvasRenderingContext2D} context
	 * @param {GlobeView} view
	 * @param {number} hair The thinnest line that still shows: one of the context's own pixels, in page px.
	 */
	#scene(context, view, hair) {
		const { colours, width, height } = this;
		const scale = view.scale ?? 1;
		const radius = this.radius(scale);
		const [cx, cy] = this.middle();
		const m = viewMatrix(view.lat, view.lon);
		const line = (size) => Math.max(size, hair);
		// How much of the globe the canvas shows: the angle from the view's middle to its farthest corner.
		const corner = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
		const sight = corner >= radius ? Math.PI / 2 : Math.asin(corner / radius);
		const facing = toVector(view.lat, view.lon);
		/** Whether a circle on the globe might show: its middle is within sight, give or take its own radius. */
		const inSight = (circle) => circleWithin(circle, facing, sight);
		const moveOrLine = (x, y, start) => (start ? context.moveTo(cx + x * radius, cy - y * radius) : context.lineTo(cx + x * radius, cy - y * radius));
		const disc = () => context.arc(cx, cy, radius, 0, Math.PI * 2);

		// The sea: a lit ball, and a glow at its edge.
		const sea = context.createRadialGradient(cx - radius * 0.3, cy - radius * 0.35, radius * 0.05, cx, cy, radius);
		sea.addColorStop(0, colours.seaLit);
		sea.addColorStop(0.7, colours.sea);
		sea.addColorStop(1, colours.void);
		context.fillStyle = sea;
		context.beginPath();
		disc();
		context.fill();
		context.strokeStyle = colours.coast;
		for (const [size, alpha] of [[7, 0.08], [3, 0.2], [1, 0.7]]) {
			context.globalAlpha = alpha;
			context.lineWidth = line(size);
			context.beginPath();
			disc();
			context.stroke();
		}

		// The grid: parallels and meridians, closer together the closer the view.
		const step = GRID_STEPS.find(([upTo]) => scale <= upTo)[1];
		const span = sight * 180 / Math.PI;
		const south = Math.max(-90, view.lat - span);
		const north = Math.min(90, view.lat + span);
		const polar = south <= -90 || north >= 90;
		const widest = Math.max(0.02, Math.cos(Math.max(Math.abs(south), Math.abs(north)) * Math.PI / 180));
		const turnOf = polar ? 180 : Math.min(180, span / widest);
		const sweep = SWEEP;
		context.globalAlpha = 0.55;
		context.strokeStyle = colours.grid;
		context.lineWidth = line(0.6);
		context.beginPath();
		for (let lat = Math.ceil(south / step) * step; lat <= north; lat += step) {
			if (Math.abs(lat) >= 90) continue;
			for (let n = 0; n <= 48; n++) sweep.set(toVector(lat, view.lon - turnOf + (2 * turnOf * n) / 48), n * 3);
			discLine(m, sweep, 1, moveOrLine);
		}
		const first = Math.ceil((view.lon - turnOf) / step) * step;
		for (let lon = first, drawn = 0; lon <= view.lon + turnOf && drawn < 360 / step; lon += step, drawn++) {
			// Away from the poles, where the meridians crowd: all but every third stops short.
			const reach = Math.round(lon / step) % 3 === 0 || step < 10 ? 90 - Math.min(step, 10) / 2 : 80;
			const from = Math.max(south, -reach);
			const to = Math.min(north, reach);
			if (to <= from) continue;
			for (let n = 0; n <= 48; n++) sweep.set(toVector(from + ((to - from) * n) / 48, lon), n * 3);
			discLine(m, sweep, 1, moveOrLine);
		}
		context.stroke();

		// A globe drawn small skips points, and leaves out what's too small to see.
		const skip = scale < 1.5 ? 4 : scale < 3 ? 3 : scale < 6 ? 2 : 1;
		/**
		 * Fill polygons, each ring as the disc shows it (discRing). Each polygon is its own path: one path for all the
		 * land is many times slower to fill.
		 */
		const fillRings = (polygons, step) => {
			for (const polygon of polygons) {
				const outline = polygon[0];
				if (!inSight(outline)) continue;
				// Narrower than a pixel: its coast line is all that shows.
				if (step > 1 && Math.sqrt(Math.max(0, 1 - outline.cos * outline.cos)) * radius < 1) continue;
				let behind = false;
				let drawn = false;
				context.beginPath();
				for (const ring of polygon) {
					const result = discRing(m, ring.points, this.scratch, ring.points.length > 24 * step ? step : 1);
					if (!result.shown) continue;
					drawn = true;
					if (result.behind) behind = !behind;
					context.moveTo(cx + this.scratch[0] * radius, cy - this.scratch[1] * radius);
					for (let at = 2; at < result.count * 2; at += 2) context.lineTo(cx + this.scratch[at] * radius, cy - this.scratch[at + 1] * radius);
					context.closePath();
				}
				if (!drawn) continue;
				if (behind) disc();
				context.fill("evenodd");
			}
		};
		context.globalAlpha = 0.13;
		context.fillStyle = colours.coast;
		fillRings(this.world.land, skip);

		// Borders, then coasts over them.
		for (const coast of [false, true]) {
			context.globalAlpha = coast ? 0.85 : 0.6;
			context.strokeStyle = coast ? colours.coast : colours.border;
			context.lineWidth = line(coast ? 1 : 0.7);
			context.beginPath();
			for (const arc of this.world.arcs) if (arc.coast === coast && inSight(arc)) discLine(m, arc.points, skip, moveOrLine);
			context.stroke();
		}

		// The country, lit.
		const country = this.world.countries[view.country ?? -1];
		const lit = view.countryLit ?? 1;
		if (country && lit > 0) {
			context.fillStyle = colours.mark;
			// Fainter in a close view, where it fills the picture.
			context.globalAlpha = (scale > CITY_SCALE / 2 ? 0.1 : 0.2) * lit;
			fillRings(country.polygons, 1);
			context.strokeStyle = colours.mark;
			context.lineWidth = line(1.6);
			context.globalAlpha = lit;
			context.beginPath();
			for (const polygon of country.polygons) {
				if (inSight(polygon[0])) for (const ring of polygon) discLine(m, ring.points, 1, moveOrLine, true);
			}
			context.stroke();
		}

		// A ring closing on the country as it's marked.
		const ringAt = view.ring ? this.locate(view.ring.lat, view.ring.lon) : null;
		if (ringAt?.shown) {
			const closed = clampBetween(view.ring.amount, 0, 1);
			const size = 30 + (1 - closed) * Math.min(width, height) * 0.45;
			context.strokeStyle = colours.mark;
			context.lineWidth = line(1.4);
			context.globalAlpha = 0.9;
			context.beginPath();
			context.arc(ringAt.x, ringAt.y, size, 0, Math.PI * 2);
			for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
				context.moveTo(ringAt.x + dx * size, ringAt.y + dy * size);
				context.lineTo(ringAt.x + dx * (size + 12), ringAt.y + dy * (size + 12));
			}
			context.stroke();
			context.globalAlpha = 0.35;
			context.beginPath();
			context.arc(ringAt.x, ringAt.y, size * 1.35, 0, Math.PI * 2);
			context.stroke();
		}

		const pin = view.pin ? this.locate(view.pin.lat, view.pin.lon) : null;
		const pinned = pin?.shown ? clampBetween(view.pin.amount ?? 1, 0, 1) : 0;

		// The cities of a close view, for its bearings.
		if ((view.cities ?? true) && scale >= 4 && this.places.length) {
			const key = `${view.lat.toFixed(1)},${view.lon.toFixed(1)},${Math.round(Math.log2(scale) * 2)}`;
			if (key !== this.nearKey) {
				this.nearKey = key;
				this.near = placesNear(this.places, view.lat, view.lon, Math.min(60, span * 0.9), 14);
			}
			const fontSize = Math.max(14, Math.round(15 * Math.max(1, hair / 2)));
			context.font = `${fontSize}px ${colours.font}`;
			context.textBaseline = "middle";
			const shown = [];
			for (const [name, lat, lon] of this.near) {
				const [x, y, z] = turn(m, toVector(lat, lon));
				if (z <= 0) continue;
				const px = cx + x * radius;
				const py = cy - y * radius;
				// The pinned place has its own label.
				if (pin && Math.hypot(px - pin.x, py - pin.y) < 14) continue;
				const text = name.toUpperCase();
				shown.push({ text, x: px, y: py, width: context.measureText(text).width, height: fontSize });
			}
			// No label over another: each goes right of its mark, else left, else isn't drawn (F-077).
			const sides = spreadLabels(shown);
			// The labels drawn, for the smoke suite to measure.
			const labels = shown.filter((_entry, index) => sides[index]).map(({ text }) => text).join("|");
			if (this.canvas.dataset.cityLabels !== labels) this.canvas.dataset.cityLabels = labels;
			shown.forEach(({ text, x: px, y: py, width }, index) => {
				context.globalAlpha = 0.9;
				context.fillStyle = colours.coast;
				context.fillRect(px - line(1.5), py - line(1.5), line(3), line(3));
				if (!sides[index]) return;
				context.globalAlpha = 0.75;
				context.fillStyle = colours.text;
				context.fillText(text, sides[index] === "right" ? px + 7 : px - 7 - width, py);
			});
		}

		// The pin: a reticle that closes on the place, and cross-hairs through it.
		if (pinned > 0) {
			context.strokeStyle = colours.mark;
			context.fillStyle = colours.mark;
			context.globalAlpha = 0.28 * pinned;
			context.lineWidth = line(0.8);
			context.beginPath();
			context.moveTo(0, pin.y);
			context.lineTo(width, pin.y);
			context.moveTo(pin.x, 0);
			context.lineTo(pin.x, height);
			context.stroke();
			const ring = 11 + (1 - pinned) * 130;
			context.globalAlpha = pinned;
			context.lineWidth = line(1.6);
			context.beginPath();
			context.arc(pin.x, pin.y, ring, 0, Math.PI * 2);
			for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
				context.moveTo(pin.x + dx * (ring - 4), pin.y + dy * (ring - 4));
				context.lineTo(pin.x + dx * (ring + 9), pin.y + dy * (ring + 9));
			}
			context.stroke();
			context.beginPath();
			context.arc(pin.x, pin.y, line(2.2), 0, Math.PI * 2);
			context.fill();
			// Range rings in a close view: the largest round distance that fits, and half of it.
			if (view.ranges && pinned >= 1 && scale >= CITY_SCALE / 2) {
				const perKm = radius / EARTH_KM;
				const km = RANGE_KM.find((entry) => entry * perKm <= Math.min(width, height) * 0.3) ?? RANGE_KM.at(-1);
				context.font = `${Math.max(14, Math.round(15 * Math.max(1, hair / 2)))}px ${colours.font}`;
				context.textBaseline = "bottom";
				context.setLineDash([line(4), line(5)]);
				context.lineWidth = line(0.9);
				for (const size of [km, km / 2]) {
					context.globalAlpha = 0.5;
					context.beginPath();
					context.arc(pin.x, pin.y, size * perKm, 0, Math.PI * 2);
					context.stroke();
					context.globalAlpha = 0.85;
					context.fillText(`${size} KM`, pin.x + 5, pin.y - size * perKm - 2);
				}
				context.setLineDash([]);
			}
		}
		context.globalAlpha = 1;
	}

	/**
	 * Tear the picture: bands shoved sideways, a ghost of it off to one side, and lit bars. The tearing holds for a
	 * few frames at a time, so it reads as a fault and not as noise.
	 * @param {CanvasRenderingContext2D} context The canvas's own, in its pixels.
	 * @param {GlobeView} view
	 */
	#glitch(context, view) {
		const { width, height } = this.canvas;
		const strength = Math.min(1, view.glitch);
		const random = seededRandom(Math.floor((view.time ?? 0) / 55) + 1);
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.globalCompositeOperation = "lighter";
		context.globalAlpha = 0.35 * strength;
		context.drawImage(this.canvas, Math.round((random() - 0.5) * 18 * this.ratio * strength), 0);
		context.globalCompositeOperation = "source-over";
		context.globalAlpha = 1;
		const bands = 2 + Math.floor(random() * 5 * strength);
		for (let band = 0; band < bands; band++) {
			const top = Math.floor(random() * height);
			const tall = Math.max(2, Math.floor(random() * height * 0.09));
			const shove = Math.round((random() - 0.5) * 90 * this.ratio * strength);
			context.drawImage(this.canvas, 0, top, width, tall, shove, top, width, tall);
		}
		context.fillStyle = this.colours.coast;
		for (let bar = 0; bar < 3; bar++) {
			context.globalAlpha = 0.05 + random() * 0.12 * strength;
			context.fillRect(0, Math.floor(random() * height), width, Math.max(1, Math.floor(random() * 4 * this.ratio)));
		}
		context.globalAlpha = 1;
	}
}
