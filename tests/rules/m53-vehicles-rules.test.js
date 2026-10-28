/**
 * M53 vehicle leftovers: fuel on the clock (p227, p239), drone links (p294, p297, p278, p127), cover aboard (p295–296)
 * and which vehicle a skeleton crew boards (p291). Fixtures are hand-written, not book text.
 */
import { describe, expect, it } from "vitest";
import { parseQualities } from "../../module/rules/gear-codes.js";
import { crewVehicleFor } from "../../module/rules/resource-picks.js";
import { harmedVehicle } from "../../module/rules/vehicle-damage.js";
import {
	DRONE_LINKS, FIRMPOINT_COVER, VEHICLE_JAMMING_INCREMENT, aboardCoverStep, droneLink, droneLinkStatus
} from "../../module/rules/vehicle-qualities.js";
import { DRONE_MANEUVER_CAP, fuelBurnRate, maneuverRules, rangeHours, travelFuelMinutes } from "../../module/rules/vehicles.js";

const q = (text) => parseQualities(text);

describe("fuel on the clock (p227)", () => {
	it("burns twice as fast above cruising speed", () => {
		expect(fuelBurnRate(60, 60)).toBe(1);
		expect(fuelBurnRate(61, 60)).toBe(2);
		expect(fuelBurnRate(200, null), "no cruising speed on record").toBe(1);
	});

	it("burns a minute a minute of travel, keeping fractions", () => {
		expect(travelFuelMinutes({ seconds: 3600, speed: 50, cruise: 60 })).toBe(60);
		expect(travelFuelMinutes({ seconds: 3600, speed: 90, cruise: 60 })).toBe(120);
		expect(travelFuelMinutes({ seconds: 6, speed: 50, cruise: 60 })).toBeCloseTo(0.1);
		expect(travelFuelMinutes({ seconds: 3600, speed: 0, cruise: 60 }), "standing still").toBe(0);
		expect(travelFuelMinutes({ seconds: -60, speed: 50, cruise: 60 }), "the clock turned back").toBe(0);
	});

	it("reads the R/F column's hours, days, years and rounds (p227, p239 *)", () => {
		expect(rangeHours("7")).toBe(7);
		expect(rangeHours("0.5")).toBe(0.5);
		expect(rangeHours("60 days")).toBe(1440);
		expect(rangeHours("9 years")).toBe(9 * 8760);
		expect(rangeHours("2r")).toBeCloseTo(2 / 60);
		expect(rangeHours("2r*")).toBeCloseTo(2 / 60);
		for (const none of ["N", "PD", "", null, "—", "–15"]) expect(rangeHours(none), String(none)).toBeNull();
	});

	it("gives a ship its days of fuel, not as many hours", () => {
		const ship = { acceleration: 1, turning: 1, cruise: 20, top: 30, range: "60 days" };
		expect(harmedVehicle(ship, {}).fuelHours).toBe(1440);
		expect(harmedVehicle(ship, {}, 90).fuelHours).toBe(1438.5);
		expect(harmedVehicle({ ...ship, range: "2r" }, {}, 1).fuelHours).toBeCloseTo(1 / 60);
		expect(harmedVehicle({ ...ship, range: "7" }, {}, 0.5).fuelHours).toBeCloseTo(7 - 0.5 / 60);
	});
});

