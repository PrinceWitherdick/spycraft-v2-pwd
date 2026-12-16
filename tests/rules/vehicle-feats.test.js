import { describe, expect, it } from "vitest";
import {
	EASED_ROOM, FAMILIAR_ACTIONS, FAMILIAR_FLAG, PHOTO_FINISH, SOUPED_FLAG, SOUP_STATS,
	calledPenalty, crewEffects, drivingFacts, easedRoom, familiarWith, familiarize, greatEscape, halvedPenalty, lockedOptions,
	otherStrategyOpen, photoFinished, rideOnConditions, soupCounts, soupMinutes, soupProblems, soupTotal, soupedNumbers
} from "../../module/rules/vehicle-feats.js";

// Unit tests of module/rules/vehicle-feats.js's pure functions. tests/rules/feats/m44-vehicles.test.js covers them
// through the Chase feats and class abilities that produce their effects; these pin the arithmetic, the bounds and the
// empty inputs directly.

/** A sum with -0 read as 0, for the functions that negate a 0. */
const plain = (value) => value + 0;

describe("constants", () => {
	it("names the flags, the full actions It's All Relative takes (p83) and Photo Finish's cut (p195)", () => {
		expect(FAMILIAR_FLAG).toBe("familiar");
		expect(SOUPED_FLAG).toBe("soupedUp");
		expect(FAMILIAR_ACTIONS).toBe(3);
		expect(PHOTO_FINISH).toBe(2);
	});

	it("lets Soup Her Up raise Acceleration, Turning, Defense, Damage save and top speed (p54)", () => {
		expect(SOUP_STATS).toEqual(["acceleration", "turning", "defense", "save", "top"]);
		expect(Object.isFrozen(SOUP_STATS)).toBe(true);
	});
});

describe("drivingFacts", () => {
	it("is null on foot", () => {
		expect(drivingFacts(null)).toBe(null);
		expect(drivingFacts(undefined)).toBe(null);
	});

	it("reads the category, how it moves and whether it's moving", () => {
		expect(drivingFacts({ vehicleType: "rotaryWing", moving: true })).toEqual({ type: "rotaryWing", movement: "air", moving: true });
		expect(drivingFacts({ vehicleType: "ship", moving: false })).toEqual({ type: "ship", movement: "water", moving: false });
		expect(drivingFacts({ vehicleType: "mount", moving: 1 })).toEqual({ type: "mount", movement: "ground", moving: true });
	});

	it("reads a vehicle without a category as a parked ground vehicle", () => {
		expect(drivingFacts({})).toEqual({ type: "", movement: "ground", moving: false });
	});
});

describe("easedRoom (p194–195)", () => {
	it("reads tight as close and close as open", () => {
		expect(EASED_ROOM).toEqual({ tight: "close", close: "open" });
		expect(easedRoom("tight")).toBe("close");
		expect(easedRoom("close")).toBe("open");
	});

	it("eases a grade one step only", () => {
		expect(easedRoom(easedRoom("tight"))).toBe("open");
	});

	it("leaves crowded, open and anything else as they are", () => {
		expect(easedRoom("crowded")).toBe("crowded");
		expect(easedRoom("open")).toBe("open");
		expect(easedRoom("")).toBe("");
		expect(easedRoom(undefined)).toBe(undefined);
	});
});

