import { describe, expect, it } from "vitest";
import { parseQualities } from "../../module/rules/gear-codes.js";
import {
	VEHICLE_CATEGORIES, crashDcFor, jammingGrowth, jammingPower, maneuverErrorCost, musclePower, openCover, redundantIgnores,
	redundantResults, untrainedDriver, untrainedManeuver, visibilityRules, vtlRatings
} from "../../module/rules/vehicle-qualities.js";
import { crashOccupantDamage, grownSignature, maneuverRules, signatureDefense, vehicleHazards } from "../../module/rules/vehicles.js";
import { planVehicleDamage } from "../../module/rules/vehicle-damage.js";
import { VEHICLE_TYPES } from "../../module/config.js";

const q = parseQualities;

describe("untrained Maneuver checks (Table 4.71, p291, p295–296)", () => {
	it("lists every vehicle category's focus and penalty", () => {
		expect(Object.keys(VEHICLE_CATEGORIES).sort()).toEqual([...VEHICLE_TYPES].sort());
		expect(Object.values(VEHICLE_CATEGORIES).map((entry) => entry.untrained)).toEqual([-6, -4, -6, -6, -8, -10, -8, -12, -4, -4, -8, -6]);
	});

	it("eases the penalty by 2 for forgiving and deepens it by 4 for unforgiving; trained only forbids it", () => {
		expect(untrainedManeuver("rotaryWing")).toEqual({ penalty: -12, allowed: true });
		expect(untrainedManeuver("standardGround", q("FOR"))).toEqual({ penalty: -2, allowed: true });
		expect(untrainedManeuver("standardGround", q("UNF"))).toEqual({ penalty: -8, allowed: true });
		expect(untrainedManeuver("performanceAir", q("TRO")).allowed).toBe(false);
	});

	it("calls a driver untrained without ranks, or without the Drive focus for the category", () => {
		const drive = (ranks, focuses = []) => ({ drive: { ranks, focuses: new Set(focuses) }, acrobatics: { ranks: 4 } });
		expect(untrainedDriver({ skill: "drive" }, "standardGround", drive(0))).toBe(true);
		expect(untrainedDriver({ skill: "drive" }, "standardGround", drive(4, ["Ships"]))).toBe(true);
		expect(untrainedDriver({ skill: "drive" }, "standardGround", drive(4, ["Standard Ground Vehicles"]))).toBe(false);
		// A personal vehicle is Acrobatics, with Drive's focuses (Table 4.71 **).
		expect(untrainedDriver({ skill: "acrobatics" }, "personalGround", drive(0, ["Personal Ground Vehicles"]))).toBe(false);
		expect(untrainedDriver({ skill: "acrobatics" }, "personalGround", drive(0))).toBe(true);
		expect(untrainedDriver({ skill: "tactics" }, "ship", { tactics: { ranks: 2 } })).toBe(false);
		expect(untrainedDriver({ skill: "drive" }, "ship", undefined)).toBe(null);
		// An NPC is judged by its ranks alone.
		expect(untrainedDriver({ skill: "drive" }, "standardGround", drive(4), { focus: false })).toBe(false);
	});

	it("costs dependable and forgiving an extra die to activate an error, and unreliable one fewer", () => {
		expect(maneuverErrorCost(q("DEP, FOR"))).toBe(2);
		expect(maneuverErrorCost(q("UNR"))).toBe(-1);
		expect(maneuverErrorCost([])).toBe(0);
	});

	it("turns them into the driver's Maneuver rules, with a boost's error range", () => {
		const rules = maneuverRules({ name: "Jeep", boostError: 1, untrained: { penalty: -4, allowed: true }, errorCost: 1 });
		expect(rules.map((rule) => [rule.id, rule.value])).toEqual([["vehicle-error", 1], ["vehicle-untrained", -4], ["vehicle-errorCost", 1]]);
		expect(maneuverRules({ name: "Jet", untrained: { penalty: -10, allowed: false } }).map((rule) => rule.kind)).toEqual(["note"]);
	});
});

describe("muscle power and VTOL trim (p296–297)", () => {
	it("averages the crew's Strength modifiers and Constitution, empty seats as 0", () => {
		expect(musclePower([{ strMod: 2, con: 14 }, { strMod: 1, con: 12 }], 2)).toEqual({ acceleration: 1, top: 13, cruise: 6 });
		expect(musclePower([{ strMod: 3, con: 16 }], 2)).toEqual({ acceleration: 0, top: 8, cruise: 4 });
	});

	it("trades up to 2 between Acceleration and Turning", () => {
		expect(vtlRatings({ acceleration: 5, turning: 6 }, 2)).toEqual({ acceleration: 7, turning: 4 });
		expect(vtlRatings({ acceleration: 5, turning: 6 }, -5)).toEqual({ acceleration: 3, turning: 8 });
		expect(vtlRatings({ acceleration: 5, turning: 1 }, 2)).toEqual({ acceleration: 7, turning: 0 });
	});
});

