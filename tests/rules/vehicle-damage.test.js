import { describe, expect, it } from "vitest";
import { VEHICLE_TYPES } from "../../module/config.js";
import {
	TIRE_SAVE_BONUS,
	VEHICLE_DAMAGE_RESULTS,
	VEHICLE_DAMAGE_TABLE,
	canApplyVehicleDamage,
	harmAdded,
	harmOf,
	harmWithout,
	harmedVehicle,
	passedOnDamage,
	planVehicleDamage,
	rollVehicleDamage,
	vehicleDamageChoices,
	vehicleExplosion
} from "../../module/rules/vehicle-damage.js";

/** Dice that return the given totals in turn, then 10. */
function dice(...results) {
	const queue = [...results];
	return () => queue.shift() ?? 10;
}

const car = (overrides = {}) => ({
	acceleration: 3, turning: 3, cruise: 60, top: 120, fuelHours: 7, liftError: 0, immobilized: false, rotorsShattered: false, cargo: "200 lbs.",
	...overrides
});

describe("Table 4.72 (p292)", () => {
	it("has 20 results for every vehicle category", () => {
		for (const type of VEHICLE_TYPES) {
			expect(VEHICLE_DAMAGE_TABLE[type]).toHaveLength(20);
			for (const result of VEHICLE_DAMAGE_TABLE[type]) expect(VEHICLE_DAMAGE_RESULTS).toContain(result);
		}
	});

	it("matches the book's cells", () => {
		expect(VEHICLE_DAMAGE_TABLE.personalGround.slice(0, 6)).toEqual(["cargo", "controls", "controls", "controls", "controls", "engine"]);
		expect(VEHICLE_DAMAGE_TABLE.mount[0]).toBe("animal");
		expect(VEHICLE_DAMAGE_TABLE.mount[8]).toBe("controls");
		expect(VEHICLE_DAMAGE_TABLE.personalAir[7]).toBe("fuel");
		expect(VEHICLE_DAMAGE_TABLE.rotaryWing[16]).toBe("rotors");
		expect(VEHICLE_DAMAGE_TABLE.submarine[3]).toBe("engine");
		expect(VEHICLE_DAMAGE_TABLE.ship[16]).toBe("gear");
		expect(VEHICLE_DAMAGE_TABLE.standardWater[13]).toBe("fuel");
		for (const type of VEHICLE_TYPES) expect(VEHICLE_DAMAGE_TABLE[type][19]).toBe("gear");
	});

	it("keeps each result to the vehicles it fits", () => {
		const having = (result) => VEHICLE_TYPES.filter((type) => VEHICLE_DAMAGE_TABLE[type].includes(result));
		expect(having("rotors")).toEqual(["rotaryWing"]);
		expect(having("animal")).toEqual(["mount"]);
		expect(having("flotation").sort()).toEqual(["personalWater", "ship", "standardWater", "submarine"]);
		expect(having("traction").sort()).toEqual(["heavyGround", "mount", "personalGround", "standardGround"]);
		expect(having("lift").sort()).toEqual(["performanceAir", "personalAir", "serviceAir"]);
	});

	it("offers a Called Shot its column's results", () => {
		expect(vehicleDamageChoices("rotaryWing")).toEqual(["cargo", "controls", "engine", "fuel", "occupant", "rotors", "gear"]);
	});
});

describe("harmedVehicle", () => {
	const printed = { acceleration: 3, turning: 2, cruise: 60, top: 100, range: "7" };

	it("leaves an unharmed vehicle as printed", () => {
		expect(harmedVehicle(printed, {})).toMatchObject({ acceleration: 3, turning: 2, cruise: 60, top: 100, fuelHours: 7, immobilized: false });
	});

	it("takes 25% off each MPH value per engine hit, rounded down each time", () => {
		const state = harmedVehicle(printed, { engine: 2 });
		expect(state.cruise).toBe(33);
		expect(state.top).toBe(56);
	});

	it("is immobilized once harm takes a Rating to 0", () => {
		expect(harmedVehicle(printed, { turning: 2 })).toMatchObject({ turning: 0, immobilized: true });
		expect(harmedVehicle({ ...printed, turning: 0 }, {}).immobilized).toBe(false);
	});

	it("counts fuel left, or none listed", () => {
		expect(harmedVehicle(printed, { fuel: 3 }).fuelHours).toBe(4);
		expect(harmedVehicle({ ...printed, range: "—" }, {}).fuelHours).toBeNull();
	});

	it("fills in missing harm", () => {
		expect(harmOf({ lift: 2 })).toEqual({ acceleration: 0, turning: 0, engine: 0, fuel: 0, lift: 2, tires: 0, flooded: 0, rotors: false });
	});
});

