/**
 * Hover hints over their title's words (module/apps/hint-reach.js): with the real mouse (the smoke runner's
 * smokeMouse, so :hover matches), a hint on an element far wider than its words shows only over the words, and a box
 * drawn on its own (a bordered button) shows its hint anywhere over it. A hint opened from code isn't held back.
 */
import { describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { openTab } from "./helpers.js";

const mouse = (x, y) => globalThis.smokeMouse(x, y);
/** Longer than core's hover delay (TooltipManager.TOOLTIP_ACTIVATION_MS), so a hint that would open has. */
const settle = () => new Promise((resolve) => setTimeout(resolve, foundry.helpers.interaction.TooltipManager.TOOLTIP_ACTIVATION_MS + 300));

/**
 * Clear the page over a sheet for the real mouse: core's welcome tour (core opens no hint while one runs) and notices,
 * and the sheet raised over any window an earlier batch left, at a spot clear of the sidebar.
 */
async function clearOver(sheet) {
	await foundry.nue?.Tour?.activeTour?.exit?.();
	ui.notifications?.clear?.();
	sheet.setPosition({ left: 320, top: 60 });
	sheet.bringToFront();
	await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

/** What the pointer would be over at a point, for a failure's message. */
const under = (x, y) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 80);

/** The box of an element's words. */
function wordsBox(element) {
	const range = document.createRange();
	range.selectNodeContents(element);
	return range.getBoundingClientRect();
}

describe("hints", () => {
	it("shows a hint over its title's words, not the rest of its box", async () => {
		const actor = await makeActor("npc");
		const sheet = await renderSheet(actor);
		const content = sheet.element.querySelector(".window-content");
		const wide = Object.assign(document.createElement("p"), { className: "spycraft-hint-fixture", textContent: "Words" });
		wide.dataset.tooltip = "The words' hint";
		wide.style.cssText = "width: 360px; margin: 0; padding: 4px 0;";
		const boxed = Object.assign(document.createElement("button"), { type: "button", className: "spycraft-hint-fixture", textContent: "Go" });
		boxed.dataset.tooltip = "The button's hint";
		boxed.style.cssText = "width: 300px; border: 1px solid currentColor;";
		content.prepend(wide, boxed);
		await clearOver(sheet);
		try {
			const words = wordsBox(wide);
			const box = wide.getBoundingClientRect();
			const middle = (box.top + box.bottom) / 2;
			expect(box.right - words.right, "the fixture is far wider than its words").toBeGreaterThan(200);

			await mouse(box.right - 20, middle);
			await settle();
			expect(wide.matches(":hover"), `the pointer is over the box, not ${under(box.right - 20, middle)}`).toBe(true);
			expect(game.tooltip.element === wide, "no hint over the box's empty width").toBe(false);

			await mouse((words.left + words.right) / 2, middle);
			await waitFor(() => game.tooltip.element === wide, { message: "the hint over the words" });

			await mouse(box.right - 20, middle);
			await waitFor(() => game.tooltip.element !== wide, { message: "the hint closed off the words, inside the box" });

			const button = boxed.getBoundingClientRect();
			await mouse(button.right - 10, (button.top + button.bottom) / 2);
			await waitFor(() => game.tooltip.element === boxed, { message: "a bordered button's hint anywhere over it" });

			await mouse(2, 2);
			await settle();
			game.tooltip.activate(wide);
			expect(game.tooltip.element === wide, "a hint opened from code").toBe(true);
		} finally {
			game.tooltip.deactivate();
			wide.remove();
			boxed.remove();
			await mouse(2, 2);
		}
	});

	it("holds a sheet's own wide hints to their words, as a table cell's or a stat's", async () => {
		const { titleRects } = await import("../../module/apps/hint-reach.js");
		const actor = await makeActor("npc");
		const sheet = await renderSheet(actor);
		// The Build tab's table heads, as the layout batch found them.
		await openTab(sheet, "build");
		await clearOver(sheet);
		// A hint on a box at least 30px wider than its words, held to them, and with room beside them to point at.
		const wide = [...sheet.element.querySelectorAll("[data-tooltip]")].find((element) => {
			const rects = element.checkVisibility() && titleRects(element);
			if (!rects?.length) return false;
			const box = element.getBoundingClientRect();
			return box.right - Math.max(...rects.map((rect) => rect.right)) > 30 && box.height < 60;
		});
		expect(Boolean(wide), "an NPC sheet draws such a hint").toBe(true);
		try {
			const box = wide.getBoundingClientRect();
			const rects = titleRects(wide);
			const word = rects[0];
			const middle = (word.top + word.bottom) / 2;
			await mouse(box.right - 8, middle);
			await settle();
			expect(wide.matches(":hover"), `the pointer is over ${wide.outerHTML.slice(0, 80)}, not ${under(box.right - 8, middle)}`).toBe(true);
			expect(game.tooltip.element === wide, "no hint beside the words").toBe(false);
			await mouse((word.left + word.right) / 2, middle);
			await waitFor(() => game.tooltip.element === wide, { message: "the hint over the words" });
		} finally {
			game.tooltip.deactivate();
			await mouse(2, 2);
		}
	});

	it("gives a window's close button no hint, a sheet's or a dialog's", async () => {
		const sheet = await renderSheet(await makeActor("npc"));
		const dialog = new foundry.applications.api.DialogV2({ window: { title: "Smoke" }, content: "<p>Smoke</p>", buttons: [{ action: "ok", label: "OK" }] });
		await dialog.render({ force: true });
		try {
			for (const app of [sheet, dialog]) {
				const close = app.element.querySelector(".window-header [data-action='close']");
				expect(Boolean(close), `${app.constructor.name} draws a close button`).toBe(true);
				expect(close.hasAttribute("data-tooltip"), `${app.constructor.name}'s close button has no hint`).toBe(false);
				expect(Boolean(close.getAttribute("aria-label")), "it keeps its aria-label").toBe(true);
			}
		} finally {
			await dialog.close();
		}
	});

	it("still shows a hint on what the tutorial's coach rings, and gives the coach none", async () => {
		const { practiceCoach } = await import("./practice-script.js");
		const sheet = await renderSheet(await makeActor("npc"));
		const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Roll" });
		Object.assign(button.dataset, { practice: "roll", tooltip: "The roll's hint" });
		button.style.cssText = "width: 200px; border: 1px solid currentColor;";
		sheet.element.querySelector(".window-content").prepend(button);
		const coach = practiceCoach({ sheet: { element: () => sheet.element } });
		await clearOver(sheet);
		try {
			await coach.open();
			coach.element.querySelector("[data-action=next]").click();
			await waitFor(() => coach.ring && !coach.ring.classList.contains("spycraft-coach-ring--off"), { message: "the ring round the button" });
			const box = button.getBoundingClientRect();
			await mouse((box.left + box.right) / 2, (box.top + box.bottom) / 2);
			await waitFor(() => game.tooltip.element === button, { message: "the hint through the ring" });
			expect(coach.element.querySelectorAll("[data-tooltip]").length, "hints on the coach, which its words make needless").toBe(0);
		} finally {
			game.tooltip.deactivate();
			coach.close();
			await mouse(2, 2);
		}
	});
});
