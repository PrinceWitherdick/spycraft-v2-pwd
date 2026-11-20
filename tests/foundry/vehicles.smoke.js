/**
 * Vehicles outside chases (M30): losing control and crashing, the saves of those aboard, fuel, getting in and out,
 * terrain and weather on the driver's Maneuver checks, signature against guided missiles, and a chase's range and
 * Smash Defense (p291–295, p336–337, p367).
 */
import { defenseAgainst, guidedBlind, guidedSignature } from "../../module/actions/attack.js";
import { addStatuses } from "../../module/actions/conditions.js";
import { chaseRange, getConflict } from "../../module/actions/conflict.js";
import { actorRules } from "../../module/actions/feat-rules.js";
import { refreshVehicleCrew, vehicleCrewCards } from "../../module/actions/vehicle-crew.js";
import { bailOut, boardVehicle, burnFuel, leaveVehicle } from "../../module/actions/vehicles.js";
import { cardState } from "../../module/chat/check-card.js";
import { breakingPoint } from "../../module/rules/damage.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import {
	change, clickCard, editToggle, expectClassicDefault, expectNamesOnce, expectPairsLevel, expectPortraitTopLeft, WORKSHEET_BANNERS, flagOf, inked, loc, newMessage, onModern, openTab, setEditMode, SLOW, tokenOf, viewScene, withDice
} from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/** A mid-size car going 80 in a 50 MPH cruise, with a driver and a passenger. */
async function speedingCar(extra = {}) {
	const driver = await makeActor("agent");
	const rider = await makeActor("agent");
	const car = await makeActor("vehicle", {
		name: "Smoke sedan",
		system: {
			vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G",
			moving: true, speed: 80, driver: driver.uuid, occupants: [rider.uuid], ...extra
		}
	});
	return { driver, rider, car };
}

describe("losing control and crashing (p293, p367)", () => {
	it("a moving car that breaks spins out; a failed Maneuver check crashes it, and a failed save costs a passenger half", async () => {
		const { rider, car } = await speedingCar();
		const count = game.messages.size;
		await car.update({ "system.failedSaves": breakingPoint("M") });
		expect(car.system.state).toBe("broken");
		const spin = await newMessage(count, (message) => flagOf(message, "lossOfControl"), "the spin-out card");
		expect(flagOf(spin, "lossOfControl").dc, "DC 35 above cruising speed").toBe(35);
		await withDice([[2, 20]], async () => {
			await clickCard(spin, "[data-control-action=check]");
			return newMessage(count, (message) => cardState(message)?.lossOfControl?.message === spin.id, "the Maneuver check");
		});
		// Every d4 of the crash's 8d4 rolls a 4: 32 damage, a DC 16 save, 16 for a failure.
		const crash = await withDice(Array.from({ length: 8 }, () => [4, 4]), async () => {
			await clickCard(spin, "[data-control-action=settle]");
			return newMessage(count, (message) => flagOf(message, "crash"), "the crash card");
		});
		const { mph, damage, dc, ap } = flagOf(crash, "crash");
		expect({ mph, damage, dc, ap }).toEqual({ mph: 80, damage: 32, dc: 16, ap: 8 });
		expect(car.system.moving, "the crash stops it").toBe(false);
		const before = rider.system.vitality.value;
		const save = await withDice([[2, 20]], async () => {
			await clickCard(crash, `[data-crash-action=save][data-uuid="${rider.uuid}"]`);
			return newMessage(count, (message) => cardState(message)?.crash?.message === crash.id, "the passenger's Reflex save");
		});
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => rider.system.vitality.value < before, { message: "the passenger hurt" });
	});

	it("a vehicle destroyed while moving crashes at once", async () => {
		const { car } = await speedingCar({ occupants: [] });
		const count = game.messages.size;
		await car.update({ "system.failedSaves": breakingPoint("M") * 2 });
		const crash = await newMessage(count, (message) => flagOf(message, "crash"), "the crash card");
		expect(flagOf(crash, "crash").mph).toBe(80);
		expect(game.messages.contents.slice(count).some((message) => flagOf(message, "lossOfControl")), "no spin-out").toBe(false);
	});
});