describe("rolling on Table 4.72", () => {
	it("rerolls results that can't be applied (p291)", async () => {
		const vehicle = car({ turning: 0 });
		const rolled = await rollVehicleDamage("personalGround", (result) => canApplyVehicleDamage(result, vehicle), dice(2, 6));
		expect(rolled).toMatchObject({ roll: 6, result: "engine", rolls: [2, 6], applies: true });
	});

	it("leaves out results the GM rerolled away", async () => {
		const rolled = await rollVehicleDamage("personalGround", () => true, dice(6, 20), ["engine"]);
		expect(rolled.result).toBe("gear");
	});

	it("knows what it can apply", () => {
		expect(canApplyVehicleDamage("cargo", car({ cargo: "—" }))).toBe(false);
		expect(canApplyVehicleDamage("fuel", car({ fuelHours: 0 }))).toBe(false);
		expect(canApplyVehicleDamage("fuel", car({ fuelHours: null }))).toBe(false);
		expect(canApplyVehicleDamage("rotors", car({ rotorsShattered: true }))).toBe(false);
		expect(canApplyVehicleDamage("engine", car({ acceleration: 0, cruise: 0, top: 0 }))).toBe(false);
		expect(canApplyVehicleDamage("occupant", car())).toBe(true);
	});
});

describe("passedOnDamage (p292–293)", () => {
	it("takes off the Damage save bonus, at least 1", () => {
		expect(passedOnDamage({ damage: 12, saveBonus: 5 })).toBe(7);
		expect(passedOnDamage({ damage: 3, saveBonus: 5 })).toBe(1);
		expect(passedOnDamage({ damage: 3, saveBonus: 5, minimum: 0 })).toBe(0);
	});

	it("lets armor-piercing lower the bonus first where it applies", () => {
		expect(passedOnDamage({ damage: 12, saveBonus: 5, ap: 3, pierce: true })).toBe(10);
		expect(passedOnDamage({ damage: 12, saveBonus: 5, ap: 3 })).toBe(7);
		expect(passedOnDamage({ damage: 12, saveBonus: 5, ap: "all", pierce: true })).toBe(12);
	});
});

describe("Table 4.73 (p293)", () => {
	it("explodes gas, aviation gas and jet fuel by Size", () => {
		expect(vehicleExplosion("G", "M", 4)).toEqual({ formula: "3d4", multiplier: 4, blast: 1, ap: 8, column: "gas" });
		expect(vehicleExplosion("V", "H", 0)).toMatchObject({ formula: "5d8", multiplier: 1, blast: 2, ap: 12 });
		expect(vehicleExplosion("J", "V", 2)).toMatchObject({ formula: "9d10", blast: 15, ap: 16 });
	});

	it("leaves diesel, oil, nuclear fuel and batteries alone", () => {
		for (const fuel of ["D", "E", "F", "N", "B"]) expect(vehicleExplosion(fuel, "L", 3)).toBeNull();
	});
});

