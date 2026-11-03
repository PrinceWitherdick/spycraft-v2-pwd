/**
 * M53 vehicle leftovers: fuel burned on the game clock and the vehicle sheet's Travel (p227), drones' control links
 * (p294, p297), collisions throwing those aboard about, a firmpoint gunner's ½ cover and an open vehicle's cover
 * (p295–296), and a skeleton crew boarding its vehicle (p291).
 */
import { targetSituation } from "../../module/actions/attack.js";
import { checkDroneLink, droneLinkNow } from "../../module/actions/drone-links.js";
import { clockSettled } from "../../module/actions/scene.js";
import { collideVehicle, expireSmashDefense, leaveVehicle, markFirmpointGunner, onFirmpoint } from "../../module/actions/vehicles.js";
import { cardState } from "../../module/chat/check-card.js";
import { collision } from "../../module/rules/vehicles.js";
import { runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import {
	SLOW, advanceClock, clickCard, fight, fillNext, flagOf, linked, loc, newMessage, pause, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/** A plain Medium car: 50/100 MPH, 5 hours of gas. */
const CAR = { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G" };

/** A new chat message whose content includes a text. */
const saying = (count, text, what) => newMessage(count, (message) => message.content.includes(text), what);

describe("fuel on the clock (p227)", () => {
	it("the clock burns a moving vehicle's fuel, twice as fast above cruising, and Travel moves the clock on", async () => {
		const car = await makeActor("vehicle", { name: "Smoke tourer", system: { ...CAR, moving: true, speed: 40 } });
		await advanceClock(600);
		await clockSettled();
		await waitFor(() => car.system.fuelUsed === 10, { message: "10 minutes burned at 40 MPH" });
		await car.update({ "system.speed": 80 });
		await advanceClock(30);
		await clockSettled();
		await waitFor(() => car.system.fuelUsed === 11, { message: "a minute for 30 seconds above cruising" });

		stage("travel from the sheet");
		const sheet = await renderSheet(car);
		const count = game.messages.size;
		fillNext({ hours: 2, minutes: 0, mph: 60 });
		sheet.element.querySelector("[data-action=travel]").click();
		const card = await saying(count, loc("spycraft.vehicle.travel.cardTitle", { name: car.name }), "the travel card");
		expect(car.system.speed).toBe(60);
		expect(car.system.fuelUsed, "2 hours above cruising burn 4 hours").toBe(251);
		expect(card.content).toContain(loc("spycraft.vehicle.travel.line", { name: car.name, hours: 2, mph: 60, miles: 120 }));
		expect(card.content).toContain(loc("spycraft.vehicle.travel.fast", { cruise: 50 }));
		expect(card.content).toContain(loc("spycraft.vehicle.travel.fuel", { burned: 4, left: 0.82 }));
		await sheet.close();
	}, SLOW);

	it("leaves a vehicle on a scene with a fight under way to its rounds", async () => {
		const agent = await makeActor("agent", linked);
		const car = await makeActor("vehicle", { name: "Smoke fighting car", system: { ...CAR, moving: true, speed: 40 }, ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: car, x: 5, y: 2 }]);
		const combat = await fight([tokenOf(agent)]);
		await combat.startCombat();
		await pause(500);
		const before = car.system.fuelUsed;
		await advanceClock(600);
		await clockSettled();
		await pause(300);
		expect(car.system.fuelUsed, "the clock leaves it alone").toBe(before);
	});
});

describe("drone links (p294, p297)", () => {
	it("a drone out of its cable's range loses its link and stops; jamming gear jams a radio drone", async () => {
		const operator = await makeActor("agent", { name: "Smoke operator", ...linked });
		const pilot = await makeActor("agent", { name: "Smoke pilot", ...linked });
		const drone = { size: "S", mph: "5/10", accelerationTurning: "1/1", defenseSave: "15/+2", moving: true };
		const eod = await makeActor("vehicle", { name: "Drone, EOD", ...linked, system: { ...drone, vehicleType: "standardGround", qualities: "DRN (cable), TRK", driver: operator.uuid } });
		const uav = await makeActor("vehicle", { name: "UAV, close-range", ...linked, system: { ...drone, vehicleType: "serviceAir", qualities: "CMF (sky), DRN (radio)", driver: pilot.uuid } });
		const jammer = await makeActor("vehicle", { name: "Smoke jamming truck", ...linked, system: { ...CAR, qualities: "JAM (5)" } });
		await viewScene([
			{ actor: operator, x: 1, y: 1 }, { actor: eod, x: 3, y: 1 }, { actor: pilot, x: 1, y: 6 }, { actor: uav, x: 3, y: 6 }, { actor: jammer, x: 8, y: 10 }
		]);
		// 50 ft. a square, so the 500-ft. cable runs out on the map.
		await canvas.scene.update({ "grid.distance": 50 });
		await waitFor(() => canvas.ready && canvas.scene.grid.distance === 50 && tokenOf(eod) && tokenOf(uav), { message: "the scene at 50 ft. a square" });

		stage("checked from the sheet");
		const sheet = await renderSheet(eod);
		expect(sheet.element.textContent).toContain(loc("spycraft.vehicle.droneLink.cable", { range: loc("spycraft.vehicle.droneLink.feet", { feet: 500 }) }));
		let count = game.messages.size;
		sheet.element.querySelector("[data-action=checkLink]").click();
		await saying(count, loc("spycraft.vehicle.droneLink.status.linked", { name: eod.name }), "the link card");
		await sheet.close();

		stage("out of range");
		count = game.messages.size;
		await tokenOf(eod).document.update({ x: 14 * 100 });
		expect(droneLinkNow(eod).feet, "measured where the token is headed").toBe(650);
		await saying(count, loc("spycraft.vehicle.droneLink.status.outOfRange", { name: eod.name }), "the lost link card");
		await waitFor(() => !eod.system.moving, { message: "the drone stops" });
		expect(eod.getFlag(SYSTEM_ID, "droneLink")).toBe("outOfRange");

		stage("jammed");
		count = game.messages.size;
		await jammer.update({ "system.jamming": true });
		await saying(count, loc("spycraft.vehicle.droneLink.status.jammed", { name: uav.name }), "the jammed card");
		await waitFor(() => !uav.system.moving, { message: "the UAV stops" });
		expect(uav.system.moving, "it hovers rather than making a forced landing").toBe(false);
		expect(game.messages.contents.slice(count).some((message) => flagOf(message, "lossOfControl")), "no forced landing").toBe(false);

		stage("back in range");
		count = game.messages.size;
		await tokenOf(eod).document.update({ x: 4 * 100 });
		await saying(count, loc("spycraft.vehicle.droneLink.restored", { name: eod.name }), "the link back");
		const now = await checkDroneLink(uav);
		expect(now.status, "still jammed while the gear's on").toBe("jammed");
	}, SLOW);
});

describe("collisions (p336–337, p367)", () => {
	it("those aboard each vehicle in a collision save as in a crash, and a failure costs half", async () => {
		const [driver, rider, other] = [await makeActor("agent"), await makeActor("agent"), await makeActor("agent")];
		const car = await makeActor("vehicle", { name: "Smoke rammer", ...linked, system: { ...CAR, moving: true, speed: 80, driver: driver.uuid, occupants: [rider.uuid] } });
		const van = await makeActor("vehicle", { name: "Smoke rammed van", ...linked, system: { ...CAR, driver: other.uuid } });
		await viewScene([{ actor: car, x: 2, y: 2 }, { actor: van, x: 5, y: 2 }]);
		const [, vanToken] = await tokensDrawn(car, van);
		vanToken.setTarget(true, { releaseOthers: true });
		// Every die of both sides' damage rolls its highest.
		const { formula } = collision({ size: "M" }, { size: "M" }, 80).mover;
		const [dice, faces] = formula.match(/(\d+)d(\d+)/).slice(1).map(Number);
		const count = game.messages.size;
		await withDice(Array.from({ length: dice * 2 }, () => [faces, faces]), async () => {
			fillNext({ value: 80 });
			await collideVehicle(car);
		});
		releaseTargets();
		const thrown = (vehicle) => (message) => flagOf(message, "crash")?.kind === "collision" && flagOf(message, "crash").vehicle === vehicle.uuid;
		const ours = await newMessage(count, thrown(car), "the rammer's card");
		const theirs = await newMessage(count, thrown(van), "the van's card");
		const state = flagOf(ours, "crash");
		expect(state.damage).toBe(dice * faces);
		expect(state.dc, "half the damage").toBe(Math.floor((dice * faces) / 2));
		expect(state.occupants.map((entry) => entry.uuid)).toEqual([driver.uuid, rider.uuid]);
		expect(flagOf(theirs, "crash").occupants.map((entry) => entry.uuid)).toEqual([other.uuid]);
		expect(car.system.moving, "a collision doesn't stop it as a crash would").toBe(true);

		stage("the rider's failed save");
		const before = rider.system.vitality.value;
		const save = await withDice([[2, 20]], async () => {
			await clickCard(ours, `[data-crash-action=save][data-uuid="${rider.uuid}"]`);
			return newMessage(count, (message) => cardState(message)?.crash?.message === ours.id, "the rider's Reflex save");
		});
		const reported = game.messages.size;
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => rider.system.vitality.value < before, { message: "the rider hurt" });
		// The resolve's report comes last; the test ends only once it's posted, or the save card is gone before it saves.
		await newMessage(reported, (message) => message.id !== save.id && message.content.includes(rider.name), "the rider's report");
	}, SLOW);
});

describe("cover aboard (p295–296)", () => {
	it("whoever fires a firmpoint's weapon has ½ cover until their next count; an open vehicle gives its own", async () => {
		const gunner = await makeActor("agent", { name: "Smoke gunner", ...linked });
		const shooter = await makeActor("agent", { name: "Smoke shooter", ...linked });
		const [truck] = await gunner.createEmbeddedDocuments("Item", [{ name: "Smoke technical", type: "vehicle", system: { ...CAR, qualities: "FMP (1)" } }]);
		const [gun] = await gunner.createEmbeddedDocuments("Item", [{ name: "Smoke M60", type: "weapon", system: { category: "gpmg" } }]);
		await gun.update({ "system.installedIn": truck.id });
		await waitFor(() => onFirmpoint(gunner, gun), { message: "the gun on the firmpoint" });
		await viewScene([{ actor: gunner, x: 2, y: 2 }, { actor: shooter, x: 8, y: 2 }]);
		const [gunnerToken, shooterToken] = await tokensDrawn(gunner, shooter);
		const combat = await fight([gunnerToken, shooterToken], [20, 10]);
		await combat.startCombat();
		const cover = () => targetSituation(shooter, { token: gunnerToken, actor: gunner }, shooterToken).coverStep;
		expect(cover(), "no cover in the open").toBe(0);
		await markFirmpointGunner(gunner, gun);
		await waitFor(() => gunner.statuses.has("firmpointGunner"), { message: "the gunner exposed" });
		expect(cover(), "½ cover").toBe(2);
		await expireSmashDefense(gunner, combat.round + 1);
		await waitFor(() => !gunner.statuses.has("firmpointGunner"), { message: "gone at their next count" });

		stage("an open vehicle");
		await makeActor("vehicle", { name: "Smoke jeep", system: { ...CAR, qualities: "OPN (3/4 cover)", driver: gunner.uuid } });
		expect(cover(), "¾ cover aboard").toBe(3);
	}, SLOW);
});

describe("skeleton crews (p291)", () => {
	it("the crew boards the vehicle its owner is in, and the gear sheet boards it later", async () => {
		const owner = await makeActor("agent", { name: "Smoke owner", ...linked });
		const [van] = await owner.createEmbeddedDocuments("Item", [{ name: "Smoke crew van", type: "vehicle", system: { occupancy: "3+2", pick: { source: "possession", category: "" } } }]);
		const onMap = await makeActor("vehicle", { name: "Smoke crew van", ...linked, system: { ...CAR, occupancy: "3+2", driver: owner.uuid } });
		await viewScene([{ actor: owner, x: 2, y: 2 }, { actor: onMap, x: 5, y: 2 }]);
		await runGearPlay(van, "callCrew");
		const crew = await waitFor(() => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, "companion")?.resource === van.uuid), { message: "the crew" });
		await waitFor(() => onMap.system.occupants.includes(crew.uuid), { message: "the crew aboard" });

		stage("boarded again from the gear sheet");
		await leaveVehicle(onMap, crew);
		expect(onMap.system.occupants.includes(crew.uuid)).toBe(false);
		await runGearPlay(van, "boardCrew");
		await waitFor(() => onMap.system.occupants.includes(crew.uuid), { message: "the crew back aboard" });
	}, SLOW);
});
