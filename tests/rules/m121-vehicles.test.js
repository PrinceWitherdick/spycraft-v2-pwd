import { describe, expect, it } from "vitest";
import { certainTime } from "../../module/rules/action-time.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import { repairable } from "../../module/rules/repair.js";
import { blastOccupants, canApplyVehicleDamage, planVehicleDamage } from "../../module/rules/vehicle-damage.js";
import {
	REMINDER_QUALITIES, SENSOR_SWEEP_TAGS, VEHICLE_SENSOR_INCREMENT, sensorSweep, travelComfort, travelHours, uncomfortableSubdual, vehicleSensors
} from "../../module/rules/vehicle-qualities.js";
import {
	CARGO_PER_SEAT, SEAT_CARGO, WIND_BANDS, cargoCapacity, cargoFits, cargoLoad, cargoOnRecord, cargoPounds, fittedToVehicle, fuelledSeconds, headCount,
	vehicleSeats, windGrade, windPower
} from "../../module/rules/vehicles.js";
import { chaseMultitask } from "../../module/rules/weapon-handling.js";
import { FRESH_VEHICLE, replacementData } from "../../module/rules/wheels.js";
import { SCARRED_AT, scarredQualities } from "../../module/rules/weapons.js";

const q = (text) => parseQualities(text);
const MILE = 5280;
const HOUR = 3600;

describe("seats (p226–227)", () => {
	it("seats its Occupancy's crew and passengers", () => {
		expect(vehicleSeats({ crew: 1, passengers: 4 })).toEqual({ crew: 1, passengers: 4, total: 5, removed: 0, fitted: 0 });
		expect(vehicleSeats({ crew: 2, passengers: 0 }).total).toBe(2);
	});

	it("limits nothing when the Occupancy isn't known", () => {
		expect(vehicleSeats({ crew: null, passengers: 0 })).toBeNull();
	});

	it("takes passenger seats out, no more than it prints", () => {
		expect(vehicleSeats({ crew: 1, passengers: 4, removed: 3 })).toMatchObject({ passengers: 1, total: 2, removed: 3 });
		expect(vehicleSeats({ crew: 1, passengers: 2, removed: 5 })).toMatchObject({ passengers: 0, total: 1, removed: 2 });
	});

	it("fits a passenger seat into the cargo space for each 200 lbs. of its capacity", () => {
		expect(CARGO_PER_SEAT).toBe(200);
		expect(vehicleSeats({ crew: 1, passengers: 1, fitted: 3, cargo: 2000 })).toMatchObject({ passengers: 4, total: 5, fitted: 3 });
		// A 500-lb. hold pays for 2 seats, and one that lists no weight for none.
		expect(vehicleSeats({ crew: 1, passengers: 1, fitted: 3, cargo: 500 })).toMatchObject({ passengers: 3, fitted: 2 });
		expect(vehicleSeats({ crew: 1, passengers: 1, fitted: 3, cargo: null })).toMatchObject({ passengers: 1, fitted: 0 });
	});

	it("counts a crowd or a skeleton crew a seat a head", () => {
		expect(headCount(undefined)).toBe(1);
		expect(headCount(0)).toBe(1);
		expect(headCount(12)).toBe(12);
	});
});

