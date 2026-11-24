/**
 * The feat trees as a graph, and one tree laid out for drawing (M164). A feat's
 * prerequisites (p173) that name other feats become edges; every other term
 * (BAB, skill ranks, "2 Unarmed Combat feats", …) stays on the feat as a gate,
 * a line of words. Pure functions with no Foundry dependency.
 *
 * Most trees are several short chains (Basics, Mastery or Moves, Supremacy)
 * and many feats that link to nothing, so a tree is laid out as bands, one per
 * connected group of its feats, with columns as steps, and a grid of loose
 * feats under them.
 */

import { featChain, featNamed } from "./prerequisites.js";

/**
 * @typedef {object} FeatNode
 * @property {string} id
 * @property {string} name
 * @property {string} tree
 * @property {string[]} gates     The texts of the terms that aren't links, in order.
 * @property {string[]} parents   Ids of the feats it rests on.
 * @property {string[]} children  Ids of the feats it opens.
 */

/**
 * @typedef {object} FeatGraph
 * @property {Map<string, FeatNode>} nodes
 * @property {{from: string, to: string, alt: boolean}[]} edges  `alt` for a feat named in an "A or B" term.
 */

/**
 * Join feats by the feats their prerequisites name.
 * @param {{id: string, name: string, tree: string, requirements: object[]}[]} feats Requirements from
 *   parsePrerequisites.
 * @returns {FeatGraph}
 */
export function featGraph(feats) {
	const nodes = new Map(feats.map((feat) => [feat.id, { id: feat.id, name: feat.name, tree: feat.tree, gates: [], parents: [], children: [] }]));
	const edges = [];
	const link = (from, to, alt) => {
		// A feat named twice (or as itself) links once.
		if (from.id === to || edges.some((edge) => edge.from === from.id && edge.to === to)) return;
		edges.push({ from: from.id, to, alt });
		nodes.get(to).parents.push(from.id);
		nodes.get(from.id).children.push(to);
	};
	for (const feat of feats) {
		const node = nodes.get(feat.id);
		for (const term of feat.requirements ?? []) {
			if (term.type === "feat") {
				const parent = featNamed(term, feats);
				if (parent) link(parent, feat.id, false);
				else node.gates.push(term.text);
			} else if (term.type === "any") {
				const parents = term.options.map((option) => featNamed(option, feats));
				parents.forEach((parent) => parent && link(parent, feat.id, true));
				// The words stay when some way through isn't a feat ("Cleave Basics or Tactics 4").
				if (parents.some((parent) => !parent)) node.gates.push(term.text);
			} else node.gates.push(term.text);
		}
	}
	return { nodes, edges };
}

/**
 * Collect every node reachable from one along a direction.
 * @param {FeatGraph} graph
 * @param {string} id
 * @param {"parents"|"children"} key
 * @returns {string[]}
 */
function reach(graph, id, key) {
	const seen = new Set();
	const queue = [...(graph.nodes.get(id)?.[key] ?? [])];
	while (queue.length) {
		const next = queue.shift();
		if (seen.has(next) || next === id) continue;
		seen.add(next);
		queue.push(...(graph.nodes.get(next)?.[key] ?? []));
	}
	return [...seen];
}

/**
 * A feat's whole path: every feat it rests on and every feat it opens, however far.
 * @param {FeatGraph} graph
 * @param {string} id
 * @returns {{needs: string[], opens: string[]}}
 */
export function featPath(graph, id) {
	return { needs: reach(graph, id, "parents"), opens: reach(graph, id, "children") };
}

const byName = (graph) => (a, b) => graph.nodes.get(a).name.localeCompare(graph.nodes.get(b).name);

/**
 * @typedef {object} FeatBand
 * @property {{id: string, col: number, row: number, stub: boolean}[]} nodes  `stub` for a parent from another tree.
 * @property {{from: string, to: string, alt: boolean}[]} edges
 * @property {number} cols
 * @property {number} rows
 */

/**
 * Lay out one connected group of a tree's feats.
 * @param {FeatGraph} graph
 * @param {Set<string>} members The group's own feats.
 * @param {string} tree
 * @returns {FeatBand}
 */
