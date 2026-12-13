/**
 * M121, vehicles: seats and cargo (p226–227), the cargo and gear damage results and a blast's occupants (p292–293),
 * hot, luxury and ornamented lost to critical hits (p296, p304), sensor sweeps (p278, p293, p296), comfort on a long
 * trip (p294, p296), wind power (p297), and a pilot's full-action weapon in a chase (p299, p367, p100).
 */
import { placeArea } from "../../module/actions/area.js";
import { pilotMultitask, rollAttack } from "../../module/actions/attack.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { chasePilotRound } from "../../module/actions/conflict.js";
import { applyDamage } from "../../module/actions/damage.js";
import { actorRules } from "../../module/actions/feat-rules.js";
import { damageAimedItem } from "../../module/actions/item-defense.js";
import { rest } from "../../module/actions/rest.js";
import { clockSettled } from "../../module/actions/scene.js";
import { vehicleCritical } from "../../module/actions/vehicle-damage.js";
import { sweepTargets, sweepWithSensors } from "../../module/actions/vehicle-sensors.js";
import { accelerateVehicle, boardVehicle, cargoOf, repairVehicle, stopVehicle, stowCargo } from "../../module/actions/vehicles.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { blastArea } from "../../module/rules/areas.js";
import { PILOT_MULTITASK_FLAG } from "../../module/rules/weapon-handling.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, createInOrder, describe, expect, giveItems, it, makeActor, messagesSince, renderSheet, stage, waitFor } from "./harness.js";
import {
	itemForm, SLOW, advanceClock, applyResult, change, clickCard, drop, everyDie, fillNext, flagOf, linked, loc, newMessage, makePlayer, onModern, releaseTargets,
	rollGcCheck, tokenOf, tokensDrawn, viewScene, warnedBy, withDice
} from "./helpers.js";

/** A Large sedan: a driver and 4 passengers, 250 lbs. of cargo. */
const SEDAN = {
	vehicleType: "standardGround", size: "L (2×3)", occupancy: "1+4", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", cargo: "250 lbs.",
	rangeFuel: "5/G"
};

/** A crate of some weight, as gear an agent carries. */
const crate = (name, weight, system = {}) => ({ name, type: "gear", system: { category: "T", weight, ...system } });

/** An agent with three Soldier levels, so there's vitality to lose and a Career Level to rest at. */
async function seasoned() {
	const agent = await makeActor("agent");
	const [soldier] = await giveItems(agent, "classes", "Soldier");
	await agent.update({ "system.advancement": [1, 2, 3].map(() => ({ class: soldier.id, vitality: 6 })) });
	return agent;
}

describe("M121 seats (p227)", () => {
	it("a vehicle seats its crew and passengers, and the GC may let another in", async () => {
		const car = await makeActor("vehicle", { name: "Smoke two-seater", system: { ...SEDAN, occupancy: "1+1" } });
		const [driver, rider, extra] = await Promise.all([makeActor("agent"), makeActor("agent"), makeActor("agent")]);
		expect(car.system.seats).toEqual({ crew: 1, passengers: 1, total: 2, removed: 0, fitted: 0 });
		expect(await boardVehicle(car, driver), "the driver").toBe(true);
		expect(await boardVehicle(car, rider), "the passenger").toBe(true);
		// The GC is asked, and the harness says no.
		expect(await boardVehicle(car, extra), "no third seat").toBe(false);
		expect(car.system.occupants).toEqual([rider.uuid]);
		answerDialog(() => "yes");
		expect(await boardVehicle(car, extra), "the GC lets them in").toBe(true);
		expect(car.system.occupants).toEqual([rider.uuid, extra.uuid]);
		const sheet = await renderSheet(car);
		const line = sheet.element.querySelector(".tab[data-tab=record] [data-seats]");
		expect(line.textContent).toContain(loc("spycraft.vehicle.seats.line", { taken: 3, total: 2, crew: 1, passengers: 1 }));
		expect(line.classList.contains("spycraft-hint--bad"), "over its seats").toBe(true);
		await sheet.close({ animate: false });
	});

	it("a crowd takes a seat a head, a drone's operator none, and an unknown Occupancy limits nothing", async () => {
		const van = await makeActor("vehicle", { name: "Smoke van", system: { ...SEDAN, occupancy: "1+4" } });
		const [driver, extra] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		const crew = await makeActor("npc", { name: "Smoke crew", system: { crowd: 4 } });
		await boardVehicle(van, driver);
		expect(await boardVehicle(van, crew), "four heads in four seats").toBe(true);
		expect(await boardVehicle(van, extra), "full").toBe(false);

		const drone = await makeActor("vehicle", { name: "Smoke drone", system: { ...SEDAN, occupancy: "0", qualities: "DRN (radio 4)" } });
		expect(await boardVehicle(drone, driver), "its operator").toBe(true);
		expect(await boardVehicle(drone, extra), "nobody rides a drone").toBe(false);

		const bare = await makeActor("vehicle", { name: "Smoke blank", system: { vehicleType: "standardGround" } });
		expect(bare.system.seats).toBe(null);
		for (const actor of [driver, extra, crew]) expect(await boardVehicle(bare, actor), `${actor.name} aboard`).toBe(true);
	});
});

