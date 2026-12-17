/**
 * M47, Subplots in play (p55–61): Compulsion and Fear saves counting toward completion, immunity and their failures;
 * a Debt's stress at each scene's end, its collectors and its completion at the Award; a Discredited fall charged
 * and won back; the Wanted event and surprise dice activation brings; the nemesis at his Tier; and the Intel Phase.
 *
 * The Award and Debt count agents a player owns, and the sandbox has only the Gamemaster, so the tests make a
 * player of their own (deleted afterwards).
 */
import { currentMission } from "../../module/actions/campaign.js";
import { recordCash } from "../../module/actions/cash.js";
import { rollSubplot, toggleSubplot, setSubplotRaise } from "../../module/actions/dossier.js";
import { eventState } from "../../module/actions/events.js";
import { awardMission, missionTotals, setIntelPhase } from "../../module/actions/mission.js";
import { newMission } from "../../module/actions/gear.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { clickCard, fillNext, flagOf, loc, makePlayer, newMessage, openTab, pause, setSetting, setting, withDice, SLOW } from "./helpers.js";
import { effectLength } from "../../module/foundry-compat.js";

/** An agent a player owns, at Career Level 1 in the Soldier class. */
async function ownedAgent(data = {}) {
	const user = await makePlayer();
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } }, data));
	const [soldier] = await giveItems(agent, "classes", "Soldier");
	await agent.update({ "system.advancement": [{ class: soldier.id, vitality: 6, attribute: "" }] });
	return agent;
}

/** A Subplot of a kind on an agent. */
async function subplotOf(agent, kind, data = {}) {
	const [item] = await agent.createEmbeddedDocuments("Item", [foundry.utils.mergeObject({ name: `Smoke ${kind}`, type: "subplot", system: { kind } }, data)]);
	return item;
}

/** Roll a Subplot's save with a natural result and wait for its card. */
async function saveWith(item, natural) {
	const count = game.messages.size;
	await withDice([[natural, 20]], () => rollSubplot(item));
	return newMessage(count, (message) => cardState(message)?.subplotSave?.subplot === item.uuid, "the Subplot's save");
}

