/**
 * M154: running a crowd. Initiative rolled by kind from Roll NPCs and the start's question, the surprise picker's
 * "every opponent", a group of mooks attacking on one card whose hits roll their damage together, a combatant who
 * can't act passed over with their turn still run, a standard NPC marked defeated as it drops, the health word and
 * the readied weapon's shots on the tracker.
 */
import { attackWithGroup } from "../../module/actions/crowd.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { setUpSurprise } from "../../module/actions/combat-actions.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, importFromPack, it, waitFor } from "./harness.js";
import { SLOW, agentWithGear, everyDie, fight, flagOf, makePlayer, newMessage, pause, viewScene, withDice } from "./helpers.js";

/** An agent and some Thugs, the Thugs' tokens unlinked and hostile, in a fight not yet started. */
async function crowd(count = 3) {
	const agent = await agentWithGear();
	const thug = await importFromPack("npcs", "Thug");
	await viewScene([
		{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
		...Array.from({ length: count }, (_, index) => ({ actor: thug, x: 7, y: 3 + index * 2, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }))
	]);
	const tokens = await waitFor(() => {
		const drawn = canvas.tokens.placeables.filter((token) => token.targetArrows);
		return drawn.length === count + 1 && drawn;
	}, { message: "the tokens drawn" });
	const agentToken = tokens.find((token) => token.document.actorId === agent.id);
	const thugTokens = tokens.filter((token) => token.document.actorId === thug.id);
	return { agent, thug, agentToken, thugTokens, tokens };
}

const release = () => {
	canvas.tokens?.setTargets([]);
	canvas.tokens?.releaseAll();
};

describe("m154-crowd", () => {
	it("Roll NPCs rolls each kind once and leaves the agent to roll their own", async () => {
		// The agent a player's: anyone no player owns is the GC's crowd, an agent too (M154).
		const player = await makePlayer();
		try {
			const { agent, tokens } = await crowd(3);
			await agent.update({ [`ownership.${player.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
			const combat = await fight(tokens);
			const count = game.messages.size;
			await combat.rollNPC();
			const thugs = combat.combatants.filter((combatant) => !combatant.hasPlayerOwner && combatant.actor?.type === "npc");
			await waitFor(() => thugs.every((combatant) => Number.isFinite(combatant.initiative)), { message: "the Thugs' counts" });
			expect(new Set(thugs.map((combatant) => combatant.initiative)).size, "one count for the kind").toBe(1);
			const cards = [...game.messages].slice(count).filter((message) => cardState(message)?.initiative);
			expect(cards.length, "one card for the group").toBe(1);
			const agentRow = combat.combatants.find((combatant) => combatant.actorId === agent.id);
			expect(Number.isFinite(agentRow.initiative), "the agent's left to its player").toBe(false);
		} finally {
			await player.delete();
		}
	}, SLOW);

	it("Roll NPCs leaves the solo tutorial's agent to its reader, though no player owns it (M214)", async () => {
		const { agent, tokens } = await crowd(2);
		await agent.update({ [`flags.${SYSTEM_ID}.tutorial`]: { run: "smoke", part: "agent" } });
		const combat = await fight(tokens);
		const rowOf = (is) => combat.combatants.filter((combatant) => is(combatant.actor));
		await combat.rollNPC();
		await waitFor(() => rowOf((actor) => actor.type === "npc").every((combatant) => Number.isFinite(combatant.initiative)), { message: "the Thugs' counts" });
		expect(rowOf((actor) => actor.id === agent.id).map((combatant) => Number.isFinite(combatant.initiative))).toEqual([false]);
	}, SLOW);

	it("the start's question rolls the crowd by kind", async () => {
		const { tokens } = await crowd(2);
		const combat = await fight(tokens);
		answerDialog(() => "yes");
		await combat.startCombat();
		await waitFor(() => combat.started && combat.combatants.every((combatant) => Number.isFinite(combatant.initiative)), { message: "every count" });
		const thugs = combat.combatants.filter((combatant) => combatant.actor?.type === "npc");
		expect(thugs[0].initiative, "the Thugs share a count").toBe(thugs[1].initiative);
	}, SLOW);

	it("the surprise picker ticks every opponent in one click", async () => {
		const { tokens } = await crowd(2);
		const combat = await fight(tokens, [20, 10, 10]);
		answerDialog(async (_dialog, element) => {
			element.querySelector("[data-pick='0']").click();
			await pause(50);
			return "ok";
		});
		await setUpSurprise(combat);
		const opponents = combat.combatants.filter((combatant) => combatant.actor?.type === "npc").map((combatant) => combatant.id);
		expect([...combat.surpriseList].sort(), "every opponent").toEqual(opponents.sort());
	}, SLOW);

	it("three Thugs attack on one card, and its button rolls the hits' damage", async () => {
		const { agentToken, thugTokens, tokens } = await crowd(3);
		const combat = await fight(tokens, [5, 20, 19, 18]);
		await combat.startCombat();
		try {
			for (const token of thugTokens) token.control({ releaseOthers: false });
			agentToken.setTarget(true, { releaseOthers: true });
			const count = game.messages.size;
			answerDialog(() => "ok");
			const group = await withDice(everyDie(19), () => attackWithGroup(thugTokens));
			expect(group, "the group card").toBeTruthy();
			const state = flagOf(group, "groupAttack");
			expect(state.members.length, "a row per attacker").toBe(3);
			const members = state.members.map((member) => game.messages.get(member.message));
			expect(members.every((message) => cardState(message)?.crowd?.id === state.id), "each card knows its group").toBe(true);
			const element = await waitFor(() => document.querySelector(`#chat [data-message-id="${group.id}"]`), { message: "the group card drawn" });
			await waitFor(() => element.querySelectorAll(".spycraft-group-attack__row").length === 3, { message: "three rows" });
			const folded = document.querySelector(`#chat [data-message-id="${members[0].id}"]`);
			expect(folded?.classList.contains("spycraft-group-member--folded"), "a member's card folded").toBe(true);
			element.querySelector("[data-crowd-member]").click();
			await waitFor(() => !folded.classList.contains("spycraft-group-member--folded"), { message: "the card opened out" });
			const button = await waitFor(() => document.querySelector(`#chat [data-message-id="${group.id}"] [data-crowd-action=damage]`), { message: "the damage button" });
			button.click();
			await newMessage(count, (message) => flagOf(message, "damage"), "a damage card");
			await waitFor(() => members.every((message) => cardState(game.messages.get(message.id))?.attack?.damageMessage), { message: "every hit's damage rolled" });
		} finally {
			release();
		}
	}, SLOW);

	it("passes over a stunned Thug, running its turn's start and end", async () => {
		const { tokens } = await crowd(2);
		const combat = await fight(tokens, [30, 20, 10]);
		await combat.startCombat();
		const [first, stunned, last] = combat.turns;
		await addStatus(stunned.actor, "stunned");
		await waitFor(() => combat.combatant?.id === first.id, { message: "the first turn" });
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.id === last.id, { message: "the turn passed to the last" });
		await waitFor(() => combat.combatants.get(stunned.id).system.turnStarted === combat.round, { message: "the passed turn started" });
		expect(combat.combatants.get(stunned.id).system.turnEnded, "and ended").toBe(combat.round);
		const row = await waitFor(() => ui.combat.element.querySelector(`li.combatant[data-combatant-id="${stunned.id}"]`), { message: "the row" });
		expect(row.classList.contains("spycraft-passed-over"), "marked on the tracker").toBe(true);
		await game.settings.set(SYSTEM_ID, "passOverUnable", false);
		try {
			// Back to the first turn, then on: with passing off, the next turn is the stunned Thug's.
			await combat.previousTurn();
			await combat.previousTurn();
			await waitFor(() => combat.combatant?.id === first.id, { message: "back to the first turn" });
			await combat.nextTurn();
			await waitFor(() => combat.combatant?.id === stunned.id, { message: "the stunned Thug's turn with passing off" });
		} finally {
			await game.settings.set(SYSTEM_ID, "passOverUnable", true);
		}
	}, SLOW);

	it("a standard NPC that drops is defeated, and getting up takes it back", async () => {
		const { tokens } = await crowd(1);
		const combat = await fight(tokens, [20, 10]);
		const thug = combat.combatants.find((combatant) => combatant.actor?.type === "npc");
		await addStatus(thug.actor, "unconscious");
		await waitFor(() => combat.combatants.get(thug.id).defeated, { message: "defeated" });
		await removeStatuses(thug.actor, ["unconscious"]);
		await waitFor(() => !combat.combatants.get(thug.id).defeated, { message: "no longer defeated" });
	}, SLOW);

	it("the tracker shows the Thug's health word, and the agent's shots", async () => {
		const { agent, tokens } = await crowd(1);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		const thug = combat.combatants.find((combatant) => combatant.actor?.type === "npc");
		await thug.actor.update({ "system.sceneDamage": 4 });
		// The row drew "Unhurt" as the fight started; it's drawn again with the damage.
		const hurt = game.i18n.localize("spycraft.squad.health.hurt");
		await waitFor(() => ui.combat.element.querySelector(`li.combatant[data-combatant-id="${thug.id}"] .spycraft-crowd-row__health`)?.textContent === hurt, { message: "the word" });
		expect(thug.actor.system.health, "the derived bar").toEqual({ value: 16, max: 20 });
		const agentRow = combat.combatants.find((combatant) => combatant.actor?.id === agent.id);
		await waitFor(() => ui.combat.element.querySelector(`li.combatant[data-combatant-id="${agentRow.id}"] .spycraft-crowd-row__shots`), { message: "the shots" });
	}, SLOW);

	it("a new agent's and NPC's tokens show their bars to owners", async () => {
		const agent = await CONFIG.Actor.documentClass.create({ name: "Smoke bars agent", type: "agent" });
		const npc = await CONFIG.Actor.documentClass.create({ name: "Smoke bars NPC", type: "npc" });
		expect(agent.prototypeToken.displayBars).toBe(CONST.TOKEN_DISPLAY_MODES.OWNER);
		expect(agent.prototypeToken.bar1.attribute).toBe("vitality");
		expect(agent.prototypeToken.bar2.attribute).toBe("wounds");
		expect(npc.prototypeToken.bar1.attribute).toBe("health");
	}, SLOW);
});
