import { describe, expect, it } from "vitest";
import { parseQualities } from "../../module/rules/gear-codes.js";
import { harmedVehicle, vehicleExplosion } from "../../module/rules/vehicle-damage.js";
import {
	accelerate,
	chaseRangeFeet,
	collision,
	crashDamage,
	crashOccupantDamage,
	crashSaveDc,
	currentSpeed,
	diceIn,
	entryFeet,
	guidanceFinds,
	hazardDamages,
	hazardSpeeds,
	listedSignatures,
	lossOfControl,
	lossOfControlDc,
	maneuverCheck,
	maneuverRules,
	movementOf,
	signatureDefense,
	vehicleHazards
} from "../../module/rules/vehicles.js";

const q = (text) => parseQualities(text);

describe("getting in and out (p291)", () => {
	it("costs 5 ft. for a personal vehicle, 60 ft. for capital scale and 10 ft. otherwise", () => {
		expect(entryFeet("personalGround")).toBe(5);
		expect(entryFeet("standardGround")).toBe(10);
		expect(entryFeet("ship", q("CAP, CRW"))).toBe(60);
	});
});

describe("speed (p293)", () => {
	it("reads a moving vehicle with no speed as cruising, never past its top", () => {
		expect(currentSpeed({ moving: false, speed: 40, cruise: 60, top: 100 })).toBe(0);
		expect(currentSpeed({ moving: true, speed: null, cruise: 60, top: 100 })).toBe(60);
		expect(currentSpeed({ moving: true, speed: 140, cruise: 60, top: 100 })).toBe(100);
	});

	it("speeds up by Table 4.74's share of top MPH, more from a standstill", () => {
		expect(accelerate({ speed: 0, top: 120, rating: 2 })).toEqual({ gain: 24, speed: 24, first: true });
		expect(accelerate({ speed: 24, top: 120, rating: 2 })).toEqual({ gain: 12, speed: 36, first: false });
		expect(accelerate({ speed: 0, top: 120, rating: 10 }).gain).toBe(60);
		expect(accelerate({ speed: 100, top: 120, rating: 10 }).speed).toBe(120);
		expect(accelerate({ speed: 0, top: 101, rating: 0 }).gain).toBe(10);
	});

	it("takes 2 off a drawn vehicle's Rating", () => {
		expect(accelerate({ speed: 0, top: 30, rating: 4, drawn: true }).gain).toBe(6);
		expect(accelerate({ speed: 0, top: 30, rating: 4 }).gain).toBe(7);
	});
});

describe("fuel (p227, p367)", () => {
	const printed = { acceleration: 3, turning: 2, cruise: 60, top: 100, range: "7" };

	it("counts the minutes rounds burned against the tank", () => {
		expect(harmedVehicle(printed, {}, 30).fuelHours).toBe(6.5);
		expect(harmedVehicle(printed, { fuel: 6 }, 60).fuelHours).toBe(0);
	});

	it("multiplies an explosion by whole hours left, at least 1", () => {
		expect(vehicleExplosion("G", "M", 2.5).multiplier).toBe(2);
		expect(vehicleExplosion("G", "M", 0.5).multiplier).toBe(1);
	});
});

describe("losing control (p293)", () => {
	const still = { moving: true, state: "intact", immobilized: false, fuel: 2, rotors: false };

	it("asks for DC 20 at cruising speed and 35 above it", () => {
		expect(lossOfControlDc(60, 60)).toBe(20);
		expect(lossOfControlDc(61, 60)).toBe(35);
	});

	it("spins out a moving vehicle that breaks, and crashes one destroyed", () => {
		expect(lossOfControl(still, { ...still, state: "broken" }, false)).toEqual({ cause: "broken", crash: false });
		expect(lossOfControl(still, { ...still, state: "destroyed" }, false)).toEqual({ cause: "destroyed", crash: true });
		expect(lossOfControl({ ...still, moving: false }, { ...still, state: "destroyed" }, false)).toBeNull();
		expect(lossOfControl(still, { ...still, rotors: true }, true)).toEqual({ cause: "rotors", crash: true });
	});

	it("brings down an air vehicle immobilized or out of fuel, but not a car", () => {
		expect(lossOfControl(still, { ...still, immobilized: true }, true)?.cause).toBe("immobilized");
		expect(lossOfControl(still, { ...still, fuel: 0 }, true)?.cause).toBe("fuel");
		expect(lossOfControl(still, { ...still, fuel: 0 }, false)).toBeNull();
	});
});