describe("crewEffects (Demolition Derby, Duct Tape and Bubblegum, Get Radical!, p194)", () => {
	it("is nothing for a driver and crew without the feats", () => {
		const none = { save: 0, cuts: { collision: { perDie: 0 }, falling: { half: false } } };
		expect(crewEffects(null)).toEqual(none);
		expect(crewEffects(undefined, [])).toEqual(none);
		expect(crewEffects({}, [{}, null])).toEqual(none);
	});

	it("adds the driver's own save bonus to the best one aboard", () => {
		expect(crewEffects({ drivenSave: 2 }).save).toBe(2);
		expect(crewEffects({ drivenSave: 2, aboardSave: 3 }).save).toBe(5);
		expect(crewEffects({ drivenSave: 2 }, [{ aboardSave: 4 }, { aboardSave: 1 }]).save).toBe(6);
	});

	it("counts only one Duct Tape and Bubblegum, the driver's among them", () => {
		expect(crewEffects({ aboardSave: 5 }, [{ aboardSave: 3 }]).save).toBe(5);
		expect(crewEffects({ aboardSave: 2 }, [{ aboardSave: 3 }, { aboardSave: 3 }]).save).toBe(3);
	});

	it("takes the passengers' bonus with no driver at the controls, but not their Demolition Derby", () => {
		expect(crewEffects(null, [{ aboardSave: 3, drivenSave: 2, drivenCollisionCut: 1 }])).toEqual({
			save: 3, cuts: { collision: { perDie: 0 }, falling: { half: false } }
		});
	});

	it("never gives a negative bonus aboard or cut", () => {
		expect(crewEffects({ aboardSave: -2, drivenCollisionCut: -1 }).save).toBe(0);
		expect(crewEffects({ drivenCollisionCut: -1 }).cuts.collision.perDie).toBe(0);
	});

	it("cuts collision damage a die and halves falling damage for the driver's feats", () => {
		expect(crewEffects({ drivenCollisionCut: 1, drivenFallingHalf: true }).cuts)
			.toEqual({ collision: { perDie: 1 }, falling: { half: true } });
	});
});

describe("rideOnConditions (Death Ride, p194)", () => {
	it("keeps the driver conscious and alive at 0 wounds or below", () => {
		expect(rideOnConditions(["unconscious", "dying", "fatigued"], 0, 14)).toEqual(["fatigued"]);
		expect(rideOnConditions(["dying"], -5, 14)).toEqual([]);
	});

	it("kills them once their wounds reach −Con", () => {
		expect(rideOnConditions(["dying"], -13, 14)).toEqual([]);
		expect(rideOnConditions(["dying"], -14, 14)).toEqual(["dead"]);
		expect(rideOnConditions(["dead", "dying"], -20, 14)).toEqual(["dead"]);
	});

	it("reads a Constitution below 0 as 0", () => {
		expect(rideOnConditions([], 0, -3)).toEqual(["dead"]);
		expect(rideOnConditions([], 1, -3)).toEqual([]);
	});

	it("leaves a destroyed character destroyed rather than dead", () => {
		expect(rideOnConditions(["destroyed", "dying"], -20, 10)).toEqual(["destroyed"]);
	});

	it("keeps every other condition in its order", () => {
		expect(rideOnConditions(["stunned", "unconscious", "bleeding"], -2, 12)).toEqual(["stunned", "bleeding"]);
		expect(rideOnConditions([], 5, 12)).toEqual([]);
	});
});

describe("halvedPenalty (It's All Relative, p83)", () => {
	it("halves a penalty, rounded down", () => {
		expect(halvedPenalty(-6)).toBe(-3);
		expect(halvedPenalty(-5)).toBe(-2);
		expect(halvedPenalty(-2)).toBe(-1);
		expect(plain(halvedPenalty(-1))).toBe(0);
	});

	it("leaves 0 and bonuses alone", () => {
		expect(halvedPenalty(0)).toBe(0);
		expect(halvedPenalty(3)).toBe(3);
	});
});