describe("crashes (p296, p367)", () => {
	it("reads an open vehicle's cover", () => {
		expect(["OPN (no cover)", "OPN (1/4 cover)", "OPN (1/2 cover)", "OPN (3/4 cover)", "ORD"].map((text) => openCover(q(text))))
			.toEqual(["none", "quarter", "half", "threeQuarters", null]);
	});

	it("makes an uncomfortable vehicle's crash save 5 harder, unless it's open", () => {
		expect(crashDcFor(10, q("UNC"))).toBe(15);
		expect(crashDcFor(10, q("UNC, OPN (1/2 cover)"))).toBe(10);
	});

	it("adds 1 a die for a passenger trap to a failed save", () => {
		expect(crashOccupantDamage({ damage: 30, saved: false, dice: 6, trap: true })).toBe(21);
		expect(crashOccupantDamage({ damage: 30, saved: true, dice: 6, trap: true })).toBe(0);
	});
});

describe("redundant systems (p296)", () => {
	it("maps its locations to Table 4.72's results and ignores each once", () => {
		const qualities = q("RDD (crew, engine, fuel, steering)");
		expect(redundantResults(qualities)).toEqual(["occupant", "engine", "fuel", "controls"]);
		expect(redundantIgnores("engine", qualities, [])).toBe(true);
		expect(redundantIgnores("engine", qualities, ["engine"])).toBe(false);
		expect(redundantIgnores("traction", qualities, [])).toBe(false);
	});
});

describe("hazards, signatures and visibility (p294–296)", () => {
	it("eases each weather penalty by 2 for a stabilized vehicle, never into a bonus", () => {
		const weather = { storm: "thunderstorm", fog: "light" };
		expect(vehicleHazards({ movement: "air", weather }).modifier).toBe(-7);
		expect(vehicleHazards({ movement: "air", qualities: q("STB"), weather }).modifier).toBe(-4);
		// Terrain isn't weather.
		expect(vehicleHazards({ movement: "ground", qualities: q("STB"), terrain: "jungle" }).modifier).toBe(-2);
	});

	it("grows the radar signature by half the jamming Power Rating in Size categories", () => {
		expect(jammingPower(q("JAM (5)"))).toBe(5);
		expect(jammingGrowth(5)).toBe(2);
		expect(grownSignature("M", 2)).toBe("H");
		expect(grownSignature("E", 4)).toBe("V");
		expect(signatureDefense({ kind: "radar", size: "M", movement: "air", jamming: 2 })).toBe(25);
		expect(signatureDefense({ kind: "thermal", size: "M", movement: "air", jamming: 2 })).toBe(35);
	});

	it("gives those aboard poor visibility's penalty on Vision checks", () => {
		expect(visibilityRules(q("PVI (–6)"), "APC")).toEqual([
			{ id: "vehicle-PVI", kind: "modifier", roll: "skill", value: -6, when: { tags: ["VIS"] }, text: "APC: poor visibility" }
		]);
		expect(visibilityRules(q("PVI (X)"), "Sub")[0].kind).toBe("note");
		expect(visibilityRules([], "Car")).toEqual([]);
	});
});

describe("vehicle damage with tracks, run-flats and a skirt (p295–296, p299)", () => {
	const vehicle = { acceleration: 6, turning: 6, cruise: 40, top: 80, fuelHours: 5 };
	const run = (input, rolls) => planVehicleDamage({ failures: 1, vehicle, harm: {}, damage: 20, saveBonus: 2, size: "L", ...input }, async () => rolls.shift());

	it("saves a tracked vehicle's tire against half the damage", async () => {
		// DC 10 + half the damage: 15 against half of 20 for tracks, 20 for wheels. A 17 holds on tracks only.
		expect((await run({ result: "traction", tracked: true }, [17])).harm.tires).toBe(0);
		expect((await run({ result: "traction" }, [17])).harm.tires).toBe(1);
	});

	it("costs only 1 Turning a burst tire with run-flats", async () => {
		expect((await run({ result: "traction", tireTurning: 1 }, [1])).harm.turning).toBe(1);
		expect((await run({ result: "traction" }, [1])).harm.turning).toBe(2);
	});

	it("doubles a ground effect vehicle's flotation results", async () => {
		const plan = await run({ result: "flotation", groundEffect: true }, []);
		expect(plan.harm).toMatchObject({ acceleration: 2, turning: 2, flooded: 2 });
	});
});
