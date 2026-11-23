import { describe, expect, it } from "vitest";
import { readPack } from "../../scripts/files.js";
import { upgradeEffects } from "../../module/rules/gear-rules.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import { advantageCount } from "../../module/rules/conflicts.js";
import { sureRound } from "../../module/rules/sure-success.js";
import {
	EJECTION_SUPERSONIC_MPH, FIRING_PORT_COVER, aboardCoverStep, capitalScaleLoses, capitalScaleRound, ejectionDamage
} from "../../module/rules/vehicle-qualities.js";
import { RACE_TIRES_TURNING, partitionDrBetween, raceTireTurning, upgradedVehicle } from "../../module/rules/vehicle-upgrades.js";
import { inSnow, vehicleHazards } from "../../module/rules/vehicles.js";

const q = (text) => parseQualities(text);
const UPGRADES = readPack("upgrades");
const upgrade = (file) => UPGRADES.get(`${file}.json`);
/** A pack upgrade as upgradedVehicle reads it. */
const installed = (file) => ({ name: upgrade(file).name, effects: upgradeEffects([{ name: upgrade(file).name, rules: upgrade(file).system.rules }]), choice: "" });
/** A sedan, roughly. */
const CAR = { acceleration: 6, turning: 6, cruise: 70, top: 145, save: 8, range: "7", qualityList: [], vehicleType: "standardGround" };
/** A side's roll as sureRound reads it. */
const side = (result, extra = {}) => ({ result, bonus: 0, rollOff: 0, critical: false, criticalFailure: false, ...extra });

describe("capital scale in an opposed Maneuver check (M146 #2)", () => {
	// p294: the driver of a capital-scale vehicle loses any opposed Maneuver check against a vehicle without it.
	it("loses only against a vehicle without the quality (p294)", () => {
		expect(capitalScaleLoses(q("CAP"), q("ORD"))).toBe(true);
		expect(capitalScaleLoses(q("CAP"), [])).toBe(true);
		// Two capital-scale vehicles roll as usual.
		expect(capitalScaleLoses(q("CAP"), q("CAP, ARM (2)"))).toBe(false);
		expect(capitalScaleLoses(q("ORD"), q("CAP"))).toBe(false);
		// The page names "another vehicle": a side on foot isn't one.
		expect(capitalScaleLoses(q("CAP"), null)).toBe(false);
		expect(capitalScaleLoses(null, q("ORD"))).toBe(false);
	});

	// p294, with p34's lowest grade for a loser who wins anyway.
	it("hands the round to the other side whatever the totals, at the lowest grade (p294)", () => {
		const won = sureRound({ predator: side(30, { critical: true }), prey: side(12) });
		expect(won.winner).toBe("predator");
		expect(capitalScaleRound(won, "predator")).toMatchObject({ winner: "prey", margin: 0, advantages: advantageCount(0), shift: 0, capitalLoser: "predator" });
		// A round it lost on the rolls stands, margin and all.
		const lost = sureRound({ predator: side(25), prey: side(10) });
		expect(capitalScaleRound(lost, "prey")).toMatchObject({ winner: "predator", margin: 15, capitalLoser: "prey" });
		// A tie needs no roll-off.
		const tie = sureRound({ predator: side(15), prey: side(15) });
		expect(tie.needsRollOff).toBe(true);
		expect(capitalScaleRound(tie, "prey")).toMatchObject({ winner: "predator", needsRollOff: false, margin: 0 });
	});

	it("leaves a round alone with no capital-scale loser, or one nobody wins (p294, p93)", () => {
		const round = sureRound({ predator: side(20), prey: side(10) });
		expect(capitalScaleRound(round, null)).toBe(round);
		const none = sureRound({ predator: side(20, { ruined: true }), prey: side(10, { ruined: true }) });
		expect(capitalScaleRound(none, "predator")).toBe(none);
	});
});

describe("ejection seats (M146 #4)", () => {
	// p294: using an ejection seat deals 2d6 subdual, or 3d6 lethal above 750 MPH.
	it("deal 2d6 subdual, or 3d6 lethal above 750 MPH (p294)", () => {
		expect(ejectionDamage(400)).toEqual({ formula: "2d6", type: "subdual" });
		expect(ejectionDamage(EJECTION_SUPERSONIC_MPH)).toEqual({ formula: "2d6", type: "subdual" });
		expect(ejectionDamage(751)).toEqual({ formula: "3d6", type: "lethal" });
		expect(ejectionDamage(undefined)).toEqual({ formula: "2d6", type: "subdual" });
	});
});

describe("the police package's seat shield (M146 #9)", () => {
	// p298: the police version's clear shield between the front and rear seats gives DR 9/—.
	it("is an effect of DR 9 on the police package, not the basic one (p298)", () => {
		expect(upgradedVehicle(CAR, [installed("emergency-service-package-police-kit")]).partitionDr).toBe(9);
		expect(upgradedVehicle(CAR, [installed("emergency-service-package-basic-kit")]).partitionDr).toBe(0);
		expect(upgrade("emergency-service-package-police-kit").system.rules.some((rule) => rule.kind === "note" && /shield/i.test(rule.text))).toBe(false);
	});

	// p298: the shield stands between those aboard one vehicle.
	it("stands only between two people aboard the same vehicle (p298)", () => {
		expect(partitionDrBetween({ attacker: "Actor.car", target: "Actor.car", dr: 9 })).toBe(9);
		expect(partitionDrBetween({ attacker: "Actor.van", target: "Actor.car", dr: 9 })).toBe(0);
		expect(partitionDrBetween({ attacker: null, target: "Actor.car", dr: 9 })).toBe(0);
		expect(partitionDrBetween({ attacker: "Actor.car", target: "Actor.car", dr: 0 })).toBe(0);
	});
});