describe("familiarize and familiarWith (It's All Relative, p83)", () => {
	it("counts the full actions spent with a vehicle, up to 3", () => {
		let state = familiarize([], "car", "1");
		expect(state).toEqual({ records: [{ vehicle: "car", mission: "1", count: 1 }], count: 1 });
		state = familiarize(state.records, "car", "1");
		expect(state.count).toBe(2);
		expect(familiarWith(state.records, "car", "1")).toBe(false);
		state = familiarize(state.records, "car", "1");
		expect(state.count).toBe(3);
		expect(familiarWith(state.records, "car", "1")).toBe(true);
		state = familiarize(state.records, "car", "1");
		expect(state.count).toBe(FAMILIAR_ACTIONS);
		expect(state.records).toHaveLength(1);
	});

	it("keeps each vehicle's count apart", () => {
		const records = [{ vehicle: "car", mission: "1", count: 3 }];
		const state = familiarize(records, "boat", "1");
		expect(state.count).toBe(1);
		expect(state.records).toEqual([{ vehicle: "car", mission: "1", count: 3 }, { vehicle: "boat", mission: "1", count: 1 }]);
		expect(familiarWith(state.records, "car", "1")).toBe(true);
		expect(familiarWith(state.records, "boat", "1")).toBe(false);
	});

	it("drops earlier missions' records and starts again", () => {
		const records = [{ vehicle: "car", mission: "1", count: 3 }, { vehicle: "boat", mission: "1", count: 2 }];
		const state = familiarize(records, "car", "2");
		expect(state).toEqual({ records: [{ vehicle: "car", mission: "2", count: 1 }], count: 1 });
		expect(familiarWith(state.records, "car", "1")).toBe(false);
	});

	it("starts from no records", () => {
		expect(familiarize(null, "car", "1").count).toBe(1);
		expect(familiarize(undefined, "car", "1").records).toEqual([{ vehicle: "car", mission: "1", count: 1 }]);
		expect(familiarWith(null, "car", "1")).toBe(false);
		expect(familiarWith([], "car", "1")).toBe(false);
	});

	it("doesn't count another mission's feel", () => {
		expect(familiarWith([{ vehicle: "car", mission: "1", count: 3 }], "car", "2")).toBe(false);
		expect(familiarWith([{ vehicle: "car", mission: "1", count: 5 }], "car", "1")).toBe(true);
	});
});

describe("soupCounts and soupTotal (Soup Her Up, p54)", () => {
	it("reads whole numbers, 0 or more, for every statistic", () => {
		expect(soupCounts({ acceleration: 2.9, turning: "3", defense: -1, save: "x", other: 4 }))
			.toEqual({ acceleration: 2, turning: 3, defense: 0, save: 0, top: 0 });
	});

	it("reads nothing as no improvements", () => {
		const none = { acceleration: 0, turning: 0, defense: 0, save: 0, top: 0 };
		expect(soupCounts()).toEqual(none);
		expect(soupCounts(null)).toEqual(none);
		expect(soupTotal(none)).toBe(0);
		expect(soupTotal(undefined)).toBe(0);
	});

	it("adds every statistic's improvements, and nothing else", () => {
		expect(soupTotal({ acceleration: 1, turning: 2, defense: 3, save: 4, top: 5 })).toBe(15);
		expect(soupTotal({ acceleration: 1, other: 9 })).toBe(1);
	});
});

describe("soupProblems (Soup Her Up, p54)", () => {
	const counts = (raw) => soupCounts(raw);

	it("finds nothing wrong with no improvements", () => {
		expect(soupProblems(counts({}), { classLevel: 14 })).toEqual([]);
	});

	it("allows the class level in all, with the other vehicles' improvements", () => {
		expect(soupProblems(counts({ acceleration: 7, turning: 7 }), { classLevel: 14 })).toEqual([]);
		expect(soupProblems(counts({ acceleration: 4, turning: 4 }), { classLevel: 14, elsewhere: 6 })).toEqual([]);
		expect(soupProblems(counts({ acceleration: 4, turning: 4 }), { classLevel: 14, elsewhere: 7 })).toEqual(["tooMany"]);
		expect(soupProblems(counts({ acceleration: 8, turning: 7 }), { classLevel: 14 })).toEqual(["tooMany", "lopsided"]);
	});

	it("reads a negative count elsewhere as none", () => {
		expect(soupProblems(counts({ acceleration: 7, turning: 7 }), { classLevel: 14, elsewhere: -5 })).toEqual([]);
	});

	it("allows half the vehicle's improvements on one statistic, rounded down", () => {
		expect(soupProblems(counts({ acceleration: 2, turning: 2 }), { classLevel: 14 })).toEqual([]);
		expect(soupProblems(counts({ acceleration: 2, turning: 2, top: 1 }), { classLevel: 14 })).toEqual([]);
		expect(soupProblems(counts({ acceleration: 3, turning: 2 }), { classLevel: 14 })).toEqual(["lopsided"]);
		expect(soupProblems(counts({ save: 2, top: 1 }), { classLevel: 14 })).toEqual(["lopsided"]);
	});

	it("so a lone improvement is always lopsided, as the book's half rounded down is 0", () => {
		for (const key of SOUP_STATS) expect(soupProblems(counts({ [key]: 1 }), { classLevel: 14 })).toEqual(["lopsided"]);
	});
});

