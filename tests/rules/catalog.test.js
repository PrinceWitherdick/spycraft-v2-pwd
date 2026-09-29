import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	CATALOG_SOURCES, buildFacetGroups, catalogSource, changesRow, chipsFromRows, isRowHidden, matchesSearch, mergeRows, searchIndex,
	sourceForType, summarize, toggleChip
} from "../../module/rules/catalog.js";

const root = join(import.meta.dirname, "../..");
const manifest = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));

const rows = [
	{ key: "a", type: "weapon", title: "Glock 17", search: "glock 17 service pistol handgun", facets: { caliber: "1", kind: "handgun" } },
	{ key: "b", type: "weapon", title: "Colt M4A1", search: "colt m4a1 assault rifle", facets: { caliber: "2", kind: "rifle" } },
	{ key: "c", type: "weapon", title: "Knife", search: "knife edged", facets: { caliber: "1", kind: ["edged", "hurled"] } }
];

describe("catalog lists", () => {
	it("take their entries from packs the manifest declares, of types it declares", () => {
		const packs = new Map(manifest.packs.map((pack) => [pack.name, pack.type]));
		for (const source of CATALOG_SOURCES) {
			const types = Object.keys(manifest.documentTypes[source.documentName]);
			for (const [name, packTypes] of Object.entries(source.packs)) {
				expect(packs.get(name), `${source.key}: ${name}`).toBe(source.documentName);
				for (const type of packTypes) expect(types, `${source.key}: ${type}`).toContain(type);
			}
			for (const type of source.worldTypes) expect(types, `${source.key}: ${type}`).toContain(type);
		}
	});

	it("give each world type one list", () => {
		const seen = CATALOG_SOURCES.flatMap((source) => source.worldTypes.map((type) => `${source.documentName}.${type}`));
		expect(new Set(seen).size).toBe(seen.length);
		expect(sourceForType("Item", "kit")?.key).toBe("gear");
		expect(sourceForType("Actor", "npc")?.key).toBe("npcs");
		expect(sourceForType("Item", "subplot")).toBeUndefined();
		expect(sourceForType("Actor", "weapon")).toBeUndefined();
	});

	it("keep the NPCs and agencies for the GC", () => {
		expect(CATALOG_SOURCES.filter((source) => source.gcOnly).map((source) => source.key)).toEqual(["npcs", "agencies"]);
		expect(catalogSource("weapons").gcOnly).toBeFalsy();
	});
});

describe("catalog filters", () => {
	it("hide rows missing a chosen chip, combining groups with AND", () => {
		expect(isRowHidden(rows[0], {})).toBe(false);
		expect(isRowHidden(rows[0], { caliber: "" })).toBe(false);
		expect(isRowHidden(rows[1], { caliber: "1" })).toBe(true);
		expect(isRowHidden(rows[2], { caliber: "1", kind: "hurled" })).toBe(false);
		expect(isRowHidden(rows[0], { caliber: "1", kind: "hurled" })).toBe(true);
	});

	it("clear a chip chosen twice, without changing the map passed in", () => {
		const active = { caliber: "1" };
		expect(toggleChip(active, "caliber", "2")).toEqual({ caliber: "2" });
		expect(toggleChip(active, "caliber", "1")).toEqual({ caliber: "" });
		expect(active).toEqual({ caliber: "1" });
	});

	it("count every row under each chip and drop chips and groups that can't narrow the list", () => {
		const groups = buildFacetGroups([
			{ key: "caliber", chips: [{ key: "1" }, { key: "2" }, { key: "5" }] },
			{ key: "kind", chips: [{ key: "handgun" }, { key: "rifle" }, { key: "edged" }] },
			{ key: "only", chips: [{ key: "x" }, { key: "y" }] }
		], rows, { caliber: "2" });
		expect(groups.map((group) => group.key)).toEqual(["caliber", "kind"]);
		expect(groups[0].chips.map((chip) => [chip.key, chip.count, chip.active])).toEqual([["1", 2, false], ["2", 1, true]]);
		expect(groups[0].anyActive).toBe(true);
		expect(groups[1].chips.map((chip) => chip.count)).toEqual([1, 1, 1]);
	});

	it("build chips from the values rows hold", () => {
		expect(chipsFromRows(rows, "kind", (key) => key.toUpperCase()).map((chip) => chip.label)).toEqual(["EDGED", "HANDGUN", "HURLED", "RIFLE"]);
	});
});

describe("catalog search", () => {
	it("finds every word, in any order", () => {
		expect(matchesSearch(rows[0].search, "")).toBe(true);
		expect(matchesSearch(rows[0].search, "  pistol  GLOCK ")).toBe(true);
		expect(matchesSearch(rows[0].search, "glock rifle")).toBe(false);
	});

	it("indexes the parts given, in lower case", () => {
		expect(searchIndex("Glock 17", "", null, ["Service Pistol", undefined])).toBe("glock 17 service pistol");
	});

	it("summarizes a description without its headings, cut at a word", () => {
		expect(summarize("<p>A small &amp; light pistol.</p><h3>Service Pistols</h3><p>Common.</p>")).toBe("A small & light pistol. Common.");
		const long = summarize(`<p>${"word ".repeat(60)}</p>`, 30);
		expect(long.endsWith("…")).toBe(true);
		expect(long.length).toBeLessThanOrEqual(31);
		expect(long).not.toMatch(/wor…$/);
		expect(summarize("")).toBe("");
	});
});

describe("catalog rows", () => {
	it("put the world's version in place of the pack's, and sort by title", () => {
		const packed = [
			{ key: "p1", type: "weapon", title: "Zeta" },
			{ key: "p2", type: "weapon", title: "Alpha" },
			{ key: "p3", type: "armor", title: "Alpha" }
		];
		const world = [{ key: "w1", type: "weapon", title: "Alpha", world: true }];
		expect(mergeRows(world, packed).map((row) => row.key)).toEqual(["w1", "p3", "p1"]);
	});
});

describe("changesRow", () => {
	const fields = ["system.caliber", "system.description"];
	it("reads a list again when a row's name, picture, visibility or fields change", () => {
		expect(changesRow({ name: "Renamed" }, fields)).toBe(true);
		expect(changesRow({ ownership: { default: 2 } }, fields)).toBe(true);
		expect(changesRow({ system: { caliber: 3 } }, fields)).toBe(true);
	});
	it("leaves it alone for changes no row shows", () => {
		expect(changesRow({ system: { vitality: { value: 4 } } }, fields)).toBe(false);
		expect(changesRow({ flags: { core: { sheetClass: "x" } } }, fields)).toBe(false);
	});
});
