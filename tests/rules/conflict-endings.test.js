import { describe, expect, it } from "vitest";
import {
	CHASE_ENDINGS,
	LEAP_FEET,
	MEMORY_TASK,
	QUICK_MANHUNT_TAGS,
	QUICK_VERSIONS,
	ENDING_MOVES,
	endingMovesFor,
	conflictHeldStress,
	defenseSystemCatches,
	defenseSystemReach,
	holdStress,
	leapClears,
	leapCollision,
	mayRestoreMemories,
	memoryDc,
	quickHack,
	quickInterrogation,
	quickManhunt,
	quickChecks,
	quickWinner
} from "../../module/rules/conflict-endings.js";

describe("a chase's ending (p369)", () => {
	it("gives the Predator a surprise round and a free Impact, and the Prey a parting Crisis", () => {
		expect(CHASE_ENDINGS.predator).toEqual(["surprise", "impact"]);
		expect(CHASE_ENDINGS.prey).toEqual(["crisis"]);
	});

	it("offers each once, to a finished chase's winner only", () => {
		const chase = { type: "chase", status: "ended", winnerRole: "predator" };
		expect(endingMovesFor(chase)).toEqual(["surprise", "impact"]);
		expect(endingMovesFor({ ...chase, ending: { impact: true } })).toEqual(["surprise"]);
		expect(endingMovesFor({ ...chase, winnerRole: "prey" })).toEqual(["crisis"]);
		expect(endingMovesFor({ ...chase, winnerRole: "prey", ending: { crisis: "msg" } })).toEqual([]);
		expect(endingMovesFor({ ...chase, winnerRole: null })).toEqual([]);
		expect(endingMovesFor({ ...chase, status: "active" })).toEqual([]);
		expect(endingMovesFor({ ...chase, type: "interrogation" })).toEqual([]);
	});
});

describe("the endings a winner picks one of (p372, p381, p388; M123)", () => {
	it("lists each type's moves by role", () => {
		expect(ENDING_MOVES.infiltration.predator).toEqual(["stayInside", "stealBenefit", "setAmbush"]);
		expect(ENDING_MOVES.infiltration.prey).toEqual(["eject", "stringAlong", "slowAmbush"]);
		expect(ENDING_MOVES.manhunt.predator).toEqual(["moveIn", "keepTabs"]);
		expect(ENDING_MOVES.brainwashing.predator).toEqual(["forget", "compel"]);
	});

	it("offers nothing more once one is claimed", () => {
		const infiltration = { type: "infiltration", status: "ended", winnerRole: "prey" };
		expect(endingMovesFor(infiltration)).toEqual(["eject", "stringAlong", "slowAmbush"]);
		expect(endingMovesFor({ ...infiltration, ending: { eject: true } })).toEqual([]);
		expect(endingMovesFor({ type: "manhunt", status: "ended", winnerRole: "prey" }), "the Prey escapes, with nothing to pick").toEqual([]);
		expect(endingMovesFor({ type: "brainwashing", status: "ended", winnerRole: "predator", ending: { compel: "msg" } })).toEqual([]);
	});
});

describe("Impact's leap onto the other vehicle (p369)", () => {
	it("is a standing long jump at −4 that must carry 5 ft.", () => {
		expect(LEAP_FEET).toBe(5);
		// DC 10 standing: 3 ft., +1 ft. for each 2 over. 18 − 4 = 14 carries 5 ft.
		expect(leapClears({ result: 18 })).toBe(true);
		expect(leapClears({ result: 17 })).toBe(false);
		expect(leapClears({ result: 13 })).toBe(false);
	});

	it("scales with Speed, and a threat carries farther", () => {
		expect(leapClears({ result: 16, speed: 40 })).toBe(true);
		expect(leapClears({ result: 18, speed: 20 })).toBe(false);
		expect(leapClears({ result: 14, tier: "threat" })).toBe(true);
	});

	it("adds 1d6 collision damage a 10 MPH to a fall between them", () => {
		expect(leapCollision(45)).toBe("4d6");
		expect(leapCollision(10)).toBe("1d6");
		expect(leapCollision(9)).toBeNull();
		expect(leapCollision(undefined)).toBeNull();
	});
});

