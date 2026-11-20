/**
 * Core's document dialogs in the system's look (module/documents/actor.js, module/documents/item.js,
 * module/documents/combat.js, module/dialogs.js): Create Item, the "Are you sure?" before an actor or item is
 * deleted, and End Combat.
 */
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";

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

	it("ending a combat asks in the system's look", async () => {
		const combat = await CONFIG.Combat.documentClass.create({});
		const seen = nextDialogClasses("yes");
		await combat.endCombat();
		await waitFor(() => !game.combats.has(combat.id), { message: "the combat ended" });
		for (const name of SYSTEM_LOOK) expect(seen.classes, "the End Combat dialog").toContain(name);
	});
});
