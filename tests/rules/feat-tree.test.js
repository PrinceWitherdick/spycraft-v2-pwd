/**
 * M164: the feat trees as a graph and one tree laid out as bands (module/rules/feat-tree.js). Fixtures are made-up feats
 * in the book's prerequisite shorthand (p173).
 */
import { describe, expect, it } from "vitest";
import { bandChain, featGraph, featPath, layoutFeatTree, nameInChain, nodeState } from "../../module/rules/feat-tree.js";
import { featNamed, parsePrerequisites } from "../../module/rules/prerequisites.js";

/** Feats from `[id, name, tree, prerequisites]`. */
const feats = (rows) => rows.map(([id, name, tree, text = ""]) => ({ id, name, tree, requirements: parsePrerequisites(text) }));
const at = (band, id) => band.nodes.find((node) => node.id === id);

describe("featNamed", () => {
	const pool = [{ name: "Skill Mastery" }, { name: "Extra Gear" }, { name: "Martial Arts" }];
	const term = (text) => parsePrerequisites(text)[0];

	it("drops (any) and (same), and falls back to the bare feat of an option name", () => {
		expect(featNamed(term("Skill Mastery (any)"), pool)?.name).toBe("Skill Mastery");
		expect(featNamed(term("Martial Arts (same)"), pool)?.name).toBe("Martial Arts");
		expect(featNamed(term("Extra Gear (Electronics)"), pool)?.name).toBe("Extra Gear");
	});

	it("finds nothing for an unknown name or a term that isn't a feat", () => {
		expect(featNamed(term("Moonwalk"), pool)).toBeNull();
		expect(featNamed(term("BAB +3"), pool)).toBeNull();
	});
});

describe("featGraph", () => {
	it("joins a three-step chain and keeps the other terms as gates", () => {
		const graph = featGraph(feats([
			["a", "Kick Basics", "unarmedCombat", "Str 13"],
			["b", "Kick Mastery", "unarmedCombat", "Kick Basics, BAB +3"],
			["c", "Kick Supremacy", "unarmedCombat", "BAB +6, Kick Mastery, 2 Unarmed Combat feats"]
		]));
		expect(graph.edges).toEqual([{ from: "a", to: "b", alt: false }, { from: "b", to: "c", alt: false }]);
		expect(graph.nodes.get("a").gates).toEqual(["Str 13"]);
		expect(graph.nodes.get("c").gates).toEqual(["BAB +6", "2 Unarmed Combat feats"]);
		expect(graph.nodes.get("b")).toMatchObject({ parents: ["a"], children: ["c"] });
	});

	it("links across trees", () => {
		const graph = featGraph(feats([["a", "Kick Basics", "unarmedCombat"], ["b", "Flying Kick", "chase", "Kick Basics"]]));
		expect(graph.edges).toEqual([{ from: "a", to: "b", alt: false }]);
	});

	it("makes a dashed edge for a feat in an \"or\", keeping the words when the other way is a skill", () => {
		const graph = featGraph(feats([["a", "Kick Basics", "unarmedCombat"], ["b", "Leg Sweep", "unarmedCombat", "Kick Basics or Acrobatics 4"]]));
		expect(graph.edges).toEqual([{ from: "a", to: "b", alt: true }]);
		expect(graph.nodes.get("b").gates).toEqual(["Kick Basics or Acrobatics 4"]);
	});

	it("links (any), (same) and option names to the bare feat", () => {
		const graph = featGraph(feats([
			["m", "Skill Mastery", "basicSkill"],
			["g", "Extra Gear", "gear"],
			["x", "Grand Mastery", "advancedSkill", "Skill Mastery (any)"],
			["y", "Deep Mastery", "advancedSkill", "Skill Mastery (same)"],
			["z", "Wired", "gear", "Extra Gear (Electronics)"]
		]));
		expect(graph.edges.map(({ from, to }) => `${from}>${to}`)).toEqual(["m>x", "m>y", "g>z"]);
	});

	it("keeps a feat count, a chosen feat and an unknown name as gates", () => {
		const graph = featGraph(feats([["a", "Odd One", "style", "3 Style feats, the chosen Basic Skill feat, Moonwalk"]]));
		expect(graph.edges).toEqual([]);
		expect(graph.nodes.get("a").gates).toEqual(["3 Style feats", "the chosen Basic Skill feat", "Moonwalk"]);
	});
});

describe("featPath", () => {
	const graph = featGraph(feats([
		["a", "Kick Basics", "unarmedCombat"],
		["b", "Kick Mastery", "unarmedCombat", "Kick Basics"],
		["c", "Kick Supremacy", "unarmedCombat", "Kick Mastery"],
		["d", "Spin Kick", "unarmedCombat", "Kick Mastery"],
		["e", "Elbow Basics", "unarmedCombat"]
	]));

	it("gives every feat a feat rests on and every feat it opens", () => {
		expect(featPath(graph, "b")).toEqual({ needs: ["a"], opens: ["c", "d"] });
		expect(featPath(graph, "c")).toEqual({ needs: ["b", "a"], opens: [] });
		expect(featPath(graph, "a").opens.sort()).toEqual(["b", "c", "d"]);
		expect(featPath(graph, "e")).toEqual({ needs: [], opens: [] });
	});
});

