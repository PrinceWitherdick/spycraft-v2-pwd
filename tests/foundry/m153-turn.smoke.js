/**
 * M153: your turn. The turn panel opening itself and following the GC's NPCs, Press and Delay taken back, a quick
 * attack with no dialog and from the targeting readout, a weapon dropped on the hotbar, a barred action greyed with
 * its reason, the stand off question's default, and the drag ruler's bands.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { delayCombatant, pressCombatant, undoTurnChange } from "../../module/actions/initiative.js";
import { waypointBand } from "../../module/actions/move-ruler.js";
import { refreshTargeting, targetReadouts } from "../../module/actions/targeting.js";
import { macroData, quickAttack } from "../../module/actions/turn.js";
import { FluidInitiativeApp } from "../../module/apps/FluidInitiativeApp.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, importFromPack, it, waitFor } from "./harness.js";
import { PISTOL, RIFLE, SLOW, agentWithGear, everyDie, fight, newMessage, pause, tokensDrawn, viewScene, withDice } from "./helpers.js";

/** The agent with a rifle and pistol, and a Thug 10 ft. away, targeted, in a started fight with the agent's turn first. */
async function agentsTurn(npcName = "Thug") {
	const agent = await agentWithGear();
	const npc = await importFromPack("npcs", npcName);
	await viewScene([
		{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
		{ actor: npc, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
	]);
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	agentToken.control({ releaseOthers: true });
	npcToken.setTarget(true, { releaseOthers: true });
	const combat = await fight([agentToken, npcToken], [30, 10]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.actor === agentToken.actor);
	await waitFor(() => combat.combatant?.id === combatant.id, { message: "the agent's turn" });
	return {
		agent: agentToken.actor, npc: npcToken.actor, agentToken, npcToken, combat, combatant,
		rifle: agentToken.actor.items.find((item) => item.name === RIFLE),
		pistol: agentToken.actor.items.find((item) => item.name === PISTOL)
	};
}

const release = () => canvas.tokens?.setTargets([]);

describe("m153-turn", () => {
	it("the GC's panel opens on the turn and follows it to the next", async () => {
		await game.settings.set(SYSTEM_ID, "turnPanelOpens", true);
		try {
			const { combat, combatant } = await agentsTurn();
			// The agent has no player, so its turn is the GC's to take, as the Thug's is. Core calls combatTurnChange once
			// the GC's turn events have run, so each step waits for the window before the next.
			await combat.nextTurn();
			const app = await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-fluid-follow`), { message: "the follow window" });
			await waitFor(() => app.combatant?.id === combat.combatant.id, { message: "on the Thug first" });
			await combat.previousTurn();
			await waitFor(() => app.combatant?.id === combatant.id, { message: "on the agent" });
			expect(app.element.querySelector(".spycraft-turn"), "the turn's section").toBeTruthy();
			await combat.nextTurn();
			await waitFor(() => app.combatant?.id === combat.combatant.id, { message: "on the Thug" });
			// The window takes its new combatant at once, and redraws its frame's title as the render it starts finishes.
			await waitFor(() => app.window.title.textContent.includes(combat.combatant.name), { message: "the title follows" });
			await app.close({ animate: false });
		} finally {
			await game.settings.set(SYSTEM_ID, "turnPanelOpens", false);
			release();
		}
	}, SLOW);

	it("a Press is taken back until the character acts", async () => {
		const { combat, combatant } = await agentsTurn();
		const turn = combat.turn;
		await pressCombatant(combatant);
		await waitFor(() => combatant.initiative === 10, { message: "the Press" });
		await undoTurnChange(combatant);
		await waitFor(() => combatant.initiative === 30, { message: "the count back" });
		expect(combatant.system.pressed, "Press unused").toBe(false);
		expect(combat.turn, "the turn kept").toBe(turn);
		expect(combat.combatant.id, "still the agent's").toBe(combatant.id);
		release();
	}, SLOW);

	it("a Delay can't be taken back once a half action is spent", async () => {
		const { combatant } = await agentsTurn();
		await delayCombatant(combatant, 25);
		await waitFor(() => combatant.initiative === 25, { message: "the Delay" });
		await combatant.update({ "system.spent": 1, "system.actions": 1 });
		await undoTurnChange(combatant);
		await pause(200);
		expect(combatant.initiative, "the Delay stands").toBe(25);
		release();
	}, SLOW);

	it("a quick attack rolls the dialog's defaults with no dialog, as the readout estimates", async () => {
		const { agent, rifle } = await agentsTurn();
		await refreshTargeting();
		await waitFor(() => targetReadouts().length === 1, { message: "the readout" });
		const estimate = targetReadouts()[0].rows.find((row) => row.id === rifle.id);
		const dialogs = dialogLog.length;
		const count = game.messages.size;
		await withDice(everyDie(10), () => quickAttack(agent, rifle.id));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(dialogLog.length, "no dialog").toBe(dialogs);
		expect(cardState(card).bonus, "the bonus").toBe(estimate.bonus);
		expect(cardState(card).dc, "the DC").toBe(estimate.dc);
		release();
	}, SLOW);

	it("a readout row is a button for the attack", async () => {
		const { rifle } = await agentsTurn();
		await refreshTargeting();
		const row = await waitFor(() => document.querySelector(`#hud .spycraft-target-readout__row[data-weapon-id="${rifle.id}"][role=button]`), { message: "the row" });
		const count = game.messages.size;
		await withDice(everyDie(10), async () => {
			row.click();
			await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		});
		release();
	}, SLOW);

	it("a weapon dropped on the hotbar makes a quick attack macro", async () => {
		const { agent, pistol } = await agentsTurn();
		const made = macroData({ type: "Item", uuid: pistol.uuid });
		expect(made?.command, "the macro's command").toBe(`game.system.api.quickAttack(${JSON.stringify(agent.uuid)}, ${JSON.stringify(pistol.id)});`);
		expect(macroData({ type: "Item", uuid: agent.items.find((item) => item.type !== "weapon")?.uuid ?? "" }), "not a weapon").toBe(null);
		release();
	}, SLOW);

	it("the panel greys an action the gate refuses, with the reason", async () => {
		const { agent, combatant } = await agentsTurn();
		await addStatus(agent, "enraged");
		const app = await FluidInitiativeApp.open(combatant);
		const regroup = await waitFor(() => app.element.querySelector("[data-action=regroup].spycraft-barred"), { message: "Regroup greyed" });
		expect(regroup.dataset.tooltip, "the reason").not.toBe(game.i18n.localize("spycraft.combat.regroupHint"));
		expect(app.element.querySelector(".spycraft-turn__condition")?.textContent ?? "", "the condition's bars").toContain(game.i18n.localize("spycraft.combat.regroup"));
		await app.close({ animate: false });
		release();
	}, SLOW);

	it("the GC's NPC isn't asked about a stand off in a fight, unless ticked", async () => {
		const agent = await agentWithGear();
		const npc = await importFromPack("npcs", "Hitman");
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: npc, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		const [agentToken, npcToken] = await tokensDrawn(agent, npc);
		npcToken.setTarget(true, { releaseOthers: true });
		await game.settings.set(SYSTEM_ID, "gcActionDice", 3);
		const combat = await fight([agentToken, npcToken], [30, 10]);
		await combat.startCombat();
		const pistol = agentToken.actor.items.find((item) => item.name === PISTOL);
		const count = game.messages.size;
		const dialogs = dialogLog.length;
		await withDice(everyDie(10), () => rollAttack(agentToken.actor, { weapon: pistol.id, quick: true }));
		await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(dialogLog.slice(dialogs).some((entry) => entry.title === game.i18n.localize("spycraft.standOff.title")), "not asked").toBe(false);
		const npcCombatant = combat.combatants.find((entry) => entry.actor === npcToken.actor);
		await npcCombatant.update({ "system.standOffAsk": true });
		answerDialog(() => "no");
		await withDice(everyDie(10), () => rollAttack(agentToken.actor, { weapon: pistol.id, quick: true }));
		expect(dialogLog.slice(dialogs).some((entry) => entry.title === game.i18n.localize("spycraft.standOff.title")), "asked once ticked").toBe(true);
		release();
	}, SLOW);

	it("the drag ruler's band follows the round's movement", async () => {
		const { agentToken, combatant } = await agentsTurn();
		const at = (distance, stage = "planned") => waypointBand(agentToken, { stage, measurement: { distance }, previous: null });
		const speed = agentToken.actor.system.speed;
		expect(at(5), "the bonus step").toBe("step");
		expect(at(speed), "a Standard Move").toBe("standard");
		expect(at(speed + 5), "the second move").toBe("second");
		expect(at(speed * 2 + 5), "a Run").toBe("run");
		expect(at(speed * 10), "too far").toBe("over");
		expect(at(5, "passed"), "the move's history is core's").toBe(null);
		await combatant.update({ "system.travelled": speed });
		expect(at(5), "after a Standard Move").toBe("second");
		release();
	}, SLOW);
});
