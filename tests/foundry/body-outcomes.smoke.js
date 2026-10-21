/**
 * M38: what a body check does once it settles (p110–120): a failed Jump's skid, a Tumble error's sprawl, a Swim
 * failed by 5 that sinks the swimmer, a Smash that breaks an item or hurts the smasher, and a failed Maneuver check
 * outside a chase that sprawls a runner or strains the vehicle.
 */
import { ambushOf } from "../../module/actions/ambush.js";
import { rollRules, rollerContext } from "../../module/actions/feat-rules.js";
import { initiativeBonus } from "../../module/actions/initiative.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, it, makeActor, waitFor } from "./harness.js";
import { applyResult, fight, fillNext, freshAgent, linked, loc, newMessage, pause, rendered, rollGcCheck, viewScene, withDice } from "./helpers.js";

/** An agent with nothing lingering from earlier tests this scene. */
describe("body-outcomes", () => {
	it("a failed Jump skids for 1 subdual, and a good one has no Apply (p110)", async () => {
		const agent = await freshAgent();
		const good = await rollGcCheck(agent, "acrobatics", "jump", { natural: 19 });
		expect((await rendered(good)).querySelector("[data-check-action=applyResult]"), "no Apply on a success").toBeFalsy();
		const bad = await rollGcCheck(agent, "acrobatics", "jump", { natural: 2 });
		expect(cardState(bad).apply.kind).toBe("jump");
		await applyResult(bad);
		await waitFor(() => agent.system.subdual === 1, { message: "1 subdual from the skid" });
	});

	it("a Jump's critical failure into a gap leaves the GC a Fall button (p110)", async () => {
		const agent = await freshAgent();
		const card = await rollGcCheck(agent, "acrobatics", "jump", { natural: 1 });
		expect(await commitCheckChange(card, { type: "error", dice: 1 }), "the GC's critical failure").toBe(true);
		await rendered(card, (element) => element.querySelector("[data-card-extra=fall]"));
		// The GC picks the gap and closes the fall's own window: the card says so, and its Fall button stays.
		fillNext({ choice: "gap" });
		answerDialog(async (dialog, element) => {
			for (const button of element.querySelectorAll("footer button")) button.remove();
			await dialog.close();
		});
		const count = game.messages.size;
		await applyResult(card);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.jump.falls", { name: agent.name })), "the fall line");
		expect(cardState(game.messages.get(card.id)).apply.applied).toBe(true);
		expect((await rendered(card)).querySelector("[data-card-extra=fall]"), "the Fall button stays").toBeTruthy();
	});

	it("closing a Skydiving landing's height prompt leaves its Apply to press again (p111)", async () => {
		const agent = await freshAgent();
		const card = await rollGcCheck(agent, "acrobatics", "skydiving", { values: { dc: 15 }, natural: 15 });
		expect(cardState(card).apply.kind).toBe("skydive");
		// Closed rather than answered: with the footer gone, there's nothing to press.
		const asked = dialogLog.length;
		answerDialog(async (dialog, element) => {
			for (const button of element.querySelectorAll("footer button")) button.remove();
			await dialog.close();
		});
		await applyResult(card);
		await waitFor(() => dialogLog.length > asked, { message: "the height prompt" });
		await pause();
		expect(cardState(game.messages.get(card.id)).apply.applied, "not applied").toBeFalsy();
		fillNext({ value: 0 });
		const count = game.messages.size;
		await applyResult(card);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.skydive.title", { name: agent.name })), "the landing report");
		expect(cardState(game.messages.get(card.id)).apply.applied).toBe(true);
	});

	it("a Tumble error trips the tumbler (p111)", async () => {
		const agent = await freshAgent();
		const card = await rollGcCheck(agent, "acrobatics", "tumble", { values: { dc: 15 }, natural: 1 });
		await applyResult(card);
		await waitFor(() => agent.statuses.has("sprawled"), { message: "sprawled" });
	});

	it("failing a Swim by 5 or more slips the swimmer under, holding their breath (p119)", async () => {
		const agent = await freshAgent();
		const card = await rollGcCheck(agent, "athletics", "swim", { values: { dc: 40 }, natural: 2 });
		await applyResult(card);
		await waitFor(() => agent.statuses.has("holdingBreath"), { message: "holding breath" });
	});

	it("a Smash breaks an item that fails its save, and an error hurts the smasher instead (p118–119)", async () => {
		const agent = await freshAgent();
		const [crate] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Crate", type: "gear", system: { save: 1 } }]);
		const card = await rollGcCheck(agent, "athletics", "smash", { more: [{ choice: crate.uuid }], natural: 15 });
		expect(cardState(card).apply.item).toBe(crate.uuid);
		await withDice([[1, 20]], async () => {
			await applyResult(card);
			await waitFor(() => crate.system.failedSaves === 1, { message: "the crate broken" });
		});
		const botched = await rollGcCheck(agent, "athletics", "smash", { more: [{ choice: "scenery" }], natural: 1 });
		await applyResult(botched);
		await waitFor(() => agent.system.subdual > 0, { message: "the smasher hurt" });
		expect(agent.getFlag(SYSTEM_ID, "smashBarred") ?? []).toEqual([]);
	});

	it("a failed Maneuver on foot sprawls the runner, and a vehicle's error strains the vehicle (p117, p127–128)", async () => {
		const agent = await freshAgent();
		const run = await rollGcCheck(agent, "athletics", "maneuverFoot", { values: { dc: 40 }, natural: 2 });
		await applyResult(run);
		await waitFor(() => agent.statuses.has("sprawled"), { message: "sprawled" });
		const driver = await makeActor("agent");
		const car = await makeActor("vehicle", { name: "Smoke Sedan", system: { driver: driver.uuid } });
		const drive = await rollGcCheck(driver, "drive", "maneuverVehicle", { values: { dc: 25, gearGrade: "1" }, natural: 1 });
		expect(cardState(drive).apply.mount).toBe(car.uuid);
		const count = game.messages.size;
		await applyResult(drive);
		await waitFor(() => game.messages.contents.slice(count).some((message) => message.flags?.[SYSTEM_ID]?.damage?.target === car.uuid),
			{ message: "a damage card for the sedan" });
	});

	it("a slow ambush gives its side +5 Initiative, the surprise round and 2d6 sneak attack in it (p170)", async () => {
		const agent = await freshAgent(linked);
		const thug = await makeActor("npc", { name: "Smoke Mark", ...linked });
		await viewScene([
			{ actor: agent, x: 2, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: thug, x: 6, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		const card = await rollGcCheck(agent, "tactics", "ambush", { values: { dc: 5 }, more: [{ choice: "slow" }], natural: 15 });
		expect(cardState(card).apply.speed).toBe("slow");
		// The GC ticks who's in it: the agent's side, as it starts. The report comes once every edge is set.
		const count = game.messages.size;
		await applyResult(card);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.ambush.cardTitle", { name: agent.name })), "the ambush report");
		expect(ambushOf(agent)?.initiative).toBe(5);
		expect(ambushOf(thug)).toBe(null);
		expect(initiativeBonus(agent).parts.find((part) => part.name === loc("spycraft.ambush.title"))?.value).toBe(5);
		const tokens = canvas.tokens.placeables;
		const combat = await fight(tokens, tokens.map((token) => (token.document.actorId === agent.id ? 20 : 10)));
		await combat.startCombat();
		const ours = combat.combatants.find((combatant) => combatant.actor === agent);
		await waitFor(() => combat.surpriseList.includes(ours.id) && combat.isSurpriseRound, { message: "the agent's surprise round" });
		expect(combat.surpriseList.map((id) => combat.combatants.get(id)?.name)).toEqual([ours.name]);
		// The sneak attack dice are a rule of the agent's in the surprise round only.
		expect(rollRules(agent, "attack", rollerContext(agent), { scope: "attack" }).effects.sneakDice).toBe(2);
		await combat.delete();
	}, { timeout: 120_000 });
});
