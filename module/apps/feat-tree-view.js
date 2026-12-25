/**
 * The feat tree view (M164): one feat tree at a time as bands of chains, with a detail panel for the feat selected.
 * The builder's Feats step draws it (templates/apps/feat-tree.hbs), and so does M165's window (FeatTreeApp), so nothing here reaches
 * into the builder: it takes the same rows the feat table shows, so the two views can't disagree about what's
 * available, and the graph read once from the catalog (module/rules/feat-tree.js).
 *
 * `featTreeContext` is what the template needs. `drawConnectors` and `activateFeatTree` work on the drawn tree in
 * place: the lines between nodes, measured from the nodes' own boxes, and the path a hovered or focused node rests on.
 */

import { FEAT_TREES } from "../config.js";
import { t } from "../i18n.js";
import { bandChain, featPath, layoutFeatTree, nameInChain, nodeState } from "../rules/feat-tree.js";
import { featKey } from "../rules/prerequisites.js";
import { MARTIAL_ARTS_STYLES, STYLES_PAGE, martialArtsStyle, styleReadout, styleSteps } from "../rules/martial-arts-styles.js";
import { featTreeLabel } from "../sheets/feat-labels.js";
import { templatePath } from "../system-id.js";
import { featShown } from "./agent-builder/feat-sort.js";

/** The view's template, registered as a partial: the builder's Feats step draws it, and so does M165's window. */
export const FEAT_TREE_PARTIALS = Object.freeze({ "spycraft-feat-tree": templatePath("apps/feat-tree.hbs") });

/** Each state's icon, style and all, so colour isn't the only sign of it: an open ring for a feat that can be taken. */
const STATE_ICONS = Object.freeze({
	taken: "fa-solid fa-circle-check",
	available: "fa-regular fa-circle",
	unknown: "fa-regular fa-circle-question",
	locked: "fa-solid fa-lock"
});

/**
 * Each prerequisite term's mark in the detail panel, by its status from checkPrerequisites; a plain term, with no agent
 * to test it against (M165's window), has a bare marker.
 */
const TERM_ICONS = Object.freeze({ met: "fa-solid fa-check", unmet: "fa-solid fa-xmark", unknown: "fa-solid fa-question", plain: "fa-solid fa-angle-right" });

/** A node's state with no agent to test it against (featTreeContext's `plain`). */
const PLAIN = "plain";

/** The tree shown when none is chosen. */
const DEFAULT_FEAT_TREE = "basicCombat";

/**
 * @typedef {object} FeatTreeRow  A feat table row (featsContext), with what the tree reads of it.
 * @property {string} uuid
 * @property {string} name
 * @property {string} tree
 * @property {boolean} met
 * @property {boolean} [unknown]   Met, but with terms the sheet can't check.
 * @property {boolean} [taken]
 * @property {string} [heldId]     The draft item that holds it, which the Selected button puts back.
 * @property {string} [againHint]  Set when another copy may be taken.
 * @property {{text: string, status: "met"|"unmet"|"unknown"}[]} [terms]
 */

/**
 * What the feat tree template draws for one tree.
 * @param {object} options
 * @param {FeatTreeRow[]} options.rows       Every feat the catalog offers.
 * @param {import("../rules/feat-tree.js").FeatGraph} options.graph  Keyed by the rows' uuids.
 * @param {string} options.tree              The tree shown, a FEAT_TREES key.
 * @param {{search?: string, available?: boolean}} [options.filter]  Nodes that don't match are dimmed, never hidden.
 * @param {string} [options.selected]        The uuid of the feat in the detail panel.
 * @param {string} [options.idPrefix]        Makes the requirement lines' ids unique in the page.
 * @param {string[]} [options.slotTrees]     Trees an open bonus feat pick takes: their tabs get a mark, and their feats
 *                                           that can be taken a Bonus tag.
 * @param {boolean} [options.plain]          No agent to test the feats against (M165's window with none): every node is
 *                                           plain, with no state, and each tab counts its feats.
 * @param {boolean} [options.draggable]      Nodes drag as their feats (M165's window), to drop on a sheet.
 * @param {string} [options.style]           A martial arts style (p189; module/rules/martial-arts-styles.js) to mark:
 *                                           its four feats carry their step, and the panel lists them in order with
 *                                           the agent's progress. A suggestion only: it changes nothing a feat needs.
 * @returns {object}
 */