describe("M121 cargo (p226–227)", () => {
	it("gear dropped on the sheet is stowed, weighed against what it holds, and leaves its owner's hands", async () => {
		const car = await makeActor("vehicle", { name: "Smoke sedan", system: SEDAN });
		const agent = await makeActor("agent");
		const [box, safe] = await createInOrder(agent, "Item", [crate("Smoke crate", 100, { quantity: 2 }), crate("Smoke safe", 500)]);
		const sheet = await renderSheet(car);
		const record = () => sheet.element.querySelector(".tab[data-tab=record]");
		drop(record(), box);
		const stowed = await waitFor(() => car.items.find((item) => item.name === "Smoke crate"), { message: "the crate aboard" });
		await waitFor(() => box.system.carried === false, { message: "the agent's own crate set down" });
		expect(stowed.system.quantity).toBe(2);
		// Its 250 lbs., and 100 lbs. on each of 4 empty passenger seats.
		const held = cargoOf(car);
		expect({ load: held.load, total: held.capacity.total, over: held.over }).toEqual({ load: 200, total: 650, over: false });
		await waitFor(() => record().querySelector("[data-cargo] [data-item-id]"), { message: "the crate on the sheet" });
		expect(record().querySelector("[data-cargo-total]").textContent).toContain(loc("spycraft.vehicle.cargo.total", { load: 200, limit: 650, hold: 250, seats: 400, removed: 0 }));

		stage("too heavy");
		expect(await stowCargo(car, safe), "500 lbs. more than it holds").toBe(null);
		answerDialog(() => "yes");
		expect((await stowCargo(car, safe))?.name, "the GC allows it").toBe("Smoke safe");
		expect(cargoOf(car).over).toBe(true);
		await waitFor(() => record().querySelector("[data-cargo-total]").classList.contains("spycraft-hint--bad"), { message: "the total over" });

		stage("seats");
		// A passenger takes a seat's 100 lbs.; 2 seats taken out carry 200 lbs. each.
		const rider = await makeActor("agent");
		await car.update({ "system.driver": agent.uuid, "system.occupants": [rider.uuid], "system.seatsRemoved": 2 });
		expect(car.system.seats).toEqual({ crew: 1, passengers: 2, total: 3, removed: 2, fitted: 0 });
		expect(cargoOf(car).capacity).toEqual({ hold: 250, removed: 400, seats: 100, total: 750 });
		await sheet.close({ animate: false });
	}, SLOW);

	it("nothing its own Size or bigger fits, and other things can't go on a vehicle", async () => {
		const car = await makeActor("vehicle", { name: "Smoke small car", system: { ...SEDAN, size: "M (1×2)" } });
		const agent = await makeActor("agent");
		const [crateItem, rifle, feat] = await createInOrder(agent, "Item", [
			crate("Smoke parcel", 5, { sizeHands: "S/1h" }),
			{ name: "Smoke long gun", type: "weapon", system: { category: "boltActionRifle", sizeHands: "M/2h", weight: 9 } },
			{ name: "Smoke knack", type: "feat", system: { tree: "chase" } }
		]);
		expect([crateItem?.type, rifle?.type, feat?.type], "the three items made").toEqual(["gear", "weapon", "feat"]);
		expect((await stowCargo(car, crateItem))?.name).toBe("Smoke parcel");
		expect(await stowCargo(car, rifle), "a Medium rifle in a Medium car").toBe(null);
		answerDialog(() => "yes");
		const forced = await stowCargo(car, rifle);
		expect(cargoOf(car).misfits.map((item) => item.id)).toEqual([forced.id]);
		const sheet = await renderSheet(car);
		const record = sheet.element.querySelector(".tab[data-tab=record]");
		expect(record.querySelector(`[data-cargo] [data-item-id="${forced.id}"]`).textContent).toContain(loc("spycraft.vehicle.cargo.misfit"));
		const warnings = await warnedBy(() => drop(record, feat));
		expect(warnings.join(" ")).toContain("Smoke knack");
		expect(car.items.some((item) => item.type === "feat")).toBe(false);
		await sheet.close({ animate: false });
	});

	it("a vehicle with neither its Occupancy nor its Cargo typed in holds whatever is stowed in it", async () => {
		const bare = await makeActor("vehicle", { name: "Smoke blank van", system: { vehicleType: "standardGround" } });
		const agent = await makeActor("agent");
		const [safe] = await agent.createEmbeddedDocuments("Item", [crate("Smoke strongbox", 900)]);
		expect(bare.system.cargoListed, "nothing on record").toBe(null);
		// There's no limit to ask the GC about (the harness would answer no).
		expect((await stowCargo(bare, safe))?.name, "stowed without asking").toBe("Smoke strongbox");
		const held = cargoOf(bare);
		expect({ load: held.load, capacity: held.capacity, over: held.over }).toEqual({ load: 900, capacity: null, over: false });
		const sheet = await renderSheet(bare);
		expect(sheet.element.querySelector("[data-cargo-total]").textContent).toContain(loc("spycraft.vehicle.cargo.totalUnlisted", { load: 900 }));
		await sheet.close({ animate: false });
		// A blank Cargo column beside a known Occupancy is the tables' dash: no hold, so only the GC lets cargo in.
		const racer = await makeActor("vehicle", { name: "Smoke racer", system: { ...SEDAN, occupancy: "1", cargo: "" } });
		expect(racer.system.cargoListed).toBe(0);
		expect(await stowCargo(racer, safe), "no hold and no passenger seat").toBe(null);
	});
});

