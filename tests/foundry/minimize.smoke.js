/**
 * A minimized window shows only its title bar. Foundry hides a minimized window's body with
 * `.application.minimized .window-content { display: none }`, and many of our windows set their body's display with a
 * selector that outranks it, so `spycraft.css` repeats the rule with `!important`. Each sheet here is minimized and
 * nothing but its title bar may still draw.
 */
import { describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { onModern, setSetting, setting } from "./helpers.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** The sheet's drawn pieces outside its title bar: elements with a box on the page, and the body if it shows. */
function drawnBelowHeader(sheet) {
	const header = sheet.element.querySelector(":scope > .window-header");
	const drawn = [...sheet.element.querySelectorAll("*")].filter((element) => {
		if (header?.contains(element) || element.matches(".window-resize-handle")) return false;
		const box = element.getBoundingClientRect();
		return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== "hidden";
	});
	return drawn.slice(0, 5).map((element) => element.className || element.tagName);
}

/** Minimize a sheet, check it draws nothing below its bar, and put it back. */
async function expectMinimizedBare(sheet, label) {
	await waitFor(() => sheet.rendered && !sheet.element.classList.contains("spycraft-ops--boot"), { message: `${label} drawn` });
	await sheet.minimize();
	await waitFor(() => sheet.minimized && sheet.element.classList.contains("minimized"), { message: `${label} minimized` });
	expect(getComputedStyle(sheet.element.querySelector(".window-content")).display, `${label}: its body`).toBe("none");
	expect(drawnBelowHeader(sheet), `${label}: drawn below the bar`).toEqual([]);
	await sheet.maximize();
	await waitFor(() => !sheet.minimized && !sheet.element.classList.contains("maximizing"), { message: `${label} restored` });
	expect(getComputedStyle(sheet.element.querySelector(".window-content")).display, `${label}: its body back`).not.toBe("none");
	await sheet.close();
}

describe("minimize", () => {
	it("the agent file shows only its title bar, in each look", async () => {
		const before = setting("agentFileTheme");
		try {
			for (const theme of ["paper", "terminal"]) {
				await setSetting("agentFileTheme", theme);
				const agent = await onModern(await makeActor("agent", { name: `Minimized ${theme}` }));
				await expectMinimizedBare(await renderSheet(agent), `the agent file (${theme})`);
			}
		} finally {
			await setSetting("agentFileTheme", before);
		}
	});

	it("the Classic agent sheet shows only its title bar", async () => {
		const agent = await makeActor("agent", { name: "Minimized classic" });
		await agent.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		await expectMinimizedBare(await renderSheet(agent), "the Classic agent sheet");
	});

	it("the NPC, organization and vehicle sheets show only their title bars", async () => {
		for (const type of ["npc", "organization", "vehicle"]) {
			const actor = await onModern(await makeActor(type, { name: `Minimized ${type}` }));
			await expectMinimizedBare(await renderSheet(actor), `the ${type} sheet`);
		}
	});

	it("the GC Toolkit shows only its title bar", async () => {
		const sheet = await game.system.api.openGmToolkit();
		await waitFor(() => sheet?.rendered && sheet.element?.isConnected, { message: "the toolkit's sheet" });
		await expectMinimizedBare(sheet, "the GC Toolkit");
	});
});