describe("crashes (p367, p336)", () => {
	it("deal collision damage for the vehicle's own Size at its speed", () => {
		expect(crashDamage("L", 40)).toEqual({ formula: "4d6", types: ["collision"], ap: 5, takedown: true });
		expect(crashDamage("M", 5)).toBeNull();
		expect(diceIn("4d6")).toBe(4);
		expect(diceIn("12")).toBe(0);
	});

	it("give those aboard a Reflex save at half the damage, failing it for half", () => {
		expect(crashSaveDc(21)).toBe(10);
		expect(crashOccupantDamage({ damage: 21, saved: true })).toBe(0);
		expect(crashOccupantDamage({ damage: 21, saved: false })).toBe(10);
	});

	it("cut a failure by 1 a die with Bail Out!, to no less than 1 a die", () => {
		expect(crashOccupantDamage({ damage: 30, saved: false, dice: 4, bailOut: true })).toBe(11);
		expect(crashOccupantDamage({ damage: 12, saved: false, dice: 4, bailOut: true })).toBe(4);
		expect(crashOccupantDamage({ damage: 6, saved: false, dice: 4, bailOut: true })).toBe(3);
		expect(crashOccupantDamage({ damage: 30, saved: true, dice: 4, bailOut: true })).toBe(0);
	});

	it("take advanced passenger protection off last", () => {
		expect(crashOccupantDamage({ damage: 30, saved: false, protection: 10 })).toBe(5);
		expect(crashOccupantDamage({ damage: 30, saved: false, protection: 20 })).toBe(0);
	});
});

describe("collisions (p336–337)", () => {
	it("hit each side by the other's Size", () => {
		const hits = collision({ size: "L" }, { size: "M", character: true }, 40);
		expect(hits.struck.formula).toBe("4d6");
		expect(hits.mover.formula).toBe("4");
	});

	it("make something immovable hit back at the mover's own Size", () => {
		const hits = collision({ size: "H" }, { size: "M", immovable: true }, 30);
		expect(hits.mover.formula).toBe("3d8");
		expect(hits.struck).toBeNull();
	});
});

describe("signature (Table 4.75, p293–294)", () => {
	it("reads a listed signature Size before the actual one", () => {
		expect(listedSignatures(q("LOB (radar M, sonar T, thermal S)"))).toEqual({ radar: "M", sonar: "T", thermal: "S" });
		expect(signatureDefense({ kind: "radar", size: "H", movement: "air" })).toBe(25);
		expect(signatureDefense({ kind: "radar", size: "H", movement: "air", qualities: q("LOB (radar L)") })).toBe(30);
		expect(signatureDefense({ kind: "thermal", size: "L", movement: "ground", qualities: q("HOB (thermal G)") })).toBe(15);
	});

	it("drops 5 above cruising speed and follows the Maneuvering Room", () => {
		expect(signatureDefense({ kind: "thermal", size: "L", movement: "air", fast: true, room: "open" })).toBe(30);
		expect(signatureDefense({ kind: "thermal", size: "L", movement: "air", room: "tight" })).toBe(20);
	});

	it("has sonar only on the water, and radar can't find a ground vehicle", () => {
		expect(signatureDefense({ kind: "sonar", size: "L", movement: "ground" })).toBeNull();
		expect(signatureDefense({ kind: "sonar", size: "L", movement: "water" })).toBe(30);
		expect(guidanceFinds("radar", "ground")).toBe(false);
		expect(guidanceFinds("infrared", "ground")).toBe(true);
		expect(guidanceFinds("sonar", "air")).toBe(false);
	});
});

