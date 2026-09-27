import { describe, expect, it } from "vitest";
import { CHECK_TAGS } from "../../module/rules/checks-table.js";
import { COLLISION, collisionDamage, collisionSize } from "../../module/rules/collisions.js";
import {
	combatCue,
	dispositionShift,
	endingDisposition,
	fadeIdentities,
	impactDamage,
	limitedShift,
	pairOrder,
	pairsReached,
	pursuitPairs,
	shredIdentities,
	sideHelp,
	splinterRoller
} from "../../module/rules/conflict-play.js";
import {
	CONFLICT_TYPES,
	PROMPT_TAGS,
	applyAdvantages,
	conflictTags,
	demandFavor,
	resolveRound,
	roomChoices,
	smashAfter,
	splintered
} from "../../module/rules/conflicts.js";

/** A two-sided conflict for the tests, the Predator on side a. */
function conflict(type, extra = {}) {
	return {
		type,
		lead: 5,
		round: 1,
		predator: "a",
		paused: 0,
		haste: 0,
		sides: {
			a: { covers: [], software: {}, stats: {}, twist: 0, elude: 0 },
			b: { covers: [], software: {}, stats: {}, twist: 0, elude: 0 }
		},
		setup: {},
		...extra
	};
}

describe("the conflicts' skill tags (p370–389)", () => {
	it("gives each role its own tags, all real codes", () => {
		for (const type of Object.values(CONFLICT_TYPES)) {
			if (!type.tags) continue;
			for (const tags of Object.values(type.tags)) for (const tag of tags) expect(CHECK_TAGS).toContain(tag);
		}
		for (const tags of Object.values(PROMPT_TAGS)) for (const tag of tags) expect(CHECK_TAGS).toContain(tag);
		expect(conflictTags("brainwashing", "predator")).toEqual(["CNC", "GSP", "HER", "LNG"]);
		expect(conflictTags("seduction", "prey")).toEqual(["DSP", "HER", "LNG"]);
		expect(conflictTags("hacking", "prey")).toEqual(["CNC", "HDO", "VIS"]);
	});

	it("drops them for a Strategy's or Twist's other skill, and leaves a chase's to its Maneuver check", () => {
		expect(conflictTags("interrogation", "predator", { alternate: true })).toEqual([]);
		expect(conflictTags("chase", "predator")).toBeNull();
	});
});

describe("cooperating sides (p93, p365)", () => {
	it("sets the helpers' DC from the leader's result, at least 15", () => {
		expect(sideHelp({ leaderResult: 31, helpers: [] }).helperDc).toBe(21);
		expect(sideHelp({ leaderResult: 18, helpers: [] }).helperDc).toBe(15);
		expect(sideHelp({ leaderResult: null, helpers: [] }).helperDc).toBeNull();
	});

	it("adds a synergy point per success and an unnamed one per critical; a critical failure ruins it", () => {
		const help = sideHelp({
			leaderResult: 25,
			helpers: [{ success: true, critical: true }, { success: true }, { success: false }]
		});
		expect(help).toMatchObject({ synergy: 2, unnamed: 1, ruined: false });
		expect(sideHelp({ leaderResult: 25, helpers: [{ success: false, criticalFailure: true }] }).ruined).toBe(true);
	});

	it("loses the round for a ruined side, and gives nobody the round when both are", () => {
		const roll = (result, extra = {}) => ({ result, bonus: 5, critical: false, criticalFailure: false, ...extra });
		expect(resolveRound({ predator: roll(30, { ruined: true }), prey: roll(12) })).toMatchObject({ winner: "prey", margin: 0, advantages: 1 });
		expect(resolveRound({ predator: roll(30), prey: roll(12, { ruined: true }) })).toMatchObject({ winner: "predator", margin: 18, advantages: 5 });
		expect(resolveRound({ predator: roll(30, { ruined: true }), prey: roll(12, { ruined: true }) })).toMatchObject({ winner: null, noContest: true, needsRollOff: false });
	});

	it("has a splintered side's lowest bonus roll, for the rounds the Splinter lasts (p372)", () => {
		expect(splinterRoller([{ id: "a", bonus: 7 }, { id: "b", bonus: 3 }, { id: "c", bonus: 3 }])).toEqual({ id: "b", bonus: 3 });
		const won = applyAdvantages(conflict("brainwashing"), { winner: "predator", choices: { splinter: 2 } }).conflict;
		expect(won.sides.b.splinter).toEqual({ from: 2, rounds: 2 });
		expect(splintered(won, "b")).toBe(false);
		expect(splintered({ ...won, round: 2 }, "b")).toBe(true);
		expect(splintered({ ...won, round: 3 }, "b")).toBe(true);
		expect(splintered({ ...won, round: 4 }, "b")).toBe(false);
	});
});