describe("planVehicleDamage", () => {
	const base = { vehicle: car(), harm: {}, damage: 14, saveBonus: 4, size: "L", fuel: "G" };

	it("takes Turning off per failed save, and immobilizes at 0", async () => {
		const plan = await planVehicleDamage({ ...base, result: "controls", failures: 4 }, dice());
		expect(plan.harm.turning).toBe(3);
		expect(plan.lines.map((line) => line.key)).toContain("spycraft.vehicleDamage.immobilized");
	});

	it("cuts MPH and Acceleration per failed save on an engine hit", async () => {
		const plan = await planVehicleDamage({ ...base, result: "engine", failures: 2 }, dice());
		expect(plan.harm).toMatchObject({ engine: 2, acceleration: 2 });
	});

	it("floods one compartment and costs both Ratings on a flotation hit", async () => {
		const plan = await planVehicleDamage({ ...base, result: "flotation", failures: 2 }, dice());
		expect(plan.harm).toMatchObject({ acceleration: 2, turning: 2, flooded: 1 });
	});

	it("loses fuel, and explodes when the vehicle burns", async () => {
		const still = await planVehicleDamage({ ...base, result: "fuel", failures: 2 }, dice());
		expect(still.harm.fuel).toBe(2);
		expect(still.explosion).toBeNull();
		const burning = await planVehicleDamage({ ...base, result: "fuel", failures: 2, onFire: true }, dice());
		expect(burning.explosion).toMatchObject({ formula: "3d6", multiplier: 5, blast: 2 });
	});

	it("adds to the Maneuver error range on a lift hit", async () => {
		const plan = await planVehicleDamage({ ...base, harm: { lift: 1 }, result: "lift", failures: 2 }, dice());
		expect(plan.harm.lift).toBe(3);
	});

	it("passes damage on to an occupant, with a standard NPC's under armor-piercing", async () => {
		const plan = await planVehicleDamage({ ...base, ap: 2, result: "occupant", failures: 1 }, dice());
		expect(plan.passedOn).toEqual([{ target: "occupant", amount: 10, standard: 12, count: 1 }]);
	});

	it("shatters rotors on a failed save against the reduced damage", async () => {
		// 14 − 4 = 10 damage: DC 15.
		const held = await planVehicleDamage({ ...base, result: "rotors", failures: 1 }, dice(15));
		expect(held.crashed).toBe(false);
		const shattered = await planVehicleDamage({ ...base, result: "rotors", failures: 2 }, dice(15, 14));
		expect(shattered).toMatchObject({ crashed: true, harm: { rotors: true } });
	});

	it("bursts tires against the full damage, 2 Turning each", async () => {
		// 14 damage: DC 17; a Large vehicle's tire adds 2.
		expect(TIRE_SAVE_BONUS.L).toBe(2);
		const plan = await planVehicleDamage({ ...base, result: "traction", failures: 2 }, dice(17, 16));
		expect(plan.harm).toMatchObject({ tires: 1, turning: 2 });
	});
});

describe("results that need someone or something aboard (p291)", () => {
	it("rerolls an occupant, cargo, gear or animal result with none aboard", () => {
		const empty = { cargo: "500 lb.", cargoAboard: "", occupants: 0, gear: 0, draftAnimals: 0 };
		for (const result of ["occupant", "cargo", "gear", "animal"]) expect(canApplyVehicleDamage(result, empty), result).toBe(false);
		const full = { cargo: "500 lb.", cargoAboard: "crates", occupants: 2, gear: 1, draftAnimals: 2 };
		for (const result of ["occupant", "cargo", "gear", "animal"]) expect(canApplyVehicleDamage(result, full), result).toBe(true);
	});

	it("takes what it doesn't know to be there", () => {
		const unknown = { cargo: "500 lb." };
		for (const result of ["occupant", "cargo", "gear", "animal"]) expect(canApplyVehicleDamage(result, unknown), result).toBe(true);
	});
});

describe("taking a result's harm back (a reroll, Baby It; p290, p193)", () => {
	it("works out what a result added, rotors only when they newly shattered", () => {
		expect(harmAdded({ engine: 1 }, { engine: 3, tires: 1 })).toEqual({ ...harmOf({}), engine: 2, tires: 1 });
		expect(harmAdded({ rotors: true }, { rotors: true }).rotors).toBe(false);
		expect(harmAdded({}, { rotors: true }).rotors).toBe(true);
	});

	it("takes it back off, never below none", () => {
		expect(harmWithout({ engine: 3, tires: 1 }, { engine: 2, tires: 2 })).toEqual({ ...harmOf({}), engine: 1 });
		expect(harmWithout({ rotors: true }, { rotors: true }).rotors).toBe(false);
		expect(harmWithout({ rotors: true }, {}).rotors).toBe(true);
	});
});
