/**
 * A window shrunk by hand keeps its content inside. The agent sheets and the rail sheets (the GC Toolkit, the NPC,
 * organization and Classic vehicle sheets) don't clip, so their tab rail can hang off the right edge; whatever couldn't
 * fit a short window (the file card, the header, the rail's strip) drew on below the frame. Each window here is shrunk to
 * its smallest, and nothing of it may be found just below its bottom edge.
 */
import { describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { onModern, setSetting, setting } from "./helpers.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Two frames, so a resize has laid out and drawn. */
async function drawn() {
	for (let frame = 0; frame < 2; frame++) await new Promise((resolve) => requestAnimationFrame(resolve));
}

/** Whether an element cuts off what overflows it at its bottom edge. */
function clipsBelow(element) {
	const style = getComputedStyle(element);
	return style.overflowY !== "visible" || style.clipPath !== "none" || style.contain.includes("paint");
}

/**
 * The sheet's drawn elements that reach below its frame's bottom edge with nothing between them and the frame to cut
 * them off: elements with a box on the page, whose ancestors up to the frame all let them overflow.
 */
function belowFrame(sheet) {
	const bottom = sheet.element.getBoundingClientRect().bottom;
	const found = [];
	for (const element of sheet.element.querySelectorAll("*")) {
		const box = element.getBoundingClientRect();
		if (box.width <= 0 || box.height <= 0 || box.bottom <= bottom + 1) continue;
		const style = getComputedStyle(element);
		if (style.visibility === "hidden" || style.position === "fixed") continue;
		let clipped = false;
		for (let parent = element.parentElement; parent && parent !== sheet.element; parent = parent.parentElement) {
			if (clipsBelow(parent) && parent.getBoundingClientRect().bottom <= bottom + 1) {
				clipped = true;
				break;
			}
		}
		if (!clipped && !clipsBelow(sheet.element)) {
			found.push(`${element.tagName.toLowerCase()}.${[...element.classList].join(".")} +${Math.round(box.bottom - bottom)}px`);
		}
	}
	return found.slice(0, 6);
}

/**
 * The body's drawn elements that reach above or left of it, where its clip (cut off at the foot, top and left, open on
 * the right for the rail) would cut them, with nothing nearer to cut them first.
 */
function pastTopOrLeft(sheet) {
	const content = sheet.element.querySelector(":scope > .window-content");
	const edge = content.getBoundingClientRect();
	const found = [];
	for (const element of content.querySelectorAll("*")) {
		const box = element.getBoundingClientRect();
		if (box.width <= 0 || box.height <= 0 || (box.top >= edge.top - 1 && box.left >= edge.left - 1)) continue;
		if (getComputedStyle(element).visibility === "hidden") continue;
		let clipped = false;
		for (let parent = element.parentElement; parent && parent !== content; parent = parent.parentElement) {
			const outer = parent.getBoundingClientRect();
			if (clipsBelow(parent) && outer.top >= edge.top - 1 && outer.left >= edge.left - 1) {
				clipped = true;
				break;
			}
		}
		if (!clipped) found.push(`${element.tagName.toLowerCase()}.${[...element.classList].join(".")} ${Math.round(box.top - edge.top)}/${Math.round(box.left - edge.left)}px`);
	}
	return found.slice(0, 6);
}

/**
 * At its own size nothing reaches past the body's top or left; shrunk to its smallest (CSS min-width and min-height hold
 * it), at a given width or its narrowest, nothing draws below the frame.
 */
async function expectClippedWhenShort(sheet, label, { width = 1 } = {}) {
	await waitFor(() => sheet.rendered && !sheet.element.classList.contains("spycraft-ops--boot"), { message: `${label} drawn` });
	expect(pastTopOrLeft(sheet), `${label}: past its body's top or left`).toEqual([]);
	sheet.setPosition({ left: 40, top: 40, width, height: 1 });
	await drawn();
	const frame = sheet.element.getBoundingClientRect();
	expect(belowFrame(sheet), `${label} at ${Math.round(frame.width)} × ${Math.round(frame.height)}: drawn below the frame`).toEqual([]);
	await sheet.close();
}

describe("short window", () => {
	it("the agent file keeps its content inside, narrow and wide, in each look", async () => {
		const before = setting("agentFileTheme");
		try {
			for (const theme of ["paper", "terminal"]) {
				await setSetting("agentFileTheme", theme);
				for (const width of [1, 1000]) {
					const agent = await onModern(await makeActor("agent", { name: `Short ${theme} ${width}` }));
					await expectClippedWhenShort(await renderSheet(agent), `the agent file (${theme}, ${width === 1 ? "narrow" : "wide"})`, { width });
				}
			}
		} finally {
			await setSetting("agentFileTheme", before);
		}
	});

	it("the Classic agent sheet keeps its content inside", async () => {
		const agent = await makeActor("agent", { name: "Short classic" });
		await agent.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		await expectClippedWhenShort(await renderSheet(agent), "the Classic agent sheet");
	});

	it("the NPC, organization and vehicle sheets keep their content inside", async () => {
		for (const type of ["npc", "organization", "vehicle"]) {
			for (const look of ["modern", "classic"]) {
				const actor = await makeActor(type, { name: `Short ${type} ${look}` });
				if (look === "modern") await onModern(actor);
				await expectClippedWhenShort(await renderSheet(actor), `the ${look} ${type} sheet`);
			}
		}
	});

	it("the GC Toolkit keeps its content inside", async () => {
		const sheet = await game.system.api.openGmToolkit();
		await waitFor(() => sheet?.rendered && sheet.element?.isConnected, { message: "the toolkit's sheet" });
		await expectClippedWhenShort(sheet, "the GC Toolkit");
	});
});