describe("fuel (p227, p293)", () => {
	it("each round burns a minute, and an aircraft running dry makes a forced landing", async () => {
		const pilot = await makeActor("agent");
		const heli = await makeActor("vehicle", {
			name: "Smoke helicopter",
			system: { vehicleType: "rotaryWing", size: "L", mph: "120/150", accelerationTurning: "4/6", rangeFuel: "1/J", moving: true, driver: pilot.uuid, fuelUsed: 58 }
		});
		await burnFuel([heli]);
		expect(heli.system.fuelUsed).toBe(59);
		const count = game.messages.size;
		await burnFuel([heli]);
		expect(heli.system.fuelHours).toBe(0);
		const landing = await newMessage(count, (message) => flagOf(message, "lossOfControl"), "the forced landing card");
		const { cause, air, dc } = flagOf(landing, "lossOfControl");
		expect({ cause, air, dc }).toEqual({ cause: "fuel", air: true, dc: 20 });
	});
});

describe("getting in and out (p291)", () => {
	it("an agent gets in and out, and a good Reflex save bails them out", async () => {
		const agent = await makeActor("agent");
		const { car } = await speedingCar();
		await boardVehicle(car, agent);
		expect(car.system.occupants).toContain(agent.uuid);
		await leaveVehicle(car, agent);
		expect(car.system.occupants.includes(agent.uuid)).toBe(false);
		await boardVehicle(car, agent);
		const count = game.messages.size;
		const save = await withDice([[20, 20]], async () => {
			await bailOut(car, agent);
			return newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "bailOut", "the bail-out save");
		});
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => !car.system.occupants.includes(agent.uuid), { message: "the agent out of the car" });
	});
});

describe("terrain, weather and signature (Tables 4.75–4.76)", () => {
	it("the ground and the weather reach the driver's Maneuver checks", async () => {
		const { driver, car } = await speedingCar({ occupants: [] });
		await viewScene([{ actor: car, x: 2, y: 2 }]);
		await canvas.scene.update({ [`flags.${SYSTEM_ID}`]: { terrain: "jungle", weather: { fog: "moderate" } } });
		const rules = actorRules(driver);
		const rule = (id) => rules.find((entry) => entry.ref === `vehicle:${car.id}/${id}`);
		expect(rule("vehicle-hazards")?.value, "jungle −2 and moderate fog −2").toBe(-4);
		expect(rule("vehicle-error")?.value, "a third of the penalty as error range").toBe(1);
	});

	it("a radar-guided missile meets a helicopter's signature, and can't find a car", async () => {
		const heli = await makeActor("vehicle", { system: { vehicleType: "rotaryWing", size: "H", mph: "120/150", qualities: "LOB (radar L)" } });
		const { car } = await speedingCar({ occupants: [] });
		expect(guidedSignature("radar", heli)).toBe(30);
		expect(guidedSignature("infrared", heli)).toBe(25);
		expect(guidedBlind("radar", car)).toBe(true);
		expect(guidedBlind("infrared", car)).toBe(false);
	});
});

describe("chases (p367)", () => {
	it("an attack across a chase reaches the Lead's distance, and Smash Defense adds 4", async () => {
		const { driver, car } = await speedingCar({ occupants: [] });
		const runner = await makeActor("agent");
		const answer = await game.system.api.startConflict({ type: "chase", name: "Smoke chase", sides: { a: { actors: [car.uuid] }, b: { actors: [runner.uuid] } } });
		const conflict = getConflict(answer.id);
		const range = chaseRange(runner, driver);
		expect(range?.feet, "the Lead at the shorter (foot) distance a point").toBe(conflict.lead * 20);
		expect(chaseRange(driver, car), "no range within one side").toBe(null);
		const plain = defenseAgainst(car, { attacker: runner });
		await addStatuses(car, ["smashDefense"]);
		expect(defenseAgainst(car, { attacker: runner })).toBe(plain + 4);
	});
});

