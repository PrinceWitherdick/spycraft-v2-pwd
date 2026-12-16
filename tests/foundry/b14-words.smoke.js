/**
 * B14 of the live test's fixes: words on cards, dialogs and sheets (docs/plans/live-test-findings.md). Each test names
 * the finding it would have caught.
 */
import { addStatus } from "../../module/actions/conditions.js";
import { fluidList } from "../../module/actions/initiative.js";
import { rollSave } from "../../module/actions/save.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { crashOccupantDamage } from "../../module/rules/vehicles.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { SLOW, cardElement, clickCard, fight, loc, newMessage, rendered, tokensDrawn, viewScene, withDice } from "./helpers.js";

/** A feat of hand-written rules, once the actor's rules show it. */
async function ruleFeat(actor, rules, ready) {
	await actor.createEmbeddedDocuments("Item", [{ name: "Smoke Knack", type: "feat", system: { rules } }]);
	await waitFor(() => ready(actor), { message: "the feat's rules" });
}

/** A save with a consequence, failed on a natural 2, its card drawn. */
async function failedSave(actor, key, consequence, reason = "Smoke") {
	const count = game.messages.size;
	await withDice([[2, 20]], () => rollSave(actor, key, { dc: 40, reason, consequence }));
	const card = await newMessage(count, (message) => cardState(message)?.save, "the save card");
	await rendered(card);
	return card;
}

describe("B14 save cards", () => {
	it("F-089: a crash's save names what failing costs, on the line and the Apply button", async () => {
		const agent = await makeActor("agent");
		const card = await failedSave(agent, "reflex", { type: "crash", kind: "crash", damage: 20, dice: 4, ap: 0, protection: 0, name: "Smoke car" });
		const text = cardElement(card).textContent;
		expect(text).not.toContain("spycraft.save.consequences");
		expect(text).toContain(loc("spycraft.save.consequences.crash"));
	});

	it("F-149: a feat's condition is named on the save card and its Apply button", async () => {
		const agent = await makeActor("agent");
		const card = await failedSave(agent, "fortitude", { type: "featCondition", condition: "drunk", rounds: "1d4", name: "Smoke Wallop" });
		const text = cardElement(card).textContent;
		const named = loc("spycraft.save.consequences.conditionRolled", { condition: loc("spycraft.conditions.drunk"), rounds: "1d4" });
		expect(text).toContain(loc("spycraft.save.onFailure", { consequence: named }));
		expect(text).toContain(loc("spycraft.save.apply", { consequence: named }));
		expect(text).not.toContain(loc("spycraft.save.consequences.featCondition"));
	});

	it("F-240: the crash save's Apply names what Fall Guy leaves, as the damage report does (p83)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [{ id: "fall", kind: "effect", key: "collisionCut", value: 2 }], (actor) => actor.system.featEffects?.collisionCut === 2);
		const consequence = { type: "crash", kind: "crash", damage: 40, dice: 4, ap: 0, protection: 0, name: "Smoke car" };
		const card = await failedSave(agent, "reflex", consequence);
		const count = game.messages.size;
		await clickCard(card, "[data-check-action=resolve]");
		const full = crashOccupantDamage({ damage: 40, saved: false, dice: 4 });
		// 20 on 4 dice, 2 off each: 12.
		await newMessage(count, (message) => message.content.includes(loc("spycraft.crash.hurt", { name: agent.name, amount: 12 })), "the line with the cut");
		expect(full).toBe(20);
		expect(game.messages.contents.slice(count).some((message) => message.content.includes(loc("spycraft.crash.hurt", { name: agent.name, amount: full }))), "no line with the uncut 20").toBe(false);
	});

	it("F-213: Uncanny Dodge IV's halving shows on a failed save's count line, as the fight takes it (p86)", async () => {
		const agent = await makeActor("agent");
		await ruleFeat(agent, [{ id: "ud4", kind: "effect", key: "halfFluidLoss", value: true }], (actor) => actor.system.featEffects?.halfFluidLoss);
		const other = await makeActor("agent");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: other, x: 7, y: 5 }]);
		const tokens = await tokensDrawn(agent, other);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		const card = await failedSave(agent, "reflex", null, "Smoke trap");
		const text = cardElement(card).textContent;
		expect(text).toContain(loc("spycraft.combat.cardLine", { list: fluidList([{ event: "failedSave", value: -1 }]) }));
		expect(text).not.toContain(loc("spycraft.combat.cardLine", { list: fluidList([{ event: "failedSave", value: -2 }]) }));
		await combat.delete();
	}, SLOW);
});

describe("B14 conditions", () => {
	it("F-173 (left by B8): one character calmed at the scene's end \"calms down\"", async () => {
		const agent = await makeActor("agent", { name: "Smoke Rager" });
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		await tokensDrawn(agent);
		await addStatus(agent, "enraged");
		await waitFor(() => agent.statuses.has("enraged"), { message: "enraged" });
		const count = game.messages.size;
		await endScene();
		await newMessage(count, (message) => message.content.includes(loc("spycraft.conditions.play.sceneEndsOne", { names: agent.name })), "the one name's note");
	}, SLOW);
});
