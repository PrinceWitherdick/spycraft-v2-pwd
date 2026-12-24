/**
 * What skill checks of Medicine and the body do (M26): First Aid, Stabilize, Surgery and R&R carried out from the
 * card, Bind and Escape, a Speed Push wearing off with its subdual, falls, and Concentration broken by damage
 * (p103–151, p338).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { applyDamage } from "../../module/actions/damage.js";
import { openFall } from "../../module/actions/falling.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { fallDamage } from "../../module/rules/falling.js";
import { resultTier } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import {
	advanceClock, applyResult, cardWith, clickCard, fight, fillNext, flagOf, linked, loc, newMessage, pause, rollGcCheck, setDc, tokenOf, tokensDrawn, withDice,
	workDone
} from "./helpers.js";

describe("body", () => {
	it("First Aid heals a special patient by its DC and dice, once a scene (p143–144)", async () => {
		const healer = await makeActor("agent", linked);
		const patient = await makeActor("npc", { name: "Smoke Patient", system: { category: "special" }, ...linked });
		await sceneWithTokens([{ actor: healer, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }]);
		const max = patient.system.vitality.max;
		// 4 of its vitality (a plain special NPC has 5): more would cut into its wounds, and add 10 to the DC (p143).
		expect(max, "vitality to lose").toBeGreaterThanOrEqual(5);
		await patient.update({ ...patient.system.healthUpdate("vitality", max - 4), "system.subdual": 5 });
		await tokensDrawn(healer, patient);
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" } });
		// 15 + half the 4 vitality lost.
		expect(cardState(card).dc).toBe(17);
		expect(cardState(card).apply.kind).toBe("firstAid");
		expect(cardState(card).apply.patient.uuid).toBe(patient.uuid);
		// The minute's work is over (p103), so the second try below is refused for the scene's limit alone.
		await workDone(healer, card);
		await setDc(card, 1);
		const level = patient.system.careerLevel ?? 1;
		// Wounds' 1d4+1 first, then subdual's.
		await withDice([[2, 4], [3, 4]], async () => {
			await applyResult(card);
			await waitFor(() => patient.system.subdual === 1, { message: "the subdual healed" });
		});
		expect(patient.system.vitality.value).toBe(Math.min(max, max - 4 + level));
		expect(cardState(game.messages.get(card.id)).apply.applied).toBe(true);
		await waitFor(() => patient.getFlag(SYSTEM_ID, "medicine")?.firstAid, { message: "First Aid noted for the scene" });
		await cardWith(loc("spycraft.medicine.titles.firstAid", { name: patient.name }));
		const count = game.messages.size;
		fillNext({ gearGrade: "1" });
		expect(await rollSkillCheck(healer, "medicine", { check: "firstAid" }), "a second First Aid this scene").toBeFalsy();
		expect(game.messages.size).toBe(count);
	});

	it("Stabilize brings a dying character back at 0 wounds, unconscious (p144)", async () => {
		const healer = await makeActor("agent", linked);
		const patient = await makeActor("agent", { name: "Smoke Dying", ...linked });
		await sceneWithTokens([{ actor: healer, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }]);
		await patient.update(patient.system.healthUpdate("wounds", -2));
		await patient.toggleStatusEffect("dying", { active: true });
		await tokensDrawn(healer, patient);
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(healer, "medicine", "stabilize", { values: { gearGrade: "1" } });
		expect(cardState(card).dc).toBe(15);
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => !patient.statuses.has("dying") && patient.statuses.has("unconscious"), { message: "stable and unconscious" });
		expect(patient.system.wounds.value).toBe(0);
		await pause(300);
		expect(patient.effects.filter((effect) => effect.statuses.has("unconscious")).length, "one knockout, not one from healing's hook too").toBe(1);
	});

	it("healing a dying character back to 0 wounds or more ends dying, not unconscious or fatigued (p343–344; F-021)", async () => {
		const patient = await makeActor("agent", { name: "Smoke Healed Dying", ...linked });
		await patient.update(patient.system.healthUpdate("wounds", -3));
		await patient.toggleStatusEffect("dying", { active: true });
		await patient.toggleStatusEffect("fatigued", { active: true });
		await patient.update(patient.system.healthUpdate("wounds", -1));
		await pause(300);
		expect(patient.statuses.has("dying"), "still dying at −1").toBe(true);
		await patient.update(patient.system.healthUpdate("wounds", 4));
		await waitFor(() => !patient.statuses.has("dying") && patient.statuses.has("unconscious"), { message: "no longer dying, still out" });
		expect(patient.statuses.has("fatigued"), "the fatigue stays for a rest to end").toBe(true);
		await cardWith(loc("spycraft.recovery.outOfDying", { name: patient.name, wounds: 4 }));
	});

	it("Surgery heals temporary attribute damage and leaves the patient sickened (p144–145)", async () => {
		const surgeon = await makeActor("agent", linked);
		const patient = await makeActor("agent", { name: "Smoke Surgery", ...linked });
		await sceneWithTokens([{ actor: surgeon, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }]);
		await patient.update({ "system.attributeDamage.str.temporary": 2 });
		await tokensDrawn(surgeon, patient);
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(surgeon, "medicine", "surgery", { values: { gearGrade: "1" } });
		// 10 + 5 per point of damage.
		expect(cardState(card).dc).toBe(20);
		await workDone(surgeon, card);
		await setDc(card, 1);
		await withDice([[3, 4], [2, 4]], async () => {
			await applyResult(card);
			await waitFor(() => patient.statuses.has("sickened"), { message: "sickened after surgery" });
		});
		expect(patient.system.attributeDamage.str.temporary).toBe(0);
		// The same attribute only once a mission.
		fillNext({ gearGrade: "1" });
		expect(await rollSkillCheck(surgeon, "medicine", { check: "surgery" }), "nothing left to operate on").toBeFalsy();
	});

	it("R&R takes the DC from the stress condition and recovers stress (p151, Table 2.34)", async () => {
		const agent = await makeActor("agent", linked);
		await agent.update({ "system.stress": 14 });
		await agent.toggleStatusEffect("shaken1", { active: true });
		const card = await rollGcCheck(agent, "resolve", "rAndR");
		expect(cardState(card).dc).toBe(20);
		await setDc(card, 1);
		await withDice([[3, 4]], async () => {
			await applyResult(card);
			await waitFor(() => agent.system.stress === 11, { message: "the stress recovered" });
		});
	});

	it("Bind ties the target with its result + 10 as the Escape DC, and Escape frees them (p115–116)", async () => {
		const binder = await makeActor("agent", linked);
		const victim = await makeActor("npc", { name: "Smoke Captive", ...linked });
		await sceneWithTokens([{ actor: binder, x: 2, y: 2 }, { actor: victim, x: 3, y: 2 }]);
		await tokensDrawn(binder, victim);
		tokenOf(victim).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(binder, "athletics", "bind", { values: { gearGrade: "1" }, natural: 12, more: [{ hands: true, gag: true }] });
		const result = cardOutcome(cardState(card)).result;
		await applyResult(card);
		// The knots' flag is written just after the statuses.
		await waitFor(() => victim.statuses.has("entangled") && victim.statuses.has("mute") && victim.getFlag(SYSTEM_ID, "binding"), { message: "tied and gagged" });
		expect(victim.getFlag(SYSTEM_ID, "binding").dc).toBe(result + 10);
		tokenOf(victim).setTarget(false);
		const escape = await rollGcCheck(victim, "athletics", "escape");
		expect(cardState(escape).dc).toBe(result + 10);
		await setDc(escape, 1);
		await applyResult(escape);
		await waitFor(() => !victim.statuses.has("entangled") && !victim.statuses.has("mute"), { message: "free" });
		await waitFor(() => !victim.getFlag(SYSTEM_ID, "binding"), { message: "the knots forgotten" });
	});

	it("a Speed Push adds 5 ft. of Speed for a minute and costs subdual as it ends (p119)", async () => {
		const agent = await makeActor("agent", linked);
		const speed = agent.system.speed;
		const card = await rollGcCheck(agent, "athletics", "speedPush");
		expect(cardState(card).dc).toBe(20);
		// Just over the DC, so no extra picks to place.
		await setDc(card, cardOutcome(cardState(card)).result - 5);
		await applyResult(card);
		await waitFor(() => agent.system.speed === speed + 5, { message: "the Speed boosted" });
		await advanceClock(60);
		await waitFor(() => agent.system.speed === speed && agent.system.subdual > 0, { message: "the boost wears off, costing subdual" });
		await waitFor(() => agent.getFlag(SYSTEM_ID, "exertionSubdual") === agent.system.subdual, { message: "the subdual kept until sleep" });
	});

	it("a fall deals 1d6 per 10 ft., cut by a Falling check; without one it brings stress past 30 ft. and sprawls (p108, p338)", async () => {
		const nimble = await makeActor("agent", { name: "Smoke Nimble", ...linked });
		const clumsy = await makeActor("agent", { name: "Smoke Clumsy", ...linked });
		await sceneWithTokens([{ actor: nimble, x: 2, y: 2 }, { actor: clumsy, x: 3, y: 2 }]);
		const count = game.messages.size;
		fillNext({ feet: 30, surface: "solid" });
		await openFall([nimble, clumsy]);
		const fall = await newMessage(count, (message) => flagOf(message, "fall"), "the fall card");
		fillNext({});
		const check = await withDice([[15, 20]], async () => {
			await clickCard(fall, `[data-fall-action=check][data-uuid="${nimble.uuid}"]`);
			return newMessage(count, (message) => cardState(message)?.fall?.message === fall.id, "the Falling check");
		});
		await setDc(check, 1);
		const outcome = cardOutcome(cardState(game.messages.get(check.id)));
		const { total, reduced } = fallDamage([4, 5, 6], resultTier(outcome), outcome.result);
		const stress = clumsy.system.stress;
		await withDice([[4, 6], [5, 6], [6, 6]], async () => {
			await clickCard(fall, `[data-fall-action=land][data-uuid="${nimble.uuid}"]`);
			await cardWith(loc(reduced ? "spycraft.fall.damageCut" : "spycraft.fall.damage", { name: nimble.name, total, reduced }), count);
		});
		expect(nimble.statuses.has("sprawled"), "a successful check lands on their feet").toBe(false);
		await withDice([[4, 6], [5, 6], [6, 6]], async () => {
			await clickCard(fall, `[data-fall-action=land][data-uuid="${clumsy.uuid}"]`);
			await cardWith(loc("spycraft.fall.damage", { name: clumsy.name, total: 15 }), count);
		});
		await waitFor(() => clumsy.statuses.has("sprawled"), { message: "sprawled without a check" });
		expect(clumsy.system.stress - stress, "2 stress a die from 30 ft.").toBe(6);
	});

	it("losing 5 vitality interrupts a Concentration check, and failing Resolve/Concentration ends it (p103, p149)", async () => {
		const healer = await makeActor("agent", linked);
		const patient = await makeActor("npc", { system: { category: "special" }, ...linked });
		await sceneWithTokens([{ actor: healer, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }]);
		const combat = await fight([tokenOf(healer), tokenOf(patient)], [20, 10]);
		await combat.startCombat();
		await patient.update(patient.system.healthUpdate("vitality", patient.system.vitality.max - 4));
		await tokensDrawn(healer, patient);
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		// Trained, so the First Aid can succeed: a failed one starts no work (F-038), and untrained its result cap of 15 holds
		// under the DC of 17 (p90). 3 ranks, as a Level 1 Soldier, lift the cap to 20 (a Level 0 agent may hold none).
		const [soldier] = await giveItems(healer, "classes", "Soldier");
		await healer.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }], "system.skills.medicine.bought": [3] });
		await waitFor(() => healer.system.skills.medicine.ranks === 3, { message: "3 Medicine ranks" });
		const card = await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" }, natural: 18 });
		expect(cardOutcome(cardState(card)).success, "the First Aid succeeds").toBe(true);
		await waitFor(() => healer.statuses.has("concentrating"), { message: "concentrating on First Aid" });
		expect(cardState(card).error, "First Aid in combat errs more").toBeGreaterThan(2);
		const count = game.messages.size;
		await applyDamage(healer, { amounts: [5], types: ["lethal"], ignoreDr: true, reason: "smoke" });
		await newMessage(count, (message) => flagOf(message, "concentrationPrompt"), "the Concentration prompt");
		tokenOf(patient).setTarget(false);
		const concentration = await rollGcCheck(healer, "resolve", "concentration", { natural: 5 });
		expect(cardState(concentration).dc).toBe(15);
		await setDc(concentration, 60);
		await applyResult(concentration);
		await waitFor(() => !healer.statuses.has("concentrating"), { message: "the work broken off" });
	});
});