describe("the crew card on the map (p291)", () => {
	it("selecting a vehicle shows who's aboard, driver first, and a name opens that sheet", async () => {
		const driver = await makeActor("agent", { name: "Smoke wheelman" });
		const guard = await makeActor("npc", { name: "Smoke guard" });
		const car = await makeActor("vehicle", {
			name: "Smoke getaway car", prototypeToken: { actorLink: true },
			system: { occupancy: "1+4", driver: driver.uuid, occupants: [guard.uuid] }
		});
		await viewScene([{ actor: car, x: 5, y: 5 }]);
		const token = await waitFor(() => tokenOf(car), { message: "the car's token" });
		token.control({ releaseOthers: true });
		await refreshVehicleCrew();
		const [card] = vehicleCrewCards();
		expect(card?.tokenId, "a card for the car").toBe(token.id);
		expect(card.rows.map((row) => row.name), "driver first").toEqual([driver.name, guard.name]);
		expect(card.rows.map((row) => row.driver), "only the driver drives").toEqual([true, false]);
		const element = await waitFor(() => document.querySelector("#hud .spycraft-vehicle-crew__card"), { message: "the card in the HUD" });
		expect(element.textContent, "the seats").toContain("1+4");

		// Swapping seats on the sheet reaches the card.
		await car.update({ "system.driver": guard.uuid, "system.occupants": [driver.uuid] });
		await waitFor(() => vehicleCrewCards()[0]?.rows[0]?.uuid === guard.uuid, { message: "the new driver on the card" });

		element.ownerDocument.querySelector(`#hud .spycraft-vehicle-crew [data-uuid="${driver.uuid}"]`).click();
		await waitFor(() => driver.sheet.rendered, { message: "the passenger's sheet" });
		await driver.sheet.close({ animate: false });

		token.release();
		await refreshVehicleCrew();
		expect(vehicleCrewCards().length, "no card once released").toBe(0);
		expect(document.querySelector("#hud .spycraft-vehicle-crew__card"), "the card gone").toBe(null);
	});
});

/** A car's columns, as the vehicle tables give them. */
const SMOKE_CAR = {
	vehicleType: "standardGround", size: "M", occupancy: "1+4", accelerationTurning: "3/3", mph: "50/100", defenseSave: "10/+5", upgrades: 2,
	cargo: "M", rangeFuel: "5/G", qualities: "RDD (crew)", complexity: "15/+0"
};

/** What a locked vehicle sheet still lets you type, since it changes in play. */
const LIVE_FIELDS = [
	"system.cargoAboard", "system.speed", "system.draftAnimals", "system.moving", "system.failedSaves", "system.onFire", "system.criticalsTaken"
].map((name) => `[name='${name}']`).concat("[name^='system.harm.']").join(", ");