describe("M121 cargo, gear and occupant results (p292–293)", () => {
	it("a cargo result makes a stowed item save, and a reroll gives it back", async () => {
		const car = await makeActor("vehicle", { name: "Smoke hauler", system: SEDAN });
		const [box] = await car.createEmbeddedDocuments("Item", [crate("Smoke fragile crate", 20)]);
		const count = game.messages.size;
		// A 1 on Table 4.72 is Cargo for a standard ground vehicle; the crate then rolls a 2 against DC 22.
		const card = await withDice([[1, 20], [2, 20]], () => vehicleCritical(car, { failures: 1, damage: 30, saveBonus: 5, hit: { types: ["lethal"] } }));
		expect(flagOf(card, "vehicleDamage").result).toBe("cargo");
		await waitFor(() => box.system.failedSaves === 1, { message: "the crate's failed save" });
		expect(box.system.condition).toBe("broken");
		expect(flagOf(card, "vehicleDamage").itemHits).toEqual([{ uuid: box.uuid, failures: 1 }]);
		expect(card.content).toContain(loc("spycraft.vehicleDamage.items.fails", { item: box.name, amount: 25, result: 2, dc: 22, condition: loc("spycraft.gear.conditions.broken") }));
		// The GC rerolls: the crate is whole again, and the new result (an engine hit on an 8) is another.
		await withDice([[8, 20]], async () => {
			await clickCard(card, "[data-vehicle-action=reroll]");
			await waitFor(() => flagOf(game.messages.get(card.id), "vehicleDamage").result === "engine", { message: "the rerolled result" });
		});
		expect(box.system.failedSaves).toBe(0);
		expect(messagesSince(count).length).toBeGreaterThan(0);
	});

	it("a gear result falls on what's fitted to it, and holds on a good save", async () => {
		const car = await makeActor("vehicle", { name: "Smoke kitted car", system: SEDAN });
		const [kit] = await car.createEmbeddedDocuments("Item", [{ name: "Smoke winch", type: "upgrade", system: { target: "vehicle" } }]);
		await car.createEmbeddedDocuments("Item", [crate("Smoke spare", 5)]);
		const fail = await withDice([[3, 20]], () => vehicleCritical(car, { failures: 1, result: "gear", damage: 30, saveBonus: 5, hit: { types: ["lethal"] } }));
		await waitFor(() => kit.system.failedSaves === 1, { message: "the winch's failed save" });
		expect(fail.content).toContain(kit.name);
		// Cargo isn't gear fitted to it: the spare is never drawn.
		expect(car.items.getName("Smoke spare").system.failedSaves).toBe(0);
		const hold = await withDice([[20, 20]], () => vehicleCritical(car, { failures: 1, result: "gear", damage: 12, saveBonus: 5, hit: { types: ["lethal"] } }));
		expect(hold.content).toContain(loc("spycraft.vehicleDamage.items.holds", { item: kit.name, amount: 7, result: 20, dc: 13 }));
		expect(kit.system.failedSaves).toBe(1);
	});

	it("a blast's occupant result reaches 1 more of those aboard per 5 ft., to half of them", async () => {
		const riders = await Promise.all([1, 2, 3, 4].map(() => makeActor("agent")));
		const car = await makeActor("vehicle", { name: "Smoke full car", system: { ...SEDAN, driver: riders[0].uuid, occupants: riders.slice(1).map((actor) => actor.uuid) } });
		const count = game.messages.size;
		const card = await vehicleCritical(car, { failures: 1, result: "occupant", damage: 20, saveBonus: 5, hit: { types: ["explosive"], blast: true, blastFeet: 10 } });
		// A 10-ft. increment reaches 2 more, half the 4 aboard: 3 of them, each once.
		const followUps = flagOf(card, "vehicleDamage").followUps.map((id) => game.messages.get(id));
		const targets = followUps.map((message) => flagOf(message, "damage").target);
		expect(targets.length).toBe(3);
		expect(new Set(targets).size, "no one twice").toBe(3);
		for (const uuid of targets) expect(riders.map((actor) => actor.uuid)).toContain(uuid);
		expect(flagOf(followUps[0], "damage").hits).toEqual([{ total: 15, boosted: true }]);
		expect(card.content).toContain(loc("spycraft.vehicleDamage.passed.blastExtra", { extra: 2, feet: 10 }));
		expect(messagesSince(count).length).toBe(4);
	});

	it("a blast weapon's critical hit goes with its area card to the vehicle it was scored on", async () => {
		releaseTargets();
		const riders = await Promise.all([1, 2, 3, 4].map(() => makeActor("agent")));
		const car = await makeActor("vehicle", {
			name: "Smoke struck car", ...linked, system: { ...SEDAN, driver: riders[0].uuid, occupants: riders.slice(1).map((actor) => actor.uuid) }
		});
		const bystander = await makeActor("vehicle", { name: "Smoke parked car", ...linked, system: SEDAN });
		await viewScene([{ actor: car, x: 5, y: 5 }, { actor: bystander, x: 7, y: 5 }]);
		await tokensDrawn(car, bystander);
		const count = game.messages.size;
		// A rocket's 30 explosive damage, a 10-ft. blast increment, placed on the car the attack's critical hit was scored on.
		const area = await placeArea({
			actor: null, area: blastArea(2), damage: { formula: "30", types: ["explosive"], ap: null, qualities: [] }, amount: 30, name: "Smoke rocket",
			point: tokenOf(car).center, fixed: true, ask: false, critical: { target: car.uuid, dice: 1 }
		});
		expect(flagOf(area, "area").critical).toEqual({ target: car.uuid, dice: 1 });
		// Every d20 a 12: the struck car fails its save against 30 (17 against DC 25) and rolls an occupant result on
		// Table 4.72; the car a ring out holds against 15 (DC 17).
		await withDice(everyDie(12), async () => {
			await clickCard(area, "[data-area-action=apply]");
			await waitFor(() => flagOf(game.messages.get(area.id), "area").applied, { message: "the blast applied" });
		});
		await waitFor(() => car.system.criticalsTaken === 1, { message: "the critical hit counted" });
		const result = await newMessage(count, (message) => flagOf(message, "vehicleDamage")?.actor === car.uuid, "the struck car's vehicle damage");
		expect(flagOf(result, "vehicleDamage").blastFeet, "the blast's increment in feet").toBe(10);
		expect(result.content).toContain(loc("spycraft.vehicleDamage.passed.blastExtra", { extra: 2, feet: 10 }));
		// The car beside it takes the blast, but no critical hit.
		expect(bystander.system.criticalsTaken).toBe(0);
		expect(messagesSince(count).some((message) => flagOf(message, "vehicleDamage")?.actor === bystander.uuid), "no result for the bystander").toBe(false);

		stage("from the attack's damage card");
		// The damage card hands the critical hit's dice and its target on to the blast it places. Aimed at a square, as a
		// hit thrown at one is, so nothing is asked of the mouse.
		const struck = await makeActor("vehicle", { name: "Smoke far car", system: SEDAN });
		const { x, y } = tokenOf(bystander).center;
		const damageCard = await postDamageCard(null, {
			target: struck.uuid, targetName: struck.name, weapon: "Smoke rocket", formula: "30", hits: [{ total: 30, boosted: true }], types: ["explosive"],
			blast: true, criticalDice: 2, area: blastArea(2), aim: { scene: canvas.scene.id, x, y }
		});
		const later = game.messages.size;
		answerDialog(() => undefined);
		await clickCard(damageCard, "[data-area-action=place]");
		const placed = await newMessage(later, (message) => flagOf(message, "area"), "the area card");
		expect(flagOf(placed, "area").critical, "the critical hit on the area card").toEqual({ target: struck.uuid, dice: 2 });
		// One with no critical hit carries none.
		const plainCard = await postDamageCard(null, {
			target: struck.uuid, targetName: struck.name, weapon: "Smoke rocket", formula: "30", hits: [{ total: 30, boosted: true }], types: ["explosive"],
			blast: true, area: blastArea(2), aim: { scene: canvas.scene.id, x, y }
		});
		const last = game.messages.size;
		answerDialog(() => undefined);
		await clickCard(plainCard, "[data-area-action=place]");
		expect(flagOf(await newMessage(last, (message) => flagOf(message, "area"), "the second area card"), "area").critical).toBe(undefined);
	}, SLOW);
});

