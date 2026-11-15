/**
 * Resources, NPCs and covert gear (milestone M43): the sample animals, security drone and vehicle crew member in the
 * npcs compendium; the people resource picks send and when they leave; Work Group, Smuggling, Reconnaissance, Phone
 * Line Trace and Cell Phone Dump; skeleton crews; an agent's own security device, poisons by the dose, and unmasking
 * a cover identity; augmented and alternate identity in play (p283–291, p448, p458).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { startDisarm } from "../../module/actions/disarm.js";
import { deviceState } from "../../module/actions/security.js";
import { hazardsOf } from "../../module/actions/hazards.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID, packId } from "../../module/system-id.js";
import { answerDialog, describe, expect, importFromPack, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { expectClean } from "./sheet-checks.js";
import {
	advanceClock, applyResult, clickCard, fillNext, loc, makePlayer, newMessage, releaseTargets, setSetting, tokenOf, tokensDrawn, viewScene,
	withDice, everyDie, SLOW
} from "./helpers.js";

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** A gear pick of a category. */
const pick = (name, category, system = {}) => ({ name, type: "gear", system: { category, caliber: 1, ...system } });

/** The companion an item sent, once it's there. */
const sentFor = (item) => waitFor(() => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, "companion")?.resource === item.uuid), {
	message: `what ${item.name} sends`
});

/** The npcs compendium's entry by name. */
async function sample(name) {
	const pack = game.packs.get(packId("npcs"));
	const entry = (await pack.getIndex()).find((row) => row.name === name);
	return pack.getDocument(entry._id);
}

