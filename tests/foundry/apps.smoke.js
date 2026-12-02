/**
 * The system's windows: every API opener, the Token tools it adds, the settings menus, the combat
 * tracker and the importer's empty state.
 */
import { SpycraftCombatTracker } from "../../module/apps/CombatTracker.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import { closeGameControl, openWindow, pause, setting } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** Each opener and the id of the window it opens. */
const OPENERS = {
	openGroupCheck: `${SYSTEM_ID}-group-check`,
	openConflicts: `${SYSTEM_ID}-conflicts`,
	openLedger: `${SYSTEM_ID}-mission-ledger`,
	openIntelPhase: `${SYSTEM_ID}-intel-phase`,
	openCampaign: `${SYSTEM_ID}-campaign-qualities`,
	openBookImport: `${SYSTEM_ID}-book-import`
};

/** The Token tools the system adds, and the window each opens (the Hazards tool asks first). */
const TOOLS = {
	spycraftLedger: `${SYSTEM_ID}-mission-ledger`,
	spycraftGroupCheck: `${SYSTEM_ID}-group-check`,
	spycraftConflicts: `${SYSTEM_ID}-conflicts`,
	spycraftIntelPhase: `${SYSTEM_ID}-intel-phase`
};

/** The system's tools on the Token controls. */
const tokenTools = () => {
	const controls = ui.controls.controls;
	return (controls.tokens ?? controls.token)?.tools ?? {};
};