describe("M121 qualities lost to critical hits (p296, p304)", () => {
	it("a critical hit costs a vehicle hot, a second luxury, and a repair gives them back", async () => {
		const driver = await makeActor("agent");
		const car = await makeActor("vehicle", { name: "Smoke roadster", system: { ...SEDAN, qualities: "HOT, LUX", driver: driver.uuid } });
		const has = (code) => actorRules(driver).some((rule) => rule.ref === `vehicle:${car.id}/vehicle-${code}`);
		expect([has("HOT"), has("LUX")]).toEqual([true, true]);
		// A hit that isn't a critical counts for nothing.
		await withDice([[20, 20]], () => applyDamage(car, { amounts: [2], types: ["lethal"] }));
		expect(car.system.criticalsTaken).toBe(0);
		const count = game.messages.size;
		await withDice([[20, 20]], () => applyDamage(car, { amounts: [2], types: ["lethal"], criticalDice: 1 }));
		await waitFor(() => car.system.criticalsTaken === 1, { message: "the critical counted" });
		expect(car.system.lostQualities).toEqual(["HOT"]);
		expect([has("HOT"), has("LUX")]).toEqual([false, true]);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.vehicle.qualityLost", {
			name: car.name, quality: loc("spycraft.vehicleQualities.HOT.name")
		})), "the report of the lost quality");
		await withDice([[20, 20]], () => applyDamage(car, { amounts: [2], types: ["lethal"], criticalDice: 1 }));
		await waitFor(() => car.system.criticalsTaken === 2, { message: "the second critical" });
		expect([has("HOT"), has("LUX")]).toEqual([false, false]);

		stage("the sheet");
		const sheet = await renderSheet(car);
		const record = sheet.element.querySelector(".tab[data-tab=record]");
		expect(record.querySelector("[data-lost-qualities]").textContent).toContain(loc("spycraft.vehicleQualities.LUX.name"));
		const repair = record.querySelector("[data-action=repair]");
		expect(repair.disabled, "something to repair").toBe(false);
		repair.click();
		await waitFor(() => car.system.criticalsTaken === 0, { message: "repaired" });
		expect([has("HOT"), has("LUX")]).toEqual([true, true]);
		await sheet.close({ animate: false });
		await applyDamage(car, { amounts: [1], types: ["lethal"], criticalDice: 1 });
		await repairVehicle(car);
		expect(car.system.lostQualities).toEqual([]);
	}, SLOW);

	it("a critical hit on an ornamented weapon costs it the quality until a Repair check restores it", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const [sword] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke heirloom", type: "weapon", system: { category: "edged", qualities: "FIN, ORN", sizeHands: "M/1h", complexity: "10/+0" }
		}]);
		// Ornamented's Impress bonus, a rule the weapon gives its owner (module/rules/gear-rules.js).
		const ornament = () => actorRules(agent).some((rule) => String(rule.text ?? "").includes(`${sword.name} in plain sight`));
		expect(sword.system.qualityList.map((quality) => quality.code)).toEqual(["FIN", "ORN"]);
		expect(ornament(), "the Impress bonus").toBe(true);
		await withDice([[20, 20]], () => damageAimedItem(sword, { hits: [{ total: 2 }], types: ["lethal"], criticalDice: 1 }));
		await waitFor(() => sword.system.criticalsTaken === 1, { message: "the critical counted" });
		expect(sword.system.qualityList.map((quality) => quality.code)).toEqual(["FIN"]);
		expect(sword.system.lostQualities).toEqual(["ORN"]);
		expect(sword.system.condition, "it held its save").toBe("intact");
		expect(ornament(), "no Impress bonus left").toBe(false);
		// The weapon's sheet shows the count, and takes one typed in; a plain weapon's has no such field.
		const sheet = await itemForm(sword);
		const field = () => sheet.element.querySelector("input[name='system.criticalsTaken']");
		expect(field()?.value, "the count on its sheet").toBe("1");
		change(field(), "2");
		await waitFor(() => sword.system.criticalsTaken === 2, { message: "the count typed in" });
		await sheet.close({ animate: false });
		const [plain] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke plain knife", type: "weapon", system: { category: "edged" } }]);
		const plainSheet = await itemForm(plain);
		expect(plainSheet.element.querySelector("input[name='system.criticalsTaken']"), "no field on a plain weapon").toBe(null);
		await plainSheet.close({ animate: false });
		// Whole but for the ornament, it's still something a Repair check may be made on.
		const card = await rollGcCheck(agent, "mechanics", "repair", { natural: 19 });
		expect(cardState(card).apply).toEqual({ kind: "repair", by: "owner", item: sword.uuid });
		await applyResult(card);
		await waitFor(() => sword.system.criticalsTaken === 0, { message: "the ornament restored" });
		expect(sword.system.qualityList.map((quality) => quality.code)).toEqual(["FIN", "ORN"]);
	}, SLOW);
});

