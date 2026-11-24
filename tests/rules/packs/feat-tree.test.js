/**
 * M164: every feat in packs/src/feats laid out in its tree. The counts are the plan's (docs/plans/m164-m165-feat-tree.md,
 * section 1); if one differs, the packs have changed since: check the difference by hand, then move the number.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FEAT_TREES } from "../../../module/config.js";
import { featGraph, layoutFeatTree } from "../../../module/rules/feat-tree.js";
import { parsePrerequisites } from "../../../module/rules/prerequisites.js";

const DIR = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const DOCS = readdirSync(DIR).filter((file) => file.endsWith(".json"))
	.map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "feat");
const FEATS = DOCS.map((doc) => ({ id: doc._id, name: doc.name, tree: doc.system.tree, requirements: parsePrerequisites(doc.system.prerequisites) }));
const GRAPH = featGraph(FEATS);
const LAYOUTS = Object.fromEntries(FEAT_TREES.map((tree) => [tree, layoutFeatTree(GRAPH, tree)]));
const treeOf = (id) => GRAPH.nodes.get(id).tree;

describe("the feat packs as a graph", () => {
	it("has the plan's links", () => {
		expect(FEATS).toHaveLength(314);
		expect(GRAPH.edges).toHaveLength(135);
		expect(GRAPH.edges.filter((edge) => treeOf(edge.from) !== treeOf(edge.to))).toHaveLength(15);
		expect(FEATS.filter((feat) => !feat.requirements.length)).toHaveLength(69);
		const terms = FEATS.flatMap((feat) => feat.requirements);
		expect(terms.filter((term) => term.type === "featCount")).toHaveLength(12);
		expect(terms.filter((term) => term.type === "chosenFeat")).toHaveLength(2);
		expect(terms.filter((term) => term.type === "any")).toHaveLength(1);
	});

	it("resolves every feat name the prerequisites give", () => {
		// Gates are the terms that aren't links; none of them should be a feat name left over.
		const leftover = [...GRAPH.nodes.values()].flatMap((node) => node.gates.map((text) => parsePrerequisites(text)[0])
			.filter((term) => term.type === "feat").map((term) => `${node.name}: ${term.text}`));
		expect(leftover).toEqual([]);
	});

	it.each(FEAT_TREES)("lays out %s: each feat once, no shared cell, every edge left to right", (tree) => {
		const { bands, loose } = LAYOUTS[tree];
		const own = FEATS.filter((feat) => feat.tree === tree).map((feat) => feat.id).sort();
		const placed = [...bands.flatMap((band) => band.nodes.filter((node) => !node.stub).map((node) => node.id)), ...loose];
		expect(placed.sort()).toEqual(own);
		for (const band of bands) {
			const cells = band.nodes.map((node) => `${node.col},${node.row}`);
			expect(new Set(cells).size).toBe(cells.length);
			const col = new Map(band.nodes.map((node) => [node.id, node.col]));
			for (const edge of band.edges) expect(col.get(edge.from)).toBeLessThan(col.get(edge.to));
			for (const node of band.nodes.filter((entry) => entry.stub)) expect(treeOf(node.id)).not.toBe(tree);
		}
	});

	it("draws every link inside a tree, and every cross-tree link as a stub", () => {
		const drawn = Object.values(LAYOUTS).flatMap(({ bands }) => bands.flatMap((band) => band.edges));
		expect(drawn).toHaveLength(GRAPH.edges.length);
	});
});
