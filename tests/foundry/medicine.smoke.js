/**
 * Medicine and R&R beyond their plain success (module/actions/medicine.js, p140, p143–145, p151, p342): First Aid on a
 * standard NPC, its error's harm, the dying refused and a bleeding patient helped again; Stabilize's threat, error and
 * critical failure, and a poison held; Surgery on a critical injury and on permanent attribute damage; Therapy's DC,
 * retries, the condition it eases, Harassment's hold and conditioning; R&R's error and combat; and Treatment's day
 * rate, its hour between tries, its error and critical failure, and a disease held. body.smoke.js drives First Aid,
 * Stabilize, Surgery and R&R's plain success. Also a Concentration check made out of a fight (p103;
 * module/actions/concentration.js): Therapy's 4 hours on the game clock for healer and patient, through a fight and
 * to the clock's end, the GC's buttons, a varying check's time asked of the GC, and the scene's end.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { addStatus, hasCondition } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { exposeTo, runningContagions } from "../../module/actions/hazards.js";
import { medicineOf, treatmentRate } from "../../module/actions/medicine.js";
import { passTimeFor } from "../../module/actions/rest.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import {
	advanceClock, agentWithGear, applyResult, clickCard, fight, fillNext, flagOf, linked, loc, newMessage, releaseTargets, rollGcCheck, setDc, setSetting,
	tokenOf, tokensDrawn, viewScene, withDice, workDone, SLOW
} from "./helpers.js";

/** A check card's state as it is now. */
const current = (message) => cardState(game.messages.get(message.id));

/** The check dialog's answer for a check that needs its kit: it's to hand. */
const KIT = { values: { gearGrade: "1" } };

/** As the GC, spend an action die from the pool to turn a card's error into a critical failure. */
async function activateError(card) {
	stage("activating the error");
	await setSetting("gcActionDice", 4);
	fillNext({ value: 1 });
	await clickCard(card, "[data-check-action=error]");
	await waitFor(() => current(card)?.errorDice === 1, { message: "the error activated" });
}