describe("race tires and snow tires (M146 #10)", () => {
	// p298: race tires raise a ground vehicle's Turning by 1 on a paved road and lower it elsewhere (Q19: by 1).
	it("give +1 Turning on a paved road and −1 elsewhere, on ground vehicles only (p298)", () => {
		expect(RACE_TIRES_TURNING).toEqual({ paved: 1, other: -1 });
		expect(raceTireTurning(6, { movement: "ground", terrainPenalty: false })).toBe(7);
		expect(raceTireTurning(6, { movement: "ground", terrainPenalty: true })).toBe(5);
		expect(raceTireTurning(0, { movement: "ground", terrainPenalty: true })).toBe(0);
		expect(raceTireTurning(6, { movement: "water", terrainPenalty: false })).toBe(6);
		expect(raceTireTurning(null, { movement: "ground", terrainPenalty: false })).toBeNull();
		// The road is read from the terrain where it stands: weather doesn't make it unpaved (p295).
		const rained = vehicleHazards({ movement: "ground", weather: { precipitation: "heavy" } });
		expect(raceTireTurning(6, { movement: "ground", terrainPenalty: rained.terrainPenalty })).toBe(7);
		const jungle = vehicleHazards({ movement: "ground", terrain: "jungle" });
		expect(raceTireTurning(6, { movement: "ground", terrainPenalty: jungle.terrainPenalty })).toBe(5);
		// Their note is gone: the system applies it.
		expect(upgrade("race-tires").system.rules.filter((rule) => rule.kind === "note")).toEqual([]);
	});

	// p299: snow tires grant the off-road quality in snow only; p327's snow surfaces, p295's weather.
	it("tell snow underfoot or falling from anything else (p299, p295, p327)", () => {
		expect(inSnow({ surface: "snowDeep" })).toBe(true);
		expect(inSnow({ surface: "snowShallow" })).toBe(true);
		expect(inSnow({ weather: { precipitation: "light" }, fall: "snow" })).toBe(true);
		expect(inSnow({ weather: { precipitation: "light" }, fall: "rain" })).toBe(false);
		expect(inSnow({ weather: { storm: "blizzard" } })).toBe(true);
		expect(inSnow({ weather: { storm: "snowstorm" } })).toBe(true);
		expect(inSnow({ weather: { storm: "thunderstorm" } })).toBe(false);
		// Shifting ground is deep snow in arctic terrain, and may be sand anywhere else.
		expect(inSnow({ terrain: "arctic", ground: "shifting" })).toBe(true);
		expect(inSnow({ terrain: "desert", ground: "shifting" })).toBe(false);
		expect(inSnow({ terrain: "arctic" })).toBe(false);
		expect(inSnow({ surface: "ice" })).toBe(false);
	});

	// p299, Table 4.76 p295: off-road's column in snow, and not elsewhere.
	it("read Table 4.76's off-road column in snow only (p299, p295)", () => {
		const deep = { movement: "ground", terrain: "arctic", ground: "shifting" };
		expect(vehicleHazards(deep).impassable).toBe(true);
		const tired = vehicleHazards({ ...deep, snowTires: true, snow: true });
		expect(tired).toMatchObject({ impassable: false, modifier: -4, slow: true, snowTires: true });
		// Out of the snow they do nothing: rough ground costs a car without off-road 2.
		expect(vehicleHazards({ movement: "ground", ground: "rough", snowTires: true, snow: false })).toMatchObject({ modifier: -2, snowTires: false });
		// Snowfall on rough ground: the off-road column, so the ground costs nothing and light snow nothing.
		expect(vehicleHazards({ movement: "ground", ground: "rough", weather: { precipitation: "light" }, snowTires: true, snow: true }).modifier).toBe(0);
		// A vehicle with off-road already gains nothing from them.
		expect(vehicleHazards({ ...deep, qualities: q("ORD"), snowTires: true, snow: true }).snowTires).toBe(false);
		// Their Turning −1 stands, and their effect marks the vehicle.
		expect(upgradedVehicle(CAR, [installed("snow-tires")])).toMatchObject({ turning: 5, snowTires: true });
		expect(upgradedVehicle(CAR, [installed("race-tires")])).toMatchObject({ turning: 6, raceTires: true, snowTires: false });
	});
});

describe("firing ports (M146 #18)", () => {
	// p297: an IFV's passengers fire personal weapons from within while keeping near-total cover (Q20: ¾).
	it("keep a passenger shooting out at ¾ cover (p297)", () => {
		expect(FIRING_PORT_COVER).toBe(3);
		expect(aboardCoverStep({ port: true })).toBe(3);
		expect(aboardCoverStep({})).toBe(0);
		// A firmpoint gunner is exposed at ½ whatever the vehicle (p295).
		expect(aboardCoverStep({ gunner: true, port: true })).toBe(2);
		// An open vehicle's own cover counts when it's no worse.
		expect(aboardCoverStep({ open: "half", port: true })).toBe(3);
		expect(aboardCoverStep({ open: "quarter" })).toBe(1);
	});
});
