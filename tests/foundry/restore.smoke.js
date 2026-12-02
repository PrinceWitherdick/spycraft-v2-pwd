/**
 * Windows reopening after a reload (module/sheets/restore-open-sheets.js). The page can't reload
 * mid-run, so a reload is played out: what was saved is kept, every window closes, the saved list
 * is put back, and the windows are reopened from it.
 */
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { BUILDING, builderWindow, openWindow, setSetting, setting, sheetOn } from "./helpers.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { MissionLedger } from "../../module/apps/MissionLedger.js";
import { restoreOpenSheets } from "../../module/sheets/restore-open-sheets.js";

/**
 * Wait for this world's saved windows to pass a check: a save waits for renders and closes to stop for half a second
 * (module/sheets/restore-open-sheets.js).
 */
const savedAs = (check, what) => waitFor(() => check(setting("openSheets")?.[game.world.id] ?? {}), { message: what });

describe("restore", () => {
	it("an agent's sheet, its builder and the GC's mission ledger reopen where they were, on the same tab", async () => {
		const agent = await makeActor("agent");
		const sheet = await sheetOn(agent, "gear");
		await sheet.setPosition({ left: 120, top: 80 });
		// Picking a tab doesn't render the sheet, so draw it once more to save the tab without a page unload.
		await sheet.render();
		await AgentBuilder.open(agent);
		const builder = await builderWindow(windowId(agent));
		await MissionLedger.open();
		const panel = await openWindow(MissionLedger.DEFAULT_OPTIONS.id);
		await savedAs((here) => here[agent.uuid]?.tabs?.primary === "gear" && here[agent.uuid]?.left === 120
			&& here[`window:AgentBuilder:create:${agent.id}`] && here["window:MissionLedger:"], "the sheet, builder and ledger saved");

		const saved = foundry.utils.deepClone(setting("openSheets"));
		const here = saved[game.world.id];
		expect(here[agent.uuid]?.tabs?.primary, "the sheet's tab saved").toBe("gear");
		expect(here[agent.uuid]?.left).toBe(120);
		expect(here[`window:AgentBuilder:create:${agent.id}`], "the builder saved").toBeTruthy();
		expect(here["window:MissionLedger:"], "the ledger saved").toBeTruthy();

		for (const app of [panel, builder, sheet]) await app.close({ animate: false });
		await savedAs((here) => here[agent.uuid] === undefined, "the closed sheet forgotten");
		expect(setting("openSheets")[game.world.id]?.[agent.uuid], "the closed sheet forgotten").toBe(undefined);

		await setSetting("openSheets", saved);
		await restoreOpenSheets();

		const reopened = await waitFor(() => (agent.sheet.rendered ? agent.sheet : null), { message: "the sheet to reopen" });
		expect(reopened.tabGroups.primary).toBe("gear");
		expect(reopened.element.querySelector(".tab[data-tab=\"gear\"].active"), "the Gear tab showing").toBeTruthy();
		expect(reopened.position.left).toBe(120);
		const again = await builderWindow(windowId(agent));
		await openWindow(MissionLedger.DEFAULT_OPTIONS.id);

		for (const app of [MissionLedger.instance, again, reopened]) await app?.close({ animate: false });
		await agent.delete();
	}, BUILDING);
});