describe("m47-subplots", () => {
	it("a Fear save activates the Subplot, counts toward 10, and its failures frighten or terrify (p57)", async () => {
		const agent = await ownedAgent();
		const fear = await subplotOf(agent, "fear", { system: { details: "crowds" } });
		await setSetting("gcActionDice", 0);
		const passed = await saveWith(fear, 19);
		const state = cardState(passed);
		expect(state.threat, "a save that can threaten").toBe(20);
		expect(cardOutcome(state).success).toBe(true);
		// The focus turning up activates it for the GC's die, outside the activation limits.
		await waitFor(() => fear.system.active && fear.system.progress === 1 && setting("gcActionDice") === 1, { message: "the Subplot active with 1 save" });
		// A failure counts nothing; Apply frightens.
		const failed = await saveWith(fear, 2);
		expect(cardOutcome(cardState(failed)).success).toBe(false);
		await pause();
		expect(fear.system.progress).toBe(1);
		expect(setting("gcActionDice"), "only the first save activates it").toBe(1);
		await clickCard(failed, "[data-check-action=resolve]");
		await waitFor(() => agent.statuses.has("frightened"), { message: "frightened" });
		// A critical failure terrifies.
		const fumble = await saveWith(fear, 1);
		expect(await commitCheckChange(fumble, { type: "error", dice: 1 }), "the GC's critical failure").toBe(true);
		await clickCard(game.messages.get(fumble.id), "[data-check-action=resolve]");
		await waitFor(() => agent.statuses.has("terrified"), { message: "terrified" });
		// A critical success counts and makes them immune until the mission ends, which stops the saves.
		const triumph = await saveWith(fear, 20);
		expect(await commitCheckChange(triumph, { type: "threat", dice: 1 }), "the critical success").toBe(true);
		await waitFor(() => fear.system.immune && fear.system.progress === 2, { message: "immune with 2 saves" });
		const count = game.messages.size;
		// Refused before any card, inside rollSubplot (module/actions/subplot-play.js rollSubplotSave).
		await rollSubplot(fear);
		expect(game.messages.size, "no save while immune").toBe(count);
		// Deleting the card takes it back.
		await game.messages.get(triumph.id).delete();
		await waitFor(() => !fear.system.immune && fear.system.progress === 1, { message: "the critical success undone" });
	}, SLOW);

	it("a failed Compulsion save holds the character to its focus for the rounds it missed by (p57)", async () => {
		const agent = await ownedAgent();
		const compulsion = await subplotOf(agent, "compulsion", { system: { details: "gambling" } });
		const card = await saveWith(compulsion, 2);
		const outcome = cardOutcome(cardState(card));
		expect(outcome.success).toBe(false);
		const margin = cardState(card).dc - outcome.result;
		await clickCard(card, "[data-check-action=resolve]");
		const effect = await waitFor(() => agent.effects.find((entry) => entry.flags?.[SYSTEM_ID]?.subplot?.subplot === compulsion.uuid), { message: "the compulsion's effect" });
		// The length given, in rounds: v14 shows a rounds effect outside a fight in seconds.
		expect(effectLength(effect).units).toBe("rounds");
		expect(effectLength(effect).value).toBe(Math.max(1, margin));
		expect(effect.name).toContain("gambling");
	}, SLOW);

	it("the GC activates Subplots and raises them only in the Intel Phase (p55)", async () => {
		const agent = await ownedAgent();
		const debt = await subplotOf(agent, "debt");
		await setIntelPhase(false);
		await setSetting("gcActionDice", 0);
		expect(await toggleSubplot(debt), "activating outside the Intel Phase").toBe(false);
		// New Mission starts the Intel Phase; ending a scene ends it.
		fillNext({});
		await newMission();
		await waitFor(() => currentMission().intelPhase, { message: "the Intel Phase" });
		expect(await toggleSubplot(debt)).toBe(true);
		await setSubplotRaise(debt, 1);
		expect(debt.system.raise).toBe(1);
		expect(setting("gcActionDice")).toBe(2);
		await endScene();
		await waitFor(() => !currentMission().intelPhase, { message: "the Intel Phase over" });
		await setSubplotRaise(debt, 2);
		expect(debt.system.raise, "no raise after the Intel Phase").toBe(1);
		// Lowering it gives the die back at any time.
		await setSubplotRaise(debt, 0);
		expect(setting("gcActionDice")).toBe(1);
	}, SLOW);

	it("a Debt harasses at each scene's end, sends collectors and completes on cash on hand (p57)", async () => {
		const agent = await ownedAgent();
		const debt = await subplotOf(agent, "debt");
		await setIntelPhase(true);
		await toggleSubplot(debt);
		const before = agent.system.stress;
		await endScene();
		await waitFor(() => agent.system.stress >= before + 2, { message: `2d4 stress (${agent.system.stress})` });
		// The collectors: 2 Tier II thugs, 1 more for a die.
		await setSetting("gcActionDice", 3);
		fillNext({ moreThugs: 1, higherTier: 0 });
		await rollSubplot(debt);
		const thugs = await waitFor(() => game.actors.find((actor) => actor.flags?.[SYSTEM_ID]?.subplot?.subplot === debt.uuid), { message: "the collectors" });
		expect(thugs.system.tier).toBe(2);
		expect(setting("gcActionDice")).toBe(2);
		// More than 4 dice is refused.
		fillNext({ moreThugs: 3, higherTier: 2 });
		// Refused before any die is spent, inside rollSubplot (module/actions/subplot-play.js sendCollectors).
		await rollSubplot(debt);
		expect(setting("gcActionDice")).toBe(2);
		// Ending the mission holding the debt completes it, and pays its completion XP.
		const owed = 50000;
		expect(missionTotals().agents.find((entry) => entry.actor === agent).completes.has(debt.id), "not paid yet").toBe(false);
		await recordCash(agent, owed, "Smoke windfall");
		const totals = missionTotals().agents.find((entry) => entry.actor === agent);
		expect(totals.completes.has(debt.id), "the cash covers it").toBe(true);
		answerDialog(() => "yes");
		expect(await awardMission()).toBe(true);
		await waitFor(() => debt.system.completed && debt.system.awarded, { message: "the Debt completed and paid" });
	}, SLOW);

	it("a Discredited fall is charged when it's chosen and won back at the Award (p57)", async () => {
		const agent = await ownedAgent();
		expect(agent.system.reputation).toBe(2);
		const subplot = await subplotOf(agent, "custom");
		// Making it Discredited on its sheet asks for the fall: 10 Reputation, the book's example.
		fillNext({});
		await subplot.update({ "system.kind": "discredited" });
		await waitFor(() => subplot.system.drop === 10 && agent.system.reputation === -8, { message: "the fall charged" });
		expect(subplot.system.target).toBe(2);
		await setIntelPhase(true);
		await toggleSubplot(subplot);
		expect(missionTotals().agents.find((entry) => entry.actor === agent).completes.has(subplot.id)).toBe(false);
		await agent.update({ "system.reputation": 2 });
		expect(missionTotals().agents.find((entry) => entry.actor === agent).completes.has(subplot.id)).toBe(true);
		answerDialog(() => "yes");
		await awardMission();
		await waitFor(() => subplot.system.completed, { message: "the Subplot completed" });
	}, SLOW);

	it("Wanted brings a free Wanted event; a nemesis gives surprise dice and stands at his Tier (p57–61)", async () => {
		const agent = await ownedAgent();
		const wanted = await subplotOf(agent, "wanted");
		await setIntelPhase(true);
		let count = game.messages.size;
		await toggleSubplot(wanted);
		const prompt = await newMessage(count, (message) => flagOf(message, "eventPrompt")?.event === "wanted", "the Wanted prompt");
		expect(flagOf(prompt, "eventPrompt").target).toBe(agent.uuid);
		await toggleSubplot(wanted);

		const nemesis = await subplotOf(agent, "nemesis");
		count = game.messages.size;
		await toggleSubplot(nemesis);
		const note = await newMessage(count, (message) => flagOf(message, "eventBudget"), "the surprise dice");
		expect(flagOf(note, "eventBudget").left).toBe(1);
		// A Surprise Chase from them is free, and spends them.
		await setSetting("gcActionDice", 5);
		const dice = setting("gcActionDice");
		count = game.messages.size;
		fillNext({ dice: 1 });
		await clickCard(note, "[data-event-budget=surpriseChase]");
		const event = await newMessage(count, (message) => eventState(message)?.event === "surpriseChase", "the Surprise Chase");
		expect(eventState(event).cost).toBe(0);
		expect(setting("gcActionDice")).toBe(dice);
		await waitFor(() => flagOf(game.messages.get(note.id), "eventBudget").left === 0, { message: "the dice spent" });
		// The nemesis: a sample special NPC at Tier III.
		fillNext({ name: "Smoke Nemesis" });
		await rollSubplot(nemesis);
		const made = await waitFor(() => nemesis.system.npc && fromUuidSync(nemesis.system.npc), { message: "the nemesis" });
		expect(made.name).toBe("Smoke Nemesis");
		expect(made.system.tier).toBe(3);
		expect(made.system.category).toBe("special");
		await made.sheet.close();
		// Three missions on, he's Tier IV.
		await nemesis.update({ "system.missionsActive": 3 });
		await rollSubplot(nemesis);
		await waitFor(() => made.system.tier === 4, { message: "Tier IV" });
		await made.sheet.close();
	}, SLOW);

	it("the Dossier counts the Subplots held, not the GC's activation (F-080)", async () => {
		const agent = await ownedAgent();
		await subplotOf(agent, "fear", { system: { details: "heights" } });
		const sheet = await renderSheet(agent);
		await openTab(sheet, "dossier");
		const line = await waitFor(() => [...sheet.element.querySelectorAll(".spycraft-file-head__end, .spycraft-muted")]
			.map((element) => element.textContent.trim()).find((text) => text.includes(loc("spycraft.agent.subplotsLine", { active: 1, limit: agent.system.allowances.subplots, completed: 0 }))), { message: "the Subplots line" });
		expect(line).not.toContain("active");
		await sheet.close();
	});
});
