import { describe, expect, it } from "vitest";
import { readPack } from "../../scripts/files.js";
import { upgradeEffects } from "../../module/rules/gear-rules.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import {
	FIRMPOINT_CATEGORIES, boostRolled, boostedVehicle, fuelLoadsIn, fuelRangeAfter, gainVehicleQuality, mountWeapons, printedDollars, refuelCost, sizesOverLarge,
	speedAfter, upgradeKey, upgradeMisfit, upgradedVehicle, vehicleGearProblems, vehicleMounts, vehicleUpgradeTerms, vehicleWeaponSpots, workedTime
} from "../../module/rules/vehicle-upgrades.js";

const UPGRADES = readPack("upgrades");
const GADGETS = readPack("gadgets");

/** A pack upgrade as upgradedVehicle reads it. */
const installed = (file, choice = "") => {
	const doc = UPGRADES.get(`${file}.json`) ?? GADGETS.get(`${file}.json`);
	return { name: doc.name, effects: upgradeEffects([{ name: doc.name, rules: doc.system.rules }]), choice };
};

/** A sports car, roughly: Acceleration 7, Turning 6, 60/150 MPH, save +6, 6 hours of gas. */
const CAR = { acceleration: 7, turning: 6, cruise: 60, top: 150, save: 6, range: "6", qualityList: [], vehicleType: "standardGround" };

describe("vehicle weapon mounts (p295–296, p299, p283)", () => {
	it("gives 1 vehicle weapon at Medium, 3 at Large and 3 more a Size after (p299)", () => {
		expect(["S", "M", "L", "H", "G", "C", "E", "V"].map(vehicleWeaponSpots)).toEqual([0, 1, 3, 6, 9, 12, 15, 18]);
	});

	it("reads hardpoints and firmpoints from the qualities", () => {
		expect(vehicleMounts({ size: "L", qualities: parseQualities("HDP (4), FMP (2)"), hidden: 1 }))
			.toEqual({ spots: 3, hardpoints: 4, hidden: 1, firmpoints: 2 });
	});

	it("fills hardpoints with hardpoint-mounted weapons first, then the spots", () => {
		const mounts = { spots: 1, hardpoints: 1, hidden: 1, firmpoints: 0 };
		const hdm = (id) => ({ id, name: id, vehicleWeapon: true, category: "vehicle", qualities: parseQualities("HDM") });
		const gun = { id: "gun", name: "gun", vehicleWeapon: true, category: "vehicle", qualities: [] };
		const result = mountWeapons(mounts, [gun, hdm("a"), hdm("b")]);
		expect(result.placed).toEqual([{ id: "a", mount: "hardpoint" }, { id: "b", mount: "hidden" }, { id: "gun", mount: "spot" }]);
		expect(result.over).toEqual([]);
		// Only hardpoint-mounted weapons go on a hardpoint.
		expect(mountWeapons({ spots: 0, hardpoints: 2, hidden: 0, firmpoints: 0 }, [gun]).over).toEqual([{ id: "gun", name: "gun", reason: "full" }]);
	});

	it("takes 1 more hardpoint for each full reload installed with a hardpoint-mounted weapon (p303)", () => {
		const hdm = (id, hardpoints) => ({ id, name: id, vehicleWeapon: true, category: "vehicle", qualities: [{ code: "HDM" }], hardpoints });
		const result = mountWeapons({ spots: 1, hardpoints: 2, hidden: 1, firmpoints: 0 }, [hdm("a", 3), hdm("b", 2)]);
		expect(result.placed).toEqual([{ id: "a", mount: "hardpoint" }]);
		// Reloads must sit on hardpoints, so the standard spot left can't take "b" and its reload.
		expect(result.over).toEqual([{ id: "b", name: "b", reason: "full" }]);
		expect(result.used).toEqual({ spots: 0, hardpoints: 2, hidden: 1, firmpoints: 0 });
	});

	it("puts only machine guns and launchers on firmpoints (p295)", () => {
		expect(FIRMPOINT_CATEGORIES).toEqual(["saw", "gpmg", "hmg", "grenadeLauncher", "missileLauncher"]);
		const mounts = { spots: 3, hardpoints: 0, hidden: 0, firmpoints: 1 };
		const personal = (id, category) => ({ id, name: id, vehicleWeapon: false, category });
		const result = mountWeapons(mounts, [personal("m60", "gpmg"), personal("glock", "servicePistol"), personal("m203", "grenadeLauncher")]);
		expect(result.placed).toEqual([{ id: "m60", mount: "firmpoint" }]);
		expect(result.over).toEqual([{ id: "glock", name: "glock", reason: "notFirmpoint" }, { id: "m203", name: "m203", reason: "full" }]);
	});
});

