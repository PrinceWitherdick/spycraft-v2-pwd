/**
 * The feat tree view (M164): the builder's Feats step drawn as one feat tree at a time, with taking and putting back
 * from its detail panel, stubs that switch tree, connectors drawn for every link, and the view remembered per player.
 * The tree reads the feat table's own rows (featsContext), so its states are the table's.
 */
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { BUILDING, builderWindow, click, find, redraw, redrawStep, setSetting, setting } from "./helpers.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { SETTINGS } from "../../module/settings.js";

/** Show the Feats step. */
async function toFeats(builder) {
	await redraw(builder, () => click(builder, "[data-action=goStep][data-step=feats]"));
	expect(builder.step).toBe("feats");
}

/** Switch the Feats step's view. */
async function viewAs(builder, view) {
	await redrawStep(builder, () => click(builder, `[data-action=pickFeatView][data-view=${view}]`));
	if (view === "tree") await waitFor(() => builder.element.querySelector(".spycraft-feat-tree"), { message: "the tree view" });
}

/** Show one tree's tab. */
const showTree = (builder, tree) => redrawStep(builder, () => click(builder, `[data-action=pickFeatTree][data-tree=${tree}]`));

/** A node of the tree shown, by uuid. */
const nodeOf = (builder, uuid) => builder.element.querySelector(`.spycraft-feat-tree [data-feat-node][data-uuid="${CSS.escape(uuid)}"]`);

/** Select a node, filling the detail panel. */
const select = (builder, uuid) => redrawStep(builder, () => nodeOf(builder, uuid).click());

/** The detail panel. */
const panel = (builder) => find(builder, ".spycraft-feat-tree__detail");

/**
 * Every tab's tree, in order, shown one after another until `pick` finds something in it.
 * @returns {Promise<*>} What `pick` found.
 */
async function findInTrees(builder, pick) {
	for (const tab of [...builder.element.querySelectorAll("[data-action=pickFeatTree]")].map((entry) => entry.dataset.tree)) {
		await showTree(builder, tab);
		const found = pick();
		if (found) return found;
	}
	return null;
}

/** Each link drawn in the tree shown: its ends, and the length of its path. */
const drawnLinks = (builder) => [...builder.element.querySelectorAll(".spycraft-feat-tree__link")]
	.map((path) => ({ from: path.dataset.from, to: path.dataset.to, length: path.getTotalLength() }));

/** The links the tree shown lays out, from its bands' data. */
const laidLinks = (builder) => [...builder.element.querySelectorAll(".spycraft-feat-tree__grid")].flatMap((grid) => JSON.parse(grid.dataset.edges));

/**
 * A chain step to take: an available parent whose only feat link leads to a locked child that nothing else holds
 * back, so taking the parent opens it.
 */
function openableLink(builder) {
	const links = laidLinks(builder);
	return links.find(({ from, to, alt }) => {
		if (alt || links.filter((link) => link.to === to).length !== 1) return false;
		const parent = nodeOf(builder, from);
		const child = nodeOf(builder, to);
		return parent?.dataset.state === "available" && !parent.classList.contains("spycraft-feat-tree__node--stub")
			&& child?.dataset.state === "locked" && !child.querySelector(".spycraft-feat-tree__gates .spycraft-hint--bad");
	}) ?? null;
}

