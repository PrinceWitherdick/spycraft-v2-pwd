/**
 * The mission globe's geometry (module/apps/globe/, docs/design/architecture.md): points on a sphere, the view that
 * turns one of them to face the viewer, and the world map read from its TopoJSON. No rule of the game is here. The
 * map is Natural Earth's (public domain; assets/globe/CREDITS.md).
 *
 * A point is a unit vector [x, y, z]. Seen from the view's side, x runs east (right), y north (up) and z toward the
 * viewer, so a point shows when its z is above zero.
 */

const RAD = Math.PI / 180;

/** The Earth's mean radius, km. */
export const EARTH_KM = 6371;

/** @param {number} value @param {number} min @param {number} max @returns {number} The value, kept from min to max (modifiers.js clamp takes a range). */
export const clampBetween = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * The dot product of a point in a list of vectors (three numbers a point) with another vector.
 * @param {ArrayLike<number>} points
 * @param {number} at The point's first number's index.
 * @param {ArrayLike<number>} v
 * @returns {number}
 */
const dotAt = (points, at, v) => points[at] * v[0] + points[at + 1] * v[1] + points[at + 2] * v[2];

/**
 * Whether a circle on the globe comes within an angle of a point: its middle is that near, give or take its own radius.
 * @param {{centre: ArrayLike<number>, cos: number}} circle Its middle, and the cosine of its radius.
 * @param {ArrayLike<number>} vector The point.
 * @param {number} reach The angle, in radians.
 * @returns {boolean}
 */
export const circleWithin = ({ centre, cos }, vector, reach) =>
	Math.acos(clampBetween(dotAt(centre, 0, vector), -1, 1)) <= reach + Math.acos(clampBetween(cos, -1, 1));

/**
 * Whether a step from (x0, y0) to (x, y) crosses the half-line that runs east from the view's axis, and which way:
 * +1 going north, −1 south, 0 for no crossing.
 */
const crossing = (x0, y0, x, y) => ((y0 < 0) !== (y < 0) && x0 + (0 - y0) / (y - y0) * (x - x0) > 0 ? (y > y0 ? 1 : -1) : 0);

/**
 * A longitude brought into −180…180.
 * @param {number} lon
 * @returns {number}
 */
export function wrapLon(lon) {
	const turned = ((Number(lon) || 0) + 180) % 360;
	return (turned < 0 ? turned + 360 : turned) - 180;
}

/**
 * @param {number} lat Degrees north.
 * @param {number} lon Degrees east.
 * @returns {[number, number, number]}
 */
export function toVector(lat, lon) {
	const phi = lat * RAD;
	const lambda = lon * RAD;
	const cos = Math.cos(phi);
	return [cos * Math.sin(lambda), Math.sin(phi), cos * Math.cos(lambda)];
}

/**
 * @param {ArrayLike<number>} vector
 * @returns {{lat: number, lon: number}} Degrees.
 */
export function toLatLon([x, y, z]) {
	return { lat: Math.asin(clampBetween(y, -1, 1)) / RAD, lon: Math.atan2(x, z) / RAD };
}

/**
 * The angle between two points, in degrees.
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 * @returns {number}
 */
