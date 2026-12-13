import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { angleBetween, boundingCap, countryAt, countryReach, decodeWorld, discLine, discRing, distanceKm, EARTH_KM, foldName, formatCoordinates, placesNear, reachFrom, ringArea, searchPlaces, spreadLabels, toLatLon, toVector, turn, unproject, viewMatrix, windingAbout, wrapLon } from "../../module/rules/globe.js";
import { seededRandom } from "../../module/rules/briefing.js";
import { ROOT } from "../../scripts/files.js";

/** A small world: a square country round 0°, 0° with a square lake in it, and an island country to its east. */
const TOPOLOGY = {
	type: "Topology",
	arcs: [
		// The square, clockwise as seen from above: north-west, north-east, south-east, south-west.
		[[-10, 10], [10, 10], [10, -10], [-10, -10], [-10, 10]],
		// Its lake.
		[[-2, 2], [-2, -2], [2, -2], [2, 2], [-2, 2]],
		// The island, wound the other way.
		[[30, 5], [30, -5], [40, -5], [40, 5], [30, 5]]
	],
	objects: {
		countries: {
			type: "GeometryCollection",
			geometries: [
				{ type: "Polygon", arcs: [[0], [1]], properties: { name: "Squareland" } },
				{ type: "MultiPolygon", arcs: [[[2]]], properties: { name: "Isle" } }
			]
		},
		land: { type: "MultiPolygon", arcs: [[[0], [1]], [[2]]] }
	}
};

const real = () => decodeWorld(JSON.parse(readFileSync(join(ROOT, "assets", "globe", "world.json"), "utf8")));