describe("cargo (p226–227)", () => {
	it("reads the Cargo column in pounds", () => {
		expect(cargoPounds("250 lbs.")).toBe(250);
		expect(cargoPounds("1,500 lbs.")).toBe(1500);
		expect(cargoPounds("1 ton")).toBe(2000);
		expect(cargoPounds("1.5 tons")).toBe(3000);
		expect(cargoPounds("15,000 tons")).toBe(30000000);
	});

	it("reads a dash as no capacity, and leaves what isn't a weight unread", () => {
		expect(cargoPounds("—")).toBe(0);
		expect(cargoPounds("")).toBe(0);
		for (const text of ["NPC", "PD", "7,000", "M"]) expect(cargoPounds(text), text).toBeNull();
	});

	it("holds its listed weight, 100 lbs. on each empty passenger seat and 200 lbs. where one came out", () => {
		expect(SEAT_CARGO).toEqual({ seated: 100, removed: 200 });
		const seats = vehicleSeats({ crew: 1, passengers: 4 });
		expect(cargoCapacity({ cargo: 250, seats, aboard: 0 })).toEqual({ hold: 250, removed: 0, seats: 400, total: 650 });
		// The driver fills the crew position; 2 passengers leave 2 seats empty.
		expect(cargoCapacity({ cargo: 250, seats, aboard: 3 }).total).toBe(450);
		expect(cargoCapacity({ cargo: 250, seats, aboard: 9 }).total).toBe(250);
		const stripped = vehicleSeats({ crew: 1, passengers: 4, removed: 2 });
		expect(cargoCapacity({ cargo: 250, seats: stripped, aboard: 1 })).toEqual({ hold: 250, removed: 400, seats: 200, total: 850 });
	});

	it("gives up 200 lbs. of its hold for each seat fitted into it", () => {
		const seats = vehicleSeats({ crew: 2, passengers: 0, fitted: 4, cargo: 2000 });
		// Nobody in the 4 new seats: each still carries 100 lbs.
		expect(cargoCapacity({ cargo: 2000, seats, aboard: 2 })).toEqual({ hold: 1200, removed: 0, seats: 400, total: 1600 });
		expect(cargoCapacity({ cargo: 2000, seats, aboard: 6 }).total).toBe(1200);
	});

	it("limits nothing when the column isn't a weight", () => {
		expect(cargoCapacity({ cargo: null, seats: vehicleSeats({ crew: 1, passengers: 1 }) })).toBeNull();
		expect(cargoCapacity({ cargo: 100 })).toEqual({ hold: 100, removed: 0, seats: 0, total: 100 });
	});

	it("has nothing on record, and so no limit, with neither its Occupancy nor its Cargo typed in", () => {
		// A vehicle made by hand with its columns left empty: not a hold of 0 lbs.
		expect(cargoOnRecord("", null)).toBeNull();
		expect(cargoOnRecord(undefined, undefined)).toBeNull();
		expect(cargoCapacity({ cargo: cargoOnRecord("", null), seats: vehicleSeats({ crew: null }) })).toBeNull();
		// Beside a known Occupancy, a blank is the tables' dash (a race car's): no capacity but its passenger seats'.
		expect(cargoOnRecord("", 1)).toBe(0);
		expect(cargoOnRecord("—", 1)).toBe(0);
		expect(cargoCapacity({ cargo: cargoOnRecord("", 1), seats: vehicleSeats({ crew: 1, passengers: 1 }) }).total).toBe(100);
		// A column that's typed in reads as it always does, whatever the Occupancy.
		expect(cargoOnRecord("250 lbs.", null)).toBe(250);
		expect(cargoOnRecord("NPC", null)).toBeNull();
		expect(cargoOnRecord("PD", 1)).toBeNull();
	});

	it("tells what's fitted to a vehicle from what it carries", () => {
		expect(fittedToVehicle({ type: "mechanism", system: {} })).toBe(true);
		expect(fittedToVehicle({ type: "upgrade", system: { target: "vehicle" } })).toBe(true);
		// A weapon's upgrade in the back, a weapon, a kit: cargo.
		expect(fittedToVehicle({ type: "upgrade", system: { target: "weapon" } })).toBe(false);
		expect(fittedToVehicle({ type: "weapon", system: {} })).toBe(false);
		expect(fittedToVehicle({ type: "kit" })).toBe(false);
		expect(fittedToVehicle(null)).toBe(false);
	});
});

