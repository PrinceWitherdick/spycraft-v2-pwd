/**
 * Write the mission globe's map (assets/globe) from Natural Earth, which is in the public domain:
 *
 *  - world.json: the countries and the land at 1:50m, as TopoJSON, from the world-atlas package (which builds it
 *    from Natural Earth and joins the seam at the 180th meridian);
 *  - places.json: Natural Earth's populated places, each with its country in world.json.
 *
 *   npm run globe
 *
 * It fetches both, so this needs the network; Foundry only ever loads the files it writes. The credits are in
 * assets/globe/CREDITS.md, kept by hand.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { countryAt, decodeWorld } from "../module/rules/globe.js";
import { ROOT } from "./files.js";

const ATLAS = "world-atlas@2.0.2";
const PLACES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_populated_places_simple.geojson";
const OUT = join(ROOT, "assets", "globe");

/** The 1:50m countries, from the package's tarball. */
function fetchWorld() {
	const dir = mkdtempSync(join(tmpdir(), "globe-"));
	try {
		const packed = execFileSync("npm", ["pack", ATLAS, "--silent", "--pack-destination", dir], { encoding: "utf8", shell: process.platform === "win32" }).trim().split("\n").pop();
		execFileSync("tar", ["-xzf", join(dir, packed), "-C", dir, "package/countries-50m.json"]);
		return JSON.parse(readFileSync(join(dir, "package", "countries-50m.json"), "utf8"));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

const topology = fetchWorld();
// Only what the globe reads: each country's name and shape, and the land.
const world = {
	type: "Topology",
	transform: topology.transform,
	objects: {
		countries: {
			type: "GeometryCollection",
			geometries: topology.objects.countries.geometries.map(({ type, arcs, properties }) => ({ type, arcs, properties: { name: properties.name } }))
		},
		land: topology.objects.land
	},
	arcs: topology.arcs
};

const response = await fetch(PLACES);
if (!response.ok) throw new Error(`${PLACES}: ${response.status}`);
const decoded = decodeWorld(world);
const round = (value) => Math.round(value * 1000) / 1000;
const places = (await response.json()).features
	.map(({ properties }) => {
		const lat = round(properties.latitude);
		const lon = round(properties.longitude);
		return [String(properties.name), lat, lon, Math.round((properties.pop_max || 0) / 1000), countryAt(decoded, lat, lon, { reachKm: 100 })?.index ?? -1];
	})
	.sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]));

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "world.json"), JSON.stringify(world));
writeFileSync(join(OUT, "places.json"), `[\n${places.map((place) => JSON.stringify(place)).join(",\n")}\n]\n`);
console.log(`${world.objects.countries.geometries.length} countries, ${world.arcs.length} arcs, ${places.length} places -> assets/globe`);