/** A message's text as it reads, the HTML escapes undone. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Apply a card, waiting for the report that holds the localized line. */
async function applyFor(card, key, data) {
	const count = game.messages.size;
	await applyResult(card);
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a card saying "${text}"`);
}

/** A healer and the patients on a scene, the tokens drawn. */
async function ward(...patients) {
	releaseTargets();
	// Wis 12: a +1 to Medicine checks and Therapy's stress.
	const healer = await makeActor("agent", { name: "Smoke Healer", ...linked, system: { attributes: { wis: { base: 12 } } } });
	await viewScene([healer, ...patients]);
	await tokensDrawn(healer, ...patients);
	return healer;
}

/** Aim at one character. */
const aimAt = (actor) => tokenOf(actor).setTarget(true, { releaseOthers: true });

/** A dying agent at −2 wounds. */
async function dying(name) {
	const patient = await makeActor("agent", { name, ...linked });
	await patient.update(patient.system.healthUpdate("wounds", -2));
	await patient.toggleStatusEffect("dying", { active: true });
	return patient;
}

/** Roll a check that should be refused, failing if a card posts. */
async function refused(actor, skill, check, values = {}) {
	const count = game.messages.size;
	fillNext(values);
	expect(await rollSkillCheck(actor, skill, { check }), `${skill}/${check} refused`).toBeFalsy();
	expect(game.messages.size, "no card").toBe(count);
}

describe("medicine", () => {
	it("First Aid takes half a standard NPC's damage this scene, at DC 15 + that damage (p143–144)", async () => {
		const grunt = await makeActor("npc", { name: "Smoke Grunt", ...linked });
		const healer = await ward(grunt);
		await grunt.update({ "system.sceneDamage": 8 });
		aimAt(grunt);
		const card = await rollGcCheck(healer, "medicine", "firstAid", KIT);
		expect(current(card).dc).toBe(23);
		await setDc(card, 1);
		await applyFor(card, "spycraft.medicine.sceneHealed", { amount: 4 });
		expect(grunt.system.sceneDamage).toBe(4);
		releaseTargets();
	}, SLOW);

	it("a First Aid error costs a special patient 1 lethal and 1d6 subdual, and a dying one needs Stabilize first (p143–144)", async () => {
		// An agent of Career Level 3, with vitality to lose.
		const patient = await agentWithGear([]);
		const faint = await dying("Smoke Faint");
		const healer = await ward(patient, faint);
		const vitality = patient.system.vitality.max - 6;
		await patient.update(patient.system.healthUpdate("vitality", vitality));
		aimAt(patient);
		const card = await rollGcCheck(healer, "medicine", "firstAid", { ...KIT, natural: 1 });
		await setDc(card, 99);
		await withDice([[4, 6]], () => applyFor(card, "spycraft.medicine.harmed"));
		expect(patient.system.subdual, "1d6 subdual").toBe(4);
		expect(patient.system.vitality.value, "1 lethal").toBe(vitality - 1);
		stage("the dying patient");
		aimAt(faint);
		await refused(healer, "medicine", "firstAid", { gearGrade: "1" });
		releaseTargets();
	}, SLOW);

	it("First Aid on a bleeding patient already treated this scene only stops the bleeding, at 20 or more (p143, p342)", async () => {
		const patient = await makeActor("npc", { name: "Smoke Bleeder", system: { category: "special" }, ...linked });
		const healer = await ward(patient);
		await patient.update(patient.system.healthUpdate("vitality", patient.system.vitality.max - 4));
		await patient.toggleStatusEffect("bleeding", { active: true });
		aimAt(patient);
		const first = await rollGcCheck(healer, "medicine", "firstAid", { ...KIT, natural: 10 });
		await workDone(healer, first);
		await setDc(first, 1);
		// Wait for the report, so its healing dice are rolled before the next check's d20 is fixed.
		const count = game.messages.size;
		const title = loc("spycraft.medicine.titles.firstAid", { name: patient.name });
		await applyResult(first);
		await newMessage(count, (message) => textOf(message).includes(title), "the First Aid report");
		expect(medicineOf(patient).firstAid, "First Aid noted for the scene").toBeTruthy();
		stage("again");
		const again = await rollGcCheck(healer, "medicine", "firstAid", { ...KIT, natural: 20 });
		expect(current(again).dc, "no DC: only the bleeding").toBe(null);
		expect(current(again).apply, "no healing to apply").toBeFalsy();
		expect(current(again).reason).toContain(loc("spycraft.medicine.reasons.bleedingOnly", { name: patient.name }));
		expect(cardOutcome(current(again)).result, "20 or more").not.toBeLessThan(20);
		await clickCard(again, "[data-check-action=stopBleeding]");
		await waitFor(() => !patient.statuses.has("bleeding"), { message: "the bleeding stopped" });
		releaseTargets();
	}, SLOW);

	it("Stabilize's threat wakes the dying at 1 wound; its error costs a wound, and its critical failure kills (p144)", async () => {
		const [awake, worse, lost] = [await dying("Smoke Awake"), await dying("Smoke Worse"), await dying("Smoke Lost")];
		const healer = await ward(awake, worse, lost);
		stage("the threat");
		aimAt(awake);
		const threat = await rollGcCheck(healer, "medicine", "stabilize", { ...KIT, natural: 20 });
		expect(current(threat).dc).toBe(15);
		await setDc(threat, 1);
		await applyFor(threat, "spycraft.medicine.stabilizedAwake", { name: awake.name, wounds: 1 });
		expect(awake.system.wounds.value).toBe(1);
		expect(awake.statuses.has("dying") || awake.statuses.has("unconscious"), "awake and stable").toBe(false);
		stage("the error");
		aimAt(worse);
		const error = await rollGcCheck(healer, "medicine", "stabilize", { ...KIT, natural: 1 });
		await setDc(error, 99);
		await applyFor(error, "spycraft.medicine.worse", { name: worse.name });
		await waitFor(() => worse.system.wounds.value === -3, { message: "another wound lost" });
		expect(worse.statuses.has("dying"), "still dying").toBe(true);
		stage("the critical failure");
		aimAt(lost);
		const critical = await rollGcCheck(healer, "medicine", "stabilize", { ...KIT, natural: 1 });
		await setDc(critical, 99);
		await activateError(critical);
		await applyFor(critical, "spycraft.medicine.shock", { name: lost.name });
		await waitFor(() => lost.statuses.has("dead") && !lost.statuses.has("dying"), { message: "dead of shock" });
		releaseTargets();
	}, SLOW);

	it("Stabilize on a poison, at 5 + its save DC, holds its onset a round and lowers the DC by 1 (p144)", async () => {
		const patient = await makeActor("agent", { name: "Smoke Poisoned", ...linked });
		const healer = await ward(patient);
		await exposeTo(patient, "basic.weakeningPoison", "smoke");
		const [poison] = runningContagions(patient);
		expect(poison.dc).toBe(12);
		const due = patient.getFlag(SYSTEM_ID, "hazards").contagions[0].due;
		aimAt(patient);
		const card = await rollGcCheck(healer, "medicine", "stabilize", KIT);
		expect(current(card).dc).toBe(17);
		expect(current(card).apply.subject).toEqual({ type: "poison", id: poison.id, unit: poison.unit });
		await setDc(card, 1);
		await applyFor(card, "spycraft.medicine.dcLowered", { contagion: poison.name, dc: 11 });
		const [after] = runningContagions(patient);
		expect(after.dc).toBe(11);
		expect(after.staved).toBe(1);
		expect(patient.getFlag(SYSTEM_ID, "hazards").contagions[0].due, "a round later").toBe(due + 6);
		releaseTargets();
	}, SLOW);

	// An error running the onset out once threw here, as treatContagion called tickContagions without the patient (M55).
	it("a Stabilize error on a poison runs its onset out, and the save is called for at once (p144)", async () => {
		const patient = await makeActor("agent", { name: "Smoke Overdosed", ...linked });
		const healer = await ward(patient);
		await exposeTo(patient, "basic.weakeningPoison", "smoke");
		aimAt(patient);
		const card = await rollGcCheck(healer, "medicine", "stabilize", { ...KIT, natural: 1 });
		await setDc(card, 99);
		const count = game.messages.size;
		await applyResult(card);
		await newMessage(count, (message) => cardState(message)?.save, "the poison's save");
		releaseTargets();
	}, SLOW);

	it("Surgery takes 2 missions off a critical injury, curing it and its condition, then heals a permanent point (p144–145)", async () => {
		const patient = await makeActor("agent", {
			name: "Smoke Surgery", ...linked, system: { injuries: [{ key: "nerveDamage", missions: 2 }], attributeDamage: { con: { temporary: 0, permanent: 2 } } }
		});
		await patient.toggleStatusEffect("nauseated", { active: true });
		const surgeon = await ward(patient);
		aimAt(patient);
		stage("the injury");
		const injury = await rollGcCheck(surgeon, "medicine", "surgery", { ...KIT, more: [{ choice: "injury.0" }] });
		expect(current(injury).dc, "Table 5.5's Surgery DC").toBe(45);
		// The 8 hours' work is over before the next operation (p103).
		await workDone(surgeon, injury);
		await setDc(injury, 1);
		await applyFor(injury, "spycraft.medicine.injuryHealed", { injury: loc("spycraft.injuries.nerveDamage") });
		expect(patient.system.injuries).toEqual([]);
		expect(patient.statuses.has("nauseated"), "the injury's condition gone").toBe(false);
		expect(patient.statuses.has("sickened"), "recovering").toBe(true);
		stage("the attribute");
		// The injury is done for the mission, so the attribute is the only subject left.
		const attribute = await rollGcCheck(surgeon, "medicine", "surgery", KIT);
		expect(current(attribute).dc, "10 + 5 × 2").toBe(20);
		expect(current(attribute).apply.subject).toEqual({ type: "attribute", attribute: "con", part: "permanent", key: "attribute.con" });
		await setDc(attribute, 1);
		await applyFor(attribute, "spycraft.medicine.attributeHealed.permanent", { attribute: loc("spycraft.attributesAbbr.con"), amount: 1 });
		expect(patient.system.attributeDamage.con.permanent).toBe(1);
		releaseTargets();
	}, SLOW);

	it("Therapy is for someone else, at Table 2.34's DC, errs 2 more for each retry this scene, and eases the condition a grade (p145)", async () => {
		// Wis 10: a stress threshold of 10.
		const patient = await makeActor("agent", { name: "Smoke Shaken", ...linked, system: { attributes: { wis: { base: 10 } } } });
		const healer = await ward(patient);
		await patient.update({ "system.stress": 25 });
		await patient.toggleStatusEffect("shaken2", { active: true });
		stage("on themselves");
		await refused(healer, "medicine", "therapy");
		aimAt(patient);
		// The patient must concentrate too (p145): one already concentrating on another check can't sit the session (p103).
		stage("a patient concentrating on something else");
		await patient.toggleStatusEffect("concentrating", { active: true });
		await refused(healer, "medicine", "therapy");
		await patient.toggleStatusEffect("concentrating", { active: false });
		stage("the first try");
		const first = await rollGcCheck(healer, "medicine", "therapy", { more: [{ choice: "stress" }], natural: 5 });
		expect(current(first).dc, "Shaken II").toBe(30);
		expect(current(first).reason ?? "", "the patient's own concentration, named").toContain(loc("spycraft.medicine.reasons.therapyConcentrates", { name: patient.name }));
		await setDc(first, 99);
		await applyResult(first);
		await waitFor(() => medicineOf(patient).therapy, { message: "the try counted" });
		stage("the retry");
		// Not until the failed try's 4 hours have passed (p104; M141).
		await advanceClock(4 * 3600);
		const second = await rollGcCheck(healer, "medicine", "therapy", { more: [{ choice: "stress" }], natural: 15 });
		expect(current(second).error - current(first).error, "+2 for the retry").toBe(2);
		await setDc(second, 1);
		// 1d6 + the healer's Wis modifier of +1: 25 − 7 is under 2 thresholds of 10.
		const count = game.messages.size;
		const title = loc("spycraft.medicine.titles.therapy", { name: patient.name });
		const report = await withDice([[6, 6]], async () => {
			await applyResult(second);
			return newMessage(count, (message) => textOf(message).includes(title), "the Therapy report");
		});
		expect(patient.system.stress).toBe(18);
		expect([...patient.statuses].filter((id) => id.startsWith("shaken")), "the stress condition").toEqual(["shaken1"]);
		expect(textOf(report)).toContain(loc("spycraft.medicine.calmer", { condition: loc("spycraft.conditions.shaken1") }));
		stage("in combat");
		const combat = await fight([tokenOf(healer), tokenOf(patient)]);
		await combat.startCombat();
		await refused(healer, "medicine", "therapy");
		releaseTargets();
	}, SLOW);

	it("Therapy can't take away the stress Harassment holds, and treats a conditioning episode (p140, p145)", async () => {
		const patient = await makeActor("agent", { name: "Smoke Harassed", ...linked });
		const healer = await ward(patient);
		await patient.update({ "system.stress": 25 });
		await patient.setFlag(SYSTEM_ID, "socialTarget", { harassment: { stress: 22, at: game.time.worldTime } });
		aimAt(patient);
		const card = await rollGcCheck(healer, "medicine", "therapy", { more: [{ choice: "stress" }] });
		expect(current(card).dc, "no stress condition").toBe(15);
		await setDc(card, 1);
		await withDice([[6, 6]], () => applyFor(card, "spycraft.rest.healed.stress", { amount: 3 }));
		expect(patient.system.stress, "held at Harassment's 22").toBe(22);
		await endScene();
		stage("a conditioning episode");
		const episode = await rollGcCheck(healer, "medicine", "therapy", { more: [{ choice: "seduction" }] });
		expect(current(episode).dc, "Table 2.34's seduction").toBe(30);
		await setDc(episode, 1);
		await applyFor(episode, "spycraft.medicine.episodes", { count: 1, kind: loc("spycraft.medicine.conditioning.seduction") });
		releaseTargets();
	}, SLOW);

	it("an R&R error adds 1d4 stress, and there's no R&R in combat (p151)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		await viewScene([agent]);
		await agent.update({ "system.stress": 5 });
		const card = await rollGcCheck(agent, "resolve", "rAndR", { natural: 1 });
		expect(current(card).dc).toBe(15);
		await setDc(card, 99);
		await withDice([[3, 4]], () => applyFor(card, "spycraft.medicine.harmed"));
		expect(agent.system.stress, "3 more stress").toBe(8);
		await endScene();
		const combat = await fight([tokenOf(agent)]);
		await combat.startCombat();
		await refused(agent, "resolve", "rAndR");
	}, SLOW);

	it("Treatment doubles the day's healing, once an hour; its error stops it, and its critical failure deals 1d6+1 lethal (p145)", async () => {
		releaseTargets();
		// An agent with a Career Level of 3, treating themselves at the start of a fresh day.
		const agent = await agentWithGear([]);
		await advanceClock(86400 - (game.time.worldTime % 86400) + 60);
		const level = agent.system.careerLevel;
		const max = agent.system.vitality.max;
		expect(max, "room to heal").toBeGreaterThan(4 * level + 1);
		await agent.update(agent.system.healthUpdate("vitality", 1));
		stage("the success");
		const card = await rollGcCheck(agent, "medicine", "treatment", KIT);
		expect(current(card).dc).toBe(15);
		await setDc(card, 1);
		await applyFor(card, "spycraft.medicine.rateToday", { rate: 2 });
		expect(treatmentRate(agent)).toBe(2);
		// 2 hours at double the rate: 4 hours' vitality.
		await passTimeFor(agent, { seconds: 7200, resting: true });
		expect(agent.system.vitality.value).toBe(1 + 4 * level);
		stage("not within the hour");
		await refused(agent, "medicine", "treatment", { gearGrade: "1" });
		await advanceClock(3601);
		stage("the error");
		const error = await rollGcCheck(agent, "medicine", "treatment", { ...KIT, natural: 1 });
		await setDc(error, 99);
		await applyFor(error, "spycraft.medicine.noHealingToday", { rate: 0 });
		const vitality = agent.system.vitality.value;
		await passTimeFor(agent, { seconds: 7200, resting: true });
		expect(agent.system.vitality.value, "no healing today").toBe(vitality);
		await advanceClock(3601);
		stage("the critical failure");
		const critical = await rollGcCheck(agent, "medicine", "treatment", { ...KIT, natural: 1 });
		await setDc(critical, 99);
		await activateError(critical);
		await withDice([[3, 6]], async () => {
			await applyResult(critical);
			await waitFor(() => agent.system.vitality.value === vitality - 4, { message: "1d6 + 1 lethal" });
		});
	}, SLOW);

	it("Treatment on a disease, at its save DC, holds its onset and lowers the DC; none in combat (p145)", async () => {
		const patient = await makeActor("agent", { name: "Smoke Feverish", ...linked });
		const healer = await ward(patient);
		await exposeTo(patient, "disease.eColi", "smoke");
		const [disease] = runningContagions(patient);
		aimAt(patient);
		const card = await rollGcCheck(healer, "medicine", "treatment", { ...KIT, more: [{ choice: disease.id }] });
		expect(current(card).dc, "the disease's save DC").toBe(disease.dc);
		await setDc(card, 1);
		await applyFor(card, "spycraft.medicine.dcLowered", { contagion: disease.name, dc: disease.dc - 1 });
		expect(runningContagions(patient)[0].staved).toBe(1);
		expect(medicineOf(patient).treatmentTries?.[disease.id], "the try's time kept").toBe(game.time.worldTime);
		stage("in combat");
		const combat = await fight([tokenOf(healer), tokenOf(patient)]);
		await combat.startCombat();
		await refused(healer, "medicine", "treatment", { gearGrade: "1" });
		releaseTargets();
	}, SLOW);

	it("Therapy out of a fight holds healer and patient to its 4 hours on the game clock, through a fight (p103, p145)", async () => {
		releaseTargets();
		await endScene();
		const patient = await makeActor("agent", { name: "Smoke Sitter", ...linked });
		const healer = await ward(patient);
		// Trained, so the check succeeds as it's posted: a failed one starts no work (F-038).
		const [soldier] = await giveItems(healer, "classes", "Soldier");
		await healer.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }], "system.skills.medicine.bought": [3] });
		await waitFor(() => healer.system.skills.medicine.ranks === 3, { message: "3 Medicine ranks" });
		await patient.update({ "system.stress": 5 });
		aimAt(patient);
		const count = game.messages.size;
		const card = await rollGcCheck(healer, "medicine", "therapy", { more: [{ choice: "stress" }], natural: 18 });
		expect(cardOutcome(current(card)).success, "the Therapy succeeds as posted").toBe(true);
		const noticeFor = (actor) => newMessage(count, (message) => flagOf(message, "concentrationNotice")?.actor === actor.uuid, `${actor.name}'s notice`);
		const healerNotice = await noticeFor(healer);
		await noticeFor(patient);
		for (const actor of [healer, patient]) {
			await waitFor(() => actor.statuses.has("concentrating"), { message: `${actor.name} concentrating` });
			expect(hasCondition(actor, "flatFooted"), `${actor.name} flat-footed`).toBe(true);
			expect(actor.effects.find((effect) => effect.statuses.has("concentrating")).getFlag(SYSTEM_ID, "concentration").clock, "measured on the clock").toBe(true);
		}
		stage("most of the session gone by");
		await advanceClock(4 * 3600 - 120);
		expect(healer.statuses.has("concentrating") && patient.statuses.has("concentrating"), "still at it").toBe(true);
		stage("a fight starts and ends");
		const combat = await fight([tokenOf(healer), tokenOf(patient)], [20, 10]);
		await combat.startCombat();
		expect(healer.statuses.has("concentrating"), "carried into the fight").toBe(true);
		stage("a hit on the patient");
		const before = game.messages.size;
		await applyDamage(patient, { amounts: [5], types: ["lethal"], ignoreDr: true, reason: "smoke" });
		const prompt = await newMessage(before, (message) => flagOf(message, "concentrationPrompt"), "the patient's Concentration prompt");
		expect(flagOf(prompt, "concentrationPrompt").actor).toBe(patient.uuid);
		await combat.delete();
		await waitFor(() => !game.combats.has(combat.id), { message: "the fight over" });
		expect(healer.statuses.has("concentrating") && patient.statuses.has("concentrating"), "the work outlasts the fight").toBe(true);
		stage("the GC ends the healer's");
		await clickCard(healerNotice, "[data-concentration-notice=end]");
		await waitFor(() => !healer.statuses.has("concentrating"), { message: "the healer's work ended" });
		expect(patient.statuses.has("concentrating"), "the patient's stands").toBe(true);
		stage("the clock runs out");
		// The interrupted round doesn't count (p103): the patient's 4 hours are a round longer.
		await advanceClock(120 + 6);
		await waitFor(() => !patient.statuses.has("concentrating"), { message: "the session's time up" });
		releaseTargets();
	}, SLOW);

	it("a varying Concentration check out of a fight asks the GC its time, and the scene's end clears the work (p103)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { name: "Smoke Reader", ...linked });
		await viewScene([agent]);
		const count = game.messages.size;
		fillNext({ dc: "10" });
		await withDice([[15, 20]], () => rollSkillCheck(agent, "investigation", { check: "research" }));
		const asked = await newMessage(count, (message) => flagOf(message, "concentrationTime"), "the card asking the time");
		expect(agent.statuses.has("concentrating"), "no one held until the GC says").toBe(false);
		fillNext({ count: "2", unit: "hour" });
		await clickCard(asked, "[data-concentration-time=time]");
		await waitFor(() => agent.statuses.has("concentrating"), { message: "held for the GC's time" });
		await advanceClock(3600);
		expect(agent.statuses.has("concentrating"), "an hour in").toBe(true);
		await advanceClock(3600);
		await waitFor(() => !agent.statuses.has("concentrating"), { message: "the 2 hours up" });
		stage("the scene ends");
		await addStatus(agent, "concentrating", { seconds: 8 * 3600, flags: { concentration: { message: "", hits: [], clock: true } } });
		await waitFor(() => agent.statuses.has("concentrating"), { message: "at work again" });
		await endScene();
		await waitFor(() => !agent.statuses.has("concentrating"), { message: "the scene's end clears it" });
	}, SLOW);
});