describe("M121 sensor sweeps (p278, p293, p296)", () => {
	it("a sweep within 5 increments rolls Electronics against the target's signature, with Search's synergy", async () => {
		releaseTargets();
		const operator = await seasoned();
		await operator.update({ "system.skills.search.bought": [4, 1, 0] });
		expect(operator.system.skills.search.ranks).toBe(5);
		const ship = await makeActor("vehicle", { name: "Smoke cutter", system: { vehicleType: "ship", size: "G", qualities: "SEN (radar 7, sonar 4)", driver: operator.uuid } });
		const heli = await makeActor("vehicle", { name: "Smoke chopper", system: { vehicleType: "rotaryWing", size: "H", mph: "120/150" } });
		const count = game.messages.size;
		fillNext({ sensor: "radar", target: heli.uuid, miles: 30 });
		fillNext({});
		const card = await withDice([[12, 20]], () => sweepWithSensors(ship));
		const state = cardState(card);
		// A Huge helicopter's radar signature (Table 4.75).
		expect(state.dc).toBe(25);
		expect(state.skill).toBe("electronics");
		expect(state.attribute).toBe("int");
		expect(state.modifiers.find((modifier) => modifier.label === "synergy")?.value, "Search 5 ranks").toBe(1);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.vehicle.sensors.status.clear", {
			target: heli.name, kind: loc("spycraft.vehicle.signatureKinds.radar"), dc: 25
		})), "the sweep's report");
	}, SLOW);

	it("a degraded signal is picked up first, and its Apply rolls the search; sonar finds nothing in the air", async () => {
		releaseTargets();
		const operator = await makeActor("agent");
		const ship = await makeActor("vehicle", { name: "Smoke frigate", system: { vehicleType: "ship", size: "E", qualities: "SEN (radar 9, sonar 9)", driver: operator.uuid } });
		const heli = await makeActor("vehicle", { name: "Smoke far chopper", system: { vehicleType: "rotaryWing", size: "H", mph: "120/150" } });
		const count = game.messages.size;
		// 55 miles is 6 increments: 30 − 2 × 9 (Table 4.64), which an untrained operator's capped result still reaches.
		fillNext({ sensor: "radar", target: heli.uuid, miles: 55 });
		fillNext({});
		const first = await withDice([[20, 20]], () => sweepWithSensors(ship));
		expect(cardState(first).dc).toBe(12);
		expect(cardState(first).apply.kind).toBe("sensorReturn");
		fillNext({});
		const later = game.messages.size;
		await withDice([[10, 20]], async () => {
			await applyResult(first);
			await newMessage(later, (message) => cardState(message)?.dc === 25 && cardState(message).skill === "electronics", "the search");
		});

		stage("no signature");
		const blind = game.messages.size;
		fillNext({ sensor: "sonar", target: heli.uuid, miles: 1 });
		expect(await sweepWithSensors(ship), "no check").toBe(null);
		await newMessage(blind, (message) => message.content.includes(loc("spycraft.vehicle.sensors.status.blind", {
			target: heli.name, kind: loc("spycraft.vehicle.signatureKinds.sonar")
		})), "the blind sweep's report");
		expect(messagesSince(count).length).toBeGreaterThan(3);

		stage("the sheet's button");
		const sheet = await renderSheet(ship);
		expect(sheet.element.querySelector(".tab[data-tab=record] [data-action=sensorSweep]"), "the sweep button").toBeTruthy();
		await sheet.close({ animate: false });
		const car = await makeActor("vehicle", { name: "Smoke plain car", system: SEDAN });
		const plain = await renderSheet(car);
		expect(plain.element.querySelector("[data-action=sensorSweep]"), "no sensors, no button").toBe(null);
		await plain.close({ animate: false });
	}, SLOW);

	it("a player's list names only the vehicles they may see, and any other target is a signature DC typed in", async () => {
		releaseTargets();
		const player = await makePlayer();
		const operator = await makeActor("agent");
		const boat = { vehicleType: "standardWater", size: "L" };
		const ship = await makeActor("vehicle", { name: "Smoke picket", ...linked, system: { vehicleType: "ship", size: "G", qualities: "SEN (radar 7)", driver: operator.uuid } });
		// One the GC keeps in the sidebar, one the player may open, one on the map and one hidden on it.
		const secret = await makeActor("vehicle", { name: "Smoke secret sub", system: boat });
		const known = await makeActor("vehicle", { name: "Smoke known tug", system: boat, ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED } });
		const seen = await makeActor("vehicle", { name: "Smoke seen yacht", ...linked, system: boat });
		const lurking = await makeActor("vehicle", { name: "Smoke lurking launch", ...linked, system: boat });
		await viewScene([{ actor: ship, x: 2, y: 2 }, { actor: seen, x: 8, y: 2 }, { actor: lurking, x: 14, y: 2 }]);
		await waitFor(() => tokenOf(seen) && tokenOf(lurking), { message: "the tokens drawn" });
		await tokenOf(lurking).document.update({ hidden: true });
		const mine = [secret, known, seen, lurking].map((actor) => actor.name);
		const listed = (user) => sweepTargets(ship, user).map((actor) => actor.name).filter((name) => mine.includes(name)).sort();
		expect(listed(game.user), "the GC's list").toEqual([...mine].sort());
		expect(listed(player), "the player's list").toEqual([known.name, seen.name].sort());
		expect(sweepTargets(ship, player).includes(ship), "never itself").toBe(false);

		stage("a target that isn't listed");
		const count = game.messages.size;
		fillNext({ sensor: "radar", target: "", signature: 30, miles: 20 });
		fillNext({});
		const card = await withDice([[12, 20]], () => sweepWithSensors(ship));
		expect(cardState(card).dc, "the DC typed in").toBe(30);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.vehicle.sensors.status.clear", {
			target: loc("spycraft.vehicle.sensors.something"), kind: loc("spycraft.vehicle.signatureKinds.radar"), dc: 30
		})), "the sweep's report");
		// Neither picked nor typed, there's nothing to look for.
		fillNext({ sensor: "radar", target: "" });
		expect((await warnedBy(() => sweepWithSensors(ship))).join(" ")).toContain(loc("spycraft.vehicle.sensors.noTarget", { name: ship.name }));
		// One with no token on the scene, and no miles typed, is at no distance the map can tell: nothing is rolled.
		const before = game.messages.size;
		fillNext({ sensor: "radar", target: known.uuid });
		expect((await warnedBy(() => sweepWithSensors(ship))).join(" ")).toContain(loc("spycraft.vehicle.sensors.noDistance", { name: ship.name, target: known.name }));
		expect(game.messages.size, "no card posted").toBe(before);
	}, SLOW);
});

