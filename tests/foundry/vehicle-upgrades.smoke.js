/**
 * Vehicle upgrades, mounts and the rest of the vehicle qualities (M42): upgrades and Mechanisms changing a vehicle,
 * an agent's vehicle weapons kept within their mounts, the acceleration boost, redundant systems, crashes in open,
 * uncomfortable and passenger-trap vehicles, jamming gear, and the driver's untrained penalty and error cost
 * (p283, p291, p294–299).
 */
import { actorRules } from "../../module/actions/feat-rules.js";
import { signatureOf } from "../../module/actions/vehicle-qualities.js";
import { toggleJamming, triggerBoost } from "../../module/actions/vehicle-upgrades.js";
import { crashVehicle, vehicleRound } from "../../module/actions/vehicles.js";
import { vehicleCritical } from "../../module/actions/vehicle-damage.js";
import { cardState } from "../../module/chat/check-card.js";
import { createInOrder, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { flagOf, linked, newMessage, rollGcCheck, setEditMode, viewScene, warningKeys, withDice } from "./helpers.js";

/** A plain Medium car: Acceleration 3, Turning 3, 50/100 MPH, Defense 10, save +5, 5 hours of gas. */
const CAR = { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G" };

/** A driver trained in Drive with the standard ground focus, so no untrained penalty. */
const trainedDriver = () => makeActor("agent", { system: { skills: { drive: { bought: [4], focuses: ["Standard Ground Vehicles"] } } } });

describe("upgrades on a vehicle (p298–299)", () => {
	it("upgrades dropped on a vehicle change its numbers and qualities, and the sheet lists them", async () => {
		const car = await makeActor("vehicle", { name: "Smoke upgraded car", system: { ...CAR, mph: "50/100" } });
		const [security, paint] = await giveItems(car, "upgrades", ["Security package (stage I), kit", "Camouflage paint scheme, kit"]);
		await paint.update({ "system.choice": "desert" });
		expect(car.system.acceleration, "security costs 1 Acceleration").toBe(2);
		expect(car.system.top, "and 10% of top MPH").toBe(90);
		expect(car.system.save, "and adds +4 to the save").toBe(9);
		await waitFor(() => car.system.upgradedQualities.includes("CMF (desert)"), { message: "the chosen terrain reaches the vehicle" });
		expect(car.system.upgradedQualities.split(", ").sort()).toEqual(["CMF (desert)", "RDD (crew)"]);
		const sheet = await renderSheet(car);
		const rows = sheet.element.querySelectorAll("[data-upgrades] [data-item-id]");
		expect([...rows].map((row) => row.dataset.itemId).sort()).toEqual([security.id, paint.id].sort());
		// The car has its numbers, so its sheet opens locked: the choice reads as text, and the edit switch shows its field.
		expect(sheet.element.querySelector("input[data-item-choice]"), "no choice field locked").toBe(null);
		expect(sheet.element.querySelector("[data-upgrades]").textContent).toContain("desert");
		await setEditMode(sheet, true);
		expect(sheet.element.querySelector("input[data-item-choice]")?.value).toBe("desert");
		await sheet.close();
	});
});

describe("an agent's vehicle and its weapons (p283, p295–299)", () => {
	it("refuses a weapon past the mounts, takes a machine gun on a firmpoint, and counts a hidden turret", async () => {
		const agent = await makeActor("agent");
		const [car] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke pickup", type: "vehicle", system: { ...CAR, size: "M" } }]);
		expect(car.system.mounts).toEqual({ spots: 1, hardpoints: 0, hidden: 0, firmpoints: 0 });
		const vehicleGun = (name) => ({ name, type: "weapon", system: { category: "vehicle", damage: "4d6" } });
		const [first, second] = await createInOrder(agent, "Item", [vehicleGun("Smoke gun A"), vehicleGun("Smoke gun B")]);
		await first.update({ "system.installedIn": car.id });
		expect(first.system.installedIn).toBe(car.id);
		await second.update({ "system.installedIn": car.id });
		expect(second.system.installedIn, "the one spot is full").toBe("");

		// A technical conversion gives a firmpoint: a machine gun goes on it, a pistol doesn't.
		const [technical] = await giveItems(agent, "upgrades", ["“Technical” conversion, kit"]);
		await technical.update({ "system.installedIn": car.id });
		expect(car.system.mounts.firmpoints).toBe(1);
		const [mg, pistol] = await createInOrder(agent, "Item", [
			{ name: "Smoke M60", type: "weapon", system: { category: "gpmg" } },
			{ name: "Smoke pistol", type: "weapon", system: { category: "servicePistol" } }
		]);
		await pistol.update({ "system.installedIn": car.id });
		expect(pistol.system.installedIn, "a pistol can't use a firmpoint").toBe("");
		await mg.update({ "system.installedIn": car.id });
		expect(mg.system.installedIn).toBe(car.id);

		// A hidden turret in the vehicle adds hidden hardpoints; housed in anything else it's a warning.
		const [turret] = await giveItems(agent, "gadgets", ["Turret, hidden"]);
		await turret.update({ "system.housing": car.id });
		expect(car.system.mounts.hidden).toBe(Number(turret.system.powerRating));
		await turret.update({ "system.housing": first.id });
		expect(warningKeys(agent)).toContain("spycraft.warnings.turretHousing");

		// A weapon put there anyway (not through the item's update) shows up as a warning.
		await agent.createEmbeddedDocuments("Item", [{ ...vehicleGun("Smoke gun C"), system: { category: "vehicle", installedIn: car.id } }]);
		expect(warningKeys(agent)).toContain("spycraft.warnings.vehicleMounts.full");
	});
});

describe("the acceleration boost (p298)", () => {
	it("adds the d4, makes the vehicle flammable and its Maneuver checks error-prone, and fades round by round", async () => {
		const driver = await trainedDriver();
		const car = await makeActor("vehicle", { name: "Smoke boosted car", system: { ...CAR, driver: driver.uuid }, ...linked });
		await giveItems(car, "upgrades", ["Acceleration boost, kit"]);
		expect(car.system.hasBoost).toBe(true);
		await withDice([[3, 4]], () => triggerBoost(car));
		expect(car.system.boost).toBe(3);
		expect(car.system.acceleration).toBe(6);
		expect(car.system.qualityList.some((quality) => quality.code === "FLM")).toBe(true);
		expect(actorRules(driver).find((rule) => rule.ref === `vehicle:${car.id}/vehicle-error`)?.value).toBe(1);
		await viewScene([{ actor: car, x: 2, y: 2 }]);
		await vehicleRound({ scene: canvas.scene });
		expect(car.system.boost, "a round later").toBe(2);
		expect(car.system.acceleration).toBe(5);
	});
});

// F-067: the sheet's stat line reads the numbers its upgrades leave, and its edit fields the numbers as typed.
describe("the vehicle sheet's stat line", () => {
	it("shows the MPH an upgrade leaves, and the typed numbers to edit", async () => {
		const car = await makeActor("vehicle", { name: "Smoke upgraded car", system: { ...CAR } });
		const [upgrade] = await giveItems(car, "upgrades", ["Top speed increase (stage I), kit"]);
		expect(upgrade, "the upgrade").toBeTruthy();
		await waitFor(() => car.system.printed?.top > 100, { message: "the top speed raised" });
		const { cruise, top } = car.system.printed;
		// Both sheets: the Modern stat line's figures, the Classic record's cells.
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.vehicle)) {
			await car.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(car);
			await setEditMode(sheet, false);
			const shown = [...sheet.element.querySelectorAll("strong, td")].map((node) => node.textContent.trim());
			expect(shown, `${sheetClass}: the stat line's MPH`).toContain(`${cruise}/${top}`);
			expect(shown, `${sheetClass}: not the printed MPH`).not.toContain("50/100");
			await setEditMode(sheet, true);
			await waitFor(() => sheet.element.querySelector("input[name='system.mph']"), { message: "the edit fields" });
			expect(sheet.element.querySelector("input[name='system.mph']").value, `${sheetClass}: the typed MPH to edit`).toBe("50/100");
			await sheet.close({ animate: false });
		}
	});
});

