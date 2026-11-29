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

/** The frame's easing (core eases max-width and max-height) run out, and its `transitionend` events sent. */
async function settled(sheet) {
	await Promise.all(sheet.element.getAnimations().map((animation) => animation.finished.catch(() => {})));
	// The events go out at the next frame's update, after `finished` resolves.
	for (let frame = 0; frame < 2; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
}

/**
 * Minimize a sheet, check it draws nothing below its bar and its frame is the bar's size, and put it back at its size.
 * Each step waits out the frame's easing: core's transition wait ends on the first `transitionend`, so a maximize sent
 * before the minimize's last `transitionend` has gone out ends its wait at once and sets the old height under a bar-high max.
 */
async function expectMinimizedBare(sheet, label) {
	await waitFor(() => sheet.rendered && !sheet.element.classList.contains("spycraft-ops--boot"), { message: `${label} drawn` });
	const before = sheet.element.getBoundingClientRect();
	await sheet.minimize();
	await waitFor(() => sheet.minimized && sheet.element.classList.contains("minimized"), { message: `${label} minimized` });
	await settled(sheet);
	expect(getComputedStyle(sheet.element.querySelector(".window-content")).display, `${label}: its body`).toBe("none");
	expect(drawnBelowHeader(sheet), `${label}: drawn below the bar`).toEqual([]);
	// The frame itself shrinks to the bar: a CSS min-width or min-height outranks core's max-width and max-height, and
	// held the agent sheets at 600 × 200, a blank box under the bar.
	const frame = sheet.element.getBoundingClientRect();
	const bar = sheet.element.querySelector(":scope > .window-header").getBoundingClientRect();
	const minimizedWidth = parseFloat(getComputedStyle(sheet.element).getPropertyValue("--minimized-width")) || 200;
	expect(Math.round(frame.height - bar.height) <= 2, `${label}: frame ${Math.round(frame.height)}px tall, bar ${Math.round(bar.height)}px`).toBe(true);
	expect(Math.round(frame.width) <= minimizedWidth + 2, `${label}: frame ${Math.round(frame.width)}px wide, minimized ${minimizedWidth}px`).toBe(true);
	await sheet.maximize();
	await waitFor(() => !sheet.minimized && !sheet.element.classList.contains("maximizing"), { message: `${label} restored` });
	await settled(sheet);
	expect(getComputedStyle(sheet.element.querySelector(".window-content")).display, `${label}: its body back`).not.toBe("none");
	const after = sheet.element.getBoundingClientRect();
	const back = Math.abs(after.width - before.width) <= 2 && Math.abs(after.height - before.height) <= 2;
	expect(back, `${label}: back at ${Math.round(after.width)} × ${Math.round(after.height)}, was ${Math.round(before.width)} × ${Math.round(before.height)}`).toBe(true);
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
