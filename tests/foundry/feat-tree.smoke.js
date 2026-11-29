/**
 * The feat tree view (M164): the builder's Feats step drawn as one feat tree at a time, with taking and putting back
 * from its detail panel, stubs that switch tree, connectors drawn for every link, and the view remembered per player.
 * The tree reads the feat table's own rows (featsContext), so its states are the table's. M165's window shows the same tree on its
 * own, marked for an agent or for none, and adds feats through the agent sheet's own drop.
 */
import { describe, expect, fromPack, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { BUILDING, builderWindow, click, drop, find, redraw, redrawStep, setSetting, setting, warnedBy } from "./helpers.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { CatalogBrowser } from "../../module/apps/CatalogBrowser.js";
import { FeatTreeApp } from "../../module/apps/FeatTreeApp.js";
import { SETTINGS } from "../../module/settings.js";
import { packId } from "../../module/system-id.js";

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

/** The feat tree window, once drawn. */
const treeWindow = () => waitFor(() => (FeatTreeApp.instance?.rendered ? FeatTreeApp.instance : null), { message: "the feat tree window", timeout: 30_000 });

/** A node of the window's tree shown, by uuid or by its feat's name. */
const windowNode = (app, { uuid, name }) => app.element.querySelector(uuid
	? `.spycraft-feat-tree [data-feat-node][data-uuid="${CSS.escape(uuid)}"]`
	: `.spycraft-feat-tree [data-feat-node][data-name="${CSS.escape(name)}"]:not(.spycraft-feat-tree__node--stub)`);

/** The window's nodes in one state, stubs left out. */
const windowNodes = (app, state) => [...app.element.querySelectorAll(`.spycraft-feat-tree [data-feat-node][data-state=${state}]:not(.spycraft-feat-tree__node--stub)`)];

/** Show one of the window's trees. */
const showWindowTree = (app, tree) => redraw(app, () => click(app, `[data-action=pickFeatTree][data-tree=${tree}]`));

/** How many copies of a feat the agent holds. */
const copies = (actor, name) => actor.items.filter((item) => item.type === "feat" && item.name === name).length;

describe("feat tree window (M165)", () => {
	it("opens from the agent's sheet, marks the agent's feats, adds and drags feats, and keeps up", async () => {
		const actor = await makeActor("agent", { system: { attributes: { str: { base: 14 }, dex: { base: 14 }, con: { base: 14 } } } });
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
		expect(actor.system.allowances.feats.allowed, "a feat choice open").toBeGreaterThan(0);
		FeatTreeApp.instance?.close({ animate: false });
		const sheet = await renderSheet(actor);
		await click(sheet, "[data-action=openFeatTree]");
		const app = await treeWindow();
		expect(app.actor).toBe(actor);
		expect(app.title).toContain(actor.name);
		await showWindowTree(app, "basicCombat");
		expect(windowNodes(app, "taken")).toEqual([]);

		// "Add to" goes through the sheet's drop: once, then refused for a feat that doesn't repeat.
		const repeats = (node) => fromUuid(node.dataset.uuid).then((feat) => Boolean(feat?.system.repeatable));
		let pick = null;
		for (const node of windowNodes(app, "available")) if (!(await repeats(node))) { pick = node; break; }
		expect(pick, "a feat the agent can take").toBeTruthy();
		const { name, uuid } = pick.dataset;
		await redraw(app, () => pick.click());
		expect(windowNode(app, { uuid }).getAttribute("aria-pressed")).toBe("true");
		await redraw(app, () => click(app, ".spycraft-feat-tree__detail [data-action=addToAgent]"));
		await waitFor(() => copies(actor, name) === 1, { message: `${name} added` });
		await waitFor(() => windowNode(app, { uuid })?.dataset.state === "taken", { message: `${name} marked taken` });
		expect(app.element.querySelector(".spycraft-feat-tree__detail [data-action=addToAgent]"), "no second Add for a feat held").toBe(null);
		const warned = await warnedBy(() => app.addToAgent(uuid), "the second copy refused");
		expect(warned.join(" ")).toContain(name);
		expect(copies(actor, name)).toBe(1);

		// A feat held with its prerequisites unmet is taken, and its panel marks its terms as the agent's own check does.
		const locked = windowNodes(app, "locked")[0];
		expect(locked, "a locked feat").toBeTruthy();
		const lockedName = locked.dataset.name;
		await redraw(app, () => giveItems(actor, "feats", lockedName));
		const held = actor.items.find((item) => item.type === "feat" && item.name === lockedName);
		await waitFor(() => windowNode(app, { name: lockedName })?.dataset.state === "taken", { message: "the locked feat marked taken" });
		await redraw(app, () => windowNode(app, { name: lockedName }).click());
		const marks = [...app.element.querySelectorAll(".spycraft-feat-tree__terms > li")].map((entry) => entry.dataset.status);
		expect(marks).toEqual(actor.system.featChecks[held.id].terms.map((term) => term.status));
		expect(marks, "an unmet term").toContain("unmet");

		// A node drags as its feat, which the sheet takes as a compendium row.
		const dragged = windowNodes(app, "available").find((node) => node.dataset.name !== name);
		expect(dragged, "a feat to drag").toBeTruthy();
		const transfer = new DataTransfer();
		dragged.dispatchEvent(new DragEvent("dragstart", { dataTransfer: transfer, bubbles: true }));
		const data = JSON.parse(transfer.getData("text/plain"));
		expect(data).toEqual({ type: "Item", uuid: dragged.dataset.uuid });
		drop(sheet.element, await fromUuid(data.uuid));
		await waitFor(() => copies(actor, dragged.dataset.name) === 1, { message: "the dragged feat on the agent" });
		await waitFor(() => windowNode(app, { uuid: data.uuid })?.dataset.state === "taken", { message: "the dragged feat marked taken" });

		// Deleting a feat from the agent puts its node back; deleting the agent closes the window.
		await actor.items.find((item) => item.name === name && item.type === "feat").delete();
		await waitFor(() => windowNode(app, { uuid })?.dataset.state === "available", { message: `${name} available again` });
		await sheet.close({ animate: false });
		await actor.delete();
		await waitFor(() => !FeatTreeApp.instance?.rendered, { message: "the window closed with its agent" });
	}, BUILDING);

	it("opens plain from a feat's sheet and the Catalog Browser, and tells an agent to Level Up with no choice open", async () => {
		FeatTreeApp.instance?.close({ animate: false });
		// A pack feat with a feat prerequisite, so its node sits in a band.
		const index = await game.packs.get(packId("feats")).getIndex({ fields: ["system.prerequisites", "system.tree"] });
		const entry = [...index].find((row) => row.system?.tree === "basicCombat" && /Basics/.test(row.system?.prerequisites ?? ""));
		expect(entry, "a Basic Combat feat that rests on another").toBeTruthy();
		const feat = await fromPack("feats", entry.name);
		await feat.sheet.render({ force: true });
		await waitFor(() => feat.sheet.rendered, { message: "the feat's sheet" });
		await click(feat.sheet, "[data-action=showInTree]");
		const app = await treeWindow();
		expect(app.actor).toBe(null);
		await waitFor(() => windowNode(app, { uuid: feat.uuid })?.getAttribute("aria-pressed") === "true", { message: "the feat selected" });
		expect(app.element.querySelector(".spycraft-feat-tree").dataset.tree).toBe("basicCombat");
		// With no agent, nothing has a state, and the panel lists the feat's terms unmarked.
		expect(app.element.querySelectorAll(".spycraft-feat-tree [data-feat-node]:not([data-state=plain])").length).toBe(0);
		expect(app.element.querySelector(".spycraft-feat-tree__terms > li[data-status=plain]"), "its terms").toBeTruthy();
		expect(app.element.querySelector("[data-action=addToAgent]")).toBe(null);
		await feat.sheet.close({ animate: false });
		await app.close({ animate: false });

		// The Catalog Browser's Feats list has a Tree button; the other lists don't.
		await CatalogBrowser.open({ source: "weapons" });
		const browser = await waitFor(() => (CatalogBrowser.instance?.rendered ? CatalogBrowser.instance : null), { message: "the catalog" });
		expect(browser.element.querySelector("[data-action=openFeatTree]")).toBe(null);
		await redraw(browser, () => click(browser, "[data-action=pickSource][data-source=feats]"));
		await click(browser, "[data-action=openFeatTree]");
		const fromCatalog = await treeWindow();
		expect(fromCatalog.element.querySelector(".spycraft-feat-tree"), "the tree drawn").toBeTruthy();
		await fromCatalog.close({ animate: false });
		await browser.close({ animate: false });

		// An agent with every feat choice made is told to Level Up for more, and offered no Add.
		const actor = await makeActor("agent", { name: "Smoke Tree Full" });
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
		const open = await FeatTreeApp.open({ actor, tree: "basicCombat" });
		await waitFor(() => open.rendered, { message: "the window" });
		const fill = [];
		for (const node of windowNodes(open, "available")) {
			if (fill.length >= actor.system.allowances.feats.allowed) break;
			fill.push((await fromUuid(node.dataset.uuid)).toObject());
		}
		await redraw(open, () => actor.createEmbeddedDocuments("Item", fill));
		expect(actor.system.allowances.feats.taken).toBeGreaterThanOrEqual(actor.system.allowances.feats.allowed);
		const free = windowNodes(open, "available")[0] ?? windowNodes(open, "locked")[0];
		await redraw(open, () => free.click());
		expect(open.element.querySelector("[data-action=addToAgent]")).toBe(null);
		expect(open.element.querySelector(".spycraft-feat-tree__note")?.textContent).toContain(actor.name);
		await open.close({ animate: false });
	}, BUILDING);
});