/**
 * Windows reopening after a reload (module/sheets/restore-open-sheets.js). The page can't reload
 * mid-run, so a reload is played out: what was saved is kept, every window closes, the saved list
 * is put back, and the windows are reopened from it.
 */
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { BUILDING, builderWindow, openWindow, pause, setSetting, setting, sheetOn } from "./helpers.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { GcDicePanel } from "../../module/apps/GcDicePanel.js";
import { restoreOpenSheets } from "../../module/sheets/restore-open-sheets.js";

/** Long enough for the save that follows a render. */
const SAVED = 800;

describe("restore", () => {
	it("an agent's sheet, its builder and the GC's dice panel reopen where they were, on the same tab", async () => {
		const agent = await makeActor("agent");
		const sheet = await sheetOn(agent, "gear");
		await sheet.setPosition({ left: 120, top: 80 });
		// Picking a tab doesn't render the sheet, so draw it once more to save the tab without a page unload.
		await sheet.render();
		await AgentBuilder.open(agent);
		const builder = await builderWindow(windowId(agent));
		await GcDicePanel.open();
		const panel = await openWindow(GcDicePanel.DEFAULT_OPTIONS.id);
		await pause(SAVED);

		const saved = foundry.utils.deepClone(setting("openSheets"));
		const here = saved[game.world.id];
		expect(here[agent.uuid]?.tabs?.primary, "the sheet's tab saved").toBe("gear");
		expect(here[agent.uuid]?.left).toBe(120);
		expect(here[`window:AgentBuilder:create:${agent.id}`], "the builder saved").toBeTruthy();
		expect(here["window:GcDicePanel:"], "the dice panel saved").toBeTruthy();

		for (const app of [panel, builder, sheet]) await app.close({ animate: false });
		await pause(SAVED);
		expect(setting("openSheets")[game.world.id]?.[agent.uuid], "the closed sheet forgotten").toBe(undefined);

		await setSetting("openSheets", saved);
		await restoreOpenSheets();

		const reopened = await waitFor(() => (agent.sheet.rendered ? agent.sheet : null), { message: "the sheet to reopen" });
		expect(reopened.tabGroups.primary).toBe("gear");
		expect(reopened.element.querySelector(".tab[data-tab=\"gear\"].active"), "the Gear tab showing").toBeTruthy();
		expect(reopened.position.left).toBe(120);
		const again = await builderWindow(windowId(agent));
		await openWindow(GcDicePanel.DEFAULT_OPTIONS.id);

		for (const app of [GcDicePanel.instance, again, reopened]) await app?.close({ animate: false });
		await agent.delete();
	}, BUILDING);
});
