/**
 * M164: the feat tree view's context (module/apps/feat-tree-view.js), built from the same rows as the builder's feat
 * table. Localization is stubbed to echo its keys, so the test reads which words were asked for.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { featGraph } from "../../module/rules/feat-tree.js";
import { parsePrerequisites } from "../../module/rules/prerequisites.js";

let view;
beforeAll(async () => {
	vi.stubGlobal("game", {
		i18n: {
			lang: "en",
			localize: (key) => key,
			format: (key, data) => `${key} ${JSON.stringify(data)}`
		}
	});
	view = await import("../../module/apps/feat-tree-view.js");
});

const FEATS = [
	["u:kick", "Kick Basics", "unarmedCombat", "Str 13"],
	["u:kick2", "Kick Mastery", "unarmedCombat", "Kick Basics, BAB +3"],
	["c:fly", "Flying Kick", "chase", "Kick Basics, Acrobatics 4"],
	["c:fly2", "Flying Kick Mastery", "chase", "Flying Kick"],
	["c:loose", "Lone Runner", "chase", ""]
];
const GRAPH = featGraph(FEATS.map(([id, name, tree, text]) => ({ id, name, tree, requirements: parsePrerequisites(text) })));

/** Rows as featsContext makes them: Kick Basics taken, Flying Kick met, its Mastery locked. */
const ROWS = [
	{ uuid: "u:kick", name: "Kick Basics", tree: "unarmedCombat", met: true, taken: true, heldId: "held1", terms: [{ text: "Str 13", status: "met" }] },
	{ uuid: "u:kick2", name: "Kick Mastery", tree: "unarmedCombat", met: false, terms: [{ text: "Kick Basics", status: "met" }, { text: "BAB +3", status: "unmet" }] },
	{ uuid: "c:fly", name: "Flying Kick", tree: "chase", met: true, terms: [{ text: "Kick Basics", status: "met" }, { text: "Acrobatics 4", status: "met" }] },
	{ uuid: "c:fly2", name: "Flying Kick Mastery", tree: "chase", met: false, terms: [{ text: "Flying Kick", status: "unmet" }] },
	{ uuid: "c:loose", name: "Lone Runner", tree: "chase", met: true, unknown: true, terms: [] }
];

describe("featTreeContext", () => {
	it("draws the tree's band with the other tree's parent as a stub, and loose feats under it", () => {
		const context = view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "chase" });
		expect(context.bands).toHaveLength(1);
		const [band] = context.bands;
		expect(band.nodes.map((node) => [node.name, node.col, node.row, node.stub])).toEqual([
			["Kick Basics", 1, 1, true], ["Flying Kick", 2, 1, false], ["Flying Kick Mastery", 3, 1, false]
		]);
		expect(band.nodes[0].fromLabel).toContain("spycraft.featTree.from");
		expect(JSON.parse(band.edges)).toEqual([
			{ from: "u:kick", to: "c:fly", alt: false, kind: "lit" }, { from: "c:fly", to: "c:fly2", alt: false, kind: "locked" }
		]);
		expect(context.loose.map((node) => node.name)).toEqual(["Lone Runner"]);
	});

	it("marks each node's state and icon, and its unmet requirements", () => {
		const { bands, loose } = view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "chase" });
		const byName = Object.fromEntries([...bands[0].nodes, ...loose].map((node) => [node.name, node]));
		expect(byName["Kick Basics"]).toMatchObject({ state: "taken", icon: "fa-solid fa-circle-check" });
		expect(byName["Flying Kick"]).toMatchObject({ state: "available", icon: "fa-regular fa-circle", gates: [{ text: "Acrobatics 4", unmet: false }] });
		expect(byName["Flying Kick Mastery"]).toMatchObject({ state: "locked", icon: "fa-solid fa-lock" });
		expect(byName["Lone Runner"]).toMatchObject({ state: "unknown", icon: "fa-regular fa-circle-question" });
		// A node's path is itself, what it rests on and what it opens.
		expect(byName["Flying Kick"].path.split(" ").sort()).toEqual(["c:fly", "c:fly2", "u:kick"]);
		const ids = [...bands[0].nodes, ...loose].map((node) => node.lineId);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("dims what the search and the available tick leave out, without hiding it", () => {
		const { bands } = view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "chase", filter: { search: "mastery", available: false } });
		expect(bands[0].nodes.map((node) => node.dim)).toEqual([true, true, false]);
		const available = view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "chase", filter: { available: true } });
		expect(available.bands[0].nodes.map((node) => node.dim)).toEqual([true, false, true]);
	});

	it("counts each tree's feats taken and open on its tab", () => {
		const { tabs } = view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "chase" });
		expect(tabs.find((tab) => tab.key === "chase")).toMatchObject({ active: true, taken: 0, open: 2 });
		expect(tabs.find((tab) => tab.key === "unarmedCombat")).toMatchObject({ active: false, taken: 1, open: 0 });
		expect(tabs).toHaveLength(13);
	});

	it("fills the detail panel with every term marked and both directions", () => {
		const { detail } = view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "unarmedCombat", selected: "u:kick2" });
		expect(detail.terms.map(({ text, status, icon }) => [text, status, icon])).toEqual([["Kick Basics", "met", "fa-solid fa-check"], ["BAB +3", "unmet", "fa-solid fa-xmark"]]);
		expect(detail.needs.map((link) => link.name)).toEqual(["Kick Basics"]);
		const kick = view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "unarmedCombat", selected: "u:kick" }).detail;
		expect(kick).toMatchObject({ taken: true, heldId: "held1" });
		expect(kick.opens.map((link) => [link.name, link.elsewhere])).toEqual([["Kick Mastery", false], ["Flying Kick", true]]);
		expect(view.featTreeContext({ rows: ROWS, graph: GRAPH, tree: "chase" }).detail).toBeNull();
	});
});