export const angleBetween = (a, b) => Math.acos(clampBetween(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) / RAD;

/**
 * The distance between two places along the ground, in km.
 * @param {{lat: number, lon: number}} a
 * @param {{lat: number, lon: number}} b
 * @returns {number}
 */
export const distanceKm = (a, b) => angleBetween(toVector(a.lat, a.lon), toVector(b.lat, b.lon)) * RAD * EARTH_KM;

/**
 * The view that brings a place to the middle of the globe, north up: nine numbers, row by row, that turn a point's
 * vector into the view's.
 * @param {number} lat
 * @param {number} lon
 * @returns {number[]}
 */
export function viewMatrix(lat, lon) {
	const sinLat = Math.sin(lat * RAD);
	const cosLat = Math.cos(lat * RAD);
	const sinLon = Math.sin(lon * RAD);
	const cosLon = Math.cos(lon * RAD);
	return [
		cosLon, 0, -sinLon,
		-sinLon * sinLat, cosLat, -cosLon * sinLat,
		sinLon * cosLat, sinLat, cosLon * cosLat
	];
}

/**
 * A point as the view sees it.
 * @param {number[]} m A viewMatrix.
 * @param {ArrayLike<number>} v
 * @returns {[number, number, number]}
 */
export const turn = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

/**
 * The place under a point of the globe's disc, or null off its edge.
 * @param {number[]} m The viewMatrix.
 * @param {number} x Across the disc, −1 (west edge) to 1.
 * @param {number} y Up the disc, −1 to 1.
 * @returns {{lat: number, lon: number}|null}
 */
export function unproject(m, x, y) {
	const rest = 1 - x * x - y * y;
	if (rest < 0) return null;
	const z = Math.sqrt(rest);
	// The matrix only turns, so its transpose turns back.
	return toLatLon([m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z]);
}

/* -------------------------------------------- */
/*  Rings                                         */
/* -------------------------------------------- */

/**
 * A ring's area on the sphere, in steradians, signed by which way it runs: positive when the smaller side is on its
 * right. A ring that seems to hold more than half the sphere is one running the other way round its smaller side.
 * @param {number[][]} ring `[lon, lat]` points; the last joins the first.
 * @returns {number}
 */
export function ringArea(ring) {
	if (ring.length < 3) return 0;
	let sum = 0;
	let [lon0, lat0] = ring[ring.length - 1];
	let lambda0 = lon0 * RAD;
	let cos0 = Math.cos(lat0 * RAD / 2 + Math.PI / 4);
	let sin0 = Math.sin(lat0 * RAD / 2 + Math.PI / 4);
	for (const [lon, lat] of ring) {
		const lambda = lon * RAD;
		const half = lat * RAD / 2 + Math.PI / 4;
		const cos = Math.cos(half);
		const sin = Math.sin(half);
		const delta = lambda - lambda0;
		const sign = delta >= 0 ? 1 : -1;
		const size = sign * delta;
		const k = sin0 * sin;
		sum += Math.atan2(k * sign * Math.sin(size), cos0 * cos + k * Math.cos(size));
		lambda0 = lambda;
		cos0 = cos;
		sin0 = sin;
	}
	return sum * 2;
}

/**
 * How many times a ring goes round the view's axis, counted as the view sees it: +1 anticlockwise, −1 clockwise, 0
 * when the axis passes outside it. Every ring is kept running clockwise round its smaller side as seen from outside
 * the globe (decodeWorld), so −1 means the middle of the view is in the ring, and +1 that the point behind the globe
 * is.
 * @param {number[]} m The viewMatrix.
 * @param {Float32Array} points The ring's vectors, three numbers a point.
 * @returns {number}
 */
export function windingAbout(m, points) {
	let turns = 0;
	const last = points.length - 3;
	let x0 = m[0] * points[last] + m[1] * points[last + 1] + m[2] * points[last + 2];
	let y0 = m[3] * points[last] + m[4] * points[last + 1] + m[5] * points[last + 2];
	for (let index = 0; index < points.length; index += 3) {
		const x = m[0] * points[index] + m[1] * points[index + 1] + m[2] * points[index + 2];
		const y = m[3] * points[index] + m[4] * points[index + 1] + m[5] * points[index + 2];
		turns += crossing(x0, y0, x, y);
		x0 = x;
		y0 = y;
	}
	return turns;
}

/**
 * The smallest circle that's sure to hold a ring: the direction of its middle, and the cosine of the widest angle
 * from there to one of its points.
 * @param {Float32Array} points
 * @returns {{centre: [number, number, number], cos: number}}
 */
export function boundingCap(points) {
	let x = 0;
	let y = 0;
	let z = 0;
	for (let index = 0; index < points.length; index += 3) {
		x += points[index];
		y += points[index + 1];
		z += points[index + 2];
	}
	const length = Math.hypot(x, y, z) || 1;
	const centre = [x / length, y / length, z / length];
	let cos = 1;
	for (let index = 0; index < points.length; index += 3) cos = Math.min(cos, dotAt(points, index, centre));
	return { centre, cos };
}

/* -------------------------------------------- */
/*  The world map                                 */
/* -------------------------------------------- */

/**
 * @typedef {object} Ring
 * @property {Float32Array} points Its vectors, three numbers a point, clockwise round its smaller side.
 * @property {[number, number, number]} centre
 * @property {number} cos The cosine of its bounding circle's radius.
 */

/**
 * @typedef {object} Country
 * @property {string} name The map's name for it.
 * @property {Ring[][]} polygons Each an outline first, then any holes.
 */

/**
 * @typedef {object} World
 * @property {{points: Float32Array, centre: number[], cos: number, coast: boolean}[]} arcs The map's lines, each once: a
 *   coast, or a border between two countries.
 * @property {Country[]} countries
 * @property {Ring[][]} land The land, as polygons.
 */

/**
 * Read a TopoJSON world (world-atlas's countries file) into what the globe draws.
 * @param {object} topology With `objects.countries`, and `objects.land` if it has one.
 * @returns {World}
 */
export function decodeWorld(topology) {
	const [scaleX, scaleY] = topology.transform?.scale ?? [1, 1];
	const [moveX, moveY] = topology.transform?.translate ?? [0, 0];
	const delta = Boolean(topology.transform);
	// Each arc as [lon, lat] points: stored as steps from the one before, on a grid.
	const lines = topology.arcs.map((arc) => {
		let x = 0;
		let y = 0;
		return arc.map(([a, b]) => {
			x = delta ? x + a : a;
			y = delta ? y + b : b;
			return [x * scaleX + moveX, y * scaleY + moveY];
		});
	});
	const used = new Uint8Array(lines.length);
	/** A ring's [lon, lat] points from its arcs: a negative index is the arc ~index run backwards. */
	const stitch = (indexes, count) => {
		const points = [];
		for (const index of indexes) {
			const at = index < 0 ? ~index : index;
			if (count) used[at] = Math.min(2, used[at] + 1);
			const line = index < 0 ? [...lines[at]].reverse() : lines[at];
			// Each arc starts where the last one ended.
			for (let step = points.length ? 1 : 0; step < line.length; step++) points.push(line[step]);
		}
		// The last arc ends where the first began.
		if (points.length > 1) points.pop();
		return points;
	};
	const vectors = (lonLat) => {
		const points = new Float32Array(lonLat.length * 3);
		lonLat.forEach(([lon, lat], index) => points.set(toVector(lat, lon), index * 3));
		return points;
	};
	const ring = (indexes, count) => {
		const lonLat = stitch(indexes, count);
		if (ringArea(lonLat) < 0) lonLat.reverse();
		const points = vectors(lonLat);
		return { points, ...boundingCap(points) };
	};
	const polygons = (geometry, count) => {
		if (!geometry) return [];
		const list = geometry.type === "Polygon" ? [geometry.arcs] : geometry.type === "MultiPolygon" ? geometry.arcs : [];
		// A ring that's all one point is dropped: the map closes Antarctica with one at the pole, which outlines nothing.
		return list.map((rings) => rings.map((indexes) => ring(indexes, count)).filter((entry) => entry.points.length >= 9 && entry.cos < 1 - 1e-9))
			.filter((rings) => rings.length);
	};
	const countries = (topology.objects.countries?.geometries ?? []).map((geometry) => ({
		name: String(geometry.properties?.name ?? ""),
		polygons: polygons(geometry, true)
	}));
	const landObject = topology.objects.land;
	const land = (landObject?.type === "GeometryCollection" ? landObject.geometries : [landObject]).flatMap((geometry) => polygons(geometry, false));
	const arcs = lines.map((line, index) => {
		const points = vectors(line);
		return { points, ...boundingCap(points), coast: used[index] < 2 };
	}).filter((arc, index) => used[index] > 0 && arc.points.length >= 6);
	return { arcs, countries, land };
}

/**
 * Whether a place is inside a polygon: in its outline, and in none of its holes.
 * @param {Ring[]} polygon
 * @param {number[]} m The viewMatrix that faces the place.
 * @param {ArrayLike<number>} vector The place.
 * @returns {boolean}
 */
function polygonHolds(polygon, m, vector) {
	const within = (ring) => dotAt(ring.centre, 0, vector) >= ring.cos - 1e-9 && windingAbout(m, ring.points) < 0;
	return within(polygon[0]) && !polygon.slice(1).some(within);
}

/**
 * The polygon whose outline has the corner nearest a place, if any comes nearer than `cos`.
 * @param {Ring[][]} polygons
 * @param {ArrayLike<number>} vector The place.
 * @param {number} [cos=-Infinity] The cosine of the angle a corner must come within.
 * @param {number} [reach=Infinity] That angle, in radians: an outline whose circle is further off is skipped.
 * @returns {{polygon: number, cos: number}|null} The polygon's index, and its corner's cosine.
 */
function nearestCorner(polygons, vector, cos = -Infinity, reach = Infinity) {
	let best = null;
	for (let polygon = 0; polygon < polygons.length; polygon++) {
		const outline = polygons[polygon][0];
		const { points } = outline;
		// Too far from the outline's circle for any corner to be in reach.
		if (reach < Infinity && !circleWithin(outline, vector, reach)) continue;
		for (let at = 0; at < points.length; at += 3) {
			const near = dotAt(points, at, vector);
			if (near > cos) {
				cos = near;
				best = { polygon, cos };
			}
		}
	}
	return best;
}

/**
 * The country a place is in. A place on the coast often falls just off the map's simplified shore, so failing that
 * it's the country with the nearest corner of its outline, within `reachKm`.
 * @param {World} world
 * @param {number} lat
 * @param {number} lon
 * @param {object} [options]
 * @param {number} [options.reachKm=60]
 * @returns {{index: number, polygon: number, inside: boolean}|null} The country's index in `world.countries`, and
 *   which of its polygons.
 */
export function countryAt(world, lat, lon, { reachKm = 60 } = {}) {
	const vector = toVector(lat, lon);
	const m = viewMatrix(lat, lon);
	for (let index = 0; index < world.countries.length; index++) {
		const polygons = world.countries[index].polygons;
		for (let polygon = 0; polygon < polygons.length; polygon++) {
			if (polygonHolds(polygons[polygon], m, vector)) return { index, polygon, inside: true };
		}
	}
	const reach = reachKm / EARTH_KM;
	let best = null;
	let bestCos = Math.cos(reach);
	for (let index = 0; index < world.countries.length; index++) {
		const near = nearestCorner(world.countries[index].polygons, vector, bestCos, reach);
		if (!near) continue;
		bestCos = near.cos;
		best = { index, polygon: near.polygon, inside: false };
	}
	return best;
}

/**
 * How far a polygon's outline reaches from a place, in degrees: the view that fits it shows that much around the place.
 * @param {Ring[]} polygon
 * @param {number} lat
 * @param {number} lon
 * @returns {number}
 */
export function reachFrom(polygon, lat, lon) {
	const vector = toVector(lat, lon);
	const { points } = polygon[0];
	let cos = 1;
	for (let at = 0; at < points.length; at += 3) cos = Math.min(cos, dotAt(points, at, vector));
	return Math.acos(clampBetween(cos, -1, 1)) / RAD;
}

/**
 * How far the part of a country a place is in, or nearest to, reaches from the place, in degrees. A country in
 * several pieces (islands, a territory overseas) is measured by the piece at hand, so the view fits that.
 * @param {World} world
 * @param {number} index The country's index in `world.countries`.
 * @param {number} lat
 * @param {number} lon
 * @returns {number|null} Null for no such country.
 */
export function countryReach(world, index, lat, lon) {
	const polygons = world.countries[index]?.polygons ?? [];
	if (!polygons.length) return null;
	const here = countryAt({ ...world, countries: [world.countries[index]] }, lat, lon, { reachKm: 0 });
	if (here) return reachFrom(polygons[here.polygon], lat, lon);
	// Outside every piece: the one whose outline comes nearest.
	const near = nearestCorner(polygons, toVector(lat, lon));
	return reachFrom(polygons[near?.polygon ?? 0], lat, lon);
}

/* -------------------------------------------- */
/*  Drawing a ring on the disc                    */
/* -------------------------------------------- */

/** The widest stretch of the disc's rim drawn as one straight step, in radians. */
const RIM_STEP = 0.07;

/**
 * Add the points of the rim between two directions, going the shorter way round, to a list of disc points.
 * @param {number[]} out
 * @param {number} ax The direction it leaves, a unit vector.
 * @param {number} ay
 * @param {number} bx The direction it reaches.
 * @param {number} by
 */
function alongRim(out, ax, ay, bx, by) {
	const angle = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
	const steps = Math.ceil(Math.abs(angle) / RIM_STEP);
	for (let n = 1; n < steps; n++) {
		const part = angle * n / steps;
		const cos = Math.cos(part);
		const sin = Math.sin(part);
		out.push(ax * cos - ay * sin, ax * sin + ay * cos);
	}
}

/**
 * A ring as the view's disc shows it, for filling. The part of it on the far side is drawn along the disc's rim, each
 * point in its own direction, so it encloses nothing. That goes wrong only for a ring holding the point behind the
 * globe, whose outline then circles the whole disc: `behind` says so, and the caller fills the disc less the ring (an
 * even-odd fill with the disc's circle added once for each such ring).
 * @param {number[]} m The viewMatrix.
 * @param {Float32Array} points The ring's vectors.
 * @param {number[]} out Emptied, then given the disc's points, two numbers a point (x east, y north, each −1 to 1).
 * @param {number} [step=1] Take every `step`th point: a rougher outline for a globe drawn small.
 * @returns {{shown: boolean, behind: boolean, count: number}} `shown`: whether any of it faces the viewer; a ring
 *   that doesn't needn't be drawn or counted. `count`: how many points were written.
 */
export function discRing(m, points, out, step = 1) {
	out.length = 0;
	let shown = false;
	let turns = 0;
	const stride = Math.max(1, Math.trunc(step)) * 3;
	// The point before the first: the last one taken.
	const last = Math.floor((points.length - 3) / stride) * stride;
	let x0 = m[0] * points[last] + m[1] * points[last + 1] + m[2] * points[last + 2];
	let y0 = m[3] * points[last] + m[4] * points[last + 1] + m[5] * points[last + 2];
	let z0 = m[6] * points[last] + m[7] * points[last + 1] + m[8] * points[last + 2];
	for (let index = 0; index < points.length; index += stride) {
		const px = points[index];
		const py = points[index + 1];
		const pz = points[index + 2];
		const x = m[0] * px + m[1] * py + m[2] * pz;
		const y = m[3] * px + m[4] * py + m[5] * pz;
		const z = m[6] * px + m[7] * py + m[8] * pz;
		turns += crossing(x0, y0, x, y);
		const length = Math.hypot(x, y) || 1;
		const length0 = Math.hypot(x0, y0) || 1;
		if ((z0 >= 0) !== (z >= 0)) {
			// It passes the rim between the two: where z is nought.
			const cut = z0 / (z0 - z);
			const ex = x0 + (x - x0) * cut;
			const ey = y0 + (y - y0) * cut;
			const edge = Math.hypot(ex, ey) || 1;
			if (z >= 0) {
				alongRim(out, x0 / length0, y0 / length0, ex / edge, ey / edge);
				out.push(ex / edge, ey / edge);
			} else {
				out.push(ex / edge, ey / edge);
				alongRim(out, ex / edge, ey / edge, x / length, y / length);
			}
		} else if (z < 0) alongRim(out, x0 / length0, y0 / length0, x / length, y / length);
		if (z >= 0) {
			shown = true;
			out.push(x, y);
		} else out.push(x / length, y / length);
		x0 = x;
		y0 = y;
		z0 = z;
	}
	return { shown, behind: turns > 0, count: out.length / 2 };
}

/**
 * The parts of a line that face the viewer, cut where it passes the disc's edge.
 * @param {number[]} m The viewMatrix.
 * @param {Float32Array} points The line's vectors.
 * @param {number} step Take every `step`th point, and always the last: a rougher line for a globe drawn small.
 * @param {(x: number, y: number, start: boolean) => void} emit Called for each point on the disc; `start` opens a new part.
 * @param {boolean} [closed=false] Whether the line is a ring, whose last point joins its first.
 */
export function discLine(m, points, step, emit, closed = false) {
	const count = points.length / 3;
	const stops = closed ? count + 1 : count;
	let had = false;
	let x0 = 0;
	let y0 = 0;
	let z0 = 0;
	for (let n = 0; n < stops; n = n === stops - 1 ? stops : Math.min(stops - 1, n + step)) {
		const index = (n % count) * 3;
		const px = points[index];
		const py = points[index + 1];
		const pz = points[index + 2];
		const x = m[0] * px + m[1] * py + m[2] * pz;
		const y = m[3] * px + m[4] * py + m[5] * pz;
		const z = m[6] * px + m[7] * py + m[8] * pz;
		if (had && (z0 >= 0) !== (z >= 0)) {
			// Where the line passes the edge: there, z is nought.
			const cut = z0 / (z0 - z);
			const ex = x0 + (x - x0) * cut;
			const ey = y0 + (y - y0) * cut;
			const length = Math.hypot(ex, ey) || 1;
			emit(ex / length, ey / length, z >= 0);
		}
		if (z >= 0) emit(x, y, !had || z0 < 0);
		had = true;
		x0 = x;
		y0 = y;
		z0 = z;
	}
}

/* -------------------------------------------- */
/*  Places                                        */
/* -------------------------------------------- */

/**
 * A name as a search reads it: lower case, with its accents and punctuation dropped.
 * @param {string} text
 * @returns {string}
 */
export const foldName = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
	.replace(/[^a-z0-9]+/g, " ").trim();

/**
 * @typedef {[string, number, number, number, number]} Place A city: its name, latitude, longitude, people in
 *   thousands, and its country's index in the world's countries (−1 for none).
 */

/** @type {WeakMap<Place[], string[]>} Each list's names, folded. */
const foldedNames = new WeakMap();

/**
 * The cities a search finds: those whose name starts with what's typed, then those holding it as a later word, the
 * larger first.
 * @param {Place[]} places
 * @param {string} query
 * @param {number} [limit=8]
 * @returns {Place[]}
 */
export function searchPlaces(places, query, limit = 8) {
	const wanted = foldName(query);
	if (wanted.length < 2) return [];
	// The names are folded once a list, not on every keystroke.
	let names = foldedNames.get(places);
	if (!names) foldedNames.set(places, (names = places.map((place) => foldName(place[0]))));
	const starts = [];
	const holds = [];
	for (let at = 0; at < places.length; at++) {
		const place = places[at];
		const name = names[at];
		if (name.startsWith(wanted)) starts.push(place);
		else if (name.includes(` ${wanted}`)) holds.push(place);
	}
	const bySize = (a, b) => b[3] - a[3];
	return [...starts.sort(bySize), ...holds.sort(bySize)].slice(0, limit);
}

/**
 * The cities near a place, the larger first: the ones a close view names for its bearings.
 * @param {Place[]} places
 * @param {number} lat
 * @param {number} lon
 * @param {number} degrees How far from the place to look.
 * @param {number} [limit=12]
 * @returns {Place[]}
 */
export function placesNear(places, lat, lon, degrees, limit = 12) {
	const vector = toVector(lat, lon);
	const cos = Math.cos(Math.min(180, degrees) * RAD);
	// A quick sieve by latitude before the dot product.
	return places.filter((place) => Math.abs(place[1] - lat) <= degrees && (() => {
		const other = toVector(place[1], place[2]);
		return other[0] * vector[0] + other[1] * vector[1] + other[2] * vector[2] >= cos;
	})()).sort((a, b) => b[3] - a[3]).slice(0, limit);
}

/**
 * Where each city's label goes so none overlaps another (F-077): to the right of its mark, else to the left, else left
 * out. The cities come larger first, so a larger one keeps its place. Boxes are in canvas pixels.
 * @param {{x: number, y: number, width: number, height: number}[]} labels Each mark's point and its label's size.
 * @param {number} [gap=7] Between a mark and its label.
 * @returns {("right"|"left"|null)[]}
 */
export function spreadLabels(labels, gap = 7) {
	const placed = [];
	const clear = (box) => placed.every((other) => box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom);
	return labels.map(({ x, y, width, height }) => {
		const top = y - height / 2;
		const bottom = y + height / 2;
		for (const [side, left] of [["right", x + gap], ["left", x - gap - width]]) {
			const box = { left, right: left + width, top, bottom };
			if (!clear(box)) continue;
			placed.push(box);
			return side;
		}
		return null;
	});
}

/**
 * A place's coordinates as a readout shows them: "25.2048° N  55.2708° E".
 * @param {number} lat
 * @param {number} lon
 * @param {number} [digits=4]
 * @returns {string}
 */
export function formatCoordinates(lat, lon, digits = 4) {
	const part = (value, positive, negative) => `${Math.abs(value).toFixed(digits)}° ${value < 0 ? negative : positive}`;
	return `${part(lat, "N", "S")}  ${part(wrapLon(lon), "E", "W")}`;
}