describe("the Classic vehicle sheet (p502's Vehicle box)", () => {
	it("vehicles open the Classic sheet, and Configure Sheet offers Modern", async () => {
		const vehicle = await makeActor("vehicle", { name: "Smoke Classic car" });
		const sheet = await expectClassicDefault(vehicle, ["record", "notes"], { blank: "vehicle" });
		const record = sheet.element.querySelector(".tab[data-tab=record]");
		// The Vehicle box's heads, in ink, then the crew, damage and upgrades boxes under ink banners.
		const heads = [...record.querySelectorAll(".spycraft-vehicle-record__box thead th")];
		expect(heads[0].textContent.trim(), "the Vehicle head").toBe(loc("spycraft.agent.record.vehicle"));
		expect(heads.map((head) => head.textContent.trim()), "the heads").toContain(loc("spycraft.agent.record.defenseSave"));
		for (const head of heads) expect(inked(head), `${head.textContent.trim()} in ink`).toBe(true);
		expectPortraitTopLeft(record);
		const banners = [...record.querySelectorAll(WORKSHEET_BANNERS)];
		expect(banners.map((banner) => banner.textContent.trim()), "the boxes").toEqual([
			loc("spycraft.vehicle.driving"), loc("spycraft.vehicle.cargo.title"), loc("spycraft.vehicle.harm"), loc("spycraft.vehicleUpgrades.title")
		]);
		for (const banner of banners) expect(inked(banner), `${banner.textContent.trim()} in ink`).toBe(true);
		await setEditMode(sheet, false);
		expect(sheet.element.querySelector(".tab[data-tab=record] .spycraft-worksheet__name")?.textContent, "the name as text").toBe("Smoke Classic car");
		expectClean(sheet.element, "the Classic vehicle sheet");
	}, SLOW);

	it("a vehicle with its numbers opens locked, still plays, and edits once unlocked, on Classic and Modern", async () => {
		const car = await makeActor("vehicle", { name: "Smoke locked car", system: SMOKE_CAR });
		const sheet = await checkSheet(car);
		expect(editToggle(sheet)?.checked, "a car with its numbers opens locked").toBe(false);
		const record = () => sheet.element.querySelector(".tab[data-tab=record]");
		expect(record().querySelector(`input:not(:is(${LIVE_FIELDS})), select`), "no build fields locked").toBe(null);
		expect(record().textContent, "its MPH as text").toContain("50/100");
		// What changes in play stays live.
		change(record().querySelector("[name='system.moving']"), true);
		await waitFor(() => car.system.moving, { message: "moving" });
		change(record().querySelector("[name='system.harm.engine']"), 1);
		await waitFor(() => car.system.harm.engine === 1, { message: "the engine hit" });
		change(record().querySelector("[name='system.failedSaves']"), 1);
		await waitFor(() => car.system.failedSaves === 1, { message: "a failed save" });
		// Unlocked, its numbers are fields.
		await setEditMode(sheet, true);
		await checkSheet(car);
		await openTab(sheet, "record");
		change(record().querySelector("input[name='system.mph']"), "60/120");
		await waitFor(() => car.system._source.mph === "60/120", { message: "the MPH" });
		expectNamesOnce(sheet, "the Classic sheet unlocked");
		await sheet.close({ animate: false });
		// The Modern sheet, locked as text and then with its fields.
		await onModern(car);
		const modern = await checkSheet(car);
		expect(modern.constructor.name, "on Modern").toBe("VehicleSheet");
		expect(modern.element.querySelector(`.window-content input:not(:is(${LIVE_FIELDS})), .window-content select`), "Modern locked").toBe(null);
		await setEditMode(modern, true);
		await checkSheet(car);
		expectNamesOnce(modern, "the Modern sheet unlocked");
		await modern.close({ animate: false });
	}, SLOW);

	it("the Classic vehicle sheet's chips, boxes and ticks line up", async () => {
		const car = await makeActor("vehicle", { name: "Smoke level car", system: SMOKE_CAR });
		const sheet = await renderSheet(car);
		for (const on of [false, true]) {
			if (on) await setEditMode(sheet, true);
			const record = sheet.element.querySelector(".tab[data-tab=record]");
			expectPairsLevel(record);
			for (const tick of record.querySelectorAll(".spycraft-tick-label")) {
				const box = tick.querySelector("input").getBoundingClientRect();
				const text = tick.querySelector(":scope > span:last-child").getBoundingClientRect();
				expect(Math.abs((box.top + box.bottom) / 2 - (text.top + text.bottom) / 2), `${tick.textContent.trim()} centred`).toBeLessThan(1);
			}
		}
	}, SLOW);
});
