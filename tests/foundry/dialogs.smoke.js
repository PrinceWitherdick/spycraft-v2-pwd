/**
 * Core's document dialogs in the system's look (module/documents/actor.js, module/documents/item.js,
 * module/documents/combat.js, module/dialogs.js): Create Item, the "Are you sure?" before an actor or item is
 * deleted, and End Combat.
 */
import { answerDialog, describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { ownerOf } from "../../module/apps/window-owner.js";
import { schemeOf, spycraftDialog } from "../../module/dialogs.js";

/** The classes of the next dialog, answered with the button given (the default one if none). */
function nextDialogClasses(action) {
	const seen = { classes: null };
	answerDialog((dialog) => {
		seen.classes = [...dialog.element.classList];
		return action;
	});
	return seen;
}

const SYSTEM_LOOK = ["dialog", "spycraft", "spycraft-dialog"];

describe("dialogs", () => {
	it("Create Item is in the system's look", async () => {
		const seen = nextDialogClasses();
		const made = await Item.implementation.createDialog();
		await made?.delete();
		await waitFor(() => seen.classes, { message: "the Create Item dialog" });
		for (const name of SYSTEM_LOOK) expect(seen.classes, "the window's classes").toContain(name);
	});

	it("deleting an actor or an item asks in the system's look", async () => {
		const actor = await makeActor("agent", { name: "Smoke dialog agent" });
		const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Smoke dialog contact", type: "contact" }]);

		let seen = nextDialogClasses("yes");
		await item.deleteDialog();
		await waitFor(() => !actor.items.has(item.id), { message: "the item deleted" });
		for (const name of SYSTEM_LOOK) expect(seen.classes, "the item's delete dialog").toContain(name);

		seen = nextDialogClasses("yes");
		await actor.deleteDialog();
		await waitFor(() => !game.actors.has(actor.id), { message: "the actor deleted" });
		for (const name of SYSTEM_LOOK) expect(seen.classes, "the actor's delete dialog").toContain(name);
	});

	it("a sheet's dialog stays in front of the sheet when the sheet is clicked", async () => {
		const actor = await makeActor("agent", { name: "Smoke owned dialog agent" });
		const sheet = await renderSheet(actor);
		sheet.bringToFront();
		const seen = {};
		answerDialog(async (dialog) => {
			seen.owner = ownerOf(dialog);
			sheet.bringToFront();
			seen.afterRaise = dialog.position.zIndex > sheet.position.zIndex;
			sheet.element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
			await new Promise((resolve) => setTimeout(resolve, 0));
			seen.afterClick = dialog.position.zIndex > sheet.position.zIndex;
			return "yes";
		});
		// Opened without naming its window: the sheet in front is found.
		const answer = await spycraftDialog.confirm({ window: { title: "Smoke owned dialog" }, content: "<p>Smoke</p>" });
		expect(answer, "the dialog answered").toBe(true);
		expect(seen.owner, "the sheet adopts its dialog").toBe(sheet);
		expect(seen.afterRaise, "in front after the sheet is raised").toBe(true);
		expect(seen.afterClick, "in front after the sheet is clicked").toBe(true);
		await sheet.close({ animate: false });
	});

	it("a dialog that names no window takes the colour scheme of the sheet in front, and so does the next (M198)", async () => {
		const actor = await makeActor("agent", { name: "Smoke themed dialog agent" });
		const sheet = await renderSheet(actor);
		const other = schemeOf(null) === "dark" ? "light" : "dark";
		sheet.element.classList.remove("theme-light", "theme-dark");
		sheet.element.classList.add("themed", `theme-${other}`);
		sheet.bringToFront();
		for (const which of ["the first", "one asked as the first closes"]) {
			const seen = nextDialogClasses("yes");
			await spycraftDialog.confirm({ window: { title: "Smoke themed dialog" }, content: "<p>Smoke</p>" });
			expect(seen.classes, which).toContain(`theme-${other}`);
		}
		await sheet.close({ animate: false });
		const seen = nextDialogClasses("yes");
		await spycraftDialog.confirm({ window: { title: "Smoke themed dialog" }, content: "<p>Smoke</p>" });
		expect(seen.classes, "with the sheet closed").not.toContain(`theme-${other}`);
	});

	it("ending a combat asks in the system's look", async () => {
		const combat = await CONFIG.Combat.documentClass.create({});
		const seen = nextDialogClasses("yes");
		await combat.endCombat();
		await waitFor(() => !game.combats.has(combat.id), { message: "the combat ended" });
		for (const name of SYSTEM_LOOK) expect(seen.classes, "the End Combat dialog").toContain(name);
	});
});