describe("stress a conflict deals waits for its end (p369, p384)", () => {
	it("adds up what each running conflict holds for the character", () => {
		const conflicts = [
			{ status: "active", heldStress: { "Actor.a": 3, "Actor.b": 2 } },
			{ status: "active", heldStress: { "Actor.a": 4 } },
			{ status: "ended", heldStress: { "Actor.a": 10 } },
			{ status: "active" }
		];
		expect(conflictHeldStress(conflicts, "Actor.a")).toBe(7);
		expect(conflictHeldStress(conflicts, "Actor.b")).toBe(2);
		expect(conflictHeldStress(conflicts, "Actor.c")).toBe(0);
		expect(conflictHeldStress(undefined, "Actor.a")).toBe(0);
	});

	it("holds what a Stress Advantage actually dealt", () => {
		expect(holdStress(undefined, "Actor.a", 3)).toEqual({ "Actor.a": 3 });
		expect(holdStress({ "Actor.a": 3 }, "Actor.a", 2)).toEqual({ "Actor.a": 5 });
		expect(holdStress({ "Actor.a": 3 }, "Actor.b", 0)).toEqual({ "Actor.a": 3 });
	});
});

describe("quick versions (p373, p382, p384)", () => {
	it("settles a hack or manhunt by Complex Task and an interrogation by one check", () => {
		expect(Object.fromEntries(Object.entries(QUICK_VERSIONS).map(([type, entry]) => [type, entry.how]))).toEqual({ hacking: "task", manhunt: "task", interrogation: "check" });
	});

	it("makes a hack's Challenges the system's Power Rating, at a Sys-Op's Computers + 10 or Threat Level + 15", () => {
		// Hacking's Concentration, Hands-On and Vision tags stay on its checks (p373).
		expect(quickHack({ rating: 6, sysOp: 12 })).toEqual({ challenges: 6, dc: 22, skill: "computers", attribute: "int", tags: ["CNC", "HDO", "VIS"] });
		expect(quickHack({ rating: 4, threatLevel: 5 }).dc).toBe(20);
		expect(quickHack({ rating: 0, sysOp: 0 })).toMatchObject({ challenges: 1, dc: 10 });
	});

	it("makes a manhunt's Challenges its starting Lead, at the Prey's Blend + 10, with Bribe and Language", () => {
		expect(quickManhunt({ lead: 6, blend: 9 })).toEqual({ challenges: 6, dc: 19, skill: "investigation", attribute: "wis", tags: ["BRB", "LNG"] });
		expect(QUICK_MANHUNT_TAGS).toEqual(["BRB", "LNG"]);
	});

	it("makes an interrogation Intimidate against the Prey's Bluff + 10, with Table 6.11 still applying", () => {
		expect(quickInterrogation({ bluff: 7, force: "physical", situation: { check: 2, error: 1 } }))
			.toEqual({ dc: 17, skill: "intimidate", attribute: "str", modifier: 2, error: 1 });
		expect(quickInterrogation({ bluff: 3 })).toEqual({ dc: 13, skill: "intimidate", attribute: "wis", modifier: 0, error: 0 });
	});

	it("gives the Predator the conflict on a success and the Prey otherwise", () => {
		expect(quickWinner(true)).toBe("predator");
		expect(quickWinner(false)).toBe("prey");
	});
});

describe("restoring altered memories (p370)", () => {
	it("is 5 hour-long Medicine/Therapy Challenges at DC 20 + the brainwasher's Manipulate bonus", () => {
		expect(MEMORY_TASK).toMatchObject({ skill: "medicine", check: "therapy", attribute: "wis" });
		expect(memoryDc(9)).toBe(29);
		expect(memoryDc(undefined)).toBe(20);
	});

	it("can't be tried again the mission one failed", () => {
		expect(mayRestoreMemories({}, 3)).toBe(true);
		expect(mayRestoreMemories({ failedMission: 3 }, 3)).toBe(false);
		expect(mayRestoreMemories({ failedMission: 2 }, 3)).toBe(true);
	});
});

describe("a vehicle defense system's obstacle (p283)", () => {
	it("reaches 25 ft. × its Power Rating outside a chase", () => {
		expect(defenseSystemReach(3)).toBe(75);
		expect(defenseSystemReach(0)).toBe(0);
	});

	it("catches the Predators only when the Prey deploys it at a Lead no greater than its Power Rating", () => {
		expect(defenseSystemCatches({ role: "prey", lead: 3, rating: 3 })).toBe(true);
		expect(defenseSystemCatches({ role: "prey", lead: 4, rating: 3 })).toBe(false);
		expect(defenseSystemCatches({ role: "predator", lead: 1, rating: 3 })).toBe(false);
	});
});

describe("quickChecks (F-046)", () => {
	it("reads a conflict's checks as a quick version's only when it has some and every one is quick", () => {
		expect(quickChecks({ prompts: [{ kind: "quick" }, { kind: "quick" }] })).toBe(true);
		expect(quickChecks({ prompts: [{ kind: "quick" }, { kind: "round" }] })).toBe(false);
		expect(quickChecks({ prompts: [] })).toBe(false);
		expect(quickChecks({})).toBe(false);
	});
});