describe("featTreeContext's chains, links and bonus picks", () => {
	const CHAIN = [
		["u:b", "Kick Basics", "unarmedCombat", ""],
		["u:m", "Kick Moves", "unarmedCombat", "Kick Basics"],
		["u:s", "Kick Supremacy", "unarmedCombat", "Kick Moves"]
	];
	const graph = featGraph(CHAIN.map(([id, name, tree, text]) => ({ id, name, tree, requirements: parsePrerequisites(text) })));
	const rows = [
		{ uuid: "u:b", name: "Kick Basics", tree: "unarmedCombat", met: true, taken: true },
		{ uuid: "u:m", name: "Kick Moves", tree: "unarmedCombat", met: true },
		{ uuid: "u:s", name: "Kick Supremacy", tree: "unarmedCombat", met: false }
	];

	it("labels a chain's band once and names its feats by their step, keeping the full name for search and speech", () => {
		const [band] = view.featTreeContext({ rows, graph, tree: "unarmedCombat" }).bands;
		expect(band.chain).toBe("Kick");
		expect(band.nodes.map((node) => node.shownName)).toEqual(["Basics", "Moves", "Supremacy"]);
		expect(band.nodes[1].name).toBe("Kick Moves");
		expect(band.nodes[1].label).toContain("Kick Moves");
	});

	it("lights a link from a feat taken and fades one into a locked feat", () => {
		const [band] = view.featTreeContext({ rows, graph, tree: "unarmedCombat" }).bands;
		expect(JSON.parse(band.edges).map((edge) => edge.kind)).toEqual(["lit", "locked"]);
	});

	it("marks the tabs and the feats an open bonus pick can take", () => {
		const context = view.featTreeContext({ rows, graph, tree: "unarmedCombat", slotTrees: ["unarmedCombat"] });
		expect(context.tabs.find((tab) => tab.key === "unarmedCombat").slot).toBe(true);
		expect(context.tabs.find((tab) => tab.key === "chase").slot).toBe(false);
		// Only a feat that can be taken now: not one taken, not one locked.
		expect(context.bands[0].nodes.map((node) => node.bonus)).toEqual([false, true, false]);
		expect(context.bands[0].nodes[1].label).toContain("spycraft.featTree.bonusHint");
		expect(view.featTreeContext({ rows, graph, tree: "unarmedCombat" }).bands[0].nodes.some((node) => node.bonus)).toBe(false);
	});
});

describe("shownFeatTree", () => {
	it("shows the tree chosen, else one an open bonus slot takes, else Basic Combat", () => {
		expect(view.shownFeatTree("chase", [{ trees: ["gear"] }])).toBe("chase");
		expect(view.shownFeatTree("", [{ trees: ["gear"] }])).toBe("gear");
		expect(view.shownFeatTree("", [])).toBe("basicCombat");
	});
});

