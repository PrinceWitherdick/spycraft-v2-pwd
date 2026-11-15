/**
 * M46, conditions in play (p342–344): the checks and actions conditions rule out, waking and breaking fixation with
 * damage, emptying stunned and terrified hands, calming cards, scene-end and out-of-sight endings, an enraged
 * attacker's target and damage, nauseated final attacks, invisible movement, and a buried character's air and rescue.
 */
import { withdrawCombatant, recordAttack } from "../../module/actions/combat-actions.js";
import { finalAttackBlock, rageBlock, rollCalming } from "../../module/actions/condition-play.js";
import { BURIED_FLAG, addStatus, addStatuses, effectsAiming, gainConditionOn, hiddenFrom, removeStatuses } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { rollQuickCheck } from "../../module/actions/check.js";
import { drawWeapon } from "../../module/actions/readiness.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import {
	PISTOL, advanceClock, agentWithGear, applyResult, fight, fillNext, flagOf, newMessage, releaseTargets, rendered, rollGcCheck,
	tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent and others on a scene, in a fight started on the agent's turn.
 * @param {{actor: Actor, x: number, y: number, disposition: number}[]} others
 * @returns {Promise<{agent: Actor, combat: Combat, combatant: Combatant}>}
 */
async function battle(others, { statuses = [] } = {}) {
	releaseTargets();
	const agent = await makeActor("agent");
	// Given before the token is drawn: core's filter for invisible fails on a token drawn a moment ago.
	if (statuses.length) await addStatuses(agent, statuses);
	await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, ...others]);
	await tokensDrawn(agent, ...others.map((entry) => entry.actor));
	const tokens = [agent, ...others.map((entry) => entry.actor)].map(tokenOf);
	const combat = await fight(tokens, tokens.map((_token, index) => 20 - index * 5));
	await combat.startCombat();
	return { agent, combat, combatant: combat.combatants.find((entry) => entry.actorId === agent.id) };
}

const npc = () => makeActor("npc", { system: { category: "special" } });