describe("the globe's geometry (module/rules/globe.js)", () => {
	it("turns a place to a vector and back", () => {
		expect(toVector(0, 0)).toEqual([0, 0, 1]);
		expect(toVector(90, 0)[1]).toBeCloseTo(1);
		expect(toVector(0, 90)[0]).toBeCloseTo(1);
		for (const [lat, lon] of [[25.2, 55.3], [-33.9, 151.2], [64.1, -21.9], [-77.8, 166.7]]) {
			const back = toLatLon(toVector(lat, lon));
			expect(back.lat).toBeCloseTo(lat, 6);
			expect(back.lon).toBeCloseTo(lon, 6);
		}
		expect(wrapLon(190)).toBe(-170);
		expect(wrapLon(-181)).toBe(179);
		expect(wrapLon(55.2708)).toBeCloseTo(55.2708, 10);
	});

	it("measures angles and distances", () => {
		expect(angleBetween(toVector(0, 0), toVector(0, 90))).toBeCloseTo(90);
		// A quarter of the way round.
		expect(distanceKm({ lat: 0, lon: 0 }, { lat: 90, lon: 0 })).toBeCloseTo(Math.PI / 2 * EARTH_KM, 3);
		// London to Paris, about 344 km.
		expect(distanceKm({ lat: 51.5074, lon: -0.1278 }, { lat: 48.8566, lon: 2.3522 })).toBeGreaterThan(335);
		expect(distanceKm({ lat: 51.5074, lon: -0.1278 }, { lat: 48.8566, lon: 2.3522 })).toBeLessThan(350);
	});

	it("faces a place: it comes to the middle, with east to the right and north up", () => {
		const m = viewMatrix(25.2, 55.3);
		const [x, y, z] = turn(m, toVector(25.2, 55.3));
		expect(x).toBeCloseTo(0);
		expect(y).toBeCloseTo(0);
		expect(z).toBeCloseTo(1);
		expect(turn(m, toVector(25.2, 60))[0]).toBeGreaterThan(0);
		expect(turn(m, toVector(30, 55.3))[1]).toBeGreaterThan(0);
		// The far side of the globe is hidden.
		expect(turn(m, toVector(-25.2, 55.3 - 180))[2]).toBeCloseTo(-1);
	});

	it("finds the place under a point of the disc, and nothing off its edge", () => {
		const m = viewMatrix(40, -100);
		const [x, y] = turn(m, toVector(35, -90));
		const place = unproject(m, x, y);
		expect(place.lat).toBeCloseTo(35, 6);
		expect(place.lon).toBeCloseTo(-90, 6);
		expect(unproject(m, 0, 0).lat).toBeCloseTo(40, 6);
		expect(unproject(m, 0.8, 0.8)).toBeNull();
	});

	it("signs a ring's area by which way it runs round its smaller side", () => {
		const square = [[-10, 10], [10, 10], [10, -10], [-10, -10]];
		const area = ringArea(square);
		expect(area).toBeGreaterThan(0);
		// About 20° by 20° at the equator.
		expect(area).toBeCloseTo((20 * Math.PI / 180) * 2 * Math.sin(10 * Math.PI / 180), 2);
		expect(ringArea([...square].reverse())).toBeCloseTo(-area, 10);
		expect(ringArea([[0, 0], [1, 1]])).toBe(0);
	});

	it("reads a world from its TopoJSON, each ring wound the same way", () => {
		const world = decodeWorld(TOPOLOGY);
		expect(world.countries.map((country) => country.name)).toEqual(["Squareland", "Isle"]);
		expect(world.countries[0].polygons).toHaveLength(1);
		expect(world.countries[0].polygons[0]).toHaveLength(2);
		// A ring's last point isn't a copy of its first.
		expect(world.countries[0].polygons[0][0].points).toHaveLength(4 * 3);
		expect(world.land).toHaveLength(2);
		expect(world.arcs).toHaveLength(3);
		expect(world.arcs.every((arc) => arc.coast)).toBe(true);
		// Whichever way it was stored, a ring goes clockwise round the middle of the view that faces it.
		for (const [country, lat, lon] of [[0, 5, 5], [1, 0, 35]]) {
			expect(windingAbout(viewMatrix(lat, lon), world.countries[country].polygons[0][0].points)).toBe(-1);
		}
		// And anticlockwise round the point behind the globe, seen from the other side.
		expect(windingAbout(viewMatrix(-5, -175), world.countries[0].polygons[0][0].points)).toBe(1);
		expect(windingAbout(viewMatrix(60, 60), world.countries[0].polygons[0][0].points)).toBe(0);
	});

	it("reads steps on a grid, and tells a border from a coast", () => {
		const world = decodeWorld({
			type: "Topology",
			transform: { scale: [0.5, 0.5], translate: [-10, -10] },
			arcs: [
				// The border, then each country's own coast: [-10,-10] is grid 0,0.
				[[20, 0], [0, 40]],
				[[20, 40], [-20, 0], [0, -40], [20, 0]],
				[[20, 0], [20, 0], [0, 40], [-20, 0]]
			],
			objects: {
				countries: {
					type: "GeometryCollection",
					geometries: [
						{ type: "Polygon", arcs: [[0, 1]], properties: { name: "West" } },
						{ type: "Polygon", arcs: [[2, -1]], properties: { name: "East" } }
					]
				}
			}
		});
		expect(world.arcs.map((arc) => arc.coast)).toEqual([false, true, true]);
		expect(world.land).toEqual([]);
		expect(toLatLon(world.arcs[0].points.subarray(0, 3)).lon).toBeCloseTo(0, 5);
		expect(world.countries[countryAt(world, 0, -5).index].name).toBe("West");
		expect(world.countries[countryAt(world, 0, 5).index].name).toBe("East");
	});

	it("drops a ring that's all one point", () => {
		const world = decodeWorld({
			type: "Topology",
			arcs: [[[0, -90], [90, -90], [180, -90], [-90, -90], [0, -90]], [[0, -70], [-90, -70], [180, -70], [90, -70], [0, -70]]],
			objects: { countries: { type: "GeometryCollection", geometries: [{ type: "Polygon", arcs: [[0], [1]], properties: { name: "Ice" } }] } }
		});
		expect(world.countries[0].polygons[0]).toHaveLength(1);
		expect(countryAt(world, -85, 40)?.inside).toBe(true);
		expect(countryAt(world, -60, 40, { reachKm: 100 })).toBeNull();
	});

	it("finds the country a place is in: inside its outline, outside its holes", () => {
		const world = decodeWorld(TOPOLOGY);
		expect(countryAt(world, 5, 5)).toEqual({ index: 0, polygon: 0, inside: true });
		expect(countryAt(world, 0, 35)).toEqual({ index: 1, polygon: 0, inside: true });
		// In the lake, far from any shore corner.
		expect(countryAt(world, 0, 0, { reachKm: 50 })).toBeNull();
		// Open sea.
		expect(countryAt(world, 0, 20)).toBeNull();
		expect(countryAt(world, -40, 100)).toBeNull();
		// Just off a corner: the nearest country within reach.
		expect(countryAt(world, 10.2, 10.2)).toEqual({ index: 0, polygon: 0, inside: false });
		expect(countryAt(world, 10.2, 10.2, { reachKm: 5 })).toBeNull();
	});

	it("measures how far a country reaches from a place", () => {
		const world = decodeWorld(TOPOLOGY);
		const square = world.countries[0].polygons[0];
		expect(reachFrom(square, 0, 0)).toBeCloseTo(angleBetween(toVector(0, 0), toVector(10, 10)), 4);
		expect(countryReach(world, 0, 5, 5)).toBeCloseTo(reachFrom(square, 5, 5), 6);
		// From outside, by the nearest piece.
		expect(countryReach(world, 1, 0, 29)).toBeCloseTo(reachFrom(world.countries[1].polygons[0], 0, 29), 6);
		expect(countryReach(world, 7, 0, 0)).toBeNull();
	});

	it("bounds a ring with a circle that holds every point", () => {
		const { points } = decodeWorld(TOPOLOGY).countries[0].polygons[0][0];
		const cap = boundingCap(points);
		expect(angleBetween(cap.centre, toVector(0, 0))).toBeLessThan(0.01);
		for (let at = 0; at < points.length; at += 3) {
			expect(cap.centre[0] * points[at] + cap.centre[1] * points[at + 1] + cap.centre[2] * points[at + 2]).toBeGreaterThanOrEqual(cap.cos - 1e-9);
		}
	});

	it("cuts a line where it passes the disc's edge", () => {
		// Along the equator from 0° to 180°, seen from 0°, 0°: the far half is hidden.
		const line = new Float32Array(19 * 3);
		for (let n = 0; n <= 18; n++) line.set(toVector(0, n * 10), n * 3);
		const parts = [];
		discLine(viewMatrix(0, 0), line, 1, (x, y, start) => (start ? parts.push([[x, y]]) : parts.at(-1).push([x, y])));
		expect(parts).toHaveLength(1);
		expect(parts[0][0][0]).toBeCloseTo(0);
		// It ends on the edge.
		expect(Math.hypot(...parts[0].at(-1))).toBeCloseTo(1, 5);
		// Seen from 90° east, both ends are on the edge and the middle faces the viewer.
		const seen = [];
		discLine(viewMatrix(0, 90), line, 1, (x, y) => seen.push([x, y]));
		expect(seen[0][0]).toBeCloseTo(-1, 5);
		expect(seen.at(-1)[0]).toBeCloseTo(1, 5);
		// Skipping points keeps the last one.
		const rough = [];
		discLine(viewMatrix(0, 90), line, 4, (x, y) => rough.push([x, y]));
		expect(rough.at(-1)[0]).toBeCloseTo(1, 5);
		expect(rough.length).toBeLessThan(seen.length);
		// A ring is closed: its last point joins its first.
		const ring = decodeWorld(TOPOLOGY).countries[0].polygons[0][0].points;
		let count = 0;
		discLine(viewMatrix(0, 0), ring, 1, () => count++, true);
		expect(count).toBe(5);
	});

	it("draws a ring on the disc so that an even-odd fill covers what faces the viewer, from any side", () => {
		const world = real();
		const random = seededRandom(11);
		// The largest pieces of land, which wrap far round the globe: the hardest to fill.
		const polygons = [...world.land].sort((a, b) => b[0].points.length - a[0].points.length).slice(0, 4);
		/** A polygon as discRing draws it for a view: each ring's points, and whether the disc's circle joins them. */
		const drawn = (polygon, m) => {
			const rings = [];
			let circle = false;
			for (const ring of polygon) {
				const out = [];
				const { shown, behind } = discRing(m, ring.points, out);
				if (!shown) continue;
				// The disc's own circle, added once for a ring that holds the point behind the globe.
				if (behind) circle = !circle;
				rings.push(out);
			}
			return { rings, circle };
		};
		/** Whether a point of the disc is inside what was drawn, by the even-odd rule. */
		const filled = ({ rings, circle }, x, y) => {
			let inside = circle;
			for (const out of rings) {
				for (let at = 0, before = out.length - 2; at < out.length; before = at, at += 2) {
					const [x1, y1, x2, y2] = [out[at], out[at + 1], out[before], out[before + 1]];
					if ((y1 > y) !== (y2 > y) && x < x1 + (y - y1) / (y2 - y1) * (x2 - x1)) inside = !inside;
				}
			}
			return inside;
		};
		let checked = 0;
		for (let view = 0; view < 40; view++) {
			const m = viewMatrix(Math.asin(random() * 2 - 1) * 180 / Math.PI, random() * 360 - 180);
			const shapes = polygons.map((polygon) => drawn(polygon, m));
			for (let sample = 0; sample < 20; sample++) {
				const radius = Math.sqrt(random()) * 0.97;
				const angle = random() * Math.PI * 2;
				const [x, y] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
				const place = unproject(m, x, y);
				const facing = viewMatrix(place.lat, place.lon);
				polygons.forEach((polygon, index) => {
					const truly = windingAbout(facing, polygon[0].points) < 0 && !polygon.slice(1).some((hole) => windingAbout(facing, hole.points) < 0);
					expect(filled(shapes[index], x, y), `view ${view}, at ${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`).toBe(truly);
					checked++;
				});
			}
		}
		expect(checked).toBe(40 * 20 * 4);
	});

	it("runs the hidden part of a ring along the rim, never across the disc", () => {
		// A square round the point behind the globe: all of it hidden, and its corners a quarter-turn apart.
		const ring = new Float32Array([[-5, 175], [-5, -175], [5, -175], [5, 175]].flatMap(([lat, lon]) => toVector(lat, lon)));
		const out = [];
		const result = discRing(viewMatrix(0, 0), ring, out);
		expect(result.shown).toBe(false);
		expect(result.count).toBeGreaterThan(40);
		for (let at = 0; at < out.length; at += 2) expect(Math.hypot(out[at], out[at + 1])).toBeCloseTo(1, 6);
		// No step of it is longer than a sliver of the rim.
		for (let at = 0, before = result.count - 1; at < result.count; before = at++) {
			expect(Math.hypot(out[at * 2] - out[before * 2], out[at * 2 + 1] - out[before * 2 + 1])).toBeLessThan(0.08);
		}
	});

	it("draws a ring roughly, for a globe drawn small", () => {
		const { points } = real().land.reduce((a, b) => (a[0].points.length > b[0].points.length ? a : b))[0];
		const out = [];
		const fine = discRing(viewMatrix(20, 40), points, out);
		const rough = discRing(viewMatrix(20, 40), points, out, 4);
		expect(fine.count).toBeGreaterThanOrEqual(points.length / 3);
		expect(rough.count).toBeLessThan(fine.count / 3);
		expect(rough.count).toBe(out.length / 2);
		expect(rough.shown).toBe(true);
		expect(rough.behind).toBe(fine.behind);
	});
});