describe("hazards (Table 4.76, p294–295)", () => {
	it("add the terrain, the ground and the weather", () => {
		const reading = vehicleHazards({ movement: "ground", terrain: "jungle", ground: "rough", weather: { fog: "moderate" } });
		expect(reading.modifier).toBe(-6);
		expect(reading.error).toBe(2);
	});

	it("read a ground vehicle's column by off-road and tracked", () => {
		expect(vehicleHazards({ movement: "ground", ground: "broken" }).impassable).toBe(true);
		const offRoad = vehicleHazards({ movement: "ground", ground: "broken", qualities: q("ORD") });
		expect(offRoad).toMatchObject({ modifier: -5, damage: true, impassable: false });
		expect(vehicleHazards({ movement: "ground", ground: "rugged", qualities: q("TRK") }).modifier).toBe(0);
		expect(vehicleHazards({ movement: "ground", ground: "rugged" }).slow).toBe(true);
	});

	it("give water vehicles no error range, and ease rain and wind for big vehicles", () => {
		expect(vehicleHazards({ movement: "water", weather: { storm: "hurricane" } })).toMatchObject({ modifier: -10, error: 0 });
		expect(vehicleHazards({ movement: "air", weather: { wind: "severe" }, size: "L" }).modifier).toBe(-6);
		expect(vehicleHazards({ movement: "air", weather: { wind: "severe" }, size: "H" }).modifier).toBe(-5);
		expect(vehicleHazards({ movement: "air", weather: { wind: "light" }, size: "V" }).modifier).toBe(0);
		expect(vehicleHazards({ movement: "air", weather: { storm: "thunderstorm" }, size: "V" }).modifier).toBe(-6);
	});

	it("say whether the terrain or ground, not the weather, costs Maneuver checks (race tires, p298)", () => {
		expect(vehicleHazards({ movement: "ground", terrain: "jungle" }).terrainPenalty).toBe(true);
		expect(vehicleHazards({ movement: "ground", ground: "rough" }).terrainPenalty).toBe(true);
		expect(vehicleHazards({ movement: "ground", weather: { fog: "moderate" } }).terrainPenalty).toBe(false);
		expect(vehicleHazards({ movement: "ground", terrain: "desert", qualities: q("ENV (desert)") }).terrainPenalty).toBe(false);
	});

	it("leave out the hazard environmental tolerance names", () => {
		expect(vehicleHazards({ movement: "ground", terrain: "desert", qualities: q("ENV (desert), ORD") }).modifier).toBe(0);
		expect(vehicleHazards({ movement: "ground", weather: { storm: "dustStorm" }, qualities: q("ENV (dust storm)") }).modifier).toBe(0);
	});

	it("slow a vehicle 25% and damage one going over half its cruising speed", () => {
		expect(hazardSpeeds({ cruise: 50, top: 90 }, true)).toEqual({ cruise: 37, top: 67 });
		expect(hazardSpeeds({ cruise: 50, top: 90 }, false)).toEqual({ cruise: 50, top: 90 });
		expect(hazardDamages(25, 49)).toBe(false);
		expect(hazardDamages(26, 49)).toBe(true);
	});
});

describe("Maneuver checks (Table 4.71, p291, p294)", () => {
	it("use the skill the vehicle calls for", () => {
		expect(maneuverCheck("personalAir")).toEqual({ skill: "acrobatics", check: "maneuverPersonalVehicle" });
		expect(maneuverCheck("mount")).toEqual({ skill: "survival", check: "maneuverAnimal" });
		expect(maneuverCheck("standardGround")).toEqual({ skill: "drive", check: "maneuverVehicle" });
		expect(maneuverCheck("standardWater", q("CAP"))).toEqual({ skill: "tactics", check: "maneuverCrewedVehicle" });
		expect(movementOf("rotaryWing")).toBe("air");
		expect(movementOf("mount")).toBe("ground");
	});

	it("carry the hazards, Lift damage and a drone's error range", () => {
		const rules = maneuverRules({ name: "Jeep", hazards: { modifier: -4, error: 1 }, liftError: 2, drone: true });
		expect(rules.find((rule) => rule.id === "vehicle-hazards")).toMatchObject({ value: -4, roll: "skill" });
		expect(rules.find((rule) => rule.id === "vehicle-error")).toMatchObject({ field: "error", value: 4 });
		expect(maneuverRules({ name: "Jeep" })).toEqual([]);
	});

	it("name the untrained penalty on the card, not just the vehicle (Table 4.71; F-046)", () => {
		const untrained = maneuverRules({ name: "Car, mid-size sedan", untrained: { penalty: -4, allowed: true } }).find((rule) => rule.id === "vehicle-untrained");
		expect(untrained).toMatchObject({ value: -4, cardName: "Car, mid-size sedan: untrained" });
	});
});

describe("chase range (p367)", () => {
	it("adds the target's Smash to the Lead before reading the distance", () => {
		expect(chaseRangeFeet({ lead: 4, perLead: 50 })).toBe(200);
		expect(chaseRangeFeet({ lead: 4, perLead: 50, smash: 2 })).toBe(300);
		expect(chaseRangeFeet({ lead: -1, perLead: 50 })).toBe(0);
	});
});
