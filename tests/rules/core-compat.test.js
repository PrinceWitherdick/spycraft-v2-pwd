/**
 * module/rules/core-compat.js: core-version glue, no book page (M211), except the expiry of round durations, which
 * follows p348 ("Full-Round Effects"). The cone's squares are tested with coneRing in tests/rules/areas.test.js.
 */
import { describe, expect, it } from "vitest";
import {
	chatModeFor, deletionKey, dueAtTurnStart, dueByTime, durationOf, durationSeconds, fromV13Duration, fromV13Shape,
	lengthenedDuration, replacementKey, roundsElapsed, startWithIds, toV13Duration, toV13RegionData
} from "../../module/rules/core-compat.js";

describe("v13's key spellings", () => {
	it("prefixes the leaf", () => {
		expect(deletionKey("flags.s.draft")).toBe("flags.s.-=draft");
		expect(deletionKey("draft")).toBe("-=draft");
		expect(replacementKey("system")).toBe("==system");
		expect(replacementKey("flags.s.disguise")).toBe("flags.s.==disguise");
	});
});

describe("durations both ways", () => {
	const start = { time: 100, combat: "f1", combatant: "c1", initiative: 15, round: 2, turn: 3 };

	it("writes v14's duration in v13's fields", () => {
		expect(toV13Duration(durationOf(3), start)).toEqual({ seconds: null, rounds: 3, turns: null, startTime: 100, combat: "f1", startRound: 2, startTurn: 3 });
		expect(toV13Duration(durationOf(10, "minutes"), null)).toMatchObject({ seconds: 600, rounds: null, startTime: null });
		expect(toV13Duration(durationOf(2, "hours"))).toMatchObject({ seconds: 7200 });
		expect(toV13Duration(durationOf(null), start)).toMatchObject({ seconds: null, rounds: null, turns: null });
	});

	it("reads v13's back, with what's left, and round-trips", () => {
		const rounds = fromV13Duration(toV13Duration(durationOf(3), start), { start, worldTime: 106, roundTime: 6, combat: { id: "f1", round: 3 } });
		expect(rounds).toEqual({ value: 3, units: "rounds", expiry: "turnStart", remaining: 2, secondsRemaining: 12 });
		const minutes = fromV13Duration(toV13Duration(durationOf(10, "minutes"), { time: 0 }), { worldTime: 60 });
		expect(minutes).toEqual({ value: 10, units: "minutes", expiry: null, remaining: 9, secondsRemaining: 540 });
		expect(fromV13Duration({ seconds: 90, startTime: 0 }, { worldTime: 0 })).toMatchObject({ value: 90, units: "seconds" });
		expect(fromV13Duration({ seconds: 7200 }, {})).toMatchObject({ value: 2, units: "hours" });
		expect(fromV13Duration({}, {})).toEqual({ value: null, units: "seconds", expiry: null, remaining: null, secondsRemaining: null });
		for (const [value, units] of [[1, "rounds"], [4, "rounds"], [5, "minutes"], [3, "hours"], [2, "days"]]) {
			const back = fromV13Duration(toV13Duration(durationOf(value, units), { time: 0 }), { worldTime: 0 });
			expect([back.value, back.units]).toEqual([value, units]);
		}
	});

	it("counts a rounds effect by the clock outside the fight it began in", () => {
		const outside = fromV13Duration({ rounds: 3, startTime: 100 }, { start: { time: 100, combat: null }, worldTime: 112, roundTime: 6 });
		expect(outside.remaining).toBe(1);
		// Begun in another fight, or one that's over: the clock too.
		expect(fromV13Duration({ rounds: 3 }, { start: { time: 100, combat: "old", round: 1 }, worldTime: 100, roundTime: 6, combat: { id: "f1", round: 9 } }).remaining).toBe(3);
		expect(fromV13Duration({ rounds: 2 }, { start: { time: null }, roundTime: 0 }).remaining).toBe(2);
	});

	it("reads a start's fight and combatant as ids, as v14's documents or as ids (F-172)", () => {
		const combat = { id: "f1", round: 4 };
		const read = startWithIds({ time: 100, combat, combatant: { id: "c1" }, initiative: 15, round: 2, turn: 3 });
		expect(read).toEqual(start);
		expect(startWithIds(start)).toEqual(start);
		// A fight that's gone reads as none, so the clock counts it.
		expect(startWithIds({ time: 5, combat: null, combatant: null })).toMatchObject({ time: 5, combat: null, combatant: null, round: null });
		expect(startWithIds({ time: 5, combat: "" }).combat).toBeNull();
		expect(startWithIds(null)).toBeNull();
	});

	it("measures a length in seconds", () => {
		expect(durationSeconds(durationOf(2), 6)).toBe(12);
		expect(durationSeconds(durationOf(2), 0)).toBeNull();
		expect(durationSeconds(durationOf(3, "minutes"), 6)).toBe(180);
		expect(durationSeconds(durationOf(null), 6)).toBeNull();
	});
});