function layoutBand(graph, members, tree) {
	const inside = (id) => members.has(id);
	const order = byName(graph);
	// Columns: a feat sits one right of its deepest parent in the tree. A cycle (which the packs test rules out) is cut.
	const col = new Map();
	const visiting = new Set();
	const colOf = (id) => {
		if (col.has(id)) return col.get(id);
		if (visiting.has(id)) return -1;
		visiting.add(id);
		const parents = graph.nodes.get(id).parents.filter(inside);
		const value = parents.length ? 1 + Math.max(...parents.map(colOf)) : 0;
		visiting.delete(id);
		col.set(id, value);
		return value;
	};
	[...members].forEach(colOf);
	// Stubs: parents from other trees, one column left of their leftmost child.
	const stubs = new Map();
	for (const id of members) {
		for (const parent of graph.nodes.get(id).parents) {
			if (graph.nodes.get(parent).tree === tree || inside(parent)) continue;
			stubs.set(parent, Math.min(stubs.get(parent) ?? Infinity, col.get(id) - 1));
		}
	}
	const shift = [...stubs.values()].some((value) => value < 0) ? 1 : 0;
	for (const [id, value] of col) col.set(id, value + shift);
	for (const [id, value] of stubs) col.set(id, value + shift);

	// Rows: column by column, each feat as near the average row of its parents as a free cell allows.
	const row = new Map();
	const taken = new Set();
	const place = (id, wanted) => {
		let at = Math.max(0, wanted);
		while (taken.has(`${col.get(id)},${at}`)) at++;
		taken.add(`${col.get(id)},${at}`);
		row.set(id, at);
	};
	const average = (ids) => (ids.length ? Math.round(ids.reduce((sum, id) => sum + row.get(id), 0) / ids.length) : 0);
	const cols = Math.max(...col.values()) + 1;
	for (let c = 0; c < cols; c++) {
		const here = [...members].filter((id) => col.get(id) === c);
		const wanted = new Map(here.map((id) => [id, average(graph.nodes.get(id).parents.filter((parent) => row.has(parent) && inside(parent)))]));
		here.sort((a, b) => wanted.get(a) - wanted.get(b) || order(a, b)).forEach((id) => place(id, wanted.get(id)));
	}
	// Stubs go last, beside the children they open.
	const stubIds = [...stubs.keys()];
	const stubWanted = new Map(stubIds.map((id) => [id, average(graph.nodes.get(id).children.filter((child) => inside(child)))]));
	stubIds.sort((a, b) => col.get(a) - col.get(b) || stubWanted.get(a) - stubWanted.get(b) || order(a, b))
		.forEach((id) => place(id, stubWanted.get(id)));

	const all = new Set([...members, ...stubIds]);
	const nodes = [...all].map((id) => ({ id, col: col.get(id), row: row.get(id), stub: stubs.has(id) }))
		.sort((a, b) => a.col - b.col || a.row - b.row);
	const edges = graph.edges.filter((edge) => inside(edge.to) && all.has(edge.from));
	return { nodes, edges, cols, rows: Math.max(...nodes.map((node) => node.row)) + 1 };
}

/**
 * Lay out one tree: a band per connected group of its feats (following links inside the tree, with parents from other
 * trees as stubs), largest first, and the feats with no links at all, A to Z.
 * @param {FeatGraph} graph
 * @param {string} tree A key of FEAT_TREES.
 * @returns {{bands: FeatBand[], loose: string[]}}
 */
export function layoutFeatTree(graph, tree) {
	const own = [...graph.nodes.values()].filter((node) => node.tree === tree).map((node) => node.id);
	const ownSet = new Set(own);
	const order = byName(graph);
	const neighbours = (id) => {
		const node = graph.nodes.get(id);
		return [...node.parents, ...node.children].filter((other) => ownSet.has(other));
	};
	const hasStub = (id) => graph.nodes.get(id).parents.some((parent) => !ownSet.has(parent));
	const seen = new Set();
	const groups = [];
	const loose = [];
	for (const id of [...own].sort(order)) {
		if (seen.has(id)) continue;
		if (!neighbours(id).length && !hasStub(id)) {
			seen.add(id);
			loose.push(id);
			continue;
		}
		const group = new Set();
		const queue = [id];
		while (queue.length) {
			const next = queue.shift();
			if (group.has(next)) continue;
			group.add(next);
			seen.add(next);
			queue.push(...neighbours(next));
		}
		groups.push(group);
	}
	const first = (group) => [...group].sort(order)[0];
	groups.sort((a, b) => b.size - a.size || order(first(a), first(b)));
	return { bands: groups.map((group) => layoutBand(graph, group, tree)), loose };
}

/**
 * A node's state, from the same check the feat table shows.
 * @param {{met: boolean, unknown?: boolean, taken?: boolean}} row
 * @returns {"taken"|"available"|"unknown"|"locked"}
 */
export function nodeState({ met, unknown = false, taken = false }) {
	if (taken) return "taken";
	if (!met) return "locked";
	return unknown ? "unknown" : "available";
}

/**
 * The chain a band holds, when two or more of its feats share one ("Fire-Team Basics", "Fire-Team Mastery"), so the
 * band can be labelled once and its feats named by their step alone (p173).
 * @param {string[]} names The band's own feats, stubs left out.
 * @returns {string} The chain's name, or blank.
 */
export function bandChain(names) {
	const counts = new Map();
	for (const name of names) {
		const chain = featChain(name)?.chain;
		if (chain) counts.set(chain, (counts.get(chain) ?? 0) + 1);
	}
	const [best] = [...counts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	return best?.[0] ?? "";
}

/**
 * A feat's name inside a band labelled with its chain: the step ("Mastery") for a feat of that chain, else the name.
 * @param {string} name
 * @param {string} chain From bandChain.
 * @returns {string}
 */
export function nameInChain(name, chain) {
	return chain && featChain(name)?.chain === chain ? name.slice(chain.length).trim() : name;
}
