/**
 * M76: drivers, mounts and familiar vehicles. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { strategyOptions } from "../../../module/rules/conflicts.js";
import {
	BAIL_OUT_STRATEGY, bailOutOptions, bailingOutSides, droneBarsRegroup, familiarBonus, familiarLimit, familiarThisMission, isFamiliar,
	mountDefense, pickFamiliar, roughRidden
} from "../../../module/rules/drivers.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { heldAbilities, sourceRules } from "../../../module/rules/feat-rules.js";
import { crewEffects, drivingFacts } from "../../../module/rules/vehicle-feats.js";
import { vehicleHazards } from "../../../module/rules/vehicles.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level, with options picked as {ability, option}. */
function abilityRules(name, level, picks = []) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }),
		{ startingDice: 3, classLevel: level });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const named = (rules, name) => rules.filter((rule) => rule.name === name);

describe("M76 Vehicle Familiarity (p53)", () => {
	it("gains +1 at Level 4 up to +5 at Level 20, with a second vehicle at Level 12 and a third at Level 20", () => {
		const bonus = (level) => effectsOf(abilityRules("Wheelman", level), "actor", {}).familiarBonus;
		expect([4, 8, 12, 16, 20].map(bonus)).toEqual([1, 2, 3, 4, 5]);
		expect(bonus(3)).toBeUndefined();
		const pick = (level) => named(abilityRules("Wheelman", level), "Vehicle Familiarity").find((rule) => rule.kind === "action");
		expect(pick(4)).toMatchObject({ familiarPick: true, value: 1 });
		expect(pick(20).value).toBe(5);
		expect([1, 2, 3, 4, 5].map(familiarLimit)).toEqual([1, 1, 2, 2, 3]);
	});

	it("keeps the picks for the mission they were made in, the oldest giving way past the limit", () => {
		const first = pickFamiliar(null, "Actor.car", "3", 1);
		expect(first).toEqual({ picks: { mission: "3", vehicles: ["Actor.car"] }, dropped: [], added: true });
		const again = pickFamiliar(first.picks, "Actor.car", "3", 1);
		expect([again.added, again.dropped]).toEqual([false, []]);
		// Only 1 at a time: the horse takes the car's place.
		expect(pickFamiliar(first.picks, "Actor.horse", "3", 1)).toEqual({ picks: { mission: "3", vehicles: ["Actor.horse"] }, dropped: ["Actor.car"], added: true });
		// From Level 12, a second.
		expect(pickFamiliar(first.picks, "Actor.horse", "3", 2).picks.vehicles).toEqual(["Actor.car", "Actor.horse"]);
		// A new mission starts afresh.
		expect(pickFamiliar(first.picks, "Actor.boat", "4", 1)).toEqual({ picks: { mission: "4", vehicles: ["Actor.boat"] }, dropped: [], added: true });
		expect(familiarThisMission(first.picks, "4")).toEqual([]);
		expect(isFamiliar(first.picks, "3", ["Scene.x.Token.y.Actor.car", "Actor.car"])).toBe(true);
		expect(isFamiliar(first.picks, "4", ["Actor.car"])).toBe(false);
		expect(isFamiliar(undefined, "3", ["Actor.car"])).toBe(false);
	});

	it("gives the vehicle the best bonus among those familiar with it, to its Damage saves too", () => {
		expect(familiarBonus([])).toBe(0);
		expect(familiarBonus([2, 4, "1"])).toBe(4);
		expect(crewEffects({ drivenSave: 2 }, [], { familiar: 3 }).save).toBe(5);
		expect(crewEffects(null, [], { familiar: 0 }).save).toBe(0);
	});

	it("adds its bonus to Initiative and Maneuver checks only with the familiar vehicle, and asks it for repairing or healing", () => {
		const rules = named(abilityRules("Wheelman", 8), "Vehicle Familiarity");
		expect(notes(rules)).toEqual([]);
		const familiar = drivingFacts({ vehicleType: "standardGround", moving: true }, { familiar: true });
		const other = drivingFacts({ vehicleType: "standardGround", moving: true }, { familiar: false });
		const initiative = rules.find((rule) => rule.id === "initiative" || rule.ref?.endsWith("/initiative"));
		expect(initiative.value).toBe(2);
		expect(matchWhen(initiative.when, { driving: familiar })).toBe(true);
		expect(matchWhen(initiative.when, { driving: other })).toBe(false);
		expect(matchWhen(initiative.when, { driving: null })).toBe(false);
		const maneuver = rules.find((rule) => rule.roll === "skill" && rule.when.driving);
		expect(matchWhen(maneuver.when, { skill: "drive", check: "maneuverVehicle", driving: familiar })).toBe(true);
		expect(matchWhen(maneuver.when, { skill: "drive", check: "maneuverVehicle", driving: other })).toBe(false);
		const repair = rules.find((rule) => rule.when?.ask);
		expect(repair.when.check).toEqual(["electronics.repair", "mechanics.repair", "medicine.firstAid", "medicine.surgery", "medicine.treatment"]);
		expect(repair.value).toBe(2);
	});

	it("reads familiarity as unknown, so asked, when the vehicle driven can't say", () => {
		const unknown = drivingFacts({ vehicleType: "mount", moving: false });
		expect(unknown).toEqual({ type: "mount", movement: "ground", moving: false });
		expect(matchWhen({ driving: "familiar" }, { driving: unknown })).toBeUndefined();
		expect(matchWhen({ driving: ["familiar", "mount"] }, { driving: unknown })).toBe(true);
	});

	it("Soup Her Up keeps no note: the system holds it to familiar vehicles (p54)", () => {
		expect(notes(named(abilityRules("Wheelman", 14), "Soup Her Up"))).toEqual([]);
	});

	it("is copied into the Pointman's and Schemer's cross-class lists", () => {
		for (const name of ["Pointman", "Schemer"]) {
			const text = JSON.stringify(CLASSES.find((entry) => entry.name === name));
			expect(text, name).toContain("\"familiarPick\":true");
			expect(text, name).not.toContain("Your familiar vehicle gains the same bonus");
		}
	});
});

