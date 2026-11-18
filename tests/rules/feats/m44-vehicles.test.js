import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilitySource, derivedModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { DC_TABLES, readTable } from "../../../module/rules/dc-tables.js";
import { crisisDc, crisisPrompts, roomFor, situationModifiers } from "../../../module/rules/conflicts.js";
import {
	FAMILIAR_ACTIONS, calledPenalty, crewEffects, drivingFacts, easedRoom, familiarWith, familiarize, greatEscape,
	halvedPenalty, lockedOptions, otherStrategyOpen, photoFinished, rideOnConditions, soupCounts, soupProblems, soupedNumbers
} from "../../../module/rules/vehicle-feats.js";
import { asked, effectsOf, rulesOf, total } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));

/**
 * A class ability's rules, as a character holding it would have them.
 * @param {string} cls The class's file name.
 * @param {string} name The ability's name.
 * @param {object} [held]
 * @returns {object[]}
 */
function abilityRules(cls, name, { numeral = 1, classLevel = 1, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(`${CLASSES}${cls}.json`, "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options: [], numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

const car = drivingFacts({ vehicleType: "standardGround", moving: true });
const parked = drivingFacts({ vehicleType: "standardGround", moving: false });
const boat = drivingFacts({ vehicleType: "standardWater", moving: true });
const horse = drivingFacts({ vehicleType: "mount", moving: true });
const jet = drivingFacts({ vehicleType: "performanceAir", moving: true });
const MANEUVER = "maneuverVehicle";
const crisis = (driving) => ({ skill: "drive", check: MANEUVER, conflict: { type: "chase", role: "prey", prompt: "crisis" }, driving });

describe("what a character operates (the driving condition, p194)", () => {
	it("reads the category, the movement and whether it's moving", () => {
		expect(car).toEqual({ type: "standardGround", movement: "ground", moving: true });
		expect(horse.movement).toBe("ground");
		expect(drivingFacts(null)).toBeNull();
	});

	it("matches anything, nothing, a category, a movement or a moving vehicle", () => {
		expect(matchWhen({ driving: true }, { driving: car })).toBe(true);
		expect(matchWhen({ driving: true }, { driving: null })).toBe(false);
		expect(matchWhen({ driving: false }, { driving: null })).toBe(true);
		expect(matchWhen({ driving: "water" }, { driving: boat })).toBe(true);
		expect(matchWhen({ driving: ["personalGround", "standardGround"] }, { driving: car })).toBe(true);
		expect(matchWhen({ driving: ["personalGround", "standardGround"] }, { driving: horse })).toBe(false);
		expect(matchWhen({ driving: "moving" }, { driving: parked })).toBe(false);
		expect(matchWhen({ driving: true }, {})).toBeUndefined();
	});

	it("knows a check outside any conflict isn't a conflict check", () => {
		expect(matchWhen({ conflict: "chase" }, { conflict: null })).toBe(false);
		expect(matchWhen({ conflictPrompt: "crisis" }, { conflict: null })).toBe(false);
		expect(matchWhen({ conflictPrompt: "crisis" }, { conflict: { type: "chase", prompt: "" } })).toBe(false);
		expect(matchWhen({ conflictPrompt: "crisis" }, { conflict: { type: "chase", prompt: "crisis" } })).toBe(true);
	});
});

describe("Maneuvering Room eased (Dash, Lane Dancer, Mount Up, Wave Runner, Wind Rider, p194–195)", () => {
	it("reads tight as close and close as open, and leaves crowded and open", () => {
		expect(easedRoom("tight")).toBe("close");
		expect(easedRoom("close")).toBe("open");
		expect(easedRoom("crowded")).toBe("crowded");
		const chase = { setup: { room: "tight" }, roomEase: { prey: true } };
		expect([roomFor(chase, "predator"), roomFor(chase, "prey")]).toEqual(["tight", "close"]);
	});

	it("lowers the eased role's Crisis DC and raises its top MPH bonus", () => {
		const chase = { type: "chase", predator: "a", setup: { room: "tight" }, sides: { a: { stats: { top: 50 } }, b: { stats: { top: 90 } } } };
		const eased = { ...chase, roomEase: { prey: true } };
		expect(crisisDc(chase, "prey", {})).toBe(40);
		expect(crisisDc(eased, "prey", {})).toBe(20);
		expect(crisisPrompts(eased, "predator", 1, {}).map((prompt) => prompt.dc)).toEqual([40, 20]);
		expect(situationModifiers(chase, "prey")).toEqual([]);
		expect(situationModifiers(eased, "prey")).toEqual([{ label: "topSpeed", value: 4, error: 0 }]);
	});

	it("eases the room in a chase at the controls of the feat's vehicles only", () => {
		const lane = rulesOf(["lane-dancer"]);
		const inChase = (driving) => effectsOf(lane, "actor", { conflict: { type: "chase", role: "prey" }, driving });
		expect(inChase(car).roomEase).toBe(true);
		expect(inChase(jet).roomEase).toBeUndefined();
		expect(effectsOf(rulesOf(["wind-rider"]), "actor", { conflict: { type: "chase" }, driving: jet }).roomEase).toBe(true);
		expect(effectsOf(rulesOf(["wave-runner"]), "actor", { conflict: { type: "chase" }, driving: boat }).roomEase).toBe(true);
		expect(effectsOf(rulesOf(["mount-up"]), "actor", { conflict: { type: "chase" }, driving: horse }).roomEase).toBe(true);
		expect(effectsOf(rulesOf(["dash"]), "actor", { conflict: { type: "chase" }, driving: null }).roomEase).toBe(true);
		expect(effectsOf(rulesOf(["dash"]), "actor", { conflict: { type: "chase" }, driving: car }).roomEase).toBeUndefined();
	});

	it("gives +2 synergy to a Crisis's checks in a chase", () => {
		expect(total(rulesOf(["lane-dancer"]), "skill", crisis(car))).toBe(2);
		expect(total(rulesOf(["lane-dancer"]), "skill", { ...crisis(car), conflict: { type: "chase", prompt: "" } })).toBe(0);
		expect(total(rulesOf(["wave-runner"]), "skill", crisis(boat))).toBe(2);
		expect(total(rulesOf(["dash"]), "skill", { ...crisis(null), skill: "athletics", check: "maneuverFoot" })).toBe(2);
		expect(rulesOf(["mount-up"]).find((rule) => rule.id === "crisis").type).toBe("synergy");
	});

	it("reads the Maneuver table's tight room as close outside a chase too", () => {
		const effects = effectsOf(rulesOf(["lane-dancer"]), "check", { skill: "drive", check: MANEUVER, driving: car });
		const picks = [{ group: "room", row: "tight" }];
		const reading = readTable(DC_TABLES.maneuver, picks, { changes: effects.tableRows });
		expect(readTable(DC_TABLES.maneuver, picks).dc).toBe(40);
		expect(reading.dcShift).toBe(-20);
		expect(reading.picks).toEqual(picks);
		expect(reading.dc).toBe(20);
		expect(reading.error).toBe(1);
		expect(effectsOf(rulesOf(["lane-dancer"]), "check", { skill: "drive", check: MANEUVER, driving: jet }).tableRows).toBeUndefined();
	});
});

describe("the Maneuver table's rows (Get Radical!, Need for Speed, p194)", () => {
	const effects = (feat, check = MANEUVER) => effectsOf(rulesOf([feat]), "check", { skill: "drive", check }).tableRows;

	it("takes 5 off a stunt's DC and 1 off its error range", () => {
		const picks = [{ group: "room", row: "open" }, { group: "stunt", row: "moderate" }];
		const before = readTable(DC_TABLES.maneuver, picks);
		const reading = readTable(DC_TABLES.maneuver, picks, { changes: effects("get-radical") });
		expect([before.dc, before.error]).toEqual([25, 1]);
		expect([reading.dc, reading.error, reading.dcShift]).toEqual([20, 0, -5]);
		expect(readTable(DC_TABLES.maneuver, [{ group: "room", row: "open" }], { changes: effects("get-radical") }).dcShift).toBe(0);
	});

	it("drops the penalty for going faster than half the top MPH", () => {
		const picks = [{ group: "room", row: "close" }, { group: "speed", row: "overHalf" }];
		expect(readTable(DC_TABLES.maneuver, picks).dc).toBe(25);
		expect(readTable(DC_TABLES.maneuver, picks, { changes: effects("need-for-speed") }).dc).toBe(20);
		expect(effects("need-for-speed", "maneuverFoot")).toBeUndefined();
	});

	it("leaves other tables alone", () => {
		const picks = [{ group: "room", row: "tight" }, { group: "stunt", row: "minor" }];
		const elsewhere = effects("get-radical").map((change) => ({ ...change, table: "communication" }));
		expect(readTable(DC_TABLES.maneuver, picks, { changes: elsewhere })).toEqual(readTable(DC_TABLES.maneuver, picks));
	});
});

describe("the vehicle a character operates or rides in (Demolition Derby, Duct Tape and Bubblegum, Get Radical!, p194)", () => {
	it("adds the driver's Damage save bonus to the best one aboard, once", () => {
		const derby = effectsOf(rulesOf(["demolition-derby"]), "actor", {});
		const tape = (ranks) => effectsOf(rulesOf(["duct-tape-and-bubblegum"], { context: { ranks: { mechanics: ranks } } }), "actor", {});
		expect(tape(7).aboardSave).toBe(4);
		expect(crewEffects(derby)).toEqual({ save: 2, cuts: { collision: { perDie: 1 }, falling: { half: false } } });
		expect(crewEffects({ ...derby, ...tape(5) }, [tape(9), tape(2)]).save).toBe(2 + 5);
		expect(crewEffects(null, [tape(3)]).save).toBe(2);
		expect(crewEffects(effectsOf(rulesOf(["get-radical"]), "actor", {})).cuts.falling.half).toBe(true);
	});
});

describe("Death Ride (p194)", () => {
	const rules = rulesOf(["death-ride"], { context: { featCount: { chase: 4 } } });

	it("gives DR equal to the Chase feats at the controls", () => {
		expect(derivedModifiers(rules, { driving: parked })).toEqual({ drMelee: 4, drRanged: 4 });
		expect(derivedModifiers(rules, { driving: null })).toEqual({});
	});

	it("keeps the driver going below 0 wounds while it moves, until −Con", () => {
		expect(ruleEffects(rules, "actor", { driving: car }).effects.rideOn).toBe(true);
		expect(ruleEffects(rules, "actor", { driving: parked }).effects.rideOn).toBeUndefined();
		expect(rideOnConditions(["fatigued", "dying"], -5, 16)).toEqual(["fatigued"]);
		expect(rideOnConditions(["fatigued", "dead"], -12, 16)).toEqual(["fatigued"]);
		expect(rideOnConditions(["fatigued", "dead"], -16, 16)).toEqual(["fatigued", "dead"]);
		expect(rideOnConditions(["unconscious"], 0, 15)).toEqual([]);
	});
});

describe("Professional Driver, Simulator Jockey and Wave Runner (p195)", () => {
	const ranks = { impress: 12, acrobatics: 6, drive: 16 };

	it("lends Impress to Maneuver checks, and Acrobatics or Drive to Impress when the target sees the vehicle", () => {
		const rules = rulesOf(["professional-driver-closed-course"], { context: { ranks } });
		expect(total(rules, "skill", { skill: "drive", check: MANEUVER })).toBe(2);
		expect(total(rules, "skill", { skill: "athletics", check: "maneuverFoot" })).toBe(2);
		expect(asked(rules, "skill", { skill: "impress", check: "" })).toEqual(["The target can see you and your vehicle"]);
		expect(rules.find((rule) => rule.id === "impress").value).toBe(3);
	});

	it("takes no drone penalty and holds breath longer", () => {
		expect(effectsOf(rulesOf(["simulator-jockey"]), "actor", {}).droneControl).toBe(true);
		expect(effectsOf(rulesOf(["wave-runner"], { context: { featCount: { chase: 5 } } }), "actor", {}).breathCon).toBe(5);
	});
});

describe("chase and conflict moves (p39, p41, p70, p195)", () => {
	const options = [
		{ strategy: { key: "ram" }, met: true },
		{ strategy: { key: "weave" }, met: false },
		{ strategy: { key: "clip" }, met: true }
	];

	it("holds a side to last round's Strategy, or bars it", () => {
		expect(lockedOptions(options, "same", "weave").map((option) => option.met)).toEqual([false, true, false]);
		expect(lockedOptions(options, "different", "ram").map((option) => option.met)).toEqual([false, false, true]);
		expect(lockedOptions(options, "same", "stunt")).toBe(options);
		expect(lockedOptions(options, null, "ram")).toBe(options);
		expect(otherStrategyOpen(options, "ram")).toBe(true);
		expect(otherStrategyOpen(options.slice(0, 2), "ram")).toBe(false);
	});

	it("penalizes a right call by the caller's Chase feats", () => {
		expect(calledPenalty({ strategy: "ram", value: 3 }, "ram")).toBe(-3);
		expect(calledPenalty({ strategy: "ram", value: 3 }, "clip")).toBe(0);
		expect(calledPenalty(null, "ram")).toBe(0);
	});

	it("lowers every rating by 2 in a Photo Finish", () => {
		expect(photoFinished({ acceleration: 4, turning: 1, top: 90 })).toEqual({ acceleration: 2, turning: -1, top: 90 });
		expect(photoFinished({ acceleration: null, turning: null })).toEqual({ acceleration: null, turning: null });
	});

	it("lets a Prey with The Great Escape get away by winning a round by 4", () => {
		const rules = abilityRules("intruder", "The Great Escape", { classLevel: 14 });
		const effects = (role) => ruleEffects(rules, "actor", { conflict: { type: "chase", role } }).effects;
		expect(effects("prey").preyEscape).toBe(4);
		expect(effects("predator").preyEscape).toBeUndefined();
		expect(greatEscape(4, 4)).toBe(true);
		expect(greatEscape(3, 4)).toBe(false);
		expect(greatEscape(9, undefined)).toBe(false);
	});

	it("writes the moves as sheet actions", () => {
		const moves = [
			[rulesOf(["driving-instincts"], { context: { featCount: { chase: 3 } } }), "call"],
			[rulesOf(["photo-finish"]), "photoFinish"],
			[abilityRules("hacker", "Ghost in the Machine"), "lock"],
			[abilityRules("con-artist", "Shortest Way to the Heart"), "change"]
		];
		for (const [rules, move] of moves) {
			const action = rules.find((rule) => rule.kind === "action");
			expect(action.conflictMove).toBe(move);
			expect(ruleProblems(action)).toEqual([]);
		}
		expect(moves[0][0][0].value).toBe(3);
	});
});

describe("It's All Relative (p83)", () => {
	it("halves the untrained penalty, rounded down", () => {
		expect(halvedPenalty(-6)).toBe(-3);
		expect(halvedPenalty(-5)).toBe(-2);
		expect(halvedPenalty(0)).toBe(0);
	});

	it("counts 3 full actions with one vehicle in one mission", () => {
		let records = [];
		for (let index = 1; index <= FAMILIAR_ACTIONS; index++) ({ records } = familiarize(records, "car", "4"));
		expect(familiarWith(records, "car", "4")).toBe(true);
		expect(familiarWith(records, "car", "5")).toBe(false);
		expect(familiarWith(familiarize(records, "boat", "5").records, "car", "4")).toBe(false);
		expect(familiarize(records, "car", "4").count).toBe(FAMILIAR_ACTIONS);
	});

	it("is an action taking a full action", () => {
		const action = abilityRules("stuntman", "It's All Relative").find((rule) => rule.kind === "action");
		expect([action.time, action.familiarize]).toEqual(["full", true]);
	});
});

describe("Soup Her Up (p54)", () => {
	it("allows the class level in all, and half a vehicle's on one statistic", () => {
		const counts = soupCounts({ acceleration: 2, turning: 2, top: "1", save: -3 });
		expect(counts).toEqual({ acceleration: 2, turning: 2, defense: 0, save: 0, top: 1 });
		expect(soupProblems(counts, { classLevel: 14 })).toEqual([]);
		expect(soupProblems(counts, { classLevel: 14, elsewhere: 10 })).toEqual(["tooMany"]);
		expect(soupProblems(soupCounts({ acceleration: 3, turning: 2 }), { classLevel: 14 })).toEqual(["lopsided"]);
		expect(soupProblems(soupCounts({ defense: 1 }), { classLevel: 14 })).toEqual(["lopsided"]);
	});

	it("raises the numbers, top MPH by a tenth (rounded up) each", () => {
		expect(soupedNumbers({ acceleration: 3, turning: 2, defense: 7, save: 10, top: 115 }, soupCounts({ acceleration: 1, defense: 1, top: 2 })))
			.toEqual({ acceleration: 4, turning: 2, defense: 8, save: 10, top: 115 + 24 });
	});

	it("takes the class level as its limit", () => {
		const action = abilityRules("wheelman", "Soup Her Up", { classLevel: 16 }).find((rule) => rule.kind === "action");
		expect([action.soupUp, action.value]).toEqual([true, 16]);
	});
});