describe("covert-gear", () => {
	it("the npcs compendium holds the 26 sample animals, the security drone and the vehicle crew member (p285, p291, p458)", async () => {
		const pack = game.packs.get(packId("npcs"));
		const actors = (await pack.getDocuments()).filter((actor) => actor.type === "npc");
		expect(actors.filter((actor) => actor.system.category === "animal").length).toBe(26);
		const drone = actors.find((actor) => actor.name === "Security Drone");
		expect(drone.system.construct, "a construct").toBe(true);
		expect(drone.system.dr).toBe(2);
		const crew = actors.find((actor) => actor.name === "Vehicle Crew Member");
		expect(crew.system.xp.total, "6 XP as printed").toBe(6);
		const bat = actors.find((actor) => actor.name === "Bat, Standard");
		expect(bat.system.speed, "–20 ft. on foot").toBe(10);
		expect(bat.system.flightSpeed).toBe(40);
		const wolf = await importFromPack("npcs", "Wolf");
		const sheet = await renderSheet(wolf);
		expectClean(sheet.element, "the wolf's sheet");
		await sheet.close();
	}, SLOW);

	it("a translator comes with 2 Cultures focuses, and leaves as the scene ends (p285)", async () => {
		const agent = await makeActor("agent");
		const translator = await own(agent, pick("Translator", "R", { caliber: 5 }));
		fillNext({ focus0: "French", focus1: "Arabic" });
		await runGearPlay(translator, "sendFor");
		const academic = await sentFor(translator);
		expect(academic.system.tier).toBe(1);
		expect(academic.system.skills.cultures.focuses.has("French")).toBe(true);
		expect(academic.testUserPermission(game.user, "OWNER")).toBe(true);
		await endScene();
		await waitFor(() => !game.actors.get(academic.id), { message: "the translator to leave" });
	}, SLOW);

	it("a doctor stays 24 hours at the resource's Power Rating in Tier; civilians come 4d6 × 5 and leave once one goes down (p283–284)", async () => {
		const agent = await makeActor("agent");
		const assistance = await own(agent, pick("Medical assistance", "R", { caliber: 3, powerRating: "3" }));
		await runGearPlay(assistance, "sendFor");
		const doctor = await sentFor(assistance);
		expect(doctor.name).toBe("Doctor");
		expect(doctor.system.tier).toBe(3);
		await advanceClock(24 * 3600 + 60);
		await waitFor(() => !game.actors.get(doctor.id), { message: "the doctor to go after 24 hours" });

		const gaggle = await own(agent, pick("Civilians, gaggle", "R", { caliber: 5 }));
		await withDice(everyDie(3, 6), () => runGearPlay(gaggle, "sendFor"));
		const civilians = await sentFor(gaggle);
		expect(civilians.system.crowd, "4d6 of 3s × 5").toBe(60);
		await civilians.toggleStatusEffect("unconscious", { active: true });
		await waitFor(() => !game.actors.get(civilians.id), { message: "the civilians to leave" });
	}, SLOW);

	it("a trained animal is within the resource's XP, learns a trained quality if it lacks one, and goes with the pick (p283)", async () => {
		const agent = await makeActor("agent");
		const resource = await own(agent, pick("Animal, trained", "R", { caliber: 4, powerRating: "4" }));
		const wolf = await sample("Wolf");
		fillNext({ choice: wolf.uuid });
		fillNext({ choice: "attackOnCommand" });
		await runGearPlay(resource, "bringAnimal");
		const animal = await sentFor(resource);
		expect(animal.system.trainer).toBe(agent.id);
		expect(animal.system.qualities.some((entry) => entry.key === "attackOnCommand")).toBe(true);
		await resource.delete();
		await waitFor(() => !game.actors.get(animal.id), { message: "the animal to go with its pick" });
	}, SLOW);

	it("an owned vehicle's skeleton crew is its first Occupancy less 1 (p291)", async () => {
		const agent = await makeActor("agent");
		const van = await own(agent, { name: "Smoke van", type: "vehicle", system: { occupancy: "5+2", pick: { source: "possession", category: "" } } });
		await runGearPlay(van, "callCrew");
		const crew = await sentFor(van);
		expect(crew.system.crowd).toBe(4);
		expect(crew.system.tier).toBe(1);
	}, SLOW);

	it("a Work Group delivers a result taken 20; Smuggling refuses a Restricted item a Caliber too high (p285)", async () => {
		const agent = await makeActor("agent");
		const group = await own(agent, pick("Work group", "R", { caliber: 3, powerRating: "4" }));
		let count = game.messages.size;
		fillNext({ choice: "lab.analysis" });
		await runGearPlay(group, "work");
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.support.workGroups.lab")), "the work group card");
		expect(card.content).toContain("40");
		const smuggling = await own(agent, pick("Smuggling", "R", { caliber: 3 }));
		const rifleCase = await own(agent, pick("Smoke rifle case", "T", { caliber: 3, streetValue: "R$2,500" }));
		expect(rifleCase.system.restricted, "an R before the price").toBe(true);
		count = game.messages.size;
		fillNext({ choice: rifleCase.uuid });
		await runGearPlay(smuggling, "smuggle");
		await newMessage(count, (message) => message.content.includes(loc("spycraft.support.restrictedNote").trim()), "the smuggling card");
	}, SLOW);

	it("Reconnaissance photographs take their penalty; a Phone Line Trace narrows the call down; the GC shields a phone dump (p284)", async () => {
		const agent = await makeActor("agent");
		const photographs = await own(agent, pick("Reconnaissance, broad", "R", { caliber: 2 }));
		let count = game.messages.size;
		fillNext({});
		await withDice([[10, 20]], () => runGearPlay(photographs, "photographs"));
		const look = await newMessage(count, (message) => cardState(message)?.skill === "search", "the Search card");
		expect(cardState(look).reason).toContain("−6");

		await own(agent, pick("Computer, laptop", "E", { powerRating: "4" }));
		const trace = await own(agent, pick("Phone line trace", "R", { caliber: 4 }));
		count = game.messages.size;
		// The GC lowers the DC in the dialog, so a blank agent's roll succeeds.
		fillNext({ dc: 5 });
		await withDice([[18, 20]], () => runGearPlay(trace, "trace"));
		const check = await newMessage(count, (message) => cardState(message)?.apply?.kind === "phoneTrace", "the trace check");
		await applyResult(check);
		await waitFor(() => trace.getFlag(SYSTEM_ID, "phoneTrace") === 1, { message: "the trace to narrow" });

		const dump = await own(agent, pick("Cell phone dump", "R", { caliber: 4 }));
		await setSetting("gcActionDice", 3);
		await runGearPlay(dump, "shield");
		await waitFor(() => !agent.items.get(dump.id), { message: "the pick to come back" });
		expect(game.settings.get(SYSTEM_ID, "gcActionDice")).toBe(1);
	}, SLOW);

	it("an agent's own security device catches NPCs, not the team (p285)", async () => {
		releaseTargets();
		const player = await makePlayer();
		const agent = await makeActor("agent", { ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const npc = await makeActor("npc");
		await setSetting("threatLevel", 16);
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 20, y: 5 }]);
		const device = await own(agent, pick("Security device", "S", { caliber: 3, powerRating: "4" }));
		const count = game.messages.size;
		fillNext({ choice: "chemicalSniffer" });
		await runGearPlay(device, "setUpDevice");
		const card = await newMessage(count, (message) => deviceState(message)?.key === "chemicalSniffer", "the device card");
		expect(deviceState(card).placedBy, "it's the agent's own").toBe(agent.uuid);
		await tokenOf(agent).document.update({ x: 1200 });
		await tokenOf(agent).document.update({ x: 600 });
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(deviceState(game.messages.get(card.id)).status, "the team doesn't trip it").toBe("armed");
		await tokenOf(npc).document.update({ x: 700 });
		await waitFor(() => deviceState(game.messages.get(card.id)).status === "triggered", { message: "the NPC to trip it" });
	}, SLOW);

	it("a poison pick doses the target, and its antidote cures that poison (p290)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const npc = await makeActor("npc");
		await viewScene([agent, npc]);
		const [, target] = await tokensDrawn(agent, npc);
		target.setTarget(true, { releaseOthers: true });
		const poison = await own(agent, pick("Basic poison, knockout", "T", { caliber: 2 }));
		fillNext({ choice: "injury" });
		// In a wound, a standing target takes a Called Shot with a syringe (p337; M117).
		answerDialog(() => "yes");
		await runGearPlay(poison, "dose");
		const victim = tokenOf(npc).actor;
		await waitFor(() => hazardsOf(victim).contagions.some((entry) => entry.contagion === "basic.knockoutPoison"), { message: "the poison to start" });
		await waitFor(() => poison.getFlag(SYSTEM_ID, "poisonStock")?.doses === 2, { message: "a dose spent" });
		await runGearPlay(poison, "antidote");
		await waitFor(() => !hazardsOf(tokenOf(npc).actor).contagions.length, { message: "the antidote to cure it" });
		expect(poison.getFlag(SYSTEM_ID, "poisonStock").antidotes).toBe(2);
		releaseTargets();
	}, SLOW);

	it("the GC looks into a cover identity, and completing the task blows it (p288)", async () => {
		const agent = await makeActor("agent");
		const investigator = await makeActor("npc");
		const cover = await own(agent, pick("Cover identity", "T", { caliber: 1, powerRating: "1" }));
		const count = game.messages.size;
		fillNext({ investigator: investigator.uuid, dossier: 0 });
		await runGearPlay(cover, "lookInto");
		const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask?.kind === "unmask", "the task card");
		expect(task.flags[SYSTEM_ID].complexTask.dc).toBe(15);
		const rolled = game.messages.size;
		await withDice(everyDie(19), async () => {
			await clickCard(task, "[data-task-action=roll]");
			await newMessage(rolled, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge card");
		});
		await waitFor(() => cover.getFlag(SYSTEM_ID, "blown"), { message: "the identity to be blown" });
	}, SLOW);

	it("an augmented NPC's fitted weapon can't be disarmed, and an alternate identity raises checks to see through it by 10 (p448)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { system: { qualities: [{ key: "augmented", rank: 2, choice: "Claws" }, { key: "alternateIdentity", rank: 1 }], alternateForm: true } });
		await own(npc, { name: "Claws", type: "weapon", system: { category: "edged", ready: "drawn" } });
		const disarm = await startDisarm(agent, { weapon: null, target: npc, targetName: npc.name, twoHands: false, ranged: false });
		expect(Boolean(disarm?.modifiers), "no contest for a fitted weapon").toBe(false);
		expect(npc.system.seeThroughDc).toBe(10);
		await viewScene([agent, npc]);
		const [, target] = await tokensDrawn(agent, npc);
		target.setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ dc: 15 });
		await withDice([[10, 20]], () => rollSkillCheck(agent, "notice", { check: "awareness" }));
		const card = await newMessage(count, (message) => cardState(message)?.skill === "notice", "the Notice card");
		expect(cardState(card).dc, "DC 15 + 10").toBe(25);
		releaseTargets();
	}, SLOW);
});