describe("M76 Rough Riding (p46, p53)", () => {
	const option = (cls, ability) => CLASSES.find((entry) => entry.name === cls).system.abilities.find((entry) => entry.name === ability).rules
		.find((rule) => rule.option === "roughRiding");

	it("counts the Scout's ground vehicles and the Wheelman's mounts too as off-road", () => {
		expect(option("Scout", "Huntsman")).toMatchObject({ kind: "effect", key: "roughRiding", value: ["personalGround", "standardGround", "heavyGround"] });
		expect(option("Wheelman", "Drivers Only")).toMatchObject({ kind: "effect", key: "roughRiding", value: ["personalGround", "standardGround", "heavyGround", "mount"] });
	});

	it("reads Table 4.76's off-road column under such a driver (p295)", () => {
		const scout = option("Scout", "Huntsman").value;
		const car = roughRidden([], "standardGround", scout);
		expect(car).toEqual([{ code: "ORD" }]);
		// Broken ground: impassable without off-road, −5 and a Damage result with it.
		expect(vehicleHazards({ movement: "ground", ground: "broken" }).impassable).toBe(true);
		const ridden = vehicleHazards({ movement: "ground", ground: "broken", qualities: car });
		expect([ridden.impassable, ridden.modifier, ridden.damage]).toEqual([false, -5, true]);
		// A Scout's horse isn't a ground vehicle; a tracked one reads its own column already; a boat is no ground vehicle.
		expect(roughRidden([], "mount", scout)).toEqual([]);
		expect(roughRidden([], "mount", option("Wheelman", "Drivers Only").value)).toEqual([{ code: "ORD" }]);
		expect(roughRidden([{ code: "TRK" }], "heavyGround", scout)).toEqual([{ code: "TRK" }]);
		expect(roughRidden([], "standardWater", scout)).toEqual([]);
		expect(roughRidden([], "standardGround", undefined)).toEqual([]);
	});

	it("holds the option's rule only when it's picked", () => {
		const effects = (picks) => effectsOf(abilityRules("Wheelman", 6, picks), "actor", {}).roughRiding;
		expect(effects([])).toBeUndefined();
		const doc = CLASSES.find((entry) => entry.name === "Wheelman");
		const key = abilityLevels(doc.system.table.slice(0, 6)).find((entry) => entry.key.toLowerCase().startsWith("drivers only"))?.key;
		expect(effects([{ ability: key, option: "roughRiding" }])).toContain("mount");
	});
});