export function featTreeContext({ rows, graph, tree, filter = {}, selected = "", idPrefix = "spycraft-feat-tree", slotTrees = [], plain = false, draggable = false, style = "" }) {
	const slots = new Set(plain ? [] : slotTrees);
	const byUuid = new Map(rows.map((row) => [row.uuid, row]));
	const state = (row) => (plain ? PLAIN : nodeState({ met: row.met, unknown: row.unknown, taken: row.taken }));
	const stateLabel = (current) => (current === PLAIN ? "" : t(`spycraft.featTree.states.${current}`));
	const readout = styleReadout(style, rows, { plain });
	const styleLabel = readout ? t(`spycraft.martialArts.styles.${readout.key}`) : "";
	const stepOf = styleSteps(style);
	const dimFilter = { search: filter.search ?? "", available: Boolean(filter.available), tree: "" };
	let index = 0;

	/** A node's own words and marks. `chain` is its band's chain, which its shown name leaves out. */
	const node = (id, place = {}, chain = "") => {
		const row = byUuid.get(id);
		const entry = graph.nodes.get(id);
		if (!row || !entry) return null;
		const status = new Map((row.terms ?? []).map((term) => [term.text, term.status]));
		const current = state(row);
		const path = featPath(graph, id);
		const gates = entry.gates.map((text) => ({ text, unmet: status.get(text) === "unmet" }));
		const bonus = !place.stub && slots.has(entry.tree) && ["available", "unknown"].includes(current);
		const step = stepOf.get(featKey(row.name)) ?? 0;
		const stepWords = step ? `. ${t("spycraft.martialArts.stepOf", { style: styleLabel, step, total: readout.total })}` : "";
		return {
			uuid: id,
			name: row.name,
			shownName: place.stub ? row.name : nameInChain(row.name, chain),
			bonus,
			tree: entry.tree,
			state: current,
			icon: STATE_ICONS[current] ?? "",
			step,
			label: `${row.name}${place.stub ? ` (${featTreeLabel(entry.tree)})` : ""}${current === PLAIN ? "" : `: ${stateLabel(current)}`}${bonus ? `. ${t("spycraft.featTree.bonusHint")}` : ""}${stepWords}`,
			draggable,
			gates,
			hasGates: gates.length > 0,
			lineId: `${idPrefix}-line-${index++}`,
			col: (place.col ?? 0) + 1,
			row: (place.row ?? 0) + 1,
			stub: Boolean(place.stub),
			fromLabel: place.stub ? t("spycraft.featTree.from", { tree: featTreeLabel(entry.tree) }) : "",
			selected: id === selected,
			met: row.met,
			taken: Boolean(row.taken),
			dim: !featShown({ name: row.name, tree: "", met: row.met, taken: Boolean(row.taken) }, dimFilter),
			path: [id, ...path.needs, ...path.opens].join(" ")
		};
	};

	const layout = layoutFeatTree(graph, tree);
	const bands = layout.bands.map((band) => {
		const chain = bandChain(band.nodes.filter((place) => !place.stub).map((place) => graph.nodes.get(place.id)?.name ?? ""));
		const nodes = band.nodes.map((place) => node(place.id, place, chain)).filter(Boolean);
		const stateOf = new Map(nodes.map((entry) => [entry.uuid, entry.state]));
		return {
			cols: band.cols,
			rows: band.rows,
			chain,
			nodes,
			// A link is lit once the feat it comes from is taken, and faint while the feat it leads to is still locked.
			edges: JSON.stringify(band.edges.map(({ from, to, alt }) => ({
				from, to, alt,
				kind: stateOf.get(from) === "taken" ? "lit" : stateOf.get(to) === "locked" ? "locked" : "open"
			})))
		};
	});
	const loose = layout.loose.map((id) => node(id)).filter(Boolean);

	const tabs = FEAT_TREES.map((key) => {
		const own = rows.filter((row) => row.tree === key);
		const taken = own.filter((row) => row.taken).length;
		const open = own.filter((row) => ["available", "unknown"].includes(state(row))).length;
		return {
			key,
			label: featTreeLabel(key),
			active: key === tree,
			taken,
			open,
			// Taken of the tree's feats, as the sheet counts "taken of allowed"; the hint says how many more are open (F-171).
			count: plain ? `${own.length}` : `${taken}/${own.length}`,
			slot: slots.has(key),
			tooltip: plain ? t("spycraft.featTree.tabFeats", { count: own.length })
				: `${t("spycraft.featTree.tabCounts", { taken, total: own.length, open })}${slots.has(key) ? `. ${t("spycraft.featTree.slotTab")}` : ""}`
		};
	});

	return {
		tree, treeLabel: featTreeLabel(tree), tabs, bands, loose, plain,
		style: readout ? styleContext(readout, styleLabel, rows, tree, stateLabel) : null,
		detail: detailContext(byUuid, graph, selected, state, stateLabel), empty: !bands.length && !loose.length
	};
}

