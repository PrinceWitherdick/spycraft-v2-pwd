/**
 * Checks aimed at items beyond their plain success (module/actions/repair.js, p122, p128–130, p141–143, p226): a
 * Repair error's save and a critical failure that bars or destroys the item, a threat's faster repair of a fault and
 * spotted sabotage on someone else's gear, Sabotage that only breaks the item or shows the attempt, the GC shutting
 * sabotaged gear down and clearing it from the sheet, spotting sabotage within 30 ft., Disable's error, critical
 * failure and save, Modify's lost materials and fault, and Optimize's critical success, error, critical failure and
 * the Computers check. environment.smoke.js drives each check's plain success.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { damageSaveDc } from "../../module/rules/damage.js";
import { gearPlayContext } from "../../module/sheets/gear-play.js";
import { answerDialog, createInOrder, describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import {
	FUNDED, agentWithGear, applyResult, clickCard, fillNext, linked, loc, newMessage, pause, releaseTargets, rollGcCheck, setDc, setSetting, tokensDrawn, viewScene,
	withDice, SLOW
} from "./helpers.js";

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** An Electronic gear pick. */
const electronic = (name, system = {}) => ({ name, type: "gear", system: { category: "E", caliber: 1, ...system } });

/** A check card's state as it is now. */
const current = (message) => cardState(game.messages.get(message.id));

/** The check dialog's answer for an item check: the kit is to hand. */
const KIT = { values: { gearGrade: "1" } };

/** As the GC, spend action dice from the pool to turn a card's error into a critical failure. */
async function activateError(card, dice = 1) {
	stage(`activating the error with ${dice}`);
	await setSetting("gcActionDice", 6);
	fillNext({ value: dice });
	await clickCard(card, "[data-check-action=error]");
	await waitFor(() => current(card)?.errorDice === dice, { message: `${dice} error dice on the card` });
}

/** As the roller, spend 1 action die to turn a card's threat into a critical success. */
async function activateThreat(card) {
	stage("activating the threat");
	fillNext({ value: 1 });
	await clickCard(card, "[data-check-action=threat]");
	await waitFor(() => current(card)?.threatDice === 1, { message: "the threat activated" });
}

/** Press a play button on an item's sheet. */
async function clickPlay(item, play) {
	const sheet = item.sheet;
	await sheet.render({ force: true });
	const button = await waitFor(() => sheet.element?.querySelector(`[data-play="${play}"]`), { message: `the ${play} button` });
	button.click();
}

/** The play buttons an item's sheet offers now. */
const plays = (item) => (gearPlayContext(item)?.buttons ?? []).map((button) => button.play);

