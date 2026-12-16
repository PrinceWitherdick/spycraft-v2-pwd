/**
 * M76: drivers, mounts and familiar vehicles. Vehicle Familiarity's pick and the bonus its vehicle and its driver gain
 * (p53), Rough Riding's off-road reading (p46, p53), and at the controls Mount Up's Defense, One Hand on the Wheel's
 * Hands-On box, Simulator Jockey's Regroup and Bail Out!'s Long Gone (p193–195).
 *
 * Vehicle Familiarity and Rough Riding come on homemade feats carrying the class abilities' rules; the Chase feats
 * come from the compendium.
 */
import { defenseAgainst } from "../../module/actions/attack.js";
import { regroupCombatant } from "../../module/actions/combat-actions.js";
import { addStatus } from "../../module/actions/conditions.js";
import { conflictAction, getConflict, readRoll, rollForSide, sideName, sideStrategies } from "../../module/actions/conflict.js";
import { applyDamage } from "../../module/actions/damage.js";
import { familiarTo } from "../../module/actions/drivers.js";
import { actorRules, epochs, useFeatAction } from "../../module/actions/feat-rules.js";
import { improvementsElsewhere, vehicleCrewEffects } from "../../module/actions/vehicle-feats.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { attackDefense } from "../../module/rules/combat.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import {
	BUY, SLOW, boughtAttributes, cardWith, fight, fillNext, giveFeats, loc, operatedFor, rollGcCheck, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/** Give an actor a homemade feat carrying some rules, and wait for them to reach it. */
async function knack(actor, rules) {
	await actor.createEmbeddedDocuments("Item", [{ name: "Smoke Driving Knack", type: "feat", system: { tree: "chase", rules } }]);
	return waitFor(() => {
		const held = (actor.system.rules ?? []).filter((rule) => rule.name === "Smoke Driving Knack");
		return held.length === rules.length ? held : null;
	}, { message: "the feat's rules" });
}

/** A mid-size car at a standstill, with a driver. */
const sedan = (driver, extra = {}) => makeActor("vehicle", {
	name: "Smoke sedan",
	system: { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G", driver: driver?.uuid ?? "", ...extra }
});

/** Vehicle Familiarity's rules at its stage II, as the Wheelman's class gives them (p53). */
const FAMILIARITY = [
	{ id: "bonus", kind: "effect", key: "familiarBonus", value: 2 },
	{ id: "pick", kind: "action", key: "smokePick", text: "Pick familiar", familiarPick: true, value: 2 },
	{
		id: "maneuver", kind: "modifier", roll: "skill", value: 2, text: "With your familiar vehicle or mount",
		when: { check: ["maneuverVehicle", "maneuverPersonalVehicle", "maneuverCrewedVehicle", "maneuverAnimal"], driving: "familiar" }
	}
];

/** What a check card adds to its die. */
const cardTotal = (card) => cardState(card)?.bonus;

describe("m76 drivers, mounts and familiar vehicles", () => {
	it("a Wheelman's familiar vehicle gains the bonus to Defense and Damage saves, and the driver to Maneuver checks with it (p53)", async () => {
		const agent = await makeActor("agent");
		const [, pick] = await knack(agent, FAMILIARITY);
		const car = await sedan(agent);
		const other = await sedan(null, { name: "Smoke hatchback" });
		// Mission-gear vehicles need hours at the controls before they're picked (M126's test covers the asking).
		await operatedFor(car, agent);
		await operatedFor(other, agent);
		const attacker = await makeActor("agent");
		const plain = defenseAgainst(car, { attacker });
		const otherPlain = defenseAgainst(other, { attacker });
		expect(vehicleCrewEffects(car).save).toBe(0);
		const before = cardTotal(await rollGcCheck(agent, "drive", "maneuverVehicle"));
		stage("the pick");
		fillNext({ choice: car.uuid });
		expect(await useFeatAction(agent, pick.ref)).toBe(true);
		await waitFor(() => familiarTo(agent, car), { message: "the pick kept" });
		await cardWith(loc("spycraft.drivers.picked", { name: agent.name, vehicle: car.name, bonus: 2 }));
		expect(defenseAgainst(car, { attacker }), "Defense +2").toBe(plain + 2);
		expect(defenseAgainst(other, { attacker }), "not the other car").toBe(otherPlain);
		expect(vehicleCrewEffects(car).save).toBe(2);
		expect(vehicleCrewEffects(other).save).toBe(0);
		expect(cardTotal(await rollGcCheck(agent, "drive", "maneuverVehicle")), "Maneuver +2 with it").toBe(before + 2);
		// A Damage save: 8 collision damage is DC 14, and a 10 rolls 10 + 5 + 2.
		const count = game.messages.size;
		await withDice([[10, 20]], () => applyDamage(car, { amounts: [8], types: ["collision"] }));
		await cardWith(loc("spycraft.damage.itemSaveLine", { amount: 8, result: 17, dc: 14, failures: 0 }), count);
		stage("only 1 at a time");
		fillNext({ choice: other.uuid });
		expect(await useFeatAction(agent, pick.ref)).toBe(true);
		await waitFor(() => familiarTo(agent, other) && !familiarTo(agent, car), { message: "the hatchback in the sedan's place" });
		expect(vehicleCrewEffects(car).save).toBe(0);
		expect(cardTotal(await rollGcCheck(agent, "drive", "maneuverVehicle")), "driving the sedan again").toBe(before);
		// The picks are this mission's.
		expect(agent.getFlag(SYSTEM_ID, "familiarVehicles").vehicles).toEqual([other.uuid]);
	}, SLOW);

	it("Soup Her Up counts only the improvements on vehicles still familiar against the class level (p54)", async () => {
		const agent = await makeActor("agent");
		const car = await sedan(agent);
		const old = await sedan(null, { name: "Smoke old car" });
		await old.setFlag(SYSTEM_ID, "soupedUp", { by: agent.uuid, acceleration: 2, turning: 1 });
		const mission = epochs().mission;
		await agent.setFlag(SYSTEM_ID, "familiarVehicles", { mission, vehicles: [old.uuid, car.uuid] });
		expect(improvementsElsewhere(agent, car), "the old car still familiar").toBe(3);
		await agent.setFlag(SYSTEM_ID, "familiarVehicles", { mission, vehicles: [car.uuid] });
		expect(improvementsElsewhere(agent, car), "the old car no longer familiar").toBe(0);
	}, SLOW);

	it("Soup Her Up doesn't count the car's own unlinked token as another vehicle (F-218, p54)", async () => {
		const agent = await makeActor("agent");
		const car = await sedan(agent);
		await car.update({ "prototypeToken.actorLink": false });
		await car.setFlag(SYSTEM_ID, "soupedUp", { by: agent.uuid, acceleration: 9, turning: 9 });
		await agent.setFlag(SYSTEM_ID, "familiarVehicles", { mission: epochs().mission, vehicles: [car.uuid] });
		await viewScene([{ actor: car, x: 2, y: 2 }]);
		const token = canvas.scene.tokens.find((entry) => entry.actorId === car.id);
		expect(token?.actorLink, "an unlinked token").toBe(false);
		expect(improvementsElsewhere(agent, car), "the sidebar car, beside its own token").toBe(0);
		expect(improvementsElsewhere(agent, token.actor), "the token, beside its own car").toBe(0);
	}, SLOW);

	it("Rough Riding reads the ground under its driver as an off-road vehicle would (p46, p53, p295)", async () => {
		const agent = await makeActor("agent");
		const car = await sedan(agent);
		await viewScene([{ actor: car, x: 2, y: 2 }]);
		await canvas.scene.update({ [`flags.${SYSTEM_ID}`]: { vehicleGround: "rugged" } });
		const rule = (id) => actorRules(agent).find((entry) => entry.ref === `vehicle:${car.id}/${id}`);
		await waitFor(() => rule("vehicle-hazards")?.value === -5, { message: "rugged ground's −5 for a road car" });
		await knack(agent, [{ id: "roughRiding", kind: "effect", key: "roughRiding", value: ["personalGround", "standardGround", "heavyGround"] }]);
		await waitFor(() => rule("vehicle-hazards")?.value === -2, { message: "the off-road column's −2" });
	}, SLOW);

	it("Mount Up gives the ridden mount its rider's Defense when that's higher (p194)", async () => {
		const rider = await makeActor("agent", { system: { attributes: boughtAttributes({ ...BUY, dex: 18 }) } });
		const horse = await makeActor("vehicle", { name: "Smoke horse", system: { vehicleType: "mount", size: "L", mph: "10/40", defenseSave: "NPC", driver: rider.uuid } });
		const attacker = await makeActor("agent");
		const car = await sedan(rider, { name: "Smoke coupe" });
		const plain = defenseAgainst(horse, { attacker });
		const carPlain = defenseAgainst(car, { attacker });
		const own = attackDefense(rider.system.defense, {});
		expect(own, "the rider's Defense is the higher").toBeGreaterThan(plain);
		await giveFeats(rider, ["Mount Up"]);
		await waitFor(() => rider.system.featEffects?.mountRiderDefense, { message: "Mount Up's effect" });
		expect(defenseAgainst(horse, { attacker })).toBe(own);
		expect(defenseAgainst(car, { attacker }), "a car isn't a mount").toBe(carPlain);
		// The rider's Defense is read against the same attack: one that ignores dodge bonuses (a laser) ignores theirs.
		stage("an attack that ignores dodge");
		await addStatus(rider, "totalDefense");
		await waitFor(() => rider.system.defense?.dodge === 4, { message: "Total Defense's +4 dodge" });
		const dodging = attackDefense(rider.system.defense, {});
		expect(defenseAgainst(horse, { attacker }), "the dodge counts").toBe(dodging);
		const noDodge = attackDefense(rider.system.defense, { ignoreDodge: true });
		expect(noDodge).toBe(dodging - 4);
		expect(defenseAgainst(horse, { attacker, ignoreDodge: true }), "but not against a laser").toBe(Math.max(plain, noDodge));
	}, SLOW);

	it("One Hand on the Wheel costs no Hands-On penalty driving one-handed (p103, p195)", async () => {
		const agent = await makeActor("agent");
		await sedan(agent);
		const plain = cardTotal(await rollGcCheck(agent, "drive", "maneuverVehicle"));
		const oneHanded = cardTotal(await rollGcCheck(agent, "drive", "maneuverVehicle", { values: { oneHand: true } }));
		expect(oneHanded, "−4 with one hand").toBe(plain - 4);
		await giveFeats(agent, ["One Hand on the Wheel"]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "dropTags"), { message: "the feat's rule" });
		expect(cardTotal(await rollGcCheck(agent, "drive", "maneuverVehicle", { values: { oneHand: true } }))).toBe(plain);
	}, SLOW);

	it("only Simulator Jockey Regroups while operating a drone (p195)", async () => {
		const [pilot, jockey] = await Promise.all([makeActor("agent", { prototypeToken: { actorLink: true } }), makeActor("agent", { prototypeToken: { actorLink: true } })]);
		await giveFeats(jockey, ["Simulator Jockey"]);
		await waitFor(() => jockey.system.featEffects?.droneControl, { message: "Simulator Jockey's effect" });
		const drone = (driver) => makeActor("vehicle", {
			name: "Smoke drone", system: { vehicleType: "personalAir", size: "T", mph: "20/40", qualities: "DRN (cable)", driver: driver.uuid }
		});
		await Promise.all([drone(pilot), drone(jockey)]);
		await viewScene([{ actor: pilot, x: 2, y: 2 }, { actor: jockey, x: 4, y: 2 }]);
		await tokensDrawn(pilot, jockey);
		const combat = await fight([tokenOf(pilot), tokenOf(jockey)], [20, 10]);
		await combat.startCombat();
		const of = (actor) => combat.combatants.find((entry) => entry.actorId === actor.id);
		const pending = (actor) => of(actor).system.pendingEntries.some((entry) => entry.event === "regroup");
		await waitFor(() => !pilot.statuses.has("flatFooted"), { message: "the pilot's turn" });
		await regroupCombatant(of(pilot));
		expect(pending(pilot), "refused at the drone's controls").toBe(false);
		await combat.nextTurn();
		await waitFor(() => !jockey.statuses.has("flatFooted"), { message: "the jockey's turn" });
		await regroupCombatant(of(jockey));
		await waitFor(() => pending(jockey), { message: "Simulator Jockey's Regroup" });
	}, SLOW);

	it("Bail Out! opens Long Gone to a slow Prey, who crashes as the round ends (p193)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Bail Out!"]);
		await waitFor(() => agent.system.featEffects?.bailOut, { message: "Bail Out!'s effect" });
		const car = await sedan(agent, { moving: true, speed: 40 });
		const answer = await game.system.api.startConflict({ type: "chase", name: "Smoke getaway", sides: { a: { actors: [], bonus: -100, label: "Smoke chasers" }, b: { actors: [car.uuid] } } });
		const id = answer.id;
		const longGone = (conflict) => sideStrategies(conflict, "b").find((option) => option.strategy.key === "longGone");
		const opened = longGone(getConflict(id));
		expect([opened?.met, opened?.bailOut], "Long Gone open through Bail Out!").toEqual([true, true]);
		// F-088: the card says it's open through Bail Out! and what it costs, with no failing requirement drawn.
		await ConflictTracker.show(id);
		const card = await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`)?.element
			?.querySelector(".spycraft-strategy-card:has([data-action=pick][data-side=b][data-strategy=longGone])"), { message: "Long Gone's card in the Prey's hand" });
		expect(card.querySelector(".spycraft-strategy-card__opened")?.textContent).toBe(loc("spycraft.strategy.opened.bailOut"));
		expect(card.querySelector(".spycraft-strategy-card__reason"), "no Needs line").toBe(null);
		expect(card.querySelector(".spycraft-strategy-card__term--unmet"), "no requirement drawn as failing").toBe(null);
		for (const [side, strategy] of Object.entries({ a: "buyTime", b: "longGone" })) {
			expect((await conflictAction("pick", { id, side, strategy }))?.warning, `side ${side} picks ${strategy}`).toBeFalsy();
		}
		const count = game.messages.size;
		await conflictAction("reveal", { id });
		await waitFor(() => getConflict(id)?.bailingOut?.b === 1, { message: "the bail-out marked" });
		await cardWith(loc("spycraft.drivers.bailingOut", { name: sideName(getConflict(id), "b") }), count);
		stage("the round plays out");
		await conflictAction("flatRoll", { id, side: "a" });
		fillNext({});
		await withDice([[15, 20]], () => rollForSide(getConflict(id), "b"));
		await waitFor(() => readRoll(getConflict(id), "b"), { message: "the Prey's roll" });
		await conflictAction("resolve", { id });
		await waitFor(() => getConflict(id)?.step !== "roll", { message: "the round resolved" });
		if (getConflict(id).status === "active" && getConflict(id).step === "advantages") await conflictAction("advantages", { id, choices: {} });
		await waitFor(() => getConflict(id)?.step === "outside", { message: "the round over" });
		if (getConflict(id).status === "active") await conflictAction("nextRound", { id });
		await cardWith(loc("spycraft.drivers.bailOutReason", { name: sideName(getConflict(id), "b") }), count);
	}, SLOW);
});