describe("featTreeContext with no agent (M165's window)", () => {
	const plainRows = FEATS.map(([uuid, name, tree, text]) => ({ uuid, name, tree, met: true, unknown: false, taken: false,
		terms: parsePrerequisites(text).map((term) => ({ text: term.text, status: "plain" })) }));

	it("draws every node plain, with no state or icon, and counts each tab's feats", () => {
		const context = view.featTreeContext({ rows: plainRows, graph: GRAPH, tree: "chase", plain: true, slotTrees: ["chase"] });
		const nodes = [...context.bands[0].nodes, ...context.loose];
		expect(context.plain).toBe(true);
		expect(nodes.map((node) => [node.state, node.icon, node.bonus])).toEqual(Array.from({ length: 4 }, () => ["plain", "", false]));
		expect(nodes.find((node) => node.name === "Flying Kick").label).toBe("Flying Kick");
		expect(nodes.find((node) => node.stub).label).toBe("Kick Basics (spycraft.featTrees.unarmedCombat)");
		expect(context.tabs.find((tab) => tab.key === "chase")).toMatchObject({ count: "3", slot: false });
		expect(context.tabs.find((tab) => tab.key === "chase").tooltip).toContain("spycraft.featTree.tabFeats");
		expect(JSON.parse(context.bands[0].edges).map((edge) => edge.kind)).toEqual(["open", "open"]);
	});

	it("lists a plain feat's terms unmarked in the panel", () => {
		const { detail } = view.featTreeContext({ rows: plainRows, graph: GRAPH, tree: "chase", selected: "c:fly", plain: true });
		expect(detail).toMatchObject({ state: "plain", icon: "", stateLabel: "" });
		expect(detail.terms.map(({ text, status, label }) => [text, status, label])).toEqual([["Kick Basics", "plain", ""], ["Acrobatics 4", "plain", ""]]);
		expect(detail.needs.map((link) => [link.name, link.stateLabel])).toEqual([["Kick Basics", ""]]);
	});

	it("makes its nodes draggable only when asked", () => {
		const drawn = (draggable) => view.featTreeContext({ rows: plainRows, graph: GRAPH, tree: "chase", plain: true, draggable }).bands[0].nodes;
		expect(drawn(true).every((node) => node.draggable)).toBe(true);
		expect(drawn(false).some((node) => node.draggable)).toBe(false);
	});
});