describe("drone links (p294, p297)", () => {
	it("holds the drone table's links", () => {
		expect(DRONE_LINKS["drone, recon"]).toEqual({ kind: "radio", signal: 4, feet: 3 * 5280 });
		expect(DRONE_LINKS["uav, high-endurance"]).toEqual({ kind: "radio", signal: 5, feet: 100 * 5280 });
		expect(DRONE_LINKS["drone, eod"]).toEqual({ kind: "cable", signal: null, feet: 500 });
		expect(Object.keys(DRONE_LINKS)).toHaveLength(7);
	});

	it("reads a drone's link from its name and quality", () => {
		expect(droneLink({ qualityList: q("CMF (sky), DRN (radio)"), name: "UAV, close-range" })).toEqual({ kind: "radio", signal: 3, feet: 15 * 5280 });
		expect(droneLink({ qualityList: q("DEP, DRN (cable)"), name: "Drone, ROV" })).toEqual({ kind: "cable", signal: null, feet: 2500 });
		expect(droneLink({ qualityList: q("DRN, VTL"), name: "UAV, tilt-rotor" }), "a bare DRN").toEqual({ kind: "radio", signal: 3, feet: 7 * 5280 });
		expect(droneLink({ qualityList: q("DRN (radio)"), name: "Smoke's UAV, mid-range #2" })?.feet, "a name that contains the table's").toBe(40 * 5280);
		expect(droneLink({ qualityList: q("DRN (radio 6)"), name: "Homemade drone" })).toEqual({ kind: "radio", signal: 6, feet: null });
		expect(droneLink({ qualityList: q("OPN (no cover)"), name: "Drone, recon" })).toBeNull();
	});

	it("is lost beyond its maximum range, a flat limit", () => {
		const link = { kind: "cable", signal: null, feet: 500 };
		expect(droneLinkStatus({ link, feet: 500 }).status).toBe("linked");
		expect(droneLinkStatus({ link, feet: 505 }).status).toBe("outOfRange");
		expect(droneLinkStatus({ link, feet: null }).status, "on different scenes").toBe("unknown");
		expect(droneLinkStatus({ link: null, feet: 5 })).toBeNull();
	});

	it("is jammed once jamming takes a radio Signal Rating to 0; a cable isn't (p278, p296)", () => {
		const radio = { kind: "radio", signal: 3, feet: 15 * 5280 };
		// Jamming gear of Power Rating 5 two whole increments (10 miles) from the path cuts 3.
		const gear = { power: 5, increment: VEHICLE_JAMMING_INCREMENT, feet: 10 * 5280 + 100 };
		expect(droneLinkStatus({ link: radio, feet: 1000, jammers: [gear] })).toEqual({ status: "jammed", signal: 0 });
		expect(droneLinkStatus({ link: radio, feet: 1000, jammers: [{ ...gear, feet: 15 * 5280 + 1 }] })).toEqual({ status: "linked", signal: 1 });
		expect(droneLinkStatus({ link: { kind: "cable", signal: null, feet: 500 }, feet: 100, jammers: [gear] }).status).toBe("linked");
	});

	it("caps a drone's Maneuver checks 10 lower and widens their error range (p127)", () => {
		const rules = maneuverRules({ name: "UAV", drone: true });
		expect(rules.find((rule) => rule.id === "vehicle-droneCap")).toMatchObject({ field: "cap", value: DRONE_MANEUVER_CAP, roll: "skill" });
		expect(rules.find((rule) => rule.id === "vehicle-error")).toMatchObject({ field: "error", value: 1 });
		expect(maneuverRules({ name: "UAV", drone: false })).toEqual([]);
	});
});

describe("cover aboard (p295–296)", () => {
	it("gives a firmpoint gunner ½ cover, else an open vehicle's", () => {
		expect(FIRMPOINT_COVER).toBe(2);
		expect(aboardCoverStep({ gunner: true })).toBe(2);
		expect(aboardCoverStep({ gunner: true, open: "threeQuarters" }), "exposed at ½ whatever the vehicle").toBe(2);
		expect(aboardCoverStep({ open: "quarter" })).toBe(1);
		expect(aboardCoverStep({ open: "threeQuarters" })).toBe(3);
		expect(aboardCoverStep({ open: "none" })).toBe(0);
		expect(aboardCoverStep({})).toBe(0);
	});
});

describe("a skeleton crew's vehicle (p291)", () => {
	const jeep = { name: "Jeep" };
	const other = { name: "Jeep" };
	const van = { name: "Van, delivery" };

	it("boards the vehicle its owner is aboard first", () => {
		expect(crewVehicleFor({ itemName: "Jeep", ownerVehicle: van, vehicles: [jeep] })).toBe(van);
	});

	it("else the only vehicle in play with its name", () => {
		expect(crewVehicleFor({ itemName: "jeep ", vehicles: [jeep, van] })).toBe(jeep);
		expect(crewVehicleFor({ itemName: "Jeep", vehicles: [jeep, other] }), "two of them").toBeNull();
		expect(crewVehicleFor({ itemName: "Tank", vehicles: [jeep] })).toBeNull();
		expect(crewVehicleFor({ itemName: "", vehicles: [jeep] })).toBeNull();
	});
});