/**
 * The detail panel's data for the feat selected: its terms, marked, and the feats it rests on and opens.
 * The description is the caller's to enrich.
 * @returns {object|null}
 */
function detailContext(byUuid, graph, selected, state, stateLabel) {
	const row = byUuid.get(selected);
	const entry = graph.nodes.get(selected);
	if (!row || !entry) return null;
	const link = (id) => {
		const other = byUuid.get(id);
		if (!other) return null;
		const linkState = state(other);
		return { uuid: id, name: other.name, tree: other.tree, treeLabel: featTreeLabel(other.tree), elsewhere: other.tree !== entry.tree,
			state: linkState, icon: STATE_ICONS[linkState] ?? TERM_ICONS.plain, stateLabel: stateLabel(linkState) };
	};
	const detailState = state(row);
	return {
		uuid: selected,
		name: row.name,
		tree: entry.tree,
		treeLabel: featTreeLabel(entry.tree),
		state: detailState,
		icon: STATE_ICONS[detailState] ?? "",
		stateLabel: stateLabel(detailState),
		terms: (row.terms ?? []).map(({ text, status }) => ({
			text, status, icon: TERM_ICONS[status] ?? TERM_ICONS.plain, label: status === PLAIN ? "" : t(`spycraft.featTree.terms.${status}`)
		})),
		needs: entry.parents.map(link).filter(Boolean),
		opens: entry.children.map(link).filter(Boolean),
		taken: Boolean(row.taken),
		heldId: row.heldId ?? "",
		againHint: row.againHint ?? ""
	};
}

/**
 * The panel's lines for the martial arts style chosen (p189): its feats in the order to learn them, each a link to its
 * node marked as the node is, and a line on how far along the agent is.
 * @param {NonNullable<ReturnType<typeof styleReadout>>} readout
 * @param {string} label The style's name.
 * @param {FeatTreeRow[]} rows
 * @param {string} tree The tree shown.
 * @param {(state: string) => string} stateLabel
 * @returns {{key: string, label: string, summary: string, steps: object[]}}
 */
function styleContext(readout, label, rows, tree, stateLabel) {
	const byName = new Map(rows.map((row) => [featKey(row.name), row]));
	const steps = readout.steps.flatMap((entry) => {
		const row = byName.get(featKey(entry.name));
		if (!row) return [];
		const name = entry.option ? t("spycraft.martialArts.featWith", { name: row.name, option: t(`spycraft.attributesAbbr.${entry.option}`) }) : row.name;
		return [{
			uuid: row.uuid,
			name: t("spycraft.martialArts.stepName", { step: entry.step, name }),
			step: entry.step,
			next: entry.next,
			tree: row.tree,
			treeLabel: featTreeLabel(row.tree),
			elsewhere: row.tree !== tree,
			state: entry.state,
			icon: STATE_ICONS[entry.state] ?? TERM_ICONS.plain,
			stateLabel: stateLabel(entry.state)
		}];
	});
	const next = readout.steps.find((entry) => entry.next);
	// The next step's state names the line: available, unknown, locked or missing.
	const progress = next?.state ?? (readout.held === readout.total ? "complete" : "plain");
	const summary = t(`spycraft.martialArts.progress.${progress}`, { held: readout.held, total: readout.total, name: next?.name ?? "", page: STYLES_PAGE });
	return { key: readout.key, label, heading: t("spycraft.martialArts.steps", { style: label }), summary, steps };
}

/**
 * The martial arts style select's options (p189), for both hosts' filter bars: no style first, then the ten.
 * @returns {{value: string, label: string}[]}
 */