describe("an identical replacement (Spare Keys, p53) of a vehicle M121's rules have marked", () => {
	const lost = {
		_id: "abc", name: "Roadster", type: "vehicle",
		system: {
			vehicleType: "standardGround", qualities: "HOT, LUX, UNC", occupancy: "1+3", cargo: "250 lbs.", seatsRemoved: 1, cargoSeats: 0,
			criticalsTaken: 2, travelSeconds: 5 * HOUR, moving: true, cargoAboard: "Sacks", wind: { speed: 20, heading: "across" }
		},
		items: [
			{ _id: "i1", name: "Winch", type: "upgrade", system: { target: "vehicle", failedSaves: 2 } },
			{ _id: "i2", name: "Ejector", type: "mechanism", system: { failedSaves: 1 } },
			{ _id: "i3", name: "Crate", type: "gear", system: { weight: 40, failedSaves: 1 } },
			{ _id: "i4", name: "Rifle", type: "weapon", system: { criticalsTaken: 1 } },
			{ _id: "i5", name: "Scope", type: "upgrade", system: { target: "weapon" } }
		]
	};

	it("comes with no critical hits counted and no hours on the road", () => {
		expect(FRESH_VEHICLE).toMatchObject({ criticalsTaken: 0, travelSeconds: 0 });
		const made = replacementData(lost, "spycraft");
		expect(made.system).toMatchObject({ criticalsTaken: 0, travelSeconds: 0, moving: false, cargoAboard: "" });
		// As it was made: hot and luxury are its own again, and its build stays.
		expect(scarredQualities(q(made.system.qualities), made.system.criticalsTaken).lost).toEqual([]);
		expect(made.system).toMatchObject({ qualities: "HOT, LUX, UNC", occupancy: "1+3", cargo: "250 lbs.", seatsRemoved: 1 });
		expect(lost.system.criticalsTaken, "the lost one is left as it was").toBe(2);
	});

	it("brings what's fitted to it, whole again, and none of the cargo stowed in the lost one", () => {
		const made = replacementData(lost, "spycraft");
		expect(made.items).toEqual([
			{ name: "Winch", type: "upgrade", system: { target: "vehicle", failedSaves: 0 } },
			{ name: "Ejector", type: "mechanism", system: { failedSaves: 0 } }
		]);
		expect(lost.items).toHaveLength(5);
		expect(lost.items[0].system.failedSaves).toBe(2);
	});

	it("carries only items smaller than the vehicle", () => {
		expect(cargoFits("M", "L")).toBe(true);
		expect(cargoFits("S", "L")).toBe(true);
		expect(cargoFits("L", "L")).toBe(false);
		expect(cargoFits("H", "L")).toBe(false);
		// A Size that isn't on record bars nothing.
		expect(cargoFits("", "L")).toBe(true);
		expect(cargoFits("M", "")).toBe(true);
	});

	it("weighs each item by how many there are", () => {
		expect(cargoLoad([{ weight: 2.5, quantity: 4 }, { weight: 30 }, { weight: null, quantity: 3 }])).toBe(40);
		expect(cargoLoad([])).toBe(0);
	});
});

describe("results that need cargo aboard (p291)", () => {
	it("counts cargo stowed as items, whatever the Cargo column says", () => {
		expect(canApplyVehicleDamage("cargo", { cargo: "", cargoAboard: "", cargoItems: 2 })).toBe(true);
		expect(canApplyVehicleDamage("cargo", { cargo: "500 lbs.", cargoAboard: "", cargoItems: 0 })).toBe(false);
		expect(canApplyVehicleDamage("cargo", { cargo: "500 lbs.", cargoAboard: "crates", cargoItems: 0 })).toBe(true);
	});
});

describe("a blast on the occupants (p292)", () => {
	it("hits 1 more for each 5 ft. of blast increment, to half those aboard", () => {
		expect(blastOccupants(5, 4)).toBe(1);
		expect(blastOccupants(10, 4)).toBe(2);
		expect(blastOccupants(15, 4)).toBe(2);
		expect(blastOccupants(15, 5)).toBe(2);
		expect(blastOccupants(15, 7)).toBe(3);
		expect(blastOccupants(4, 6)).toBe(0);
		expect(blastOccupants(20, 1)).toBe(0);
		expect(blastOccupants(20, 0)).toBe(0);
	});

	it("puts the extra occupants on the plan when the blast's increment and those aboard are known", async () => {
		const base = { result: "occupant", failures: 2, vehicle: {}, harm: {}, damage: 14, saveBonus: 4, blast: true };
		const known = await planVehicleDamage({ ...base, blastFeet: 10, aboard: 6 }, () => 10);
		expect(known.passedOn).toEqual([{ target: "occupant", amount: 10, count: 2, extra: 2 }]);
		expect(known.lines.map((line) => line.key)).toContain("spycraft.vehicleDamage.passed.blastExtra");
		// Unknown, it's left for the GC in words, as before.
		const unknown = await planVehicleDamage(base, () => 10);
		expect(unknown.passedOn[0].extra).toBeUndefined();
		expect(unknown.lines.map((line) => line.key)).toContain("spycraft.vehicleDamage.passed.blast");
		const plain = await planVehicleDamage({ ...base, blast: false, blastFeet: 10, aboard: 6 }, () => 10);
		expect(plain.passedOn[0].extra).toBeUndefined();
	});
});

