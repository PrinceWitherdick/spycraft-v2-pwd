/**
 * The catalog browser (module/apps/CatalogBrowser.js): every list reads its compendiums, the search
 * and filters hide rows in place, and a row dragged onto a sheet or the Compendium tab's button
 * behaves as the sidebar's would.
 */
import { CatalogBrowser } from "../../module/apps/CatalogBrowser.js";
import { CATALOG_SOURCES } from "../../module/rules/catalog.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { PISTOL, drop, openWindow, pause } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const ID = CatalogBrowser.DEFAULT_OPTIONS.id;

/** The browser, open on a list and drawn. */
async function browser(source) {
	await game.system.api.openCatalog(source);
	const app = await openWindow(ID);
	await waitFor(() => app.source === source && app.element.querySelector(".spycraft-catalog__row"), { message: `the ${source} rows` });
	return app;
}

/** The rows on screen, as their titles. */
const shownTitles = (app) => [...app.element.querySelectorAll(".spycraft-catalog__row:not([hidden]) .spycraft-catalog__title")]
	.map((title) => title.textContent);

/** Type into the search box. */
function search(app, text) {
	const input = app.element.querySelector(".spycraft-catalog__search");
	input.value = text;
	input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("catalog", () => {
	for (const source of CATALOG_SOURCES) {
		it(`lists the ${source.key} cleanly`, async () => {
			const app = await browser(source.key);
			const rows = app.element.querySelectorAll(".spycraft-catalog__row");
			expect(rows.length, `${source.key} rows`).toBeGreaterThan(0);
			expectClean(app.element, `the ${source.key} list`);
			for (const row of rows) expect(row.dataset.documentName).toBe(source.documentName);
			expect(app.element.querySelector(".spycraft-catalog__count").textContent).toMatch(/\d/);
		});
	}

	it("searches and filters in place, and clears both", async () => {
		const app = await browser("weapons");
		const total = app.element.querySelectorAll(".spycraft-catalog__row").length;
		search(app, "glock 9mm");
		await waitFor(() => shownTitles(app).length < total, { message: "the search to hide rows" });
		expect(shownTitles(app)).toContain(PISTOL);
		expect(shownTitles(app).every((title) => /glock/i.test(title))).toBe(true);

		// A Caliber chip narrows further; the rows aren't redrawn, so the search box keeps its text.
		const chip = app.element.querySelector(".spycraft-catalog__chip[data-group=\"caliber\"][data-key=\"5\"]");
		chip.click();
		await waitFor(() => chip.classList.contains("active"), { message: "the chip chosen" });
		expect(app.element.querySelector(".spycraft-catalog__search").value).toBe("glock 9mm");
		expect(app.element.querySelector(".spycraft-catalog__empty").hidden, "nothing left, so the empty line shows").toBe(false);

		app.element.querySelector(".spycraft-catalog__clear").click();
		await waitFor(() => shownTitles(app).length === total, { message: "every row back" });
		expect(app.element.querySelector(".spycraft-catalog__search").value).toBe("");
	});

	it("keeps each list's filters when switching lists", async () => {
		const app = await browser("feats");
		const select = app.element.querySelector(".spycraft-catalog__select[data-group=\"tree\"]");
		select.value = "chase";
		select.dispatchEvent(new Event("change", { bubbles: true }));
		await pause(100);
		const chase = shownTitles(app).length;
		expect(chase).toBeGreaterThan(0);
		await browser("armor");
		await browser("feats");
		expect(app.element.querySelector(".spycraft-catalog__select[data-group=\"tree\"]").value).toBe("chase");
		expect(shownTitles(app).length).toBe(chase);
	});

	it("drags a weapon onto an agent's sheet, which takes it as a sidebar drag", async () => {
		const agent = await makeActor("agent");
		const app = await browser("weapons");
		search(app, PISTOL);
		const row = await waitFor(() => [...app.element.querySelectorAll(".spycraft-catalog__row:not([hidden])")]
			.find((entry) => entry.querySelector(".spycraft-catalog__title").textContent === PISTOL), { message: "the pistol's row" });

		const transfer = new DataTransfer();
		row.dispatchEvent(new DragEvent("dragstart", { dataTransfer: transfer, bubbles: true }));
		const data = JSON.parse(transfer.getData("text/plain"));
		expect(data.type).toBe("Item");
		const item = await fromUuid(data.uuid);
		expect(item.name).toBe(PISTOL);
		expect(item.pack, "straight from the compendium").toBeTruthy();

		await agent.sheet.render({ force: true });
		await waitFor(() => agent.sheet.rendered, { message: "the agent's sheet" });
		drop(agent.sheet.element, item);
		await waitFor(() => agent.items.getName(PISTOL), { message: "the pistol on the agent" });
	});

	it("drags an NPC as an Actor", async () => {
		const app = await browser("npcs");
		const row = app.element.querySelector(".spycraft-catalog__row");
		const transfer = new DataTransfer();
		row.dispatchEvent(new DragEvent("dragstart", { dataTransfer: transfer, bubbles: true }));
		const data = JSON.parse(transfer.getData("text/plain"));
		expect(data.type).toBe("Actor");
		expect((await fromUuid(data.uuid))?.type).toBe("npc");
	});

	it("lists a world item under the pack's, and follows its edits", async () => {
		const app = await browser("gear");
		const [item] = await Item.implementation.createDocuments([{ name: "Smoke Test Gadget", type: "gear", system: { caliber: 2 } }]);
		await waitFor(() => shownTitles(app).includes("Smoke Test Gadget"), { message: "the new item listed" });
		await item.update({ name: "Smoke Test Gadget II" });
		await waitFor(() => shownTitles(app).includes("Smoke Test Gadget II"), { message: "the rename listed" });
	});

	it("opens from the Token tools and the Compendium tab, one window at a time", async () => {
		await ui.controls.render({ reset: true });
		const tools = ui.controls.controls.tokens.tools;
		expect(tools.spycraftCatalog.visible).toBe(true);
		await tools.spycraftCatalog.onChange(new Event("click"), true);
		await openWindow(ID);

		ui.sidebar.changeTab("compendium", "primary");
		await ui.compendium.render({ force: true });
		const button = await waitFor(() => ui.compendium.element.querySelector(".spycraft-catalog-open"), { message: "the Compendium tab's button" });
		button.click();
		await pause(200);
		expect([...foundry.applications.instances.values()].filter((entry) => entry.id === ID)).toHaveLength(1);
	});
});