describe("several pairs in one conflict (p366, p385)", () => {
	it("pairs a chain group by group, and several hunters each with the Prey", () => {
		expect(pursuitPairs("chain", 3)).toEqual([{ predator: 0, prey: "prey" }, { predator: 1, prey: 0 }, { predator: 2, prey: 1 }]);
		expect(pursuitPairs("hunters", 2)).toEqual([{ predator: 0, prey: "prey" }, { predator: 1, prey: "prey" }]);
		expect(pursuitPairs("single", 3)).toEqual([{ predator: 0, prey: "prey" }]);
	});

	it("resolves a chain front to back and hunters from the lowest Lead up", () => {
		const chain = [{ id: "x", lead: 2, group: { kind: "chain", order: 1 } }, { id: "y", lead: 7, group: { kind: "chain", order: 0 } }];
		expect(pairOrder(chain).map((pair) => pair.id)).toEqual(["y", "x"]);
		const hunters = [{ id: "x", lead: 6, group: { kind: "hunters", order: 0 } }, { id: "y", lead: 3, group: { kind: "hunters", order: 1 } }];
		expect(pairOrder(hunters).map((pair) => pair.id)).toEqual(["y", "x"]);
	});

	it("keeps every pair on the same step", () => {
		const pairs = [{ status: "active", step: "roll" }, { status: "active", step: "choose" }, { status: "ended", step: "outside" }];
		expect(pairsReached(pairs, "choose")).toBe(true);
		expect(pairsReached(pairs, "roll")).toBe(false);
	});
});

describe("chase automation (p367–369)", () => {
	it("moves the Room 1 grade a pick, or anywhere after 3", () => {
		expect(roomChoices("close", 1)).toEqual(["open", "crowded"]);
		expect(roomChoices("open", 2)).toEqual(["open", "close", "crowded"]);
		expect(roomChoices("tight", 3)).toEqual(["open", "close", "crowded", "tight"]);
		const room = applyAdvantages(conflict("chase", { setup: { room: "close" } }), { winner: "prey", choices: { room: 1 }, room: "crowded" });
		expect(room.conflict.setup.room).toBe("crowded");
		const refused = applyAdvantages(conflict("chase", { setup: { room: "close" } }), { winner: "prey", choices: { room: 1 }, room: "tight" });
		expect(refused.conflict.setup.room).toBe("close");
	});

	it("wins and loses Smash for Maneuver threats before the winner's point", () => {
		expect(smashAfter({ side: "a", points: 2 }, "a", ["a"])).toEqual({ side: "a", points: 4 });
		expect(smashAfter({ side: "a", points: 2 }, "b", ["b"])).toEqual({ side: null, points: 0 });
		expect(smashAfter({ side: "a", points: 1 }, "b", ["a"])).toEqual({ side: "a", points: 1 });
		expect(smashAfter({ side: "a", points: 1 }, null, ["b"])).toEqual({ side: null, points: 0 });
	});

	it("takes a Lead Advantage's extra points off the opponent's Smash when the winner asks (p369)", () => {
		const chase = conflict("chase", { setup: { room: "open", smash: { side: "b", points: 2 } } });
		const result = applyAdvantages(chase, { winner: "predator", choices: { lead: 5 }, smashInstead: 2 });
		expect(result.lead).toEqual({ from: 5, to: 4 });
		expect(result.conflict.setup.smash).toEqual({ side: null, points: 0 });
		// Never more than the extra points, nor more than the opponent holds.
		const capped = applyAdvantages(chase, { winner: "predator", choices: { lead: 3 }, smashInstead: 5 });
		expect(capped.lead.to).toBe(4);
		expect(capped.conflict.setup.smash).toEqual({ side: "b", points: 1 });
	});

	it("deals Impact's collisions (p369)", () => {
		const onFoot = impactDamage({
			count: 2, speed: 40, winner: { foot: true, size: "M", result: 20 }, loser: { foot: true, size: "M", result: 12 }
		});
		expect(onFoot.winner).toMatchObject({ formula: "2d4", minus: 4, types: ["collision"] });
		expect(onFoot.loser).toMatchObject({ formula: "2d4", minus: 0 });
		const cars = impactDamage({
			count: 1, speed: 40, winner: { foot: false, size: "L", result: 22 }, loser: { foot: false, size: "L", result: 17 }
		});
		expect(cars.winner).toMatchObject({ formula: null, amount: 17, minus: 0 });
		expect(cars.loser).toMatchObject({ formula: null, amount: 22 });
		const mixed = impactDamage({
			count: 1, speed: 40, winner: { foot: false, size: "L", result: 22 }, loser: { foot: true, size: "M", result: 17 }
		});
		expect(mixed.loser).toMatchObject({ formula: "4d6", types: ["collision"], takedown: true });
		expect(mixed.winner).toMatchObject({ formula: "4", types: ["collision"], takedown: false });
	});

	it("records a Favor and charges its Lead when it's called in (p389)", () => {
		const won = applyAdvantages(conflict("seduction"), { winner: "predator", choices: { favor: 2 } }).conflict;
		expect(won.sides.a.favors).toEqual([{ penalty: 8, round: 1 }]);
		const called = demandFavor(won, "a");
		expect(called.favor.penalty).toBe(8);
		expect(called.conflict.lead).toBe(6);
		expect(called.conflict.sides.a.favors).toEqual([]);
		expect(demandFavor(called.conflict, "a")).toBeNull();
	});

	it("ties a chase to the combat's rounds and the Predator's Initiative Count (p367)", () => {
		expect(combatCue({ step: "outside", newRound: true, predatorTurn: false, picked: false })).toBe("nextRound");
		expect(combatCue({ step: "choose", newRound: false, predatorTurn: true, picked: true })).toBe("reveal");
		expect(combatCue({ step: "choose", newRound: false, predatorTurn: true, picked: false })).toBe("remindPicks");
		expect(combatCue({ step: "roll", newRound: false, predatorTurn: true, picked: true })).toBeNull();
	});
});