describe("M76 Chase feats at the controls (p193–195)", () => {
	it("One Hand on the Wheel drops the Hands-On tag from Maneuver checks driving a vehicle or mount (p103, p195)", () => {
		const rules = rulesOf(["one-hand-on-the-wheel"]);
		expect(notes(rules)).toEqual([]);
		for (const [skill, check] of [["drive", "maneuverVehicle"], ["acrobatics", "maneuverPersonalVehicle"], ["survival", "maneuverAnimal"]]) {
			expect(effectsOf(rules, "check", { skill, check }).dropTags, check).toEqual(["HDO"]);
		}
		// On foot is no vehicle.
		expect(effectsOf(rules, "check", { skill: "athletics", check: "maneuverFoot" }).dropTags).toBeUndefined();
	});

	it("Mount Up gives a ridden mount the rider's Defense when it's higher, and leaves its Reflex save to the GC (p194)", () => {
		const rules = rulesOf(["mount-up"]);
		expect(effectsOf(rules, "actor", {}).mountRiderDefense).toBe(true);
		expect(notes(rules)).toEqual(["Your mount uses your Reflex save bonus when it's better; the system doesn't roll a mount's Reflex saves."]);
		expect(mountDefense(12, 16)).toBe(16);
		expect(mountDefense(12, 10)).toBe(12);
		expect(mountDefense(12, null)).toBe(12);
	});

	it("Simulator Jockey may Regroup while operating a drone; nobody else may (p195)", () => {
		const rules = rulesOf(["simulator-jockey"]);
		expect(notes(rules)).toEqual([]);
		const droneControl = Boolean(effectsOf(rules, "actor", {}).droneControl);
		expect(droneBarsRegroup({ drone: true, droneControl })).toBe(false);
		expect(droneBarsRegroup({ drone: true })).toBe(true);
		expect(droneBarsRegroup({ drone: false })).toBe(false);
	});

	it("Bail Out! opens Long Gone to a chase's Prey whatever its requirements, marked to crash as the round ends (p193)", () => {
		const rules = rulesOf(["bail-out"]);
		expect(notes(rules)).toEqual([]);
		const bailOut = Boolean(effectsOf(rules, "actor", {}).bailOut);
		// Acceleration and Turning 3: Long Gone needs 7 in either.
		const options = strategyOptions("chase", "prey", { stats: { acceleration: 3, turning: 3 } });
		const longGone = (list) => list.find((option) => option.strategy.key === BAIL_OUT_STRATEGY);
		expect(longGone(options).met).toBe(false);
		expect(longGone(bailOutOptions(options, { type: "chase", role: "prey", bailOut }))).toMatchObject({ met: true, bailOut: true, opened: "bailOut" });
		expect(longGone(bailOutOptions(options, { type: "chase", role: "predator", bailOut }))?.met ?? false).toBe(false);
		expect(longGone(bailOutOptions(options, { type: "chase", role: "prey", bailOut: false })).met).toBe(false);
		// Met already, it costs no crash.
		const fast = strategyOptions("chase", "prey", { stats: { acceleration: 8, turning: 3 } });
		expect(longGone(bailOutOptions(fast, { type: "chase", role: "prey", bailOut })).bailOut).toBeUndefined();
		expect(bailingOutSides({ round: 2, bailingOut: { a: 1, b: 2 } })).toEqual(["b"]);
		expect(bailingOutSides({ round: 2 })).toEqual([]);
	});

	it("raises the rulesVersion of every entry whose rules changed, so owned copies take them (syncRules)", () => {
		// The versions before M76: each changed entry must be above its own.
		const before = {
			"feats/bail-out": 3, "feats/one-hand-on-the-wheel": 3, "feats/mount-up": 3, "feats/simulator-jockey": 3,
			"classes/wheelman": 9, "classes/scout": 9, "classes/pointman": 8, "classes/schemer": 7
		};
		const packs = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
		for (const [file, version] of Object.entries(before)) {
			const doc = JSON.parse(readFileSync(`${packs}${file}.json`, "utf8"));
			expect(doc.system.rulesVersion, file).toBeGreaterThan(version);
		}
	});
});