describe("what upgrades do to a vehicle (p298–299)", () => {
	it("leaves a vehicle with nothing installed as printed", () => {
		const result = upgradedVehicle(CAR, []);
		expect(result).toMatchObject({ acceleration: 7, turning: 6, cruise: 60, top: 150, save: 6, range: "6", qualities: "", hidden: 0 });
	});

	it("rounds top speed increases up and decreases down", () => {
		expect(speedAfter(155, 10)).toBe(171);
		expect(speedAfter(155, -10)).toBe(140);
		expect(speedAfter(155, -5)).toBe(148);
		expect(speedAfter(null, 10)).toBe(null);
	});

	it("applies each stage in turn: Acceleration II also costs 10% of top MPH", () => {
		const result = upgradedVehicle(CAR, [installed("acceleration-increase-stage-i-kit"), installed("acceleration-increase-stage-ii-kit")]);
		expect(result.acceleration).toBe(9);
		expect(result.top).toBe(135);
	});

	it("raises top speed 10% a stage, and stage II cuts 2 hours of fuel (at least 1)", () => {
		const result = upgradedVehicle(CAR, [installed("top-speed-increase-stage-i-kit"), installed("top-speed-increase-stage-ii-kit")]);
		expect(result.top).toBe(182);
		expect(result.range).toBe("4");
		expect(fuelRangeAfter("2", -2)).toBe("1");
		// A range in days is left as printed.
		expect(fuelRangeAfter("5 days", -2)).toBe("5 days");
	});

	it("never lets cruising MPH pass top MPH", () => {
		const slow = { ...CAR, cruise: 60, top: 62 };
		expect(upgradedVehicle(slow, [installed("security-package-stage-i-kit")]).cruise).toBe(56);
	});

	it("adds up the Security Packages: +4 save each, redundant systems, and the lost Acceleration and speed (p299)", () => {
		const result = upgradedVehicle(CAR, [installed("security-package-stage-i-kit"), installed("security-package-stage-ii-kit")]);
		expect(result.save).toBe(14);
		expect(result.acceleration).toBe(5);
		expect(result.top).toBe(129);
		expect(result.qualities).toBe("RDD (crew, engine, fuel)");
	});

	it("gives a convertible hot and open, and takes 20% off its Damage save (rounded down)", () => {
		const result = upgradedVehicle({ ...CAR, save: 9 }, [installed("convertible-roof-kit")]);
		expect(result.save).toBe(8);
		expect(result.qualities).toBe("HOT, OPN (no cover)");
	});

	it("cancels opposite qualities: fine-tuning on an unreliable vehicle leaves neither (p294)", () => {
		const result = upgradedVehicle({ ...CAR, qualityList: parseQualities("UNR, ORD") }, [installed("fine-tuning-kit")]);
		expect(result.qualities).toBe("ORD");
		expect(gainVehicleQuality(parseQualities("COM"), { code: "COM", param: "" })).toEqual(parseQualities("COM"));
	});

	it("reads camouflage's terrain and weatherproofing's hazard from the choice", () => {
		const result = upgradedVehicle(CAR, [installed("camouflage-paint-scheme-kit", "desert"), installed("weatherproofing-kit", "blizzard")]);
		expect(result.qualities).toBe("CMF (desert), ENV (blizzard)");
		expect(upgradedVehicle(CAR, [installed("weatherproofing-kit")]).qualities).toBe("ENV (any one)");
	});

	it("turns Control II's comfort to discomfort, and off-road suspension too", () => {
		const result = upgradedVehicle(CAR, [installed("control-increase-stage-i-kit"), installed("control-increase-stage-ii-kit"), installed("off-road-suspension-kit")]);
		expect(result.turning).toBe(8);
		expect(result.qualities).toBe("UNC, ORD");
	});

	it("gives an emergency package's Turning to ground vehicles only (p298)", () => {
		expect(upgradedVehicle(CAR, [installed("emergency-service-package-basic-kit")]).turning).toBe(7);
		expect(upgradedVehicle({ ...CAR, vehicleType: "rotaryWing" }, [installed("emergency-service-package-basic-kit")]).turning).toBe(6);
	});

	it("adds a firmpoint for each technical conversion, and a hidden turret's hardpoints", () => {
		const result = upgradedVehicle({ ...CAR, qualityList: parseQualities("FMP (1)") }, [installed("technical-conversion-kit"), installed("turret-hidden-cal3")]);
		expect(result.qualities).toBe("FMP (2)");
		expect(result.hidden).toBe(2);
	});

	it("keeps an unpowered vehicle's Acceleration at 5 or less (p297)", () => {
		const glider = { ...CAR, acceleration: 5, qualityList: parseQualities("UNP") };
		expect(upgradedVehicle(glider, [installed("acceleration-increase-stage-i-kit")]).acceleration).toBe(5);
		expect(boostedVehicle({ acceleration: 4, qualityList: glider.qualityList }, 3).acceleration).toBe(5);
	});

	it("marks run-flat tires, race tires and an acceleration boost", () => {
		const result = upgradedVehicle(CAR, [installed("run-flat-tires"), installed("race-tires"), installed("acceleration-boost-kit")]);
		expect(result).toMatchObject({ tireTurning: 1, raceTires: true, accelerationBoost: true });
		expect(upgradedVehicle(CAR, [installed("snow-tires")]).turning).toBe(5);
	});
});