describe("Table 5.6: Collision Damage (p337)", () => {
	it("deals damage per 10 MPH by Size, with armor-piercing and takedown", () => {
		// The book's example: a Large car at 40 MPH, and the Medium man it hits.
		expect(collisionDamage({ size: "L", mph: 40 })).toEqual({ formula: "4d6", types: ["collision"], ap: 5, takedown: true });
		expect(collisionDamage({ size: "M", mph: 40, character: true })).toEqual({ formula: "4", types: ["collision"], ap: 4, takedown: false });
		expect(collisionDamage({ size: "S", mph: 25, character: true })).toEqual({ formula: "2d2", types: ["subdual"], ap: 1, takedown: false });
		expect(collisionDamage({ size: "F", mph: 60 })).toBeNull();
		expect(collisionDamage({ size: "M", mph: 9 })).toBeNull();
	});

	it("reads Vast as Enormous and unknown Sizes as Medium", () => {
		expect(collisionSize("V")).toBe("E");
		expect(collisionSize("")).toBe("M");
		expect(Object.keys(COLLISION)).toHaveLength(11);
	});
});

describe("dispositions (p383, p389)", () => {
	it("moves Charm and Disappoint by 1, and 1 more every 3 picks beyond the first, for the scene or the mission", () => {
		expect(dispositionShift("interrogation", "charm", 1, "prey")).toEqual({ from: "predator", toward: "prey", steps: 1, limit: "friendly", lasts: "scene" });
		expect(dispositionShift("seduction", "charm", 4, "prey")).toEqual({ from: "prey", toward: "predator", steps: 2, limit: "supportive", lasts: "mission" });
		expect(dispositionShift("seduction", "disappoint", 1, "prey")).toEqual({ from: "prey", toward: "predator", steps: -1, limit: "hostile", lasts: "mission" });
		expect(dispositionShift("chase", "charm", 1, "prey")).toBeNull();
	});

	it("stops at the limit, and never pulls back a grade already past it", () => {
		expect(limitedShift("neutral", 3, "friendly")).toBe("friendly");
		expect(limitedShift("helpful", 1, "friendly")).toBe("helpful");
		expect(limitedShift("unfriendly", -2, "hostile")).toBe("hostile");
		expect(limitedShift("adversarial", -1, "hostile")).toBe("adversarial");
	});

	it("sets a seduction's end", () => {
		expect(endingDisposition("seduction", "predator")).toBe("helpful");
		expect(endingDisposition("seduction", "prey")).toBe("adversarial");
		expect(endingDisposition("chase", "prey")).toBeNull();
	});
});

describe("cover identities as items (p372, p379, p387)", () => {
	it("shreds the lowest, blowing it at 0 and moving on", () => {
		const covers = [{ id: "x", rating: 1 }, { id: "y", rating: 4 }];
		expect(shredIdentities(covers, 1)).toEqual([{ id: "x", from: 1, to: 0, blown: true }]);
		expect(shredIdentities(covers, 3)).toEqual([{ id: "x", from: 1, to: 0, blown: true }, { id: "y", from: 4, to: 3, blown: false }]);
		expect(shredIdentities([], 3)).toEqual([]);
	});

	it("fades the lowest up to 7, or makes one at 2", () => {
		expect(fadeIdentities([{ id: "x", rating: 3 }, { id: "y", rating: 5 }], 3)).toEqual({ change: { id: "x", from: 3, to: 5 }, create: null });
		expect(fadeIdentities([{ id: "x", rating: 7 }], 1)).toEqual({ change: null, create: null });
		expect(fadeIdentities([], 1)).toEqual({ change: null, create: 2 });
	});
});