describe("feat tree", () => {
	it("draws a tree, takes and puts back a feat from its panel, and follows a stub (M164)", async () => {
		const before = setting(SETTINGS.featView);
		try {
			await setSetting(SETTINGS.featView, "list");
			const actor = await makeActor("agent", { system: { attributes: { str: { base: 14 }, dex: { base: 14 }, con: { base: 14 } } } });
			await giveItems(actor, "classes", "Soldier");
			await actor.update({ "system.advancement": [{ class: actor.items.find((item) => item.type === "class").id, vitality: 12, attribute: "" }] });
			AgentBuilder.open(actor);
			const builder = await builderWindow(windowId(actor));
			await toFeats(builder);
			expect(builder.element.querySelector("[data-feat-row]"), "the list first").toBeTruthy();
			await viewAs(builder, "tree");
			expect(builder.element.querySelector("[data-feat-row]")).toBe(null);
			expect(setting(SETTINGS.featView)).toBe("tree");

			// Every link of every tree is drawn, with a path that has length.
			for (const tab of [...builder.element.querySelectorAll("[data-action=pickFeatTree]")].map((entry) => entry.dataset.tree)) {
				await showTree(builder, tab);
				expect(find(builder, `[data-action=pickFeatTree][data-tree=${tab}]`).getAttribute("aria-selected")).toBe("true");
				const laid = laidLinks(builder);
				await waitFor(() => drawnLinks(builder).length === laid.length, { message: `the ${tab} links drawn` });
				for (const link of drawnLinks(builder)) expect(link.length, `${tab}: ${link.from} to ${link.to}`).toBeGreaterThan(0);
				// No band scrolls sideways, nor the tree at the window's default size: a wide chain wraps its names instead.
				const main = find(builder, ".spycraft-feat-tree__main");
				const right = main.getBoundingClientRect().right;
				for (const band of builder.element.querySelectorAll(".spycraft-feat-tree__band")) {
					expect(band.scrollWidth <= band.clientWidth + 1, `${tab}: a band scrolls sideways (${band.scrollWidth}px in ${band.clientWidth}px)`).toBe(true);
				}
				expect(main.scrollWidth <= main.clientWidth + 1, `${tab}: the tree scrolls sideways`).toBe(true);
				for (const node of builder.element.querySelectorAll(".spycraft-feat-tree [data-feat-node]")) {
					expect(node.getBoundingClientRect().right <= right + 1, `${tab}: ${node.dataset.uuid} past the tree's edge`).toBe(true);
				}
			}

			// A locked feat's panel names its unmet term.
			const locked = await findInTrees(builder, () => builder.element.querySelector(".spycraft-feat-tree [data-feat-node][data-state=locked]")?.dataset.uuid);
			expect(locked, "a locked feat").toBeTruthy();
			await select(builder, locked);
			expect(nodeOf(builder, locked).getAttribute("aria-pressed")).toBe("true");
			expect(panel(builder).querySelector("[data-status=unmet]"), "the unmet term").toBeTruthy();
			expect(panel(builder).querySelector("[data-action=addFeat]"), "Select stays offered").toBeTruthy();

			// Taking a chain's first feat marks it taken and opens its child; Selected puts it back.
			const link = await findInTrees(builder, () => openableLink(builder));
			expect(link, "a chain step to open").toBeTruthy();
			await select(builder, link.from);
			await redraw(builder, () => panel(builder).querySelector("[data-action=addFeat]").click());
			const taken = builder.draft.items.find((item) => item.type === "feat");
			expect(taken, "the feat in the draft").toBeTruthy();
			expect(nodeOf(builder, link.from).dataset.state).toBe("taken");
			expect(nodeOf(builder, link.to).dataset.state).toBe("available");
			// The owned list keeps its trash can in the tree view.
			expect(builder.element.querySelector(`[data-feat-remove="${taken._id}"]:not([hidden])`)).toBeTruthy();
			const selected = panel(builder).querySelector("[data-action=removeItem][aria-pressed=true]");
			expect(selected, "the Selected button").toBeTruthy();
			await redraw(builder, () => selected.click());
			expect(builder.draft.items.some((item) => item.type === "feat")).toBe(false);
			expect(nodeOf(builder, link.from).dataset.state).toBe("available");
			expect(nodeOf(builder, link.to).dataset.state).toBe("locked");

			// A stub switches to its own tree and selects its feat there.
			const stub = await findInTrees(builder, () => builder.element.querySelector(".spycraft-feat-tree__node--stub"));
			expect(stub, "a stub").toBeTruthy();
			const { uuid, tree } = stub.dataset;
			await redrawStep(builder, () => stub.click());
			expect(find(builder, ".spycraft-feat-tree").dataset.tree).toBe(tree);
			expect(nodeOf(builder, uuid).getAttribute("aria-pressed")).toBe("true");
			expect(nodeOf(builder, uuid).classList.contains("spycraft-feat-tree__node--stub")).toBe(false);

			// The search dims what it leaves out, in place, and hides nothing.
			const count = builder.element.querySelectorAll("[data-feat-node]").length;
			const search = find(builder, "[data-feat-filter=search]");
			search.value = "zzzz";
			search.dispatchEvent(new Event("input", { bubbles: true }));
			expect(builder.element.querySelectorAll("[data-feat-node]").length).toBe(count);
			expect(builder.element.querySelectorAll("[data-feat-node]:not([data-dim])").length).toBe(0);
			search.value = "";
			search.dispatchEvent(new Event("input", { bubbles: true }));

			// The view is the player's: a new window opens on the tree.
			await builder.close();
			AgentBuilder.open(actor);
			const again = await builderWindow(windowId(actor));
			await toFeats(again);
			expect(again.element.querySelector(".spycraft-feat-tree"), "the tree after reopening").toBeTruthy();
			await viewAs(again, "list");
			expect(again.element.querySelector("[data-feat-row]")).toBeTruthy();
			await again.close();
		} finally {
			await setSetting(SETTINGS.featView, before);
		}
	}, BUILDING);

	it("serves level mode too", async () => {
		const before = setting(SETTINGS.featView);
		try {
			await setSetting(SETTINGS.featView, "tree");
			const actor = await makeActor("agent", { name: "Smoke Tree Veteran" });
			const [soldier] = await giveItems(actor, "classes", "Soldier");
			// Level 3 brings a feat (Table 1.3).
			await actor.update({
				"system.advancement": Array.from({ length: 2 }, () => ({ class: soldier.id, vitality: 6, attribute: "" })),
				"system.xp": 6000
			});
			AgentBuilder.open(actor, { mode: "level" });
			const builder = await builderWindow(windowId(actor, "level"));
			expect(builder.steps).toContain("feats");
			await toFeats(builder);
			expect(builder.element.querySelector(".spycraft-feat-tree"), "the tree in level mode").toBeTruthy();
			const link = await findInTrees(builder, () => openableLink(builder));
			expect(link, "a chain step to open").toBeTruthy();
			await select(builder, link.from);
			await redraw(builder, () => panel(builder).querySelector("[data-action=addFeat]").click());
			expect(nodeOf(builder, link.from).dataset.state).toBe("taken");
			await builder.close();
		} finally {
			await setSetting(SETTINGS.featView, before);
		}
	}, BUILDING);
});