describe("the bundled map (assets/globe)", () => {
	const world = real();
	const places = JSON.parse(readFileSync(join(ROOT, "assets", "globe", "places.json"), "utf8"));
	const nameAt = (lat, lon) => world.countries[countryAt(world, lat, lon)?.index]?.name ?? null;

	it("knows which country a place is in", () => {
		expect(nameAt(25.2048, 55.2708)).toBe("United Arab Emirates");
		expect(nameAt(48.8566, 2.3522)).toBe("France");
		expect(nameAt(55.75, 37.6)).toBe("Russia");
		// East of the 180th meridian, which the map's Russia crosses without a seam.
		expect(nameAt(66, -172)).toBe("Russia");
		expect(nameAt(-33.87, 151.2)).toBe("Australia");
		// Round the pole.
		expect(nameAt(-89.9, 0)).toBe("Antarctica");
		expect(nameAt(-80, 120)).toBe("Antarctica");
		// A city state smaller than the map's detail, found by its nearest shore.
		expect(nameAt(43.7384, 7.4246)).toBe("Monaco");
		expect(nameAt(0, -140)).toBeNull();
	});

	it("fits a view to the piece of a country the place is in", () => {
		const france = world.countries.findIndex((country) => country.name === "France");
		// Paris is in the mainland, not measured to the territories overseas.
		expect(countryReach(world, france, 48.8566, 2.3522)).toBeLessThan(10);
		const emirates = world.countries.findIndex((country) => country.name === "United Arab Emirates");
		expect(countryReach(world, emirates, 25.2048, 55.2708)).toBeGreaterThan(1);
		expect(countryReach(world, emirates, 25.2048, 55.2708)).toBeLessThan(6);
	});

	it("lists its cities largest first, each in a country of the map or in none", () => {
		expect(places.length).toBeGreaterThan(7000);
		for (const place of places) {
			expect(place).toHaveLength(5);
			expect(typeof place[0]).toBe("string");
			expect(Math.abs(place[1])).toBeLessThanOrEqual(90);
			expect(Math.abs(place[2])).toBeLessThanOrEqual(180);
			expect(place[4]).toBeGreaterThanOrEqual(-1);
			expect(place[4]).toBeLessThan(world.countries.length);
		}
		for (let at = 1; at < places.length; at++) expect(places[at][3]).toBeLessThanOrEqual(places[at - 1][3]);
		const dubai = places.find((place) => place[0] === "Dubai");
		expect(world.countries[dubai[4]].name).toBe("United Arab Emirates");
	});

	it("finds a city by the start of its name, accents or not, the larger first", () => {
		expect(searchPlaces(places, "dub")[0][0]).toBe("Dubai");
		expect(searchPlaces(places, "sao paulo")[0][0]).toBe("São Paulo");
		expect(searchPlaces(places, "SAN JOSÉ").map((place) => place[0])).toContain("San Jose");
		// A later word of the name.
		expect(searchPlaces(places, "york").map((place) => place[0])).toContain("New York");
		expect(searchPlaces(places, "d")).toEqual([]);
		expect(searchPlaces(places, "san", 3)).toHaveLength(3);
		expect(searchPlaces(places, "zzzzzz")).toEqual([]);
		expect(foldName("  Ōsaka-shi!  ")).toBe("osaka shi");
	});

	it("names the cities near a place, the larger first", () => {
		const near = placesNear(places, 25.2048, 55.2708, 2, 5).map((place) => place[0]);
		expect(near).toContain("Dubai");
		expect(near).toContain("Sharjah");
		expect(near).not.toContain("Riyadh");
		expect(near.length).toBeLessThanOrEqual(5);
	});

	it("writes coordinates for a readout", () => {
		expect(formatCoordinates(25.2048, 55.2708)).toBe("25.2048° N  55.2708° E");
		expect(formatCoordinates(-33.87, -70.5, 1)).toBe("33.9° S  70.5° W");
		expect(formatCoordinates(10, 190, 0)).toBe("10° N  170° W");
	});
});

describe("city labels (F-077)", () => {
	it("keeps a larger city's label and moves or drops one that would cover it", () => {
		const label = (x, y, width = 80) => ({ x, y, width, height: 14 });
		// Gibraltar first; Algeciras just west of it, whose label to the right would cover Gibraltar's mark and label.
		expect(spreadLabels([label(100, 100), label(90, 104)])).toEqual(["right", "left"]);
		// A third crowded in between, with no room either side, isn't labelled.
		expect(spreadLabels([label(100, 100), label(90, 104), label(95, 98)])).toEqual(["right", "left", null]);
		// Far apart, all go right.
		expect(spreadLabels([label(0, 0), label(0, 100)])).toEqual(["right", "right"]);
	});
});