describe("layoutFeatTree", () => {
	it("puts a feat one column right of its deepest parent", () => {
		const graph = featGraph(feats([
			["a", "Alpha", "chase"],
			["b", "Beta", "chase", "Alpha"],
			["c", "Gamma", "chase", "Alpha, Beta"]
		]));
		const [band] = layoutFeatTree(graph, "chase").bands;
		expect([at(band, "a").col, at(band, "b").col, at(band, "c").col]).toEqual([0, 1, 2]);
		expect(band).toMatchObject({ cols: 3, rows: 1 });
	});

	it("draws a parent from another tree as a stub left of its child, shifting the band", () => {
		const graph = featGraph(feats([
			["k", "Kick Basics", "unarmedCombat"],
			["f", "Flying Kick", "chase", "Kick Basics"],
			["g", "Flying Kick Mastery", "chase", "Flying Kick"],
			["u", "Kick Mastery", "unarmedCombat", "Kick Basics"]
		]));
		const { bands, loose } = layoutFeatTree(graph, "chase");
		expect(bands).toHaveLength(1);
		expect(at(bands[0], "k")).toEqual({ id: "k", col: 0, row: 0, stub: true });
		expect(at(bands[0], "f").col).toBe(1);
		expect(at(bands[0], "g").col).toBe(2);
		// The stub doesn't bring its own tree's feats along.
		expect(at(bands[0], "u")).toBeUndefined();
		expect(bands[0].edges).toHaveLength(2);
		expect(loose).toEqual([]);
	});

	it("orders rows by the parents' rows, then by name, with no shared cell", () => {
		const graph = featGraph(feats([
			["a", "Apple", "gear"],
			["z", "Zebra", "gear"],
			["za", "Zebra Child", "gear", "Zebra"],
			["aa", "Apple Child", "gear", "Apple"],
			["ab", "Apple Second", "gear", "Apple"],
			["j", "Joined", "gear", "Apple, Zebra"]
		]));
		const [band] = layoutFeatTree(graph, "gear").bands;
		expect(at(band, "a").row).toBe(0);
		expect(at(band, "z").row).toBe(1);
		// Apple's children sit at or under its row, Zebra's under them.
		expect(at(band, "aa").row).toBe(0);
		expect(at(band, "za").row).toBeGreaterThan(at(band, "aa").row);
		const cells = band.nodes.map((node) => `${node.col},${node.row}`);
		expect(new Set(cells).size).toBe(cells.length);
	});

	it("orders bands largest first, then by name, and lists loose feats A to Z", () => {
		const graph = featGraph(feats([
			["b1", "Bravo", "style"], ["b2", "Bravo Two", "style", "Bravo"],
			["c1", "Charlie", "style"], ["c2", "Charlie Two", "style", "Charlie"], ["c3", "Charlie Three", "style", "Charlie Two"],
			["a1", "Alpha", "style"], ["a2", "Alpha Two", "style", "Alpha"],
			["z", "Zulu", "style"], ["y", "Yankee", "style", "BAB +2"]
		]));
		const { bands, loose } = layoutFeatTree(graph, "style");
		expect(bands.map((band) => band.nodes[0].id)).toEqual(["c1", "a1", "b1"]);
		expect(loose).toEqual(["y", "z"]);
	});
});

describe("nodeState", () => {
	it("reads taken, locked, can't tell and available", () => {
		expect(nodeState({ met: false, taken: true })).toBe("taken");
		expect(nodeState({ met: false, unknown: true })).toBe("locked");
		expect(nodeState({ met: true, unknown: true })).toBe("unknown");
		expect(nodeState({ met: true })).toBe("available");
	});
});

describe("bandChain and nameInChain", () => {
	it("labels a band with the chain two or more of its feats share", () => {
		expect(bandChain(["Kick Basics", "Kick Moves", "Kick Supremacy"])).toBe("Kick");
		expect(bandChain(["Cleave Basics", "Cleave Mastery", "Great Cleave"])).toBe("Cleave");
		expect(bandChain(["Combat Mobility", "Mobile Defense"])).toBe("");
		expect(bandChain(["Kick Basics", "Elbow Basics"])).toBe("");
		// The Skill Mastery feats aren't a combat chain (featChain).
		expect(bandChain(["Basic Skill Mastery", "Advanced Skill Mastery"])).toBe("");
	});

	it("names a chain's feats by their step, and leaves the rest whole", () => {
		expect(nameInChain("Fire-Team Mastery", "Fire-Team")).toBe("Mastery");
		expect(nameInChain("Great Cleave", "Cleave")).toBe("Great Cleave");
		expect(nameInChain("Kick Basics", "")).toBe("Kick Basics");
	});
});

describe("the packs' feat trees", () => {
	it("have no chain wider than three steps, which the builder's tree column fits without a sideways scroll", async () => {
		const { readdirSync, readFileSync } = await import("node:fs");
		const { FEAT_TREES } = await import("../../module/config.js");
		const dir = new URL("../../packs/src/feats/", import.meta.url);
		const rows = readdirSync(dir).filter((file) => file.endsWith(".json")).map((file) => JSON.parse(readFileSync(new URL(file, dir), "utf8")))
			.filter((entry) => entry.type === "feat");
		const graph = featGraph(rows.map((feat) => ({
			id: feat._id, name: feat.name, tree: feat.system.tree ?? "", requirements: parsePrerequisites(feat.system.prerequisites ?? "")
		})));
		const widest = Math.max(...FEAT_TREES.flatMap((tree) => layoutFeatTree(graph, tree).bands.map((band) => band.cols)));
		// 3 × --spycraft-feat-node-min (6.5rem) + 2 × --spycraft-feat-col-gap (2rem) = 23.5rem (styles/feat-tree.css).
		expect(widest).toBeLessThanOrEqual(3);
	});
});