describe("the acceleration boost (p298)", () => {
	it("adds the d4 and makes the vehicle flammable (no blast)", () => {
		const result = boostedVehicle({ acceleration: 6, qualityList: [] }, 3);
		expect(result).toEqual({ acceleration: 9, qualityList: [{ code: "FLM", param: "no blast" }], boosted: true });
		expect(boostedVehicle({ acceleration: 6, qualityList: [] }, 0).boosted).toBe(false);
	});

	it("empties on a natural 1", () => {
		expect(boostRolled(1)).toEqual({ boost: 1, empty: true });
		expect(boostRolled(4)).toEqual({ boost: 4, empty: false });
	});
});

describe("which upgrades fit (p247, p298–299)", () => {
	const doc = (file) => ({ name: UPGRADES.get(`${file}.json`).name, ...UPGRADES.get(`${file}.json`).system });
	const car = { vehicleType: "standardGround", size: "M", fuel: "G", qualityList: [] };

	it("refuses an upgrade Table 4.28 marks N/A for the vehicle's kind", () => {
		expect(upgradeMisfit({ ...car, vehicleType: "performanceAir" }, doc("custom-appearance-kit"))).toBe("notForKind");
		expect(upgradeMisfit(car, doc("custom-appearance-kit"))).toBe("");
	});

	it("keeps engine modifications out of muscle-, wind- and un-powered and nuclear vehicles", () => {
		expect(upgradeMisfit({ ...car, qualityList: parseQualities("MUS") }, doc("acceleration-increase-stage-i-kit"))).toBe("engine");
		expect(upgradeMisfit({ ...car, vehicleType: "submarine", fuel: "N" }, doc("top-speed-increase-stage-i-kit"))).toBe("engine");
	});

	it("fits tires to Large or smaller non-personal ground vehicles without off-road or tracks", () => {
		expect(upgradeMisfit(car, doc("race-tires"))).toBe("");
		expect(upgradeMisfit({ ...car, size: "H" }, doc("race-tires"))).toBe("tires");
		expect(upgradeMisfit({ ...car, vehicleType: "personalGround" }, doc("snow-tires"))).toBe("tires");
		expect(upgradeMisfit({ ...car, qualityList: parseQualities("ORD") }, doc("run-flat-tires"))).toBe("tires");
	});

	it("limits a technical to 1 conversion a Size above Small, more than one only from Large", () => {
		const technical = doc("technical-conversion-kit");
		expect(upgradeKey(technical.name)).toBe("technical");
		expect(upgradeMisfit(car, technical, [technical])).toBe("technical");
		expect(upgradeMisfit({ ...car, size: "L" }, technical, [technical])).toBe("");
		expect(upgradeMisfit({ ...car, size: "L" }, technical, [technical, technical])).toBe("technical");
		expect(upgradeMisfit({ ...car, vehicleType: "rotaryWing", qualityList: parseQualities("WPN") }, technical)).toBe("technical");
	});

	it("refuses ergonomic seats with ejection seats, and a second weatherproofing", () => {
		expect(upgradeMisfit({ ...car, qualityList: parseQualities("EJS") }, doc("ergonomic-seating-kit"))).toBe("ergonomic");
		expect(upgradeMisfit(car, doc("weatherproofing-kit"), [doc("weatherproofing-factory")])).toBe("twice");
	});

	it("fits an off-road suspension to standard ground vehicles only", () => {
		expect(upgradeMisfit({ ...car, vehicleType: "heavyGround" }, doc("off-road-suspension-kit"))).toBe("offRoad");
	});
});