describe("a martial arts style marked in the tree (p189)", () => {
	// Savate, cut to a tree of its own feats: two Unarmed Combat feats, then two Melee Combat ones.
	const feats = [
		["u:kick", "Kicking Basics", "unarmedCombat", ""],
		["u:roll", "Rolling Moves", "unarmedCombat", "BAB +3"],
		["m:fence", "Fencing Basics", "meleeCombat", ""],
		["m:duel", "Dueling Basics", "meleeCombat", ""],
		["u:other", "Brawling Basics", "unarmedCombat", ""]
	];
	const graph = featGraph(feats.map(([id, name, tree, text]) => ({ id, name, tree, requirements: parsePrerequisites(text) })));
	const rows = [
		{ uuid: "u:kick", name: "Kicking Basics", tree: "unarmedCombat", met: true, taken: true, terms: [] },
		{ uuid: "u:roll", name: "Rolling Moves", tree: "unarmedCombat", met: false, terms: [{ text: "BAB +3", status: "unmet" }] },
		{ uuid: "m:fence", name: "Fencing Basics", tree: "meleeCombat", met: true, terms: [] },
		{ uuid: "m:duel", name: "Dueling Basics", tree: "meleeCombat", met: true, terms: [] },
		{ uuid: "u:other", name: "Brawling Basics", tree: "unarmedCombat", met: true, terms: [] }
	];
	const nodesOf = (context) => [...context.bands.flatMap((band) => band.nodes), ...context.loose];

	it("gives each of the style's feats its step, and the others none", () => {
		const context = view.featTreeContext({ rows, graph, tree: "unarmedCombat", style: "savate" });
		expect(Object.fromEntries(nodesOf(context).map((node) => [node.name, node.step]))).toEqual({ "Kicking Basics": 1, "Rolling Moves": 2, "Brawling Basics": 0 });
		expect(nodesOf(context).find((node) => node.name === "Rolling Moves").label).toContain("spycraft.martialArts.stepOf");
		expect(nodesOf(context).find((node) => node.name === "Brawling Basics").label).not.toContain("spycraft.martialArts");
		const melee = view.featTreeContext({ rows, graph, tree: "meleeCombat", style: "savate" });
		expect(Object.fromEntries(nodesOf(melee).map((node) => [node.name, node.step]))).toEqual({ "Fencing Basics": 3, "Dueling Basics": 4 });
	});

	it("lists the steps in order in the panel, each a link marked as its node is, with the progress in words", () => {
		const { style } = view.featTreeContext({ rows, graph, tree: "unarmedCombat", style: "savate" });
		expect(style.key).toBe("savate");
		expect(style.steps.map((step) => [step.uuid, step.step, step.state, step.next, step.elsewhere])).toEqual([
			["u:kick", 1, "taken", false, false], ["u:roll", 2, "locked", true, false], ["m:fence", 3, "available", false, true], ["m:duel", 4, "available", false, true]
		]);
		expect(style.steps[0].icon).toBe("fa-solid fa-circle-check");
		expect(style.steps[1].name).toContain("spycraft.martialArts.stepName");
		// One of four held; the next one's prerequisites aren't met.
		expect(style.summary).toContain("spycraft.martialArts.progress.locked");
		expect(style.summary).toContain('"held":1');
		expect(style.summary).toContain('"name":"Rolling Moves"');
		const ready = view.featTreeContext({ rows: rows.map((row) => ({ ...row, met: true })), graph, tree: "unarmedCombat", style: "savate" });
		expect(ready.style.summary).toContain("spycraft.martialArts.progress.available");
		const done = view.featTreeContext({ rows: rows.map((row) => ({ ...row, taken: true })), graph, tree: "unarmedCombat", style: "savate" });
		expect(done.style.summary).toContain("spycraft.martialArts.progress.complete");
	});

	it("names Martial Arts with the attribute the style takes it with", () => {
		const karate = [{ uuid: "u:ma", name: "Martial Arts", tree: "unarmedCombat", met: true, terms: [] }];
		const karateGraph = featGraph([{ id: "u:ma", name: "Martial Arts", tree: "unarmedCombat", requirements: [] }]);
		const { style } = view.featTreeContext({ rows: karate, graph: karateGraph, tree: "unarmedCombat", style: "karate" });
		// The steps the catalog lacks aren't listed; the one it has names its attribute.
		expect(style.steps).toHaveLength(1);
		expect(style.steps[0].name).toContain("spycraft.attributesAbbr.str");
	});

	it("marks nothing with no style, and changes no node's state or what may be taken", () => {
		const none = view.featTreeContext({ rows, graph, tree: "unarmedCombat" });
		const marked = view.featTreeContext({ rows, graph, tree: "unarmedCombat", style: "savate" });
		expect(none.style).toBeNull();
		expect(view.featTreeContext({ rows, graph, tree: "unarmedCombat", style: "no such style" }).style).toBeNull();
		expect(nodesOf(none).every((node) => node.step === 0)).toBe(true);
		const facts = (context) => nodesOf(context).map(({ name, state, met, taken, dim }) => ({ name, state, met, taken, dim }));
		expect(facts(marked)).toEqual(facts(none));
	});

	it("draws a plain tree's style with no progress", () => {
		const { style } = view.featTreeContext({ rows, graph, tree: "unarmedCombat", style: "savate", plain: true });
		expect(style.steps.map((step) => [step.state, step.next, step.stateLabel])).toEqual(Array.from({ length: 4 }, () => ["plain", false, ""]));
		expect(style.summary).toContain("spycraft.martialArts.progress.plain");
	});

	it("offers the ten styles after none, and keeps only a real style's key", () => {
		const options = view.styleOptions();
		expect(options).toHaveLength(11);
		expect(options[0]).toEqual({ value: "", label: "spycraft.martialArts.none" });
		expect(options[1]).toEqual({ value: "aikido", label: "spycraft.martialArts.styles.aikido" });
		expect(view.shownStyle("savate")).toBe("savate");
		expect(view.shownStyle("nope")).toBe("");
		expect(view.shownStyle(undefined)).toBe("");
	});
});