describe("a duration made longer (an interrupted Concentration check's round, p103)", () => {
	it("adds rounds to rounds, and their seconds to a length of time", () => {
		expect(lengthenedDuration({ value: 10, units: "rounds" }, 1, 6)).toEqual({ value: 11, units: "rounds" });
		expect(lengthenedDuration({ value: 4, units: "hours" }, 1, 6)).toEqual({ value: 14406, units: "seconds" });
		expect(lengthenedDuration({ value: 60, units: "seconds" }, 2, 6)).toEqual({ value: 72, units: "seconds" });
	});

	it("leaves a duration with no end, or a round with no length, as it is", () => {
		expect(lengthenedDuration({ value: null, units: "seconds" }, 1, 6)).toBeNull();
		expect(lengthenedDuration({ value: 4, units: "hours" }, 1, 0)).toBeNull();
		expect(lengthenedDuration({ value: 10, units: "rounds" }, 0, 6)).toBeNull();
	});
});

describe("expiry (p348)", () => {
	const start = { time: 100, combat: "f1", combatant: "shooter", round: 2 };

	it("counts rounds from the start's round, never below none", () => {
		expect(roundsElapsed(start, 4)).toBe(2);
		expect(roundsElapsed(start, 1)).toBe(0);
		expect(roundsElapsed(null, 3)).toBe(3);
	});

	it("is due at the start of the prompter's count, that many rounds on", () => {
		const effect = { value: 2, start };
		expect(dueAtTurnStart(effect, { round: 4, combatantId: "shooter" })).toBe(true);
		expect(dueAtTurnStart(effect, { round: 3, combatantId: "shooter" })).toBe(false);
		// The bearer's own turn doesn't end it: only the prompter's does.
		expect(dueAtTurnStart(effect, { round: 4, combatantId: "target" })).toBe(false);
		// A late turn still ends it: the count is the combatant's, whatever its place in the order.
		expect(dueAtTurnStart(effect, { round: 6, combatantId: "shooter" })).toBe(true);
		expect(dueAtTurnStart({ value: null, start }, { round: 9, combatantId: "shooter" })).toBe(false);
		expect(dueAtTurnStart({ value: 1, start: { round: 1 } }, { round: 9, combatantId: "shooter" })).toBe(false);
	});

	it("is due by the clock outside a fight, or for minutes", () => {
		expect(dueByTime({ value: 3, units: "rounds", start: { time: 100 } }, 118, 6)).toBe(true);
		expect(dueByTime({ value: 3, units: "rounds", start: { time: 100 } }, 117, 6)).toBe(false);
		expect(dueByTime({ value: 3, units: "rounds", start: { time: 100 } }, 1e9, 0)).toBe(false);
		expect(dueByTime({ value: 2, units: "minutes", start: { time: 0 } }, 120, 6)).toBe(true);
		expect(dueByTime({ value: 2, units: "minutes", start: null }, 120, 6)).toBe(false);
	});
});

describe("chat modes", () => {
	it("names a mode in either core's spelling", () => {
		expect(chatModeFor("public", 13)).toBe("publicroll");
		expect(chatModeFor("self", 13)).toBe("selfroll");
		expect(chatModeFor("blindroll", 13)).toBe("blindroll");
		expect(chatModeFor("gmroll", 14)).toBe("gm");
		expect(chatModeFor("ic", 14)).toBe("ic");
		expect(chatModeFor(undefined, 13)).toBeUndefined();
	});
});

describe("Region shapes", () => {
	it("moves polygon origins into the flags and back", () => {
		const data = { shapes: [{ type: "circle", x: 1, y: 2, radius: 3 }, { type: "polygon", points: [0, 0, 1, 0, 1, 1], origin: { x: 1, y: 1 } }], displayMeasurements: true };
		const v13 = toV13RegionData(data, "s");
		expect(v13).not.toHaveProperty("displayMeasurements");
		expect(v13.shapes[1]).not.toHaveProperty("origin");
		expect(v13.flags.s.shapes).toEqual([{}, { origin: { x: 1, y: 1 } }]);
		expect(fromV13Shape(v13.shapes[1], v13.flags.s, 1)).toEqual(data.shapes[1]);
		expect(fromV13Shape(v13.shapes[0], v13.flags.s, 0)).toBe(v13.shapes[0]);
		// Shapes with no origin to keep leave the flags alone, so an update's dotted flag keys beside them stand.
		const squares = toV13RegionData({ shapes: [{ type: "rectangle", x: 0, y: 0, width: 1, height: 1 }], "flags.s.fire": 1 }, "s");
		expect(squares).toEqual({ shapes: [{ type: "rectangle", x: 0, y: 0, width: 1, height: 1 }], "flags.s.fire": 1 });
		// An update without shapes only loses the measurements.
		expect(toV13RegionData({ name: "x", displayMeasurements: false }, "s")).toEqual({ name: "x" });
	});
});
