/**
 * Complex Tasks (p101–102): the GC posts a task card, the character rolls each Challenge from it,
 * the card counts them (2 for a critical success), a failed pressure check costs stress, and a
 * Subplot's Challenge moves the Subplot's own count, even when its card is deleted later.
 */
import { rollSubplot } from "../../module/actions/dossier.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { clickCard, everyDie, newMessage, rendered, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** A task card's state. */
const taskOf = (message) => game.messages.get(message.id)?.flags?.[SYSTEM_ID]?.complexTask ?? null;

/** Roll the task's next check from its card, with every die on `face`; returns the check card. */
async function rollFromCard(task, face) {
	const count = game.messages.size;
	return withDice(everyDie(face), async () => {
		await clickCard(task, "[data-task-action=roll]");
		return newMessage(count, (message) => cardState(message)?.complexTask?.message === task.id, "the check card");
	});
}

describe("complex", () => {
	it("counts each Challenge from its card until the task is done", async () => {
		const agent = await makeActor("agent");
		const task = await postTaskCard({ actor: agent.uuid, skill: "security", attribute: "int", dc: 10, challenges: 3, name: "Smoke bomb" });
		await rendered(task);
		expect(taskOf(task).need).toBe(3);
		await rollFromCard(task, 15);
		await waitFor(() => taskOf(task).progress?.done === 1, { message: "the first Challenge" });
		await rollFromCard(task, 15);
		await rollFromCard(task, 15);
		await waitFor(() => taskOf(task).progress?.complete, { message: "the task to complete" });
		const element = await rendered(task, (html) => !html.querySelector("[data-task-action=roll]"));
		expect(element.querySelectorAll(".spycraft-task-card__pip--done").length).toBe(3);
		expectClean(element, "the task card");
	});

	it("puts a Resolve (Con) check before each Challenge under pressure, and a failure costs stress", async () => {
		const agent = await makeActor("agent");
		const task = await postTaskCard({ actor: agent.uuid, skill: "security", attribute: "int", dc: 25, challenges: 2, pressure: true });
		expect(taskOf(task).progress.next).toBe("pressure");
		const stress = agent.system.stress;
		const card = await rollFromCard(task, 2);
		expect(cardState(card).skill).toBe("resolve");
		expect(cardState(card).attribute).toBe("con");
		await waitFor(() => agent.system.stress > stress, { message: "the pressure's stress" });
		await waitFor(() => taskOf(task).stressed?.includes(card.id), { message: "the stress recorded" });
		expect(taskOf(task).progress.next).toBe("pressure");
	});

	it("moves a Subplot's count by its Challenge card, and back when the card goes", async () => {
		const agent = await makeActor("agent");
		// Trained in Resolve: untrained, its result cap of 15 holds under the Challenge's DC 16, and a threat lifts a cap only
		// on a check that succeeds under it (p90, p98; F-050). 3 ranks, as a Level 1 Soldier, lift the cap to 20 (a Level 0
		// agent may hold none).
		const [soldier] = await giveItems(agent, "classes", "Soldier");
		await agent.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }], "system.skills.resolve.bought": [3] });
		await waitFor(() => agent.system.skills.resolve.ranks === 3, { message: "3 Resolve ranks" });
		const [subplot] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke amnesia", type: "subplot", system: { kind: "amnesia", challenges: 4 } }]);
		const count = game.messages.size;
		const card = await withDice(everyDie(20), async () => {
			await rollSubplot(subplot);
			return newMessage(count, (message) => cardState(message)?.complexTask?.subplot === subplot.uuid, "the Challenge card");
		});
		await waitFor(() => subplot.system.progress === 1, { message: "the Subplot's count" });
		expect(subplot.system.challengeCards.map((entry) => entry.card)).toEqual([card.id]);
		await card.delete();
		await waitFor(() => subplot.system.progress === 0 && !subplot.system.challengeCards.length, { message: "the count to go back" });
	});
});