describe("qualities lost to critical hits (p296, p304)", () => {
	it("costs hot and ornamented the first critical hit, and luxury the second", () => {
		expect(SCARRED_AT).toEqual({ HOT: 1, ORN: 1, LUX: 2 });
		const car = q("HOT, LUX, UNC");
		expect(scarredQualities(car, 0)).toEqual({ qualities: car, lost: [] });
		expect(scarredQualities(car, 1).qualities.map((entry) => entry.code)).toEqual(["LUX", "UNC"]);
		expect(scarredQualities(car, 1).lost).toEqual(["HOT"]);
		expect(scarredQualities(car, 2).qualities.map((entry) => entry.code)).toEqual(["UNC"]);
		expect(scarredQualities(car, 5).lost).toEqual(["HOT", "LUX"]);
		expect(scarredQualities(q("DEP, ORN, TKD"), 1).qualities.map((entry) => entry.code)).toEqual(["DEP", "TKD"]);
	});

	it("leaves a vehicle or weapon without them alone", () => {
		expect(scarredQualities(q("DEP, TKD"), 3)).toEqual({ qualities: q("DEP, TKD"), lost: [] });
		expect(scarredQualities(undefined, 3)).toEqual({ qualities: [], lost: [] });
	});

	it("lets a Repair check be made on an item that lost one", () => {
		expect(repairable({ condition: "intact" })).toBe(false);
		expect(repairable({ condition: "intact", scarred: true })).toBe(true);
		expect(repairable({ condition: "destroyed", scarred: true })).toBe(false);
		expect(repairable({ condition: "intact", scarred: true, repairBarred: true })).toBe(false);
	});
});

describe("sensors (p278, p293, p296)", () => {
	it("reads each sensor's kind and Power Rating from the quality", () => {
		expect(vehicleSensors(q("CAP, SEN (radar 7, sonar 4)"))).toEqual([{ kind: "radar", power: 7 }, { kind: "sonar", power: 4 }]);
		expect(vehicleSensors(q("SEN (radar 5, sonar 3, thermal 4)")).map((sensor) => sensor.kind)).toEqual(["radar", "sonar", "thermal"]);
		// Table 4.22 prints the multi-role fighter's with no Power Ratings, and its thermal sensor as "heat".
		expect(vehicleSensors(q("SEN (heat, radar)"))).toEqual([{ kind: "thermal", power: null }, { kind: "radar", power: null }]);
		expect(vehicleSensors(q("HOT, LUX"))).toEqual([]);
	});

	it("carries the Gear Only, Hearing and Vision tags, at a 10-mile range increment", () => {
		expect([...SENSOR_SWEEP_TAGS].sort()).toEqual(["GRO", "HER", "VIS"]);
		expect(VEHICLE_SENSOR_INCREMENT).toBe(10 * MILE);
	});

	it("finds a vehicle against its signature DC within 5 increments", () => {
		expect(sensorSweep({ power: 5, feet: 30 * MILE, signature: 25 })).toEqual({ status: "clear", increments: 3, power: 5, signalDc: null, dc: 25 });
		expect(sensorSweep({ power: 5, feet: 50 * MILE, signature: 25 }).status).toBe("clear");
	});

	it("picks a degraded signal up first at 6 to 10 increments (Table 4.64)", () => {
		// 7 increments, Power Rating 5: 35 − 10.
		expect(sensorSweep({ power: 5, feet: 62 * MILE, signature: 25 })).toEqual({ status: "degraded", increments: 7, power: 5, signalDc: 25, dc: 25 });
		expect(sensorSweep({ power: 9, feet: 100 * MILE, signature: 10 }).signalDc).toBe(42);
	});

	it("loses the target past 10 increments, and to jamming", () => {
		expect(sensorSweep({ power: 9, feet: 101 * MILE, signature: 10 })).toMatchObject({ status: "lost", dc: null });
		// A jammer of Power Rating 4, 2 of its 5-mile increments from the path, cuts 2.
		const jammers = [{ power: 4, increment: 5 * MILE, feet: 12 * MILE }];
		expect(sensorSweep({ power: 5, feet: 62 * MILE, signature: 25, jammers })).toMatchObject({ status: "degraded", power: 3, signalDc: 29 });
		expect(sensorSweep({ power: 2, feet: 10 * MILE, signature: 25, jammers })).toMatchObject({ status: "jammed", dc: null });
	});

	it("finds nothing that has no signature of the sensor's kind", () => {
		expect(sensorSweep({ power: 9, feet: MILE, signature: null })).toMatchObject({ status: "blind", dc: null });
	});

	it("no longer leaves sensors, comfort or the wind as reminders", () => {
		for (const code of ["SEN", "COM", "UNC", "WND"]) expect(REMINDER_QUALITIES).not.toContain(code);
	});
});