describe("m46-conditions", () => {
	it("mute bars Language checks, nauseated Concentration checks, and enraged and entangled Tumble (p343–344)", async () => {
		const agent = await makeActor("agent");
		// A check ruled out posts no card (the warning comes back instead).
		const quick = async (input) => (await withDice([[15, 20]], () => rollQuickCheck(agent, input))) instanceof ChatMessage;
		await addStatus(agent, "mute");
		expect(await quick({ skill: "impress", attribute: "cha", tags: ["LNG"] }), "a Language check while mute").toBeFalsy();
		await removeStatuses(agent, ["mute"]);
		expect(await quick({ skill: "impress", attribute: "cha", tags: ["LNG"] }), "the same check once mute ends").toBeTruthy();
		await addStatus(agent, "nauseated");
		expect(await quick({ skill: "analysis", attribute: "int", tags: ["CNC"] }), "a Concentration check while nauseated").toBeFalsy();
		await removeStatuses(agent, ["nauseated"]);
		for (const status of ["enraged", "entangled"]) {
			await addStatus(agent, status);
			expect(await quick({ skill: "acrobatics", check: "tumble", attribute: "dex" }), `Tumble while ${status}`).toBeFalsy();
			await removeStatuses(agent, [status]);
		}
	});

	it("any damage wakes a sleeper and breaks a fixation, and a passed Notice/Awareness check wakes them too (p343–344)", async () => {
		const agent = await makeActor("agent");
		await addStatuses(agent, ["sleeping", "fixated"]);
		await applyDamage(agent, { amounts: [2], types: ["lethal"], ignoreDr: true, silent: true });
		await waitFor(() => !agent.statuses.has("sleeping") && !agent.statuses.has("fixated"), { message: "awake and unfixated" });
		// Asleep, they're blinded: an untrained Awareness check's cap of 15 less 20 would bar it (p90, p342).
		const sleeper = await agentWithGear([]);
		await sleeper.update({ "system.skills.notice.bought": [4, 1, 1] });
		await waitFor(() => sleeper.system.skills.notice.ranks > 0, { message: "Notice ranks" });
		await addStatus(sleeper, "sleeping");
		await withDice([[20, 20]], () => rollQuickCheck(sleeper, { skill: "notice", check: "awareness", attribute: "wis", dc: 2 }));
		await waitFor(() => !sleeper.statuses.has("sleeping"), { message: "woken by the check" });
	});

	it("a stunned character drops what's drawn, and a terrified one can't draw (p344)", async () => {
		const agent = await agentWithGear([PISTOL]);
		const pistol = agent.items.find((item) => item.type === "weapon" && item.name === PISTOL);
		expect(await drawWeapon(agent, pistol)).toBe(true);
		await addStatus(agent, "stunned");
		await waitFor(() => pistol.system.ready === "dropped", { message: "the pistol dropped" });
		await removeStatuses(agent, ["stunned"]);
		await addStatus(agent, "terrified");
		expect(await drawWeapon(agent, pistol), "no drawing while terrified").toBe(false);
	});

	it("an enraged character's card calms them with Tactics (Cha), DC 20, and a frenzied one at 30 (p343–344)", async () => {
		releaseTargets();
		// Trained in Tactics, since an untrained check's result is capped at 15.
		const [agent, foe] = [await agentWithGear([]), await npc()];
		await agent.update({ "system.skills.tactics.bought": [4, 1, 1] });
		await waitFor(() => agent.system.skills.tactics.ranks > 0, { message: "Tactics ranks" });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: foe, x: 4, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(agent, foe);
		tokenOf(agent).control({ releaseOthers: true });
		const count = game.messages.size;
		await gainConditionOn(foe, "enraged");
		const card = await newMessage(count, (message) => flagOf(message, "calm"), "the calm card");
		await rendered(card, (element) => element.querySelector("[data-calm-action=enraged]"));
		await gainConditionOn(foe, "enraged");
		await waitFor(() => foe.statuses.has("frenzied"), { message: "frenzied" });
		stage("the frenzied check");
		const hard = await withDice([[5, 20]], () => rollCalming(foe, "enraged"));
		expect(cardState(hard).dc, "frenzied's DC").toBe(30);
		expect(cardState(hard).skill).toBe("tactics");
		expect(cardOutcome(cardState(hard)).success, "a natural 5 falls short of 30").toBe(false);
		expect(foe.statuses.has("frenzied"), "still frenzied").toBe(true);
		await removeStatuses(foe, ["frenzied"]);
		stage("the enraged check");
		const easy = await withDice([[19, 20]], () => rollCalming(foe, "enraged"));
		expect(cardState(easy).dc, "enraged's DC").toBe(20);
		expect(cardOutcome(cardState(easy)).success, `a natural 19 makes 20 (${cardOutcome(cardState(easy)).result})`).toBe(true);
		await waitFor(() => !foe.statuses.has("enraged"), { message: "calmed" });
	});

	it("rage, fixation and fear end with the scene (p343–344)", async () => {
		const agent = await makeActor("agent");
		await addStatuses(agent, ["enraged", "fixated", "terrified"]);
		await endScene();
		await waitFor(() => ["enraged", "fixated", "terrified"].every((id) => !agent.statuses.has(id)), { message: "all ended" });
	});

	it("an enraged character can't Withdraw, and attacks the nearest opponent with lethal damage; frenzied, the nearest character (p343–344)", async () => {
		const [friend, near, far] = [await makeActor("agent"), await npc(), await npc()];
		const { agent, combatant } = await battle([
			{ actor: friend, x: 2, y: 3, disposition: FRIENDLY },
			{ actor: near, x: 4, y: 2, disposition: HOSTILE },
			{ actor: far, x: 9, y: 2, disposition: HOSTILE }
		]);
		await addStatus(agent, "enraged");
		await withdrawCombatant(combatant);
		expect(combatant.system.withdrawing, "no Withdraw").toBe(false);
		const at = (actor) => ({ token: tokenOf(actor), actor });
		expect(rageBlock(agent, { target: at(far) })?.key).toBe("spycraft.conditions.play.rageNearest");
		expect(rageBlock(agent, { target: at(near) })).toBe(null);
		expect(rageBlock(agent, { target: at(near), subdual: true })?.key).toBe("spycraft.conditions.play.rageSubdual");
		expect(rageBlock(agent, { target: at(near), trick: "fightDefensively" })?.key).toBe("spycraft.conditions.play.rageDefensive");
		await addStatus(agent, "frenzied");
		expect(rageBlock(agent, { target: at(near) })?.key, "the friend is nearer").toBe("spycraft.conditions.play.frenziedNearest");
		expect(rageBlock(agent, { target: at(friend) })).toBe(null);
	});

	it("a nauseated character makes 1 final attack a round (p344)", async () => {
		const foe = await npc();
		const { agent, combatant } = await battle([{ actor: foe, x: 4, y: 2, disposition: HOSTILE }]);
		await addStatus(agent, "nauseated");
		expect(finalAttackBlock(agent, "finalAttack")).toBe(null);
		await recordAttack(agent, "free", { action: "finalAttack" });
		await waitFor(() => combatant.system.finalAttacks === 1, { message: "the final attack counted" });
		expect(finalAttackBlock(agent, "finalAttack")?.key).toBe("spycraft.conditions.play.finalAttackSpent");
		expect(finalAttackBlock(agent, "standardAttack")).toBe(null);
	});

	it("an invisible character who ends the round on a move is hidden, and checks aimed at them are made blind (p344)", async () => {
		const foe = await npc();
		const { agent, combat, combatant } = await battle([{ actor: foe, x: 9, y: 2, disposition: HOSTILE }], { statuses: ["invisible"] });
		expect(effectsAiming(foe, agent).tags.VIS, "a Vision check aimed at them").toBe(-8);
		await tokenOf(agent).document.move([{ x: 400, y: 200 }]);
		await waitFor(() => combatant.system.movedLast && combatant.system.moveTo, { message: "the move recorded" });
		await combat.nextRound();
		await waitFor(() => agent.statuses.has("hidden"), { message: "hidden" });
		expect(hiddenFrom(agent, foe)).toBe(true);
	});

	it("an enraged character with no opponent in sight for 5 rounds passes out (p343)", async () => {
		const foe = await npc();
		const { agent, combat } = await battle([{ actor: foe, x: 12, y: 2, disposition: HOSTILE }]);
		await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [700, 0, 700, 2000] }]);
		await waitFor(() => canvas.walls.placeables.length === 1, { message: "the wall drawn" });
		await addStatus(agent, "enraged");
		for (let round = 1; round <= 5; round++) {
			stage(`round ${round}`);
			await combat.nextRound();
			await waitFor(() => agent.statuses.has("unconscious") || agent.getFlag(SYSTEM_ID, "unseen")?.enraged === round, {
				message: `${round} rounds unseen (${agent.getFlag(SYSTEM_ID, "unseen")?.enraged})`
			});
		}
		await waitFor(() => agent.statuses.has("unconscious") && !agent.statuses.has("enraged"), { message: "out cold" });
	});

	it("a buried character's air lasts 2 × Con minutes, and digging them out ends the held breath (p342)", async () => {
		const agent = await makeActor("agent", { system: { attributes: { con: { base: 10 } } } });
		await addStatus(agent, "buried");
		await waitFor(() => agent.getFlag(SYSTEM_ID, BURIED_FLAG), { message: "the air pocket" });
		expect(agent.getFlag(SYSTEM_ID, BURIED_FLAG).airUntil - game.time.worldTime).toBe(20 * 60);
		await advanceClock(20 * 60);
		await waitFor(() => agent.statuses.has("holdingBreath"), { message: "holding their breath" });
		await removeStatuses(agent, ["buried"]);
		await waitFor(() => !agent.statuses.has("holdingBreath") && !agent.getFlag(SYSTEM_ID, BURIED_FLAG), { message: "breathing again" });
	});

	it("a Smash digs out a buried character, and the buried roll it themselves at −8 (p118, p342)", async () => {
		releaseTargets();
		const [agent, victim] = [await makeActor("agent"), await makeActor("agent")];
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: victim, x: 3, y: 2 }]);
		await addStatus(victim, "buried");
		const dig = await rollGcCheck(agent, "athletics", "smash", { more: [{ choice: `buried:${victim.uuid}` }], natural: 15 });
		expect(cardState(dig).apply.buried).toBe(victim.uuid);
		// The rubble's Damage save bonus from Table 4.8 (p226; M118): paper, up to 1 in., +0.
		fillNext({ material: "paper", measure: "thickness:inch1" });
		await withDice([[1, 20]], async () => {
			await applyResult(dig);
			await waitFor(() => !victim.statuses.has("buried"), { message: "dug out" });
		});
		await addStatus(agent, "buried");
		const plain = await rollGcCheck(agent, "athletics", "smash", { more: [{ choice: "scenery" }], natural: 15 });
		const self = await rollGcCheck(agent, "athletics", "smash", { more: [{ choice: `buried:${agent.uuid}` }], natural: 15 });
		expect(cardOutcome(cardState(self)).result - cardOutcome(cardState(plain)).result, "−8 digging oneself out").toBe(-8);
	});
});
