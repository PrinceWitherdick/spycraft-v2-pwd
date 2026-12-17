/**
 * M48: talking across lines. Mediation between two sides (p147), Innuendo's shared message as a group check
 * (p160–161), Communication offered across regions (p125–126), a Sports showing's onlookers (p119), and the optional
 * Linguistics check (p126).
 */
import { languagesNow } from "../../module/actions/talk.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { mediationDc } from "../../module/rules/talk.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import {
	agentWithGear, applyResult, cardWith, change, clickCard, fillNext, linked, loc, newMessage, releaseTargets, rendered,
	rollGcCheck, setDc, setSetting, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** Characters on a fresh scene, with nothing targeted, once the canvas has settled. */
async function onScene(actors) {
	releaseTargets();
	await viewScene(actors.map((actor, index) => ({ actor, x: 2 + index, y: 2 })));
	await tokensDrawn(...actors);
}

/** The opening words of a localized line, before its first placeholder. */
const opening = (key) => loc(key, { time: "\u0000", name: "\u0000", one: "\u0000" }).split("\u0000")[0];

/** A card as it is now. */
const now = (message) => cardState(game.messages.get(message.id));

describe("talk", () => {
	it("Mediation asks for two sides, and the GC's rolls for them set the DC the mediator must beat (p147)", async () => {
		const agent = await makeActor("agent", linked);
		const union = await makeActor("npc", { name: "Smoke Union", ...linked });
		const board = await makeActor("npc", { name: "Smoke Board", ...linked });
		await onScene([agent, union, board]);
		const card = await rollGcCheck(agent, "networking", "mediation", {
			more: [{ [tokenOf(union).document.id]: true }, { [tokenOf(board).document.id]: true }]
		});
		const mediation = cardState(card).mediation;
		expect(mediation.sides.map((side) => side.name)).toEqual(["Smoke Union", "Smoke Board"]);
		expect(mediation.minutes).toBe(15);
		expect(cardState(card).dc).toBe(null);
		const element = await rendered(card, (html) => html.querySelector("[data-card-extra=mediationSide1]"));
		expectClean(element, "the Mediation card");
		stage("the sides' rolls");
		for (const index of [0, 1]) {
			const count = game.messages.size;
			await clickCard(card, `[data-card-extra=mediationSide${index}]`);
			await newMessage(count, (message) => cardState(message)?.check === "resistManipulate", "a side's Resist Manipulate");
		}
		await waitFor(() => now(card)?.dc != null, { message: "the DC set" });
		const results = game.messages.get(card.id).getFlag(SYSTEM_ID, "mediationSides");
		const { dc } = mediationDc([results[0], results[1]], cardOutcome(cardState(card)).bonus);
		expect(now(card).dc).toBe(dc);
		await applyResult(card);
		await cardWith(opening("spycraft.talk.mediation.took"));
	});

	it("a crowd on one side rolls at its Personnel Rating, and the talks take its bonus in hours (p147)", async () => {
		const agent = await makeActor("agent", linked);
		const envoy = await makeActor("npc", { name: "Smoke Envoy", ...linked });
		const strikers = await makeActor("npc", { name: "Smoke Strikers", ...linked, system: { crowd: 30 } });
		await onScene([agent, envoy, strikers]);
		const card = await rollGcCheck(agent, "networking", "mediation", {
			more: [{ [tokenOf(envoy).document.id]: true }, { [tokenOf(strikers).document.id]: true }]
		});
		const crowd = cardState(card).mediation.sides[1];
		expect(crowd.crowd.rating).toBe(2);
		expect(crowd.bonus).toBe(10);
		expect(cardState(card).mediation.minutes).toBe(600);
		const count = game.messages.size;
		await clickCard(card, "[data-card-extra=mediationSide1]");
		await newMessage(count, (message) => message.content.includes(loc("spycraft.talk.mediation.crowdRolled", { name: "Smoke Strikers", total: "\u0000", rating: 2 }).split("\u0000")[0]), "the crowd's roll");
		const side = await waitFor(() => game.messages.get(card.id).getFlag(SYSTEM_ID, "mediationSides")?.[1], { message: "the crowd's result kept" });
		expect(side.bonus).toBe(10);
	});

	it("a listener from another region is offered a Communication check, and a critical success finds a rhythm (p125–126)", async () => {
		// Trained in Impress: with no shared tongue, an untrained plea's cap of 15 less 20 bars it (p90, p103).
		const agent = await agentWithGear([]);
		await agent.update({ "system.actionDice.value": 3, "system.skills.cultures.focuses": ["Western Europe"], "system.skills.impress.bought": [4, 1, 1] });
		await waitFor(() => agent.system.skills.impress.ranks > 0, { message: "Impress ranks" });
		const listener = await makeActor("npc", { name: "Smoke Listener", ...linked, system: { region: "easternAsia" } });
		await onScene([agent, listener]);
		tokenOf(listener).setTarget(true, { releaseOthers: true });
		const plea = await rollGcCheck(agent, "impress", "persuasion", { more: [{}] });
		await rendered(plea, (html) => html.querySelector("[data-card-extra=communicate]"));
		stage("the Communication check");
		const count = game.messages.size;
		fillNext({});
		fillNext({ g__message: "average" });
		const talk = await withDice([[20, 20]], async () => {
			await clickCard(plea, "[data-card-extra=communicate]");
			return newMessage(count, (message) => cardState(message)?.check === "communication", "the Communication card");
		});
		// Average (DC 20) to Eastern Asia (+5).
		expect(cardState(talk).dc).toBe(25);
		expect(cardState(talk).target.uuid).toBe(listener.uuid);
		await setDc(talk, 1);
		fillNext({ value: 1 });
		await clickCard(talk, "[data-check-action=threat]");
		await waitFor(() => cardOutcome(now(talk)).critical, { message: "the critical success" });
		stage("the rhythm");
		const again = await rollGcCheck(agent, "impress", "persuasion", { more: [{}] });
		expect((await rendered(again)).querySelector("[data-card-extra=communicate]"), "no offer once in rhythm").toBe(null);
		fillNext({});
		expect(await rollSkillCheck(agent, "cultures", { check: "communication" }), "no check needed in rhythm").toBeFalsy();
		await applyResult(talk);
		await cardWith(loc("spycraft.talk.communication.rhythm", { name: agent.name, target: listener.name }));
	});

	it("Innuendo's takers roll against one DC and error range, the GC pays for an eavesdropper, and a threat keeps its result (p160–161)", async () => {
		// A threat lifts the result cap only on a check that succeeds under it (p98; F-050), so the takers hold a rank of
		// Sense Motive, a cap of 20, and a Career Level for it to count.
		const taker = async (name) => {
			const actor = await makeActor("agent", { name, ...linked, system: { attributes: { cha: { base: 16 } }, skills: { senseMotive: { bought: [1] } } } });
			const [soldier] = await giveItems(actor, "classes", "Soldier");
			await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
			await waitFor(() => actor.system.skills.senseMotive.ranks === 1, { message: `${name}'s rank` });
			return actor;
		};
		const sender = await taker("Smoke Sender");
		const recipient = await taker("Smoke Recipient");
		const watcher = await makeActor("npc", { name: "Smoke Watcher", ...linked });
		await onScene([sender, recipient, watcher]);
		await setSetting("gcActionDice", 2);
		const post = async () => {
			const app = await game.system.api.openGroupCheck();
			await waitFor(() => app.rendered, { message: "the Group Check window" });
			const form = app.element;
			change(form.querySelector("[name=mode]"), "innuendo");
			form.querySelector("[name=grade]").value = "average";
			for (const actor of [sender, recipient]) form.querySelector(`[name="agents.${actor.id}.include"]`).checked = true;
			form.querySelector(`[name=lead][value="${sender.id}"]`).checked = true;
			const count = game.messages.size;
			form.querySelector("button[type=submit]").click();
			// An exchange nobody need roll for is reported as it posts, so the card isn't always the last message.
			return waitFor(() => game.messages.contents.slice(count).find((message) => message.flags[SYSTEM_ID]?.group), { message: "the group card" });
		};
		const group = await post();
		const state = group.flags[SYSTEM_ID].group;
		expect(`${state.mode} ${state.dc} ${state.error}`).toBe("innuendo 20 1");
		expect(state.participants.map((entry) => entry.role).sort()).toEqual(["recipient", "sender"]);
		stage("the eavesdropper");
		fillNext({ choice: watcher.uuid });
		await clickCard(group, "[data-group-action=eavesdrop]");
		await waitFor(() => game.messages.get(group.id).flags[SYSTEM_ID].group.participants.length === 3, { message: "the eavesdropper added" });
		const rollFor = async (actor, face) => {
			const element = await rendered(group, (html) => html.querySelector(`[data-group-action=roll][data-actor="${actor.uuid}"]`));
			const before = game.messages.size;
			await withDice([[face, 20]], async () => {
				element.querySelector(`[data-group-action=roll][data-actor="${actor.uuid}"]`).click();
				await waitFor(() => game.messages.size > before, { message: "a taker's card" });
			});
			return game.messages.contents.at(-1);
		};
		const sent = await rollFor(sender, 20);
		expect(cardState(sent).group.error).toBe(1);
		expect(cardState(sent).dc).toBe(20);
		const heard = await rollFor(recipient, 20);
		await rollFor(watcher, 2);
		const report = await cardWith(loc("spycraft.talk.innuendo.reportTitle"));
		const summary = `${report.content} · ${JSON.stringify(cardState(heard))}`;
		expect(report.content.includes(loc("spycraft.talk.innuendo.readings.understood", { name: recipient.name })), summary).toBe(true);
		expect(report.content.includes(loc("spycraft.talk.innuendo.readings.missed", { name: "Smoke Watcher" })), summary).toBe(true);
		stage("the kept result");
		const before = game.messages.size;
		const second = await post();
		// Both threatened, so both keep their results for the minute, and neither rolls.
		const kept = second.flags[SYSTEM_ID].group.kept ?? {};
		expect([sender, recipient].map((actor) => kept[actor.uuid.replaceAll(".", "_")]?.lasts)).toEqual(["minute", "minute"]);
		const element = await rendered(second, (html) => html.textContent.includes(loc("spycraft.talk.innuendo.kept")));
		expect(element.querySelector("[data-group-action=roll]"), "no roll for a kept result").toBe(null);
		// With nobody to roll, it's reported at once.
		await cardWith(loc("spycraft.talk.innuendo.reportTitle"), before);
	}, { timeout: 90_000 });

	it("a Sports threat wins the onlookers over until a Sports check fails (p119)", async () => {
		const agent = await makeActor("agent", linked);
		const fan = await makeActor("npc", { name: "Smoke Fan", ...linked });
		await onScene([agent, fan]);
		const star = await rollGcCheck(agent, "athletics", "sports", { values: { dc: 1 }, natural: 20 });
		fillNext({});
		await applyResult(star);
		await waitFor(() => fan.system.dispositionToward(agent.id) === "intrigued", { message: "Intrigued" });
		const flop = await rollGcCheck(agent, "athletics", "sports", { values: { dc: 40 }, natural: 5 });
		await applyResult(flop);
		await waitFor(() => fan.system.dispositionToward(agent.id) === "neutral", { message: "Neutral again" });
	});

	it("under the Linguistics rule, a language is tried once, and a success gets by in it for the scene (p126)", async () => {
		await setSetting("linguistics", true);
		try {
			const agent = await makeActor("agent", { ...linked, system: { languages: ["English"] } });
			releaseTargets();
			const card = await rollGcCheck(agent, "cultures", "linguistics", { more: [{ language: "Basque", commonality: "rare" }] });
			expect(cardState(card).dc).toBe(30);
			await setDc(card, 1);
			await applyResult(card);
			await waitFor(() => languagesNow(agent).speaks.includes("Basque"), { message: "getting by in Basque" });
			fillNext({});
			fillNext({ language: "basque", commonality: "rare" });
			expect(await rollSkillCheck(agent, "cultures", { check: "linguistics" }), "a second try").toBeFalsy();
			const npc = await makeActor("npc", { name: "Smoke Speaker", system: { region: "westernEurope", languages: ["Basque"] } });
			const sheet = await renderSheet(npc);
			await waitFor(() => sheet.element.querySelector("[name='system.languages']"), { message: "the NPC's languages" });
			expect(sheet.element.querySelector("[name='system.region']").value).toBe("westernEurope");
			await sheet.close({ animate: false });
			const agentSheet = await renderSheet(agent);
			await waitFor(() => agentSheet.element.querySelector("[name='system.languages']"), { message: "the agent's languages" });
			await agentSheet.close({ animate: false });
		} finally {
			await setSetting("linguistics", false);
		}
	});
});
