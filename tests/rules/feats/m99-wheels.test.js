/**
 * M99: spare keys and long jumps. A vehicle's jump and Get Radical!'s longer one (p127, p194), It's All Relative's
 * eased focus (p83) and Spare Keys (p54). Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assembleCheck, focusRanks } from "../../../module/rules/checks.js";
import { DC_TABLES, readTable } from "../../../module/rules/dc-tables.js";
import { abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { FRESH_VEHICLE, jumpRow, replacementData, swapFamiliar, vehicleJumpFeet } from "../../../module/rules/wheels.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const classDoc = (file) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8"));

/**
 * A class ability's rules, as a character holding it would have them.
 * @param {string} file
 * @param {string} name
 * @param {string[]} [options]
 */
function abilityRules(file, name, options = []) {
	const definition = classDoc(file).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral: 1, classLevel: 10, gained: 1, cell: {}, optionCount: {} })], {});
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note");

describe("M99 the packs: no notes left", () => {
	it("leaves Get Radical!, It's All Relative and Spare Keys no note, and every rule passes", () => {
		const radical = rulesOf(["get-radical"]);
		expect(notes(radical)).toEqual([]);
		expect(effectsOf(radical, "actor", {}).vehicleJumpBonus).toBe(50);
		const relative = abilityRules("stuntman", "It's All Relative");
		expect(notes(relative)).toEqual([]);
		const keys = abilityRules("wheelman", "Drivers Only", ["spareKeys"]);
		expect(notes(keys)).toEqual([]);
		const action = keys.find((rule) => rule.key === "spareKeys");
		expect(action).toMatchObject({ kind: "action", spareKeys: true, uses: { per: "mission", max: 1 } });
		for (const rule of [...radical, ...relative, action]) expect(ruleProblems(rule, { options: ["spareKeys"] }), rule.id).toEqual([]);
		// Trade-In is still the GC's.
		expect(notes(abilityRules("wheelman", "Drivers Only", ["tradeIn"])).map((rule) => rule.id)).toEqual(["tradeIn"]);
	});
});

describe("M99 jumping a vehicle (p127, p194)", () => {
	it("reads Table 2.28's jump rows as moderate stunts, and Get Radical! eases them as any stunt", () => {
		const picks = [{ group: "room", row: "open" }, { group: "stunt", row: "jumpStraight" }];
		expect(readTable(DC_TABLES.maneuver, picks)).toMatchObject({ dc: 25, error: 1 });
		const changes = effectsOf(rulesOf(["get-radical"]), "check", { check: "maneuverVehicle" }).tableRows;
		expect(readTable(DC_TABLES.maneuver, picks, { changes })).toMatchObject({ dc: 20, error: 0 });
		expect(jumpRow(picks)).toBe("jumpStraight");
		expect(jumpRow([{ group: "stunt", row: "moderate" }])).toBeNull();
		expect(jumpRow(null)).toBeNull();
	});

	it("clears 1/5 Speed plus 1/10 a 3 over the DC after a straight round, else 1/10 plus 1/10 a 5 over (rounded up)", () => {
		expect(vehicleJumpFeet({ speed: 60, straight: true, margin: 0 })).toBe(12);
		expect(vehicleJumpFeet({ speed: 60, straight: true, margin: 7 })).toBe(24);
		expect(vehicleJumpFeet({ speed: 55, straight: true, margin: 3 })).toBe(11 + 6);
		expect(vehicleJumpFeet({ speed: 60, straight: false, margin: 4 })).toBe(6);
		expect(vehicleJumpFeet({ speed: 60, straight: false, margin: 10 })).toBe(18);
		expect(vehicleJumpFeet({ speed: 0, straight: true, margin: 5 })).toBe(0);
		expect(vehicleJumpFeet({ speed: 60, straight: true, margin: -1 })).toBe(0);
	});

	it("clears 50% more with Get Radical!, rounded up", () => {
		expect(vehicleJumpFeet({ speed: 60, straight: true, margin: 0, bonus: 50 })).toBe(18);
		expect(vehicleJumpFeet({ speed: 55, straight: false, margin: 0, bonus: 50 })).toBe(9);
	});
});