describe("apps", () => {
	for (const [opener, id] of Object.entries(OPENERS)) {
		it(`${opener} opens a clean window`, async () => {
			await game.system.api[opener]();
			const app = await openWindow(id);
			expectClean(app.element, id);
			// A second call brings the same window forward rather than opening another.
			await game.system.api[opener]();
			expect([...foundry.applications.instances.values()].filter((entry) => entry.id === id)).toHaveLength(1);
			await app.close({ animate: false });
			expect(foundry.applications.instances.has(id), `${id} still open`).toBe(false);
		});
	}

	it("the Token controls carry the system's tools", async () => {
		await ui.controls.render({ reset: true });
		const tools = tokenTools();
		for (const name of [...Object.keys(TOOLS), "spycraftGcDice", "spycraftHazards"]) {
			expect(tools[name], name).toBeTruthy();
			expect(tools[name].button, `${name} is a button`).toBe(true);
			expect(typeof tools[name].onChange, `${name} onChange`).toBe("function");
			expect(game.i18n.has(tools[name].title), `${name} title ${tools[name].title}`).toBe(true);
		}
		// Everyone sees the Dramatic Conflicts, since players pick their own Strategies.
		expect(tools.spycraftConflicts.visible).toBe(true);
	});

	for (const [name, id] of Object.entries(TOOLS)) {
		it(`the ${name} tool opens its window`, async () => {
			await ui.controls.render({ reset: true });
			const tool = tokenTools()[name];
			await tool.onChange(new Event("click"), true);
			const app = await openWindow(id);
			expectClean(app.element, id);
		});
	}

	// M202: the Action Dice window became Game Control's Action dice and Mission pages.
	it("openGcDice and the spycraftGcDice tool open Game Control on its Action dice page", async () => {
		await ui.controls.render({ reset: true });
		const opens = [() => game.system.api.openGcDice(), () => tokenTools().spycraftGcDice.onChange(new Event("click"), true)];
		// Both return openGmToolkit's promise of the sheet.
		for (const open of opens) {
			const toolkit = await open();
			expect(toolkit, "Game Control's sheet").toBeTruthy();
			await waitFor(() => toolkit.rendered && toolkit.tabGroups.primary === "dice", { message: "Game Control on its Action dice page" });
			const page = await waitFor(() => toolkit.element.querySelector(".tab[data-tab=dice].active"), { message: "the Action dice page" });
			expectClean(page, "Game Control's Action dice page");
			await closeGameControl(toolkit);
		}
	});

	it("the Hazards tool asks what to start", async () => {
		await sceneWithTokens([]);
		await ui.controls.render({ reset: true });
		let seen = null;
		answerDialog(async (dialog, element) => {
			seen = { title: dialog.title, kinds: element.querySelectorAll("[name=kind] option").length };
			expectClean(element, "the hazard dialog");
			// Close it rather than place a hazard, which would wait for a click on the canvas. With its
			// buttons gone, the harness has nothing to press afterwards.
			for (const button of element.querySelectorAll("footer button, .form-footer button")) button.remove();
			await dialog.close({ animate: false });
		});
		const opening = tokenTools().spycraftHazards.onChange(new Event("click"), true);
		await waitFor(() => seen, { message: "the hazard dialog" });
		expect(await opening).not.toBeTruthy();
		// Fire, smoke, gas and light on the map, then M115's vacuum, cold, heat and underwater on tokens.
		expect(seen.kinds, "hazard kinds").toBe(8);
		expect(dialogLog).toHaveLength(1);
	});

	it("the campaign settings menu opens the campaign qualities", async () => {
		const menu = game.settings.menus.get(`${SYSTEM_ID}.campaignMenu`);
		expect(menu, "campaignMenu").toBeTruthy();
		expect(menu.restricted).toBe(true);
		const app = new menu.type();
		await app.render({ force: true });
		const open = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
		expect(open.element.querySelectorAll("input[data-quality]").length, "qualities listed").toBe(60);
		expectClean(open.element, "campaign qualities");
	});

	it("the importer settings menu opens the importer", async () => {
		const menu = game.settings.menus.get(`${SYSTEM_ID}.importerMenu`);
		expect(menu, "importerMenu").toBeTruthy();
		await new menu.type().render({ force: true });
		const open = await openWindow(`${SYSTEM_ID}-book-import`);
		expectClean(open.element, "importer");
	});

	it("the settings window's menu buttons open their windows", async () => {
		const config = new foundry.applications.settings.SettingsConfig();
		await config.render({ force: true });
		await waitFor(() => config.rendered, { message: "the settings window" });
		const button = await waitFor(() => config.element.querySelector(`button[data-key="${SYSTEM_ID}.campaignMenu"]`), {
			message: "the campaign menu button"
		});
		expectClean(button, "the campaign menu button");
		button.click();
		const app = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
		expectClean(app.element, "campaign qualities from settings");
		// The settings window filters its list a moment after rendering; let it before closing.
		await pause(600);
		await config.close({ animate: false });
	});

	it("the importer shows a clean empty state and asks for a PDF", async () => {
		await game.system.api.openBookImport();
		const app = await openWindow(`${SYSTEM_ID}-book-import`);
		expectClean(app.element, "importer");
		expect(app.element.querySelector(".spycraft-placeholder"), "the no-text placeholder").toBeTruthy();
		const start = app.element.querySelector("[data-action=import]");
		expect(start, "the import button").toBeTruthy();
		// The PDF dialog comes up; pressing Start with no file chosen reads nothing.
		let asked = null;
		answerDialog((dialog, element) => {
			asked = { file: element.querySelector("input[type=file]") };
			expectClean(element, "the PDF dialog");
		});
		start.click();
		await waitFor(() => dialogLog.length && dialogLog[0].answered, { message: "the PDF dialog" });
		expect(asked?.file, "a file input").toBeTruthy();
		await waitFor(() => app.rendered && !document.querySelector(".application.dialog"), { message: "the dialog to close" });
		expect(setting("bookText")).toBe("");
		expectClean(app.element, "importer after cancelling");
	});

	it("the combat tracker is the system's and opens fluid Initiative", async () => {
		expect(ui.combat instanceof SpycraftCombatTracker, "ui.combat class").toBe(true);
		const actor = await makeActor("agent");
		const scene = await sceneWithTokens([actor]);
		const token = scene.tokens.contents[0];
		const combat = await CONFIG.Combat.documentClass.create({ scene: scene.id, active: true });
		await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: actor.id }]);
		ui.sidebar.changeTab("combat", "primary");
		await ui.combat.render({ force: true });
		const row = await waitFor(() => ui.combat.element?.querySelector("li.combatant[data-combatant-id]"), { message: "the combatant row" });
		expectClean(ui.combat.element, "combat tracker");
		const bolt = row.querySelector("[data-action=spycraftFluid]");
		expect(bolt, "the fluid Initiative button").toBeTruthy();
		bolt.click();
		const combatant = combat.combatants.contents[0];
		const app = await openWindow(`${SYSTEM_ID}-fluid-${combatant.id}`);
		expectClean(app.element, "fluid Initiative");
	});
});