describe("the driver (Table 4.71, p294–296)", () => {
	it("an untrained driver takes the category's penalty, and a dependable vehicle's errors cost 2 dice", async () => {
		const novice = await makeActor("agent");
		const car = await makeActor("vehicle", { name: "Smoke dependable car", system: { ...CAR, qualities: "DEP", driver: novice.uuid } });
		const rules = actorRules(novice);
		expect(rules.find((rule) => rule.ref === `vehicle:${car.id}/vehicle-untrained`)?.value).toBe(-4);
		const card = await rollGcCheck(novice, "drive", "maneuverVehicle");
		expect(cardState(card).errorCost).toBe(2);
	});
});

describe("damage and crashes (p296, p367)", () => {
	it("redundant systems ignore the first engine result, not the second", async () => {
		const car = await makeActor("vehicle", { name: "Smoke armored car", system: { ...CAR, qualities: "RDD (engine)" } });
		const hit = { types: ["lethal"] };
		await vehicleCritical(car, { failures: 1, result: "engine", damage: 10, saveBonus: 5, hit });
		expect(car.system.harm.engine).toBe(0);
		expect(car.system.redundantSpent).toEqual(["engine"]);
		await vehicleCritical(car, { failures: 1, result: "engine", damage: 10, saveBonus: 5, hit });
		expect(car.system.harm.engine).toBe(1);
	});

	it("an uncomfortable passenger trap makes the save harder and a failure worse; an open car throws its riders", async () => {
		const rider = await makeActor("agent");
		const trap = await makeActor("vehicle", { name: "Smoke trap", system: { ...CAR, qualities: "UNC, PTP", occupants: [rider.uuid] } });
		let count = game.messages.size;
		await withDice(Array.from({ length: 8 }, () => [4, 4]), () => crashVehicle(trap, { mph: 80 }));
		const crash = flagOf(await newMessage(count, (message) => flagOf(message, "crash"), "the crash card"), "crash");
		expect(crash.dc, "half of 32, and 5 more").toBe(21);
		expect(crash.trap).toBe(true);

		const open = await makeActor("vehicle", { name: "Smoke buggy", system: { ...CAR, qualities: "OPN (1/2 cover)", occupants: [rider.uuid] } });
		count = game.messages.size;
		await crashVehicle(open, { mph: 80 });
		const thrown = await newMessage(count, (message) => flagOf(message, "damage")?.target === rider.uuid, "the open car's damage card for its rider");
		expect(flagOf(thrown, "damage").formula, "2d6 lethal for 1/2 cover").toBe("2d6");
	});
});

describe("jamming gear (p296)", () => {
	it("switching it on grows the radar signature", async () => {
		const plane = await makeActor("vehicle", { name: "Smoke jammer", system: { vehicleType: "serviceAir", size: "L", mph: "300/400", qualities: "JAM (4)" } });
		const quiet = signatureOf(plane, "radar");
		await toggleJamming(plane);
		await waitFor(() => plane.system.jamming, { message: "jamming on" });
		expect(signatureOf(plane, "radar"), "2 Size categories bigger").toBe(quiet - 10);
		expect(signatureOf(plane, "thermal")).toBe(quiet);
	});
});
