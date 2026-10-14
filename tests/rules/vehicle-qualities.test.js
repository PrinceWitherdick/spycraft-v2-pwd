import { describe, expect, it } from "vitest";
import { parseQualities } from "../../module/rules/gear-codes.js";
import {
	aboardRules,
	capitalScaleBlocks,
	confusedByCountermeasures,
	flammableFire,
	hostModifiers,
	warheadHit
} from "../../module/rules/vehicle-qualities.js";

const q = (text) => parseQualities(text);

describe("vehicle qualities (p294–297)", () => {
	it("confuse thermal- and radar-guided missiles only in the round chaff and flares go out", () => {
		expect(confusedByCountermeasures("radar", "c:2", "c:2")).toBe(true);
		expect(confusedByCountermeasures("infrared", "c:2", "c:2")).toBe(true);
		expect(confusedByCountermeasures("gps", "c:2", "c:2")).toBe(false);
		expect(confusedByCountermeasures("radar", "c:1", "c:2")).toBe(false);
		expect(confusedByCountermeasures("radar", "", "")).toBe(false);
	});

	it("let reactive armor answer only a tactical weapon's HE or HEAT warhead", () => {
		expect(warheadHit("rocketLauncher", "standard", ["explosive"])).toBe(true);
		expect(warheadHit("grenadeLauncher", "heat", ["lethal"])).toBe(true);
		expect(warheadHit("grenadeLauncher", "smoke", ["explosive"])).toBe(false);
		expect(warheadHit("assaultRifle", "highExplosive", ["explosive"])).toBe(false);
	});

	it("double fire on a flammable vehicle and cost its save 5", () => {
		expect(flammableFire(q("FLM"), "fire")).toEqual({ scale: 2, save: -5 });
		expect(flammableFire(q("FLM"), "lethal")).toEqual({ scale: 1, save: 0 });
		expect(flammableFire([], "fire")).toEqual({ scale: 1, save: 0 });
	});

	it("keep unarmed, melee and firearm criticals off a capital-scale vehicle", () => {
		expect(capitalScaleBlocks(q("CAP"), "firearm")).toBe(true);
		expect(capitalScaleBlocks(q("CAP"), "explosive")).toBe(false);
		expect(capitalScaleBlocks([], "firearm")).toBe(false);
	});

	it("cost a drone's weapons 4", () => {
		const drone = { id: "d1", name: "Drone", type: "vehicle", qualityList: q("DRN (radio 4)") };
		expect(hostModifiers(drone)).toEqual([{ label: "feat", name: "Drone", value: -4, ref: "gear:d1/drone" }]);
		expect(hostModifiers({ ...drone, qualityList: [] })).toEqual([]);
		expect(hostModifiers({ ...drone, type: "weapon" })).toEqual([]);
		expect(hostModifiers(null)).toEqual([]);
	});

	it("give the people aboard their rules", () => {
		const qualities = q("CMF (forest), EJS, HOT, LUX");
		const driver = aboardRules(qualities, { driver: true, name: "Jet" });
		expect(driver.map((rule) => rule.id)).toEqual(["vehicle-CMF", "vehicle-EJS", "vehicle-HOT", "vehicle-LUX"]);
		expect(driver[0].text).toContain("forest");
		expect(driver[1]).toMatchObject({ roll: "save", value: 6, when: { save: "reflex" } });
		// Anyone aboard may be crew, so ejection seats and hot are asked of them too; camouflage is the driver's.
		expect(aboardRules(qualities, { driver: false, name: "Jet" }).map((rule) => rule.id)).toEqual(["vehicle-EJS", "vehicle-HOT", "vehicle-LUX"]);
	});
});