describe("an agent's vehicles", () => {
	it("reports weapons past the mounts, misfit upgrades and turrets outside a vehicle", () => {
		const inventory = [
			{ id: "car", type: "vehicle", name: "Car", size: "M", vehicleType: "standardGround", mounts: { spots: 1, hardpoints: 0, hidden: 0, firmpoints: 0 }, printedQualities: [] },
			{ id: "w1", type: "weapon", name: "Gun 1", installedIn: "car", vehicleWeapon: true, weaponCategory: "vehicle" },
			{ id: "w2", type: "weapon", name: "Gun 2", installedIn: "car", vehicleWeapon: true, weaponCategory: "vehicle" },
			{ id: "u1", type: "upgrade", name: "Off-road suspension, kit", target: "vehicle", installedIn: "car", variants: { ground: { streetValue: "25%" } } },
			{ id: "u2", type: "upgrade", name: "Race tires", target: "vehicle", installedIn: "car", variants: { ground: { streetValue: "$500" } } },
			{ id: "t1", type: "mechanism", name: "Turret, hidden", housing: "watch", turret: true },
			{ id: "watch", type: "gear", name: "Watch" }
		];
		const problems = vehicleGearProblems(inventory);
		expect(problems.mounts).toEqual([{ vehicle: "Car", weapon: "Gun 2", reason: "full" }]);
		expect(problems.misfits).toEqual([]);
		expect(problems.turrets).toEqual(["Turret, hidden"]);
		// Tires on an off-road vehicle are judged by its printed qualities.
		inventory[0].printedQualities = parseQualities("ORD");
		expect(vehicleGearProblems(inventory).misfits).toEqual([{ vehicle: "Car", upgrade: "Race tires", reason: "tires" }]);
	});
});

describe("the vehicle upgrade packs", () => {
	it("give every vehicle upgrade of Table 4.28 its rules (33, p247)", () => {
		const vehicle = [...UPGRADES.values()].filter((doc) => doc.system?.target === "vehicle");
		expect(vehicle).toHaveLength(33);
		expect(vehicle.filter((doc) => !(doc.system.rules?.length > 0)).map((doc) => doc.name)).toEqual([]);
	});

	it("give each hidden turret its Power Rating in hidden hardpoints (p283)", () => {
		for (const [file, power] of [["turret-hidden-cal1", 1], ["turret-hidden-cal3", 2], ["turret-hidden-cal5", 3]]) {
			expect(installed(file).effects.hiddenHardpoints).toBe(power);
			expect(Number(GADGETS.get(`${file}.json`).system.powerRating)).toBe(power);
		}
	});
});