describe("comfort on a long trip (p294, p296)", () => {
	it("deals 1 subdual damage for each hour of continuous travel after the first", () => {
		expect(uncomfortableSubdual(0)).toBe(0);
		expect(uncomfortableSubdual(HOUR)).toBe(0);
		expect(uncomfortableSubdual(2 * HOUR - 1)).toBe(0);
		expect(uncomfortableSubdual(2 * HOUR)).toBe(1);
		expect(uncomfortableSubdual(5.5 * HOUR)).toBe(4);
		expect(travelHours(5.5 * HOUR)).toBe(5);
	});

	it("counts only the hours a stretch completes", () => {
		const car = q("HOT, UNC");
		expect(travelComfort(car, 0, 3 * HOUR)).toEqual({ subdual: 2, restHours: 0 });
		// The trip goes on: the first hour is long past.
		expect(travelComfort(car, 3 * HOUR, 4 * HOUR)).toEqual({ subdual: 1, restHours: 0 });
		expect(travelComfort(car, 3 * HOUR, 3.5 * HOUR)).toEqual({ subdual: 0, restHours: 0 });
	});

	it("counts a trip's hours only while the fuel lasts (p227)", () => {
		// 2 hours of fuel at cruising speed carry it 2 of a 5-hour stretch; above cruising they burn twice as fast.
		expect(fuelledSeconds({ seconds: 5 * HOUR, fuelHours: 2, speed: 40, cruise: 50 })).toBe(2 * HOUR);
		expect(fuelledSeconds({ seconds: 5 * HOUR, fuelHours: 2, speed: 80, cruise: 50 })).toBe(HOUR);
		expect(fuelledSeconds({ seconds: HOUR, fuelHours: 5, speed: 40, cruise: 50 })).toBe(HOUR);
		// A dry tank goes nowhere; a vehicle that lists no fuel (a sail, a mount) goes the whole time.
		expect(fuelledSeconds({ seconds: 5 * HOUR, fuelHours: 0, speed: 40, cruise: 50 })).toBe(0);
		expect(fuelledSeconds({ seconds: 5 * HOUR, fuelHours: null, speed: 10, cruise: null })).toBe(5 * HOUR);
		expect(fuelledSeconds({ seconds: 0, fuelHours: 5, speed: 40, cruise: 50 })).toBe(0);
		// An uncomfortable car that set out on 2 hours of fuel for a 5-hour stretch: 1 point, not 4.
		const went = fuelledSeconds({ seconds: 5 * HOUR, fuelHours: 2, speed: 40, cruise: 50 });
		expect(travelComfort(q("UNC"), 0, went)).toEqual({ subdual: 1, restHours: 0 });
	});

	it("is dealt in an open vehicle too: only the crash save's DC spares those", () => {
		expect(travelComfort(q("UNC, OPN (no cover)"), 0, 3 * HOUR).subdual).toBe(2);
	});

	it("lets those in a comfortable vehicle rest for each whole hour", () => {
		expect(travelComfort(q("COM"), 0, 3 * HOUR)).toEqual({ subdual: 0, restHours: 3 });
		expect(travelComfort(q("COM"), 1800, HOUR + 1800)).toEqual({ subdual: 0, restHours: 1 });
		expect(travelComfort(q("LUX"), 0, 9 * HOUR)).toEqual({ subdual: 0, restHours: 0 });
		// The two cancel each other (p294).
		expect(travelComfort(q("COM, UNC"), 0, 9 * HOUR)).toEqual({ subdual: 0, restHours: 0 });
	});
});