describe("soupedNumbers (Soup Her Up, p54)", () => {
	const vehicle = { acceleration: 3, turning: -1, defense: 9, save: 6, top: 115 };

	it("raises Acceleration, Turning, Defense and Damage save by 1 an improvement", () => {
		expect(soupedNumbers(vehicle, soupCounts({ acceleration: 2, turning: 1, defense: 1, save: 3 })))
			.toEqual({ acceleration: 5, turning: 0, defense: 10, save: 9, top: 115 });
	});

	it("raises top speed by a tenth of the printed one, rounded up, an improvement", () => {
		expect(soupedNumbers(vehicle, soupCounts({ top: 1 })).top).toBe(127);
		expect(soupedNumbers(vehicle, soupCounts({ top: 3 })).top).toBe(115 + 36);
		expect(soupedNumbers({ ...vehicle, top: 100 }, soupCounts({ top: 2 })).top).toBe(120);
		expect(soupedNumbers({ ...vehicle, top: 0 }, soupCounts({ top: 2 })).top).toBe(0);
	});

	it("is the printed numbers without improvements", () => {
		expect(soupedNumbers(vehicle, soupCounts())).toEqual(vehicle);
		expect(soupedNumbers(vehicle, {})).toEqual(vehicle);
	});

	it("leaves numbers the vehicle doesn't have missing", () => {
		const none = { acceleration: null, turning: null, defense: null, save: null, top: null };
		expect(soupedNumbers(none, soupCounts({ acceleration: 1, turning: 1, defense: 1, save: 1, top: 1 }))).toEqual(none);
	});
});

describe("lockedOptions and otherStrategyOpen (Ghost in the Machine, p39; Shortest Way to the Heart, p70)", () => {
	const options = [
		{ strategy: { key: "ram" }, met: true },
		{ strategy: { key: "weave" }, met: false },
		{ strategy: { key: "clip" }, met: null }
	];
	const met = (list) => list.map((option) => option.met);

	it("leaves the options alone without a lock, a previous Strategy, or one still among them", () => {
		expect(lockedOptions(options, null, "ram")).toBe(options);
		expect(lockedOptions(options, undefined, "ram")).toBe(options);
		expect(lockedOptions(options, "same", "")).toBe(options);
		expect(lockedOptions(options, "same", undefined)).toBe(options);
		expect(lockedOptions(options, "different", "swapped")).toBe(options);
	});

	it("opens only last round's Strategy under 'same', whatever its requirements", () => {
		expect(met(lockedOptions(options, "same", "weave"))).toEqual([false, true, false]);
		expect(met(lockedOptions(options, "same", "ram"))).toEqual([true, false, false]);
	});

	it("rules last round's Strategy out under 'different', leaving the rest as they were", () => {
		expect(met(lockedOptions(options, "different", "ram"))).toEqual([false, false, null]);
		expect(met(lockedOptions(options, "different", "weave"))).toEqual([true, false, null]);
	});

	it("marks the cards a lock rules out with the lock, so the card can say why (F-209)", () => {
		expect(lockedOptions(options, "same", "weave").map((option) => option.barred ?? "")).toEqual(["same", "", "same"]);
		expect(lockedOptions(options, "different", "ram").map((option) => option.barred ?? "")).toEqual(["different", "", ""]);
	});

	it("doesn't change the options it was given", () => {
		lockedOptions(options, "same", "weave");
		expect(met(options)).toEqual([true, false, null]);
	});

	it("knows whether another Strategy could be chosen, an unjudged one included", () => {
		expect(otherStrategyOpen(options, "ram")).toBe(true);
		expect(otherStrategyOpen(options.slice(0, 2), "ram")).toBe(false);
		expect(otherStrategyOpen([options[2]], "ram")).toBe(true);
		expect(otherStrategyOpen([options[0]], "ram")).toBe(false);
		expect(otherStrategyOpen([], "ram")).toBe(false);
	});
});