describe("M121 comfort on a long trip (p294, p296)", () => {
	it("an uncomfortable vehicle costs those aboard 1 subdual an hour after the first, until it stops", async () => {
		const [driver, rider] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		const car = await makeActor("vehicle", {
			name: "Smoke rattletrap", system: { ...SEDAN, qualities: "UNC, OPN (no cover)", moving: true, speed: 40, driver: driver.uuid, occupants: [rider.uuid] }
		});
		const count = game.messages.size;
		await advanceClock(3 * 3600);
		await clockSettled();
		await waitFor(() => rider.system.subdual === 2 && driver.system.subdual === 2, { message: "2 subdual each for 3 hours" });
		expect(car.system.travelSeconds).toBe(3 * 3600);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.vehicle.comfort.uncomfortable", { name: car.name, hours: 3, amount: 2 })), "the trip's card");
		// It goes on: another hour, another point.
		await advanceClock(3600);
		await clockSettled();
		await waitFor(() => rider.system.subdual === 3, { message: "the fourth hour" });
		// Stopped, the count starts over, and its first hour costs nothing.
		await stopVehicle(car);
		expect(car.system.travelSeconds).toBe(0);
		await car.update({ "system.moving": true });
		await advanceClock(3600);
		await clockSettled();
		await waitFor(() => car.system.travelSeconds === 3600, { message: "an hour on the road again" });
		expect(rider.system.subdual).toBe(3);
	}, SLOW);

	it("a comfortable one lets them recover vitality as if resting, driver and all", async () => {
		const [driver, rider] = [await seasoned(), await seasoned()];
		for (const actor of [driver, rider]) await actor.update(actor.system.healthUpdate("vitality", actor.system.vitality.max - 10));
		const before = rider.system.vitality.value;
		// A point a Career Level an hour, for 2 whole hours.
		expect(rider.system.careerLevel).toBe(3);
		const gain = 3 * 2;
		const car = await makeActor("vehicle", {
			name: "Smoke tourer", system: { ...SEDAN, qualities: "COM", moving: true, speed: 40, driver: driver.uuid, occupants: [rider.uuid] }
		});
		await advanceClock(2 * 3600 + 600);
		await clockSettled();
		const expected = Math.min(rider.system.vitality.max, before + gain);
		await waitFor(() => rider.system.vitality.value === expected && driver.system.vitality.value === expected, { message: "2 hours' rest each" });
		expect(expected, "something recovered").toBeGreaterThan(before);
		expect(car.system.travelSeconds).toBe(2 * 3600 + 600);
		expect(rider.system.subdual ?? 0).toBe(0);

		stage("a rest aboard that moves the clock");
		// The rest heals the rider for its 2 hours, and the ride doesn't heal them for the same hours again.
		const low = Math.max(0, rider.system.vitality.max - 3 * gain);
		for (const actor of [driver, rider]) await actor.update(actor.system.healthUpdate("vitality", low));
		fillNext({ amount: 2, unit: "hour", resting: true, advance: true });
		await rest(rider);
		await clockSettled();
		await waitFor(() => driver.system.vitality.value === low + gain, { message: "the driver's 2 hours aboard" });
		expect(rider.system.vitality.value, "the rider's rest, once").toBe(low + gain);
		expect(car.system.travelSeconds).toBe(4 * 3600 + 600);
	}, SLOW);

	it("the trip's hours stop where the fuel ran out", async () => {
		const rider = await makeActor("agent");
		// 2 hours of fuel: a 5-hour stretch carries it 2 hours, the second of which costs a point.
		const car = await makeActor("vehicle", {
			name: "Smoke thirsty jeep", system: { ...SEDAN, rangeFuel: "2/G", qualities: "UNC", moving: true, speed: 40, driver: rider.uuid }
		});
		expect(car.system.fuelHours).toBe(2);
		await advanceClock(5 * 3600);
		await clockSettled();
		await waitFor(() => car.system.fuelHours === 0 && rider.system.subdual === 1, { message: "the tank dry, and 1 subdual for its 2 hours" });
		expect(car.system.travelSeconds).toBe(2 * 3600);
		// Dry, and still marked as moving, it goes nowhere: a day on the clock costs nothing more.
		const count = game.messages.size;
		await advanceClock(24 * 3600);
		await clockSettled();
		expect(rider.system.subdual).toBe(1);
		expect(car.system.travelSeconds).toBe(2 * 3600);
		expect(messagesSince(count).some((message) => message.content.includes(loc("spycraft.vehicle.comfort.title", { name: car.name }))), "no trip card").toBe(false);
	}, SLOW);
});