describe("wind power (p297)", () => {
	it("grades a wind by its speed", () => {
		expect(WIND_BANDS).toMatchObject({ light: [5, 15], moderate: [16, 30], strong: [31, 50], severe: [51, 75] });
		expect(WIND_BANDS.tornado[0]).toBe(100);
		expect(windGrade(4)).toBeNull();
		expect(windGrade(5)).toBe("light");
		expect(windGrade(15)).toBe("light");
		expect(windGrade(16)).toBe("moderate");
		expect(windGrade(31)).toBe("strong");
		expect(windGrade(75)).toBe("severe");
		expect(windGrade(100)).toBe("tornado");
		// Nothing is listed between a severe wind and a tornado, which is read as a tornado's.
		expect(windGrade(80)).toBe("tornado");
	});

	it("moves at the wind's speed with it, a quarter against and one and a half times across", () => {
		expect(windPower({ wind: 30 })).toEqual({ mph: 30, acceleration: 2, possible: true, grade: "moderate" });
		expect(windPower({ wind: 30, heading: "against" }).mph).toBe(7);
		expect(windPower({ wind: 30, heading: "across" }).mph).toBe(45);
		// Rounded down against, up across.
		expect(windPower({ wind: 15, heading: "against" }).mph).toBe(3);
		expect(windPower({ wind: 15, heading: "across" }).mph).toBe(23);
	});

	it("has an Acceleration Rating of the wind's speed over 15, rounded down", () => {
		expect(windPower({ wind: 14 }).acceleration).toBe(0);
		expect(windPower({ wind: 15 }).acceleration).toBe(1);
		expect(windPower({ wind: 50, heading: "against" }).acceleration).toBe(3);
		expect(windPower({ wind: 0 })).toEqual({ mph: 0, acceleration: 0, possible: true, grade: null });
	});

	it("can't head against or across a tornado's wind", () => {
		expect(windPower({ wind: 110 })).toMatchObject({ mph: 110, possible: true });
		expect(windPower({ wind: 110, heading: "against" })).toMatchObject({ mph: 0, possible: false });
		expect(windPower({ wind: 110, heading: "across" })).toMatchObject({ mph: 0, possible: false });
	});

	it("never goes past the top MPH it prints", () => {
		expect(windPower({ wind: 30, heading: "across", top: 18 }).mph).toBe(18);
		expect(windPower({ wind: 10, top: 18 }).mph).toBe(10);
		expect(windPower({ wind: 30, top: null }).mph).toBe(30);
	});
});

describe("a pilot's vehicle weapon in a chase (p299, p367, p100)", () => {
	it("is fired by multi-tasking when its attack takes a full action", () => {
		expect(chaseMultitask({ piloting: true, category: "vehicle", time: "full" })).toBe(true);
		expect(chaseMultitask({ piloting: true, category: "vehicle", time: "round" })).toBe(true);
		// A half-action attack fits the pilot's half action; a passenger acts as standard; a personal weapon is the GC's.
		expect(chaseMultitask({ piloting: true, category: "vehicle", time: "half" })).toBe(false);
		expect(chaseMultitask({ piloting: false, category: "vehicle", time: "full" })).toBe(false);
		expect(chaseMultitask({ piloting: true, category: "rocketLauncher", time: "full" })).toBe(false);
	});

	it("isn't once an ability that certainly applies makes the attack a half action (Gunnery, p53)", () => {
		const gunnery = { kind: "effect", key: "actionTime", value: { actions: ["standardAttack"], time: "half" }, when: { weapon: { category: "vehicle" } } };
		const asked = { kind: "effect", key: "actionTime", value: { actions: ["standardAttack"], time: "free" }, when: { ask: true } };
		const paid = { kind: "effect", key: "actionTime", value: { actions: ["standardAttack"], time: "free", dice: 1 } };
		const spent = { kind: "effect", key: "actionTime", value: { actions: ["standardAttack"], time: "free" }, uses: { per: "round", max: 1 } };
		const matches = (rule) => (rule.when?.ask ? null : true);
		expect(certainTime([gunnery], "standardAttack", "full", { matches })).toBe("half");
		expect(certainTime([], "standardAttack", "full", { matches })).toBe("full");
		// One that must be asked about or paid for isn't counted, nor one with no use left; another action's isn't either.
		expect(certainTime([asked, paid], "standardAttack", "full", { matches })).toBe("full");
		expect(certainTime([spent], "standardAttack", "full", { matches, left: () => 0 })).toBe("full");
		expect(certainTime([spent], "standardAttack", "full", { matches, left: () => 1 })).toBe("free");
		expect(certainTime([gunnery], "autofire", "full", { matches })).toBe("full");
		expect(chaseMultitask({ piloting: true, category: "vehicle", time: certainTime([gunnery], "standardAttack", "full", { matches }) })).toBe(false);
	});
});
