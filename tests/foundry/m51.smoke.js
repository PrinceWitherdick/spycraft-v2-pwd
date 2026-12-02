/**
 * M51: Size's Reach (Table 5.13, p351), a henchman's or mastermind's cut to skill checks aimed at them (p449–450),
 * the drained condition and its recovery at a mission's end (p342–343), what a Knowledge check's result brings
 * (p101), and a Complex Task's time limit (p102).
 */
import { estimateTargets } from "../../module/actions/attack-estimate.js";
import { rollKnowledgeCheck, rollQuickCheck } from "../../module/actions/check.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { drainLevel, offerDrainRecovery, recoverLevel } from "../../module/actions/drain.js";
import { contagionEffect } from "../../module/actions/hazards.js";
import { rollSave } from "../../module/actions/save.js";
import { cardState } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import {
	advanceClock, cardElement, clickCard, fillNext, flagOf, loc, newMessage, releaseTargets, rendered, tokenOf,
	tokensDrawn, viewScene, warningKeys, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** An unarmed Standard Attack's estimate against a target, as the targeting readout works it out. */
function unarmedAgainst(attacker, target) {
	const [entry] = estimateTargets(attacker, tokenOf(attacker), [{ token: tokenOf(target), actor: target }]);
	return entry.estimates.at(-1);
}

/** Move a token to a square. */
async function moveTo(actor, x, y) {
	const token = tokenOf(actor);
	await token.document.update({ x: x * 100, y: y * 100 }, { animate: false });
	await waitFor(() => token.document.x === x * 100 && token.document.y === y * 100, { message: "the token to move" });
}

/** Three Career Levels recorded, of a class the agent doesn't hold, which is enough to count levels. */
const THREE_LEVELS = Array.from({ length: 3 }, () => ({ class: "", vitality: 4, attribute: "" }));

describe("m51", () => {
	it("Size sets Reach: Large reaches 2 squares, Tiny only its own square (Table 5.13, p351)", async () => {
		releaseTargets();
		const [agent, foe] = [await makeActor("agent"), await makeActor("npc", { system: { category: "special" } })];
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: foe, x: 7, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, foe);
		stage("Medium, 10 ft. away");
		expect(unarmedAgainst(agent, foe).flags, "Medium can't reach 10 ft.").toContain("outOfReach");
		await agent.update({ "system.size": "L" });
		expect(unarmedAgainst(agent, foe).flags, "Large reaches 10 ft.").not.toContain("outOfReach");
		stage("Tiny");
		await agent.update({ "system.size": "T" });
		await moveTo(foe, 6, 5);
		expect(unarmedAgainst(agent, foe).flags, "Tiny can't reach the next square").toContain("outOfReach");
		await moveTo(foe, 5, 5);
		expect(unarmedAgainst(agent, foe).flags, "Tiny reaches its own square").not.toContain("outOfReach");
		releaseTargets();
	});

	it("a skill check aimed at a henchman costs a die more to activate, and the card says so (p449–450)", async () => {
		const agent = await makeActor("agent");
		const henchman = await makeActor("npc", { system: { category: "special", qualities: [{ key: "henchman", rank: 1, choice: "" }] } });
		const thug = await makeActor("npc", { system: { category: "special" } });
		const roll = (target) => withDice([[12, 20]], () => rollQuickCheck(agent, { skill: "intimidate", attribute: "cha", aimedAt: target }));
		const plain = cardState(await roll(thug));
		const card = await roll(henchman);
		expect(cardState(card).threatCost, "a die more than against a thug").toBe(plain.threatCost + 1);
		expect(cardState(card).villain?.rank).toBe("henchman");
		expect(cardState(card).villain?.extraCost).toBe(1);
		const element = await rendered(card);
		expect(element.textContent, "the card's line").toContain(loc("spycraft.npc.villains.henchman"));
	});

	it("the drained status drains a level, Game Control's button another, never below Level 1, and taking it off gives them back (p342–343)", async () => {
		const agent = await makeActor("agent", { system: { advancement: THREE_LEVELS } });
		expect(agent.system.careerLevel).toBe(3);
		await addStatus(agent, "drained");
		await waitFor(() => agent.system.drained === 1, { message: "the first level drained" });
		expect(agent.system.careerLevel, "Level 2 while drained").toBe(2);
		expect(warningKeys(agent)).toContain("spycraft.warnings.drained");
		stage("the Toolkit's Drain a level");
		const toolkit = await game.system.api.openGmToolkit("agents");
		const row = (action) => `[data-agent-id="${agent.id}"] [data-action=${action}]`;
		await waitFor(() => toolkit.rendered && toolkit.element.querySelector(`${row("recoverLevel")}:not([disabled])`), { message: "the agent's row, drained" });
		toolkit.element.querySelector(row("drainLevel")).click();
		await waitFor(() => agent.system.drained === 2, { message: "the second level drained" });
		toolkit.element.querySelector(row("recoverLevel")).click();
		await waitFor(() => agent.system.drained === 1, { message: "a level recovered from the Toolkit" });
		toolkit.element.querySelector(row("drainLevel")).click();
		await waitFor(() => agent.system.drained === 2, { message: "drained again" });
		await toolkit.close({ animate: false });
		expect(agent.system.careerLevel).toBe(1);
		expect(await drainLevel(agent), "no draining below Level 1").toBe(false);
		stage("recovering");
		await recoverLevel(agent);
		expect(agent.system.drained).toBe(1);
		expect(agent.statuses.has("drained"), "still drained").toBe(true);
		await removeStatuses(agent, ["drained"]);
		await waitFor(() => agent.system.drained === 0, { message: "every level back" });
		expect(agent.system.careerLevel).toBe(3);
	});

	it("a failed stress save and a contagion each drain a level from a character drained already (p155, p341–342)", async () => {
		const agent = await makeActor("agent", { system: { advancement: Array.from({ length: 5 }, () => ({ class: "", vitality: 4, attribute: "" })) } });
		const failed = async (level) => {
			const count = game.messages.size;
			const card = await withDice([[2, 20]], () => rollSave(agent, "will", { dc: 28, reason: "Stress", consequence: { type: "shaken", condition: "drained" } }));
			const save = card ?? await newMessage(count, (message) => cardState(message)?.save, "the save");
			await clickCard(save, "[data-check-action=resolve]");
			await waitFor(() => agent.system.drained === level, { message: `${level} drained by stress` });
		};
		stage("stress, twice");
		await failed(1);
		await failed(2);
		expect(agent.statuses.has("drained")).toBe(true);
		stage("a contagion");
		const effect = { attributes: [], condition: null, lethal: null, conditions: [{ id: "drained", duration: null, unit: null }] };
		await contagionEffect(agent, effect, "Contagion");
		await waitFor(() => agent.system.drained === 3, { message: "a third by the contagion" });
		stage("at the floor");
		await contagionEffect(agent, effect, "Contagion");
		await contagionEffect(agent, effect, "Contagion");
		await waitFor(() => agent.system.drained === 4, { message: "the last level above the first" });
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(agent.system.drained, "never below Level 1").toBe(4);
		expect(agent.system.careerLevel).toBe(1);
		stage("two at once, on a character not drained yet");
		const other = await makeActor("agent", { system: { advancement: THREE_LEVELS } });
		await contagionEffect(other, effect, "Contagion");
		await contagionEffect(other, effect, "Contagion");
		await waitFor(() => other.system.drained === 2, { message: "both drains counted" });
	});

	it("drains a standard NPC's grades and a quality the GC picks, and gives them back (p343)", async () => {
		const guard = await makeActor("npc", {
			// Held at Threat Level 5, so its grades give bonuses to compare.
			system: { category: "standard", threatLevel: 5, grades: { initiative: 4, attack: 4, defense: 6, resilience: 5, damageSave: 5, vitality: 3 }, qualities: [{ key: "tough", rank: 1, choice: "" }, { key: "fearless", rank: 1, choice: "" }] }
		});
		// Some grades share a bonus at a Threat Level, so the stats are compared whole (tests/rules/drain.test.js checks each).
		const stats = JSON.stringify(guard.system.stats);
		fillNext({ choice: "1" });
		expect(await drainLevel(guard)).toBe(true);
		expect(guard.system.qualities[1].drained, "fearless drained").toBe(1);
		expect(JSON.stringify(guard.system.stats) !== stats, "the grades a step lower").toBe(true);
		expect(guard.system.checkBonuses?.morale ?? 0, "fearless gone").toBe(0);
		expect(guard.statuses.has("drained")).toBe(true);
		await recoverLevel(guard);
		expect(guard.system.qualities[1].drained).toBe(0);
		expect(JSON.stringify(guard.system.stats), "the grades back").toBe(stats);
		await waitFor(() => !guard.statuses.has("drained"), { message: "the status gone" });
	});

	it("rest leaves drained alone: it lingers until a mission's end (Table 5.8, p341)", async () => {
		const agent = await makeActor("agent", { system: { advancement: THREE_LEVELS } });
		await addStatus(agent, "drained");
		await waitFor(() => agent.system.drained === 1, { message: "drained" });
		const { passTimeFor } = await import("../../module/actions/rest.js");
		await passTimeFor(agent, { seconds: 7 * 86400, resting: true });
		expect(agent.statuses.has("drained"), "still drained after a week's rest").toBe(true);
		expect(agent.system.drained).toBe(1);
	});

	it("a mission's end offers the recovery check at DC 15 + 5 a level, and its success recovers a level (p343)", async () => {
		const agent = await makeActor("agent", { system: { advancement: THREE_LEVELS } });
		await addStatus(agent, "drained");
		await waitFor(() => agent.system.drained === 1, { message: "drained" });
		const count = game.messages.size;
		await offerDrainRecovery();
		const note = await newMessage(count, (message) => flagOf(message, "drainRecovery")?.actor === agent.uuid, "the recovery card");
		expect(flagOf(note, "drainRecovery").dc).toBe(20);
		stage("the card's button");
		const rolled = game.messages.size;
		await withDice([[2, 20]], () => clickCard(note, "[data-drain-action=recover]"));
		const card = await newMessage(rolled, (message) => cardState(message)?.drainRecovery?.note === note.id, "the recovery check");
		expect(cardState(card).skill).toBe("resolve");
		expect(cardState(card).attribute).toBe("wis");
		await waitFor(() => flagOf(game.messages.get(note.id), "drainRecovery").rolled, { message: "the card marked rolled" });
		await rendered(note, (html) => !html.querySelector("[data-drain-action]"));
		expect(agent.system.drained, "a failure recovers nothing").toBe(1);
		stage("a success");
		await withDice([[20, 20]], () => rollQuickCheck(agent, { skill: "resolve", attribute: "wis", dc: 2, extra: { drainRecovery: { note: note.id } } }));
		await waitFor(() => agent.system.drained === 0, { message: "the level recovered" });
		expect(flagOf(game.messages.get(note.id), "drainRecovery").recovered).toBe(true);
		await waitFor(() => !agent.statuses.has("drained"), { message: "the status gone" });
	});

	it("a Knowledge check's card gives the relay time, and a navigation's kind is kept (p101)", async () => {
		const agent = await makeActor("agent", { system: { advancement: THREE_LEVELS } });
		fillNext({ kind: "question", dc: "10" });
		const card = await withDice([[19, 20]], () => rollKnowledgeCheck(agent));
		expect(cardState(card).knowledgeKind).toBe("question");
		const element = await rendered(card);
		expect(element.textContent, "the relay line").toContain(loc("spycraft.knowledge.relayFree"));
		fillNext({ kind: "navigate", dc: "50" });
		const lost = await withDice([[2, 20]], () => rollKnowledgeCheck(agent));
		expect(cardState(lost).knowledgeKind).toBe("navigate");
		expect((await rendered(lost)).textContent, "a task's retry").toContain(loc("spycraft.knowledge.retry", { minutes: 5 }));
	});

	it("a Complex Task with a time limit fails when the clock passes it unfinished (p102)", async () => {
		const agent = await makeActor("agent");
		const task = await postTaskCard({ actor: agent.uuid, skill: "security", attribute: "int", dc: 2, challenges: 3, name: "Smoke timer", limit: 60 });
		const state = () => game.messages.get(task.id)?.flags?.[SYSTEM_ID]?.complexTask;
		expect(state().deadline, "the deadline").toBe(game.time.worldTime + 60);
		const element = await rendered(task);
		expect(element.textContent, "the time left").toContain(loc("spycraft.complex.timeLeft", { time: "" }).replace(/[.\s]+$/, ""));
		stage("a Challenge carries the clock");
		const count = game.messages.size;
		await withDice([[15, 20]], () => clickCard(task, "[data-task-action=roll]"));
		const check = await newMessage(count, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge");
		expect(cardState(check).complexTask.at).toBe(state().deadline - 60);
		await waitFor(() => state().progress?.done === 1, { message: "the first Challenge" });
		stage("each client counts the time down, with no rewrite of the card");
		const content = game.messages.get(task.id).content;
		await advanceClock(1);
		expect(game.time.worldTime < state().deadline, "still inside the limit").toBe(true);
		expect(game.messages.get(task.id).content, "the card isn't rewritten for a tick").toBe(content);
		expect((await rendered(task)).querySelector("[data-deadline]")?.textContent, "the countdown shown")
			.toContain(loc("spycraft.complex.timeLeft", { time: "" }).replace(/[.\s]+$/, ""));
		stage("the clock runs out");
		await advanceClock(120);
		await waitFor(() => state().progress?.failed && state().progress?.late, { message: "the task out of time" });
		await rendered(task, (html) => html.textContent.includes(loc("spycraft.complex.late")) && !html.querySelector("[data-task-action=roll]"));
		expect(cardElement(task)).toBeTruthy();
	});
});