describe("M121 wind power (p297)", () => {
	it("the wind sets a sailing vehicle's speed and Acceleration by its heading, on both sheets", async () => {
		const boat = await makeActor("vehicle", {
			name: "Smoke sloop", system: { vehicleType: "standardWater", size: "L (1×3, D 3 ft.)", occupancy: "1+3", mph: "6/50", accelerationTurning: "4/3", qualities: "WND" }
		});
		// Until the GC gives a wind, its printed numbers stand.
		expect(boat.system.windPower).toBe(null);
		expect(boat.system.acceleration).toBe(4);
		await boat.update({ "system.wind.speed": 30, "system.moving": true });
		expect(boat.system.acceleration, "30 over 15").toBe(2);
		expect(boat.system.currentMph, "with the wind").toBe(30);
		await boat.update({ "system.wind.heading": "against" });
		expect(boat.system.currentMph, "a quarter against it").toBe(7);
		await boat.update({ "system.wind.heading": "across" });
		expect(boat.system.currentMph, "one and a half times across").toBe(45);
		await boat.update({ "system.wind.speed": 40 });
		expect(boat.system.currentMph, "never past its top MPH").toBe(50);

		stage("the sheets");
		for (const modern of [false, true]) {
			if (modern) await onModern(boat);
			await boat.update({ "system.wind.heading": "across" });
			const sheet = await renderSheet(boat);
			const where = modern ? "Modern" : "Classic";
			const heading = sheet.element.querySelector("select[name='system.wind.heading']");
			expect(heading?.value, `${where}: the heading`).toBe("across");
			expect(sheet.element.querySelector("input[name='system.wind.speed']")?.value, `${where}: the wind`).toBe("40");
			expect(sheet.element.querySelector("[data-wind]").textContent, `${where}: under sail`).toContain(loc("spycraft.vehicle.wind.line", { mph: 50, acceleration: 2 }));
			change(heading, "with");
			await waitFor(() => boat.system.wind.heading === "with", { message: `${where}: the heading changed` });
			await sheet.close({ animate: false });
		}

		stage("a tornado, and no wind");
		await boat.update({ "system.wind.speed": 110, "system.wind.heading": "against", "system.moving": false });
		expect(boat.system.windPower.possible, "not against a tornado").toBe(false);
		expect((await warnedBy(() => accelerateVehicle(boat))).join(" ")).toContain(loc("spycraft.vehicle.wind.impossible", { name: boat.name }));
		await boat.update({ "system.wind.speed": 0, "system.wind.heading": "with" });
		expect((await warnedBy(() => accelerateVehicle(boat))).join(" ")).toContain(loc("spycraft.vehicle.wind.becalmed", { name: boat.name }));
		await boat.update({ "system.wind.speed": 30 });
		// F-037: only a driver able to act speeds it up (p289–293).
		expect((await warnedBy(() => accelerateVehicle(boat))).join(" ")).toContain(loc("spycraft.vehicle.speedNoDriver", { name: boat.name }));
		expect(boat.system.moving, "still stopped").toBe(false);
		const skipper = await makeActor("agent", { name: "Smoke skipper" });
		await boat.update({ "system.driver": skipper.uuid });
		await skipper.toggleStatusEffect("unconscious", { active: true });
		await waitFor(() => skipper.system.conditionEffects?.noActions, { message: "the skipper out" });
		expect((await warnedBy(() => accelerateVehicle(boat))).join(" ")).toContain(loc("spycraft.vehicle.driverCantAct", { name: boat.name, driver: skipper.name }));
		await skipper.toggleStatusEffect("unconscious", { active: false });
		await waitFor(() => !skipper.system.conditionEffects?.noActions, { message: "the skipper back" });
		await accelerateVehicle(boat);
		// Acceleration 2 from a standstill: a fifth of the 30 MPH the wind gives.
		expect(boat.system.currentMph).toBe(6);
	}, SLOW);
});