describe("M99 It's All Relative's other costs (p83)", () => {
	it("halves the ranks a missing focus loses, rounded down", () => {
		expect(focusRanks(7, false)).toEqual({ ranks: 3, untrained: true });
		expect(focusRanks(7, false, { eased: true })).toEqual({ ranks: 5, untrained: true, eased: true });
		expect(focusRanks(1, false, { eased: true })).toEqual({ ranks: 1, untrained: true, eased: true });
		expect(focusRanks(0, false, { eased: true })).toEqual({ ranks: 0, untrained: true });
		expect(focusRanks(7, true, { eased: true })).toEqual({ ranks: 7, untrained: false });
	});

	it("halves the error range a missing focus adds, and not 0 ranks' own", () => {
		const check = (ranks, focusEase) => assembleCheck({
			skill: { ranks, focusSkill: true, resultCap: 30 }, attributeMod: 0, choices: { hasFocus: false, focusEase }
		});
		expect([check(6, false).error, check(6, true).error]).toEqual([3, 2]);
		expect([check(6, false).bonus, check(6, true).bonus]).toEqual([3, 5]);
		expect(check(0, true).error).toBe(3);
		expect(ruleEffects([{ id: "e", kind: "effect", key: "focusEase", value: true, when: { check: ["maneuverVehicle"] } }], "check",
			{ check: "maneuverVehicle" }).effects.focusEase).toBe(true);
	});
});

describe("M99 Spare Keys (p54)", () => {
	it("makes the replacement as the vehicle was made: no one aboard, no harm, its upgrades intact, no system flags", () => {
		const lost = {
			_id: "abc", name: "Sedan", type: "vehicle", folder: "f1", sort: 5, _stats: { x: 1 },
			system: { vehicleType: "standardGround", driver: "Actor.a", occupants: ["Actor.b"], moving: true, speed: 80, fuelUsed: 30,
				failedSaves: 2, harm: { ...FRESH_VEHICLE.harm, engine: 2, rotors: true }, onFire: true, boost: 2, defense: 9 },
			// An upgrade fitted to it, and a weapon stowed in it as cargo (M121), which isn't part of the vehicle.
			items: [{ _id: "i1", name: "Armor", type: "upgrade", system: { target: "vehicle", condition: "broken" } }, { _id: "i2", name: "Gun", type: "weapon", system: {} }],
			effects: [{ _id: "e1" }],
			flags: { spycraft: { soupedUp: { by: "Actor.a" } }, core: { sheetClass: "x" } }
		};
		const made = replacementData(lost, "spycraft");
		expect(made).not.toHaveProperty("_id");
		expect(made).not.toHaveProperty("folder");
		expect(made.system).toMatchObject({ vehicleType: "standardGround", defense: 9, driver: "", occupants: [], moving: false, speed: null,
			fuelUsed: 0, failedSaves: 0, onFire: false, boost: 0 });
		expect(made.system.harm).toEqual(FRESH_VEHICLE.harm);
		expect(made.items).toEqual([{ name: "Armor", type: "upgrade", system: { target: "vehicle", condition: "intact" } }]);
		expect(made.effects).toEqual([]);
		expect(made.flags).toEqual({ core: { sheetClass: "x" } });
		// The lost one is left as it was.
		expect(lost.system.harm.engine).toBe(2);
	});

	it("puts the replacement in the lost one's place among the familiar picks, or picks it as a new one", () => {
		const picks = { mission: "3", vehicles: ["Actor.a", "Actor.b"] };
		expect(swapFamiliar(picks, { mission: "3", replaces: "Actor.a", made: "Actor.c", limit: 2 })).toEqual({ mission: "3", vehicles: ["Actor.c", "Actor.b"] });
		expect(swapFamiliar(picks, { mission: "3", replaces: "Actor.x", made: "Actor.c", limit: 2 })).toEqual({ mission: "3", vehicles: ["Actor.b", "Actor.c"] });
		expect(swapFamiliar(picks, { mission: "4", replaces: "Actor.a", made: "Actor.c", limit: 2 })).toEqual({ mission: "4", vehicles: ["Actor.c"] });
	});
});