describe("what a vehicle upgrade costs and takes (Table 4.28's notes, p247; M140)", () => {
	const doc = (file) => ({ name: UPGRADES.get(`${file}.json`).name, ...UPGRADES.get(`${file}.json`).system });
	const car = { vehicleType: "standardGround", size: "M", footprint: "2×4", value: 21000, range: "7" };

	it("counts Sizes over Large in their usual order: Gargantuan is 2 (p296, p299)", () => {
		expect(["M", "L", "H", "G", "C"].map(sizesOverLarge)).toEqual([0, 0, 1, 2, 3]);
	});

	it("multiplies a /×N value and time once a Size over Large, by the rule, not the example: $5,000/×2 Gargantuan is $20,000", () => {
		const appearance = doc("custom-appearance-kit");
		expect(vehicleUpgradeTerms(appearance, car)).toMatchObject({ value: 5000, multiplier: 1, time: "48 hrs" });
		expect(vehicleUpgradeTerms(appearance, { ...car, size: "H" })).toMatchObject({ value: 10000, multiplier: 2, time: "96 hrs" });
		expect(vehicleUpgradeTerms(appearance, { ...car, size: "G" })).toMatchObject({ value: 20000, multiplier: 4, time: "192 hrs" });
	});

	it("takes a percentage of the vehicle's base street value, rounded up", () => {
		expect(vehicleUpgradeTerms(doc("acceleration-increase-stage-i-kit"), car)).toMatchObject({ value: 3150, percent: 15, time: "4 hrs" });
		expect(vehicleUpgradeTerms(doc("acceleration-increase-stage-i-kit"), { ...car, value: 21001 }).value).toBe(3151);
		expect(vehicleUpgradeTerms(doc("acceleration-increase-stage-i-kit"), { ...car, value: null })).toMatchObject({ value: null, percent: 15 });
	});

	it("prices tires each and a security package by the footprint's squares", () => {
		expect(vehicleUpgradeTerms(doc("race-tires"), car)).toMatchObject({ value: 500, per: "tire", time: "15 min per tire" });
		expect(vehicleUpgradeTerms(doc("security-package-stage-i-kit"), car)).toMatchObject({ value: 20000, per: "", time: "72 hrs" });
		expect(vehicleUpgradeTerms(doc("security-package-stage-i-kit"), { ...car, footprint: "" })).toMatchObject({ value: 2500, per: "square" });
	});

	it("marks factory upgrades and a kind's N/A, which have no install time", () => {
		expect(vehicleUpgradeTerms(doc("acceleration-increase-stage-i-factory"), car)).toMatchObject({ factory: true, value: 2100, time: "" });
		expect(vehicleUpgradeTerms(doc("convertible-roof-kit"), { ...car, vehicleType: "standardWater" }).notForKind).toBe(true);
	});

	it("works out a time with no unit in hours, and leaves other times as printed", () => {
		expect(workedTime("72/×2", 1)).toBe("144 hrs");
		expect(workedTime("2 wks/×2", 2)).toBe("8 wks");
		expect(workedTime("1 wk", 3)).toBe("1 wk");
		expect(workedTime("N/A", 0)).toBe("");
	});

	it("reads a vehicle table's dollars, millions and billions too", () => {
		expect(printedDollars("$21,000")).toBe(21000);
		expect(printedDollars("R$4.5 million")).toBe(4500000);
		expect(printedDollars("R$400million")).toBe(400000000);
		expect(printedDollars("per plot")).toBeNull();
	});

	it("warns of a factory upgrade in a vehicle that wasn't requested (Table 4.28 ††)", () => {
		const target = { vehicleType: "standardGround", size: "M", fuel: "G", qualityList: [] };
		const factory = doc("acceleration-increase-stage-i-factory");
		expect(upgradeMisfit({ ...target, requested: false }, factory)).toBe("factory");
		expect(upgradeMisfit({ ...target, requested: true }, factory)).toBe("");
		expect(upgradeMisfit(target, factory), "not known").toBe("");
		expect(upgradeMisfit({ ...target, requested: false }, doc("acceleration-increase-stage-i-kit"))).toBe("");
	});
});

describe("refuelCost (Table 4.28's fuel row and ∆, p247; M140)", () => {
	it("is $10, $250 or $25 an hour of range by the vehicle's kind", () => {
		expect(refuelCost("7", "ground")).toBe(70);
		expect(refuelCost("3", "air")).toBe(750);
		expect(refuelCost("12", "water")).toBe(300);
	});

	it("counts a range in days in hours: a passenger dirigible's 5 days is $30,000", () => {
		expect(refuelCost("5 days", "air")).toBe(30000);
	});

	it("has no price for a vehicle whose range isn't a time", () => {
		expect(refuelCost("PD", "ground")).toBeNull();
		expect(refuelCost("", "ground")).toBeNull();
	});

	it("reads the fuel upgrade's column the same way", () => {
		const fuel = { name: "Fuel, 2 full loads", ground: { streetValue: "$10 × range" }, air: { streetValue: "$250 × range" } };
		expect(vehicleUpgradeTerms(fuel, { vehicleType: "standardGround", size: "M", range: "7" })).toMatchObject({ fuel: true, value: 70 });
	});
});

describe("fuelLoadsIn (Table 4.28, p247; M140)", () => {
	it("reads the fuel upgrade's 2 full loads from its rule", () => {
		const fuel = UPGRADES.get("fuel-2-full-loads.json");
		expect(fuelLoadsIn(fuel.system)).toBe(2);
	});

	it("gives 0 for an upgrade without the rule, or a bad value", () => {
		expect(fuelLoadsIn({ rules: [{ kind: "effect", key: "speed", value: 5 }] })).toBe(0);
		expect(fuelLoadsIn({ rules: [{ kind: "effect", key: "fuelLoads", value: -3 }] })).toBe(0);
		expect(fuelLoadsIn({ rules: [{ kind: "effect", key: "fuelLoads", value: "x" }] })).toBe(0);
		expect(fuelLoadsIn(null)).toBe(0);
	});
});