describe("M121 a pilot's vehicle weapon in a chase (p299, p367, p100)", () => {
	it("a full-action vehicle weapon is fired by multi-tasking, unless an ability makes it a half action", async () => {
		releaseTargets();
		const pilot = await makeActor("agent", { name: "Smoke pilot", ...linked });
		const gunner = await makeActor("agent", { name: "Smoke gunner", ...linked });
		const runner = await makeActor("agent", { name: "Smoke quarry", ...linked });
		const car = await makeActor("vehicle", { name: "Smoke gun truck", ...linked, system: { ...SEDAN, driver: pilot.uuid, occupants: [gunner.uuid] } });
		const cannon = { name: "Cannon, smoke", type: "weapon", system: { category: "vehicle", subCategory: "cannon", damage: "4d6", range: "200 ft." } };
		const [gun] = await pilot.createEmbeddedDocuments("Item", [cannon]);
		await gunner.createEmbeddedDocuments("Item", [cannon]);
		expect(pilotMultitask(pilot, { category: "vehicle", time: "full" }), "no chase, no multi-tasking").toBe(null);
		await game.system.api.startConflict({ type: "chase", name: "Smoke chase", sides: { a: { actors: [car.uuid] }, b: { actors: [runner.uuid] } } });
		expect(pilotMultitask(pilot, { category: "vehicle", time: "full" })).toEqual({ penalty: -5, error: 3, threatCost: 1 });
		// A passenger acts as standard, and a half-action attack fits the pilot's half action.
		expect(pilotMultitask(gunner, { category: "vehicle", time: "full" })).toBe(null);
		expect(pilotMultitask(pilot, { category: "vehicle", time: "half" })).toBe(null);

		stage("the attack");
		await viewScene([{ actor: pilot, x: 2, y: 2 }, { actor: runner, x: 6, y: 2 }]);
		const [, quarry] = await tokensDrawn(pilot, runner);
		quarry.setTarget(true, { releaseOthers: true });
		const fire = async (weapon) => {
			const count = game.messages.size;
			fillNext({ action: "standardAttack" });
			await withDice([[10, 20]], () => rollAttack(pilot, { weapon: weapon.id }));
			return cardState(await newMessage(count, (message) => cardState(message)?.attack, "the attack card"));
		};
		const multitasked = await fire(gun);
		const name = loc("spycraft.attack.chaseMultitask");
		expect(multitasked.modifiers.find((modifier) => modifier.name === name)?.value, "−5 synergy").toBe(-5);
		expect(multitasked.attack.notes.join(" ")).toContain(loc("spycraft.attack.chaseMultitaskNote", { name: pilot.name, penalty: -5, error: 3, threatCost: 1 }));
		// With no combat counting the rounds, the chase's round marks the pilot, so their Maneuver check this round is
		// multi-tasked too (p100).
		await waitFor(() => pilot.getFlag(SYSTEM_ID, PILOT_MULTITASK_FLAG) === chasePilotRound(pilot), { message: "the pilot marked for the chase round" });
		const maneuverCount = game.messages.size;
		fillNext({});
		await withDice([[10, 20]], () => rollSkillCheck(pilot, "drive", { check: "maneuverVehicle", dc: 10 }));
		const maneuver = await newMessage(maneuverCount, (message) => cardState(message)?.check === "maneuverVehicle", "the Maneuver card");
		expect(cardState(maneuver).reason, "multi-tasked like the shot").toContain(loc("spycraft.attack.chaseMultitaskManeuver"));

		stage("Gunnery");
		await pilot.createEmbeddedDocuments("Item", [{
			name: "Smoke Gunnery", type: "feat", system: {
				tree: "chase",
				rules: [{ id: "gunnery", kind: "effect", key: "actionTime", value: { actions: ["standardAttack"], time: "half" }, when: { weapon: { category: "vehicle" } } }]
			}
		}]);
		await waitFor(() => actorRules(pilot).some((rule) => rule.key === "actionTime"), { message: "the feat's rule" });
		const plain = await fire(gun);
		expect(plain.modifiers.some((modifier) => modifier.name === name), "no multi-tasking").toBe(false);
		expect(plain.error, "3 less error range").toBe(multitasked.error - 3);
		expect(plain.threatCost, "1 less die a threat").toBe(multitasked.threatCost - 1);
		expect(tokenOf(runner)).toBeTruthy();
	}, SLOW);
});