export const styleOptions = () => [
	{ value: "", label: t("spycraft.martialArts.none") },
	...MARTIAL_ARTS_STYLES.map((style) => ({ value: style.key, label: t(`spycraft.martialArts.styles.${style.key}`) }))
];

/**
 * A style's key as a filter keeps it: one of the ten, or blank.
 * @param {unknown} key
 * @returns {string}
 */
export const shownStyle = (key) => martialArtsStyle(String(key ?? ""))?.key ?? "";

/** A band's edges, as featTreeContext wrote them in its `data-edges`. */
function parseEdges(text) {
	try {
		return JSON.parse(text || "[]");
	} catch {
		return [];
	}
}

/** The namespace the connectors are drawn in. */
const SVG = "http://www.w3.org/2000/svg";

/**
 * Draw each band's connectors: one curved path per edge, from the parent's right middle to the child's left middle,
 * measured from the nodes as they're laid out now. Call again whenever the nodes may have moved. Every band is
 * cleared, then every band measured, then every band drawn, so the bands cost one layout together, not two each.
 * @param {HTMLElement} root The tree, or anything holding it.
 */
function drawConnectors(root) {
	const bands = [...root.querySelectorAll(".spycraft-feat-tree__grid")]
		.map((band) => ({ band, svg: band.querySelector(".spycraft-feat-tree__links") }))
		.filter(({ svg }) => svg);
	// Measured with the drawing out of the way: the grid's scroll size counts it, and an SVG with no size is 300px
	// wide, which would hold a narrow band wider than its column. The SVG stands apart from the grid's flow, so the
	// nodes' places don't depend on it. The old paths go too: drawn past an SVG of no size (overflow: visible), they
	// would still count towards the grid's scroll size.
	for (const { svg } of bands) {
		svg.setAttribute("width", 0);
		svg.setAttribute("height", 0);
		svg.replaceChildren();
	}
	const drawn = bands.map(({ band, svg }) => {
		const nodes = new Map([...band.querySelectorAll("[data-feat-node]")].map((element) => [element.dataset.uuid, element]));
		const paths = parseEdges(band.dataset.edges).flatMap(({ from, to, alt, kind = "open" }) => {
			const a = nodes.get(from);
			const b = nodes.get(to);
			if (!a || !b) return [];
			// Offsets are from the grid, its nodes' offset parent, so a scrolled band draws the same.
			const x1 = a.offsetLeft + a.offsetWidth;
			const y1 = a.offsetTop + (a.offsetHeight / 2);
			const x2 = b.offsetLeft;
			const y2 = b.offsetTop + (b.offsetHeight / 2);
			// A smooth S from end to end, its bend halfway across the gap, to suit the pills' round ends.
			const bend = (x2 - x1) / 2;
			return [{ from, to, alt, kind, d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}` }];
		});
		return { svg, width: band.scrollWidth, height: band.scrollHeight, paths };
	});
	for (const { svg, width, height, paths } of drawn) {
		svg.setAttribute("width", width);
		svg.setAttribute("height", height);
		svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
		svg.replaceChildren(...paths.map(({ from, to, alt, kind, d }) => {
			const path = document.createElementNS(SVG, "path");
			path.setAttribute("d", d);
			path.setAttribute("class", `spycraft-feat-tree__link spycraft-feat-tree__link--${kind}${alt ? " spycraft-feat-tree__link--alt" : ""}`);
			path.dataset.from = from;
			path.dataset.to = to;
			return path;
		}));
	}
}

/**
 * Mark the path of one node: every feat it rests on and opens, and the links between them. Everything else dims.
 * @param {HTMLElement} tree The `.spycraft-feat-tree` element.
 * @param {HTMLElement|null} node The node, or null to clear.
 */
function trace(tree, node) {
	const ids = new Set(node?.dataset.path?.split(" ").filter(Boolean) ?? []);
	tree.classList.toggle("is-tracing", ids.size > 0);
	for (const element of tree.querySelectorAll("[data-feat-node]")) element.classList.toggle("is-traced", ids.has(element.dataset.uuid));
	for (const path of tree.querySelectorAll(".spycraft-feat-tree__link")) {
		path.classList.toggle("is-traced", ids.has(path.dataset.from) && ids.has(path.dataset.to));
	}
}

/**
 * Wire a drawn tree: its connectors, redrawn when its box changes size, and tracing on hover and focus, all in place.
 * @param {HTMLElement} root What holds the tree.
 * @returns {() => void} Stops watching; call before the next render and on close.
 */
export function activateFeatTree(root) {
	const tree = root.querySelector(".spycraft-feat-tree");
	if (!tree) return () => {};
	drawConnectors(tree);
	const observer = new ResizeObserver(() => drawConnectors(tree));
	observer.observe(tree);
	for (const grid of tree.querySelectorAll(".spycraft-feat-tree__grid")) observer.observe(grid);
	// A font arriving late moves the nodes without resizing the tree's box; once they're all in, there's none to wait for.
	if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(() => tree.isConnected && drawConnectors(tree));
	const enter = (event) => {
		const node = event.target.closest?.("[data-feat-node]");
		if (node && tree.contains(node)) trace(tree, node);
	};
	const leave = (event) => {
		const next = event.relatedTarget?.closest?.("[data-feat-node]");
		trace(tree, next && tree.contains(next) ? next : null);
	};
	tree.addEventListener("pointerover", enter);
	tree.addEventListener("pointerout", leave);
	tree.addEventListener("focusin", enter);
	tree.addEventListener("focusout", leave);
	return () => {
		observer.disconnect();
		tree.removeEventListener("pointerover", enter);
		tree.removeEventListener("pointerout", leave);
		tree.removeEventListener("focusin", enter);
		tree.removeEventListener("focusout", leave);
	};
}

/**
 * Dim the nodes that don't match the search or the "only available" tick, in place, as the table hides rows.
 * @param {HTMLElement} root
 * @param {{search?: string, available?: boolean}} filter
 */
export function dimFeatNodes(root, filter) {
	const dimFilter = { search: filter.search ?? "", available: Boolean(filter.available), tree: "" };
	for (const element of root.querySelectorAll("[data-feat-node]")) {
		const { name, met, taken } = element.dataset;
		element.toggleAttribute("data-dim", !featShown({ name, tree: "", met: met === "true", taken: taken === "true" }, dimFilter));
	}
}

/**
 * The tree's sideways scroll, to put back after a render redraws it. Bands never scroll; only the whole tree does, in a
 * window dragged narrower than its widest chain.
 * @param {HTMLElement} root
 * @returns {() => void} Puts the scroll back.
 */
function rememberTreeScroll(root) {
	const left = root.querySelector(".spycraft-feat-tree__main")?.scrollLeft ?? 0;
	return () => {
		const main = root.querySelector(".spycraft-feat-tree__main");
		if (main) main.scrollLeft = left;
	};
}

/**
 * Redraw a window's tree with its sideways scroll kept, and give a control in it focus back without scrolling to it.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {() => Promise<unknown>} render Redraws the window's tree.
 * @param {string} selector The control that had focus.
 * @param {{switching?: boolean}} [options] `switching`: another tree is shown, so no scroll is kept and the control is
 *   scrolled to.
 */
export async function redrawTree(app, render, selector, { switching = false } = {}) {
	const restore = switching ? () => {} : rememberTreeScroll(app.element);
	await render();
	restore();
	app.element.querySelector(selector)?.focus({ preventScroll: !switching });
}

/**
 * Redraw a window on a picked feat node and give the node focus back, where the keyboard left it: the builder's tree
 * view and the feat tree window. Within one tree the sideways scroll is kept and focus doesn't scroll; a node that
 * switched trees is scrolled to.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {string} uuid The node's feat.
 * @param {boolean} switching Whether the pick shows another tree.
 * @param {() => Promise<unknown>} render Redraws the window's tree.
 */
export async function showFeatNode(app, uuid, switching, render) {
	await redrawTree(app, render, `.spycraft-feat-tree [data-feat-node][data-uuid="${CSS.escape(uuid)}"]`, { switching });
}

/** The tree first shown: the one chosen, else the first an open bonus slot takes, else Basic Combat. */
export function shownFeatTree(chosen, openSlots = []) {
	if (FEAT_TREES.includes(chosen)) return chosen;
	return openSlots.flatMap((slot) => slot.trees ?? []).find((tree) => FEAT_TREES.includes(tree)) ?? DEFAULT_FEAT_TREE;
}