describe("calledPenalty (Driving Instincts, p194)", () => {
	it("penalizes a right call by the caller's Chase feats", () => {
		expect(calledPenalty({ strategy: "ram", value: 4 }, "ram")).toBe(-4);
		expect(calledPenalty({ strategy: "ram", value: "2" }, "ram")).toBe(-2);
	});

	it("gives nothing for a wrong call or no call", () => {
		expect(calledPenalty({ strategy: "ram", value: 4 }, "clip")).toBe(0);
		expect(calledPenalty({ strategy: "", value: 4 }, "")).toBe(0);
		expect(calledPenalty(null, "ram")).toBe(0);
		expect(calledPenalty(undefined, "ram")).toBe(0);
	});

	it("never gives a bonus", () => {
		expect(plain(calledPenalty({ strategy: "ram", value: -3 }, "ram"))).toBe(0);
		expect(plain(calledPenalty({ strategy: "ram" }, "ram"))).toBe(0);
	});
});

describe("photoFinished (Photo Finish, p195)", () => {
	it("takes 2 off Acceleration and Turning, below 0 too, and keeps the rest", () => {
		expect(photoFinished({ acceleration: 5, turning: 1, top: 120, name: "x" })).toEqual({ acceleration: 3, turning: -1, top: 120, name: "x" });
		expect(photoFinished({ acceleration: 0, turning: -2 })).toEqual({ acceleration: -2, turning: -4 });
	});

	it("leaves a rating the side doesn't have missing", () => {
		expect(photoFinished({ acceleration: null, turning: 3 })).toEqual({ acceleration: null, turning: 1 });
		expect(photoFinished({})).toEqual({ acceleration: null, turning: null });
		expect(photoFinished(null)).toEqual({ acceleration: null, turning: null });
	});
});

describe("greatEscape (The Great Escape, p41)", () => {
	it("lets the Prey get away by winning by the margin or more", () => {
		expect(greatEscape(4, 4)).toBe(true);
		expect(greatEscape(7, 4)).toBe(true);
		expect(greatEscape(3, 4)).toBe(false);
	});

	it("never lets a Prey without the ability get away", () => {
		expect(greatEscape(10, undefined)).toBe(false);
		expect(greatEscape(10, null)).toBe(false);
		expect(greatEscape(10, Number.NaN)).toBe(false);
	});
});

describe("soupMinutes (Soup Her Up, p54; F-219)", () => {
	it("takes 30 minutes for each improvement made or changed, not for those kept", () => {
		const made = { acceleration: 9, turning: 9, defense: 0, save: 0, top: 0 };
		expect(soupMinutes({}, made), "18 made").toBe(540);
		expect(soupMinutes(made, { ...made, top: 2 }), "2 more").toBe(60);
		expect(soupMinutes(made, { ...made, acceleration: 8, defense: 1 }), "1 moved").toBe(30);
		expect(soupMinutes(made, { ...made, turning: 7 }), "2 taken off").toBe(60);
		expect(soupMinutes(made, made), "nothing changed").toBe(0);
	});
});