/** A message's text as it reads, the HTML escapes undone. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Wait for a card posted since `count` that reads a localized line. */
const reportWith = (count, key, data) => {
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a card saying "${text}"`);
};

/** Apply a card, waiting for the report that holds the localized line. */
async function applyFor(card, key, data) {
	const count = game.messages.size;
	await applyResult(card);
	return reportWith(count, key, data);
}

describe("repair", () => {
	it("a Repair error makes the item save at DC 10 + 3 a Caliber past the first, and the failure counts against it (p129, p143)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const radio = await own(agent, electronic("Smoke radio", { caliber: 3, complexity: "20/+1", damageSave: "+2", failedSaves: 1 }));
		expect(radio.system.condition).toBe("broken");
		const card = await rollGcCheck(agent, "electronics", "repair", { ...KIT, natural: 1 });
		expect(current(card).dc, "its Complexity's DC").toBe(20);
		await setDc(card, 99);
		// The d20 lands on 3: 3 + 2 against DC 16.
		await withDice([[3, 20]], () => applyFor(card, "spycraft.repair.errorFailed", { item: radio.name, dc: 16, result: 5 }));
		await waitFor(() => radio.system.failedSaves === 2, { message: "a second failed save" });
		expect(radio.system.condition, "a Medium item's second failed save").toBe("destroyed");
	}, SLOW);

	it("a Mechanics/Repair check mends a harmed or broken vehicle the agent is aboard, or one targeted, at its Complexity (F-216, p143, p292)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const car = await makeActor("vehicle", { name: "Smoke repair car", system: { driver: agent.uuid, complexity: "17/+0", harm: { tires: 1 } } });
		const { vehicleAboard } = await import("../../module/actions/vehicle-qualities.js");
		await waitFor(() => vehicleAboard(agent)?.vehicle?.uuid === car.uuid, { message: "the agent aboard" });
		const card = await rollGcCheck(agent, "mechanics", "repair", { ...KIT });
		expect(current(card).apply.item, "the vehicle, with nothing targeted").toBe(car.uuid);
		expect(current(card).dc, "its Complexity's DC").toBe(17);
		await setDc(card, 1);
		await applyFor(card, "spycraft.repair.fixed", { item: car.name });
		await waitFor(() => car.system.harm.tires === 0 && car.system.failedSaves === 0, { message: "the car mended" });
		// Whole again, there's nothing to repair.
		expect(await rollSkillCheck(agent, "mechanics", { check: "repair" }), "nothing left to repair").toBeFalsy();
	}, SLOW);

	it("a Repair's critical failure bars a vehicle's repair as it does an item's (F-216, p143)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const car = await makeActor("vehicle", { name: "Smoke barred car", system: { driver: agent.uuid, complexity: "17/+0", harm: { tires: 1 } } });
		const { vehicleAboard } = await import("../../module/actions/vehicle-qualities.js");
		await waitFor(() => vehicleAboard(agent)?.vehicle?.uuid === car.uuid, { message: "the agent aboard" });
		const card = await rollGcCheck(agent, "mechanics", "repair", { ...KIT, natural: 1 });
		expect(current(card).apply.item).toBe(car.uuid);
		await setDc(card, 99);
		await activateError(card, 1);
		await applyFor(card, "spycraft.repair.barred", { item: car.name });
		await waitFor(() => car.system.repairBarred === true, { message: "the car barred" });
		expect(car.system.harm.tires, "still harmed").toBe(1);
		// A new scene, so this isn't a retry after a critical failure; the car still isn't offered.
		await endScene();
		const count = game.messages.size;
		fillNext({ gearGrade: "1" });
		expect(await rollSkillCheck(agent, "mechanics", { check: "repair" }), "the barred car isn't offered").toBeFalsy();
		expect(game.messages.size).toBe(count);
	}, SLOW);

	it("a Repair's critical failure bars the item's repair, or with 3 action dice destroys it (p129, p143)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const [radio, phone] = await createInOrder(agent, "Item", [
			electronic("Smoke radio", { complexity: "15/+0", failedSaves: 1 }),
			electronic("Smoke phone", { complexity: "15/+0", failedSaves: 1 })
		]);
		stage("one die");
		const barred = await rollGcCheck(agent, "electronics", "repair", { ...KIT, more: [{ choice: radio.uuid }], natural: 1 });
		expect(current(barred).apply.item).toBe(radio.uuid);
		await setDc(barred, 99);
		await activateError(barred, 1);
		await applyFor(barred, "spycraft.repair.barred", { item: radio.name });
		expect(radio.system.repairBarred).toBe(true);
		expect(radio.system.condition, "still only broken").toBe("broken");
		// A new scene, so this isn't a retry after a critical failure.
		await endScene();
		stage("three dice");
		const destroyed = await rollGcCheck(agent, "electronics", "repair", { ...KIT, natural: 1 });
		expect(current(destroyed).apply.item, "the barred radio isn't offered").toBe(phone.uuid);
		await setDc(destroyed, 99);
		await activateError(destroyed, 3);
		await applyFor(destroyed, "spycraft.repair.destroyed", { item: phone.name });
		expect(phone.system.condition).toBe("destroyed");
		await endScene();
		stage("nothing left");
		const count = game.messages.size;
		fillNext({ gearGrade: "1" });
		expect(await rollSkillCheck(agent, "electronics", { check: "repair" }), "nothing left to repair").toBeFalsy();
		expect(game.messages.size).toBe(count);
	}, SLOW);

	it("a Repair threat on someone else's gear clears a fault and spotted sabotage in half the time (p129–130, p143)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, ...FUNDED });
		const owner = await makeActor("npc", { name: "Smoke Owner", ...linked });
		await viewScene([agent, owner]);
		const [, target] = await tokensDrawn(agent, owner);
		target.setTarget(true, { releaseOthers: true });
		const radio = await own(owner, electronic("Smoke radio", {
			complexity: "25/+1", fault: { error: 2, power: 0 }, sabotage: { by: "", name: "Smoke saboteur", result: 12, error: 3, spotted: true }
		}));
		expect(radio.system.condition, "faulty, though it works").toBe("intact");
		expect(radio.system.addedError, "the fault's and the sabotage's").toBe(5);
		const card = await rollGcCheck(agent, "electronics", "repair", { ...KIT, natural: 20 });
		expect(current(card).apply.item, "the targeted character's radio").toBe(radio.uuid);
		expect(current(card).dc).toBe(25);
		await setDc(card, 1);
		await applyFor(card, "spycraft.repair.faster", { share: "½", minutes: 30 });
		await waitFor(() => !radio.system.fault && !radio.system.sabotage, { message: "the fault and the sabotage gone" });
		expect(radio.system.addedError).toBe(0);
		releaseTargets();
	}, SLOW);

	it("Sabotage that shows only its error does nothing, and a save failed by under 5 breaks the item if the saboteur says so (p130, p143)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const radio = await own(agent, electronic("Smoke radio", { complexity: "20/+0", damageSave: "+2" }));
		stage("the error");
		const error = await rollGcCheck(agent, "electronics", "sabotage", { ...KIT, natural: 1 });
		expect(current(error).apply.noDc, "Sabotage has no DC").toBe(true);
		await applyFor(error, "spycraft.repair.sabotageError", { item: radio.name });
		expect(radio.system.sabotage, "nothing took").toBe(null);
		await endScene();
		stage("failed by 2");
		const card = await rollGcCheck(agent, "electronics", "sabotage", { ...KIT, natural: 16 });
		const dc = damageSaveDc(cardOutcome(current(card)).result);
		// The save lands 2 under the DC: the radio's +2 on a face of DC − 4.
		answerDialog(() => "yes");
		await withDice([[dc - 4, 20]], () => applyFor(card, "spycraft.repair.disabled", { item: radio.name }));
		expect(radio.system.condition, "left broken").toBe("broken");
		expect(radio.system.sabotage, "but not sabotaged").toBe(null);
	}, SLOW);

	it("the GC shuts sabotaged gear down from its sheet, and clears the sabotage (p130)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const radio = await own(agent, electronic("Smoke radio", { sabotage: { by: "", name: "Smoke saboteur", result: 14, error: 3, spotted: false } }));
		expect(radio.system.addedError, "checks with it err more").toBe(3);
		expect(gearPlayContext(radio).lines).toContain(loc("spycraft.repair.sabotagedLine", { name: "Smoke saboteur", error: 3, dc: 14 }));
		expect(plays(radio)).toEqual(["shutDown", "clearSabotage"]);
		const count = game.messages.size;
		await clickPlay(radio, "shutDown");
		await waitFor(() => radio.system.condition === "broken", { message: "the radio shut down" });
		await reportWith(count, "spycraft.repair.shutDown", { item: radio.name });
		await clickPlay(radio, "clearSabotage");
		await waitFor(() => radio.system.sabotage === null, { message: "the sabotage cleared" });
		expect(radio.system.addedError).toBe(0);
	}, SLOW);

	it("a Notice/Awareness check at the Sabotage result spots it on gear within 30 ft., not further (p130, p143)", async () => {
		releaseTargets();
		const spotter = await makeActor("agent", linked);
		const near = await makeActor("agent", { name: "Smoke Near", ...linked });
		const far = await makeActor("agent", { name: "Smoke Far", ...linked });
		await viewScene([{ actor: spotter, x: 2, y: 2 }, { actor: near, x: 3, y: 2 }, { actor: far, x: 20, y: 2 }]);
		const sabotage = { by: "", name: "Smoke saboteur", result: 5, error: 2, spotted: false };
		const close = await own(near, electronic("Smoke radio", { sabotage }));
		const away = await own(far, electronic("Smoke phone", { sabotage }));
		const count = game.messages.size;
		await rollGcCheck(spotter, "notice", "awareness", { natural: 20 });
		await waitFor(() => close.system.sabotage?.spotted, { message: "the sabotage 5 ft. away spotted" });
		await reportWith(count, "spycraft.repair.spotted", { name: spotter.name, item: close.name });
		await pause(500);
		expect(away.system.sabotage.spotted, "90 ft. away").toBe(false);
	}, SLOW);

	it("Disable's error spares the item its save, its critical failure only seems to work, and a good save holds (p128, p141)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const radio = await own(agent, electronic("Smoke radio", { complexity: "20/+1", damageSave: "+2" }));
		stage("the error");
		const error = await rollGcCheck(agent, "electronics", "disable", { ...KIT, natural: 1 });
		const dcOf = (card) => damageSaveDc(cardOutcome(current(card)).result);
		await applyFor(error, "spycraft.repair.disableError", { item: radio.name, dc: dcOf(error), save: "—" });
		await endScene();
		stage("the critical failure");
		const critical = await rollGcCheck(agent, "electronics", "disable", { ...KIT, natural: 1 });
		await activateError(critical, 1);
		await applyFor(critical, "spycraft.repair.disableCritical", { item: radio.name, dc: dcOf(critical), save: "—" });
		await endScene();
		stage("the save");
		const saved = await rollGcCheck(agent, "electronics", "disable", { ...KIT, natural: 12 });
		await withDice([[20, 20]], () => applyFor(saved, "spycraft.repair.disableSaved", { item: radio.name, dc: dcOf(saved), save: 22 }));
		expect(radio.system.disabled, "still working").toBe(false);
	}, SLOW);

	it("a Modify error costs half the materials; the GC's dice on a critical failure leave the item faulty until repaired (p129, p142)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const pistol = await own(agent, { name: "Smoke pistol", type: "weapon", system: { category: "servicePistol", complexity: "15/+0" } });
		const sight = await own(agent, { name: "Smoke laser sight", type: "upgrade", system: { target: "weapon", complexity: "25/+1" } });
		stage("the error");
		const error = await rollGcCheck(agent, "mechanics", "modify", { ...KIT, natural: 1 });
		await setDc(error, 99);
		await applyFor(error, "spycraft.repair.modifyHalf", { upgrade: sight.name });
		expect(sight.system.installedIn, "not installed").toBeFalsy();
		await endScene();
		stage("the critical failure");
		const critical = await rollGcCheck(agent, "mechanics", "modify", { ...KIT, natural: 1 });
		await setDc(critical, 99);
		await activateError(critical, 2);
		// The GC picks the faulty item over lost materials (p142; M140).
		fillNext({ choice: "fault" });
		await applyFor(critical, "spycraft.repair.modifyFault", { item: pistol.name, error: 2 });
		expect(pistol.system.addedError, "2 more error range with it").toBe(2);
		stage("repaired");
		const repair = await rollGcCheck(agent, "mechanics", "repair", { ...KIT });
		expect(current(repair).apply.item, "a faulty item counts as broken").toBe(pistol.uuid);
		expect(current(repair).dc).toBe(15);
		await setDc(repair, 1);
		await applyResult(repair);
		await waitFor(() => !pistol.system.fault, { message: "the fault repaired" });
		expect(pistol.system.addedError).toBe(0);
	}, SLOW);

	it("an Optimize critical success gives both benefits, the first good save spares the rest, and the boost ends with the scene (p122, p129)", async () => {
		// An agent with action dice to spend on the threat.
		const agent = await agentWithGear([]);
		await agent.update({ "system.wealth.spendingCash": 10 });
		// A +5 save, so a 20 makes the DC of 15 + 3 × 3.
		const scanner = await own(agent, electronic("Smoke scanner", { powerRating: "3", damageSave: "+5" }));
		const card = await rollGcCheck(agent, "electronics", "optimize", { ...KIT, natural: 20 });
		expect(current(card).dc, "15 + 3 × 5").toBe(30);
		await setDc(card, 1);
		await activateThreat(card);
		await applyResult(card);
		await waitFor(() => scanner.system.powerValue === 5, { message: "+2 to the Power Rating" });
		expect(scanner.system.optimized.noSaves).toBe(true);
		expect(plays(scanner)).toEqual(["optimizedSave", "restore"]);
		stage("the save after use");
		await withDice([[20, 20]], async () => {
			await clickPlay(scanner, "optimizedSave");
			await waitFor(() => scanner.system.optimized?.saved, { message: "the first save made" });
		});
		expect(plays(scanner), "no more saves").toEqual(["restore"]);
		stage("a new scene");
		await endScene();
		await waitFor(() => scanner.system.powerValue === 3, { message: "the boost over" });
		expect(plays(scanner)).toEqual([]);
	}, SLOW);

	it("an Optimize error makes the item save at once; a critical failure costs it 2 Power Rating until repaired (p129, p142)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const scanner = await own(agent, electronic("Smoke scanner", { powerRating: "3", complexity: "20/+0" }));
		stage("the error");
		const error = await rollGcCheck(agent, "electronics", "optimize", { ...KIT, natural: 1 });
		await setDc(error, 99);
		// 15 + 3 × 3, against a d20 of 1 and no save bonus.
		await withDice([[1, 20]], () => applyFor(error, "spycraft.repair.errorFailed", { item: scanner.name, dc: 24, result: 1 }));
		await waitFor(() => scanner.system.failedSaves === 1, { message: "the save failed" });
		await scanner.update({ "system.failedSaves": 0 });
		await endScene();
		stage("the critical failure");
		const critical = await rollGcCheck(agent, "electronics", "optimize", { ...KIT, natural: 1 });
		await setDc(critical, 99);
		await activateError(critical, 1);
		await applyFor(critical, "spycraft.repair.optimizeFault", { item: scanner.name, lost: 2 });
		expect(scanner.system.powerValue).toBe(1);
		stage("repaired");
		const repair = await rollGcCheck(agent, "electronics", "repair", { ...KIT });
		await setDc(repair, 1);
		await applyResult(repair);
		await waitFor(() => scanner.system.powerValue === 3, { message: "the Power Rating back" });
	}, SLOW);

	it("Mechanics/Optimize boosts one of a vehicle's two Power Ratings, and a second boost replaces the first (p142)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const car = await makeActor("vehicle", { name: "Smoke tuned car", system: { driver: agent.uuid, complexity: "17/+0", accelerationTurning: "3/2", defenseSave: "10/+5" } });
		const { vehicleAboard } = await import("../../module/actions/vehicle-qualities.js");
		await waitFor(() => vehicleAboard(agent)?.vehicle?.uuid === car.uuid, { message: "the agent aboard" });
		stage("the Turning Rating");
		const turning = await rollGcCheck(agent, "mechanics", "optimize", { ...KIT, more: [{ choice: `${car.uuid}|turning` }] });
		expect(current(turning).apply).toMatchObject({ kind: "optimize", item: car.uuid, rating: "turning" });
		expect(current(turning).dc, "15 + 2 × 5").toBe(25);
		await setDc(turning, 1);
		// Beating the DC by 10 or more: one benefit, here the other +1.
		fillNext({ choice: "extra" });
		await applyResult(turning);
		await waitFor(() => car.system.turning === 4, { message: "+2 to the Turning Rating" });
		expect(car.system.acceleration, "the other rating as printed").toBe(3);
		stage("then the Acceleration Rating");
		const acceleration = await rollGcCheck(agent, "mechanics", "optimize", { ...KIT, more: [{ choice: `${car.uuid}|acceleration` }] });
		expect(current(acceleration).dc, "15 + 3 × 5").toBe(30);
		await setDc(acceleration, 1);
		// This time the other benefit: no more saves after the first it makes.
		fillNext({ choice: "noSaves" });
		await applyResult(acceleration);
		await waitFor(() => car.system.acceleration === 4, { message: "+1 to the Acceleration Rating" });
		expect(car.system.turning, "only one rating optimized at a time").toBe(2);
		expect(car.system.optimized.rating).toBe("acceleration");
		stage("the save after use, from the card");
		// 15 + 3 × 3, against 20 + 5.
		await withDice([[20, 20]], async () => {
			const count = game.messages.size;
			await clickCard(acceleration, "[data-card-extra=optimizedSave]");
			await newMessage(count, () => true, "the save's report");
		});
		expect(car.system.failedSaves).toBe(0);
		stage("a new scene");
		await endScene();
		await waitFor(() => car.system.acceleration === 3, { message: "the boost over" });
		stage("an error on the other rating saves for that rating, not the one boosted last scene");
		const error = await rollGcCheck(agent, "mechanics", "optimize", { ...KIT, natural: 1, more: [{ choice: `${car.uuid}|turning` }] });
		await setDc(error, 99);
		// 15 + 2 × 3, not the Acceleration Rating's 24, against 1 + 5.
		await withDice([[1, 20]], () => applyFor(error, "spycraft.repair.errorFailed", { item: car.name, dc: 21, result: 6 }));
		await waitFor(() => car.system.failedSaves === 1, { message: "the save failed" });
		expect(car.system.optimized, "the earlier boost forgotten").toBe(null);
	}, SLOW);

	it("Electronics leaves computers to the Computers check, at 15 + 3 × the Power Rating (p122)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const laptop = await own(agent, electronic("Computer, laptop", { powerRating: "4" }));
		expect(laptop.system.computer).toBe(true);
		const count = game.messages.size;
		fillNext({ gearGrade: "1" });
		expect(await rollSkillCheck(agent, "electronics", { check: "optimize" }), "no Electronics item to optimize").toBeFalsy();
		expect(game.messages.size).toBe(count);
		const card = await rollGcCheck(agent, "computers", "optimize", { ...KIT });
		expect(current(card).dc).toBe(27);
		await setDc(card, 1);
		// Beating the DC by 10 or more: one benefit, the owner's choice.
		fillNext({ choice: "noSaves" });
		await applyResult(card);
		await waitFor(() => laptop.system.optimized?.noSaves === true, { message: "the saves spared" });
		expect(laptop.system.powerValue, "+1 only").toBe(5);
		stage("a failed second check ends the boost (p142, Retry)");
		const failed = await rollGcCheck(agent, "computers", "optimize", { ...KIT, natural: 5 });
		await setDc(failed, 99);
		await applyFor(failed, "spycraft.repair.boostEnded");
		await waitFor(() => laptop.system.powerValue === 4, { message: "the boost over" });
	}, SLOW);
});
