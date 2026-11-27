import { describe, expect, it } from "vitest";
import {
	PURSUITS,
	PURSUIT_TYPES,
	beingPlayed,
	combatCue,
	dispositionShift,
	endingDisposition,
	fadeIdentities,
	impactDamage,
	limitedShift,
	pairOrder,
	pairsReached,
	pursuitPairs,
	sceneRoles,
	shredIdentities,
	sideHelp,
	splinterRoller
} from "../../module/rules/conflict-play.js";
import { DISPOSITION_ORDER } from "../../module/rules/disposition.js";

describe("pursuits with several pairs (p366, p385)", () => {
	it("names the ways a group runs and the conflicts that allow it", () => {
		expect(PURSUITS).toEqual(["single", "chain", "hunters"]);
		expect(PURSUIT_TYPES).toEqual(["chase", "manhunt"]);
		expect(Object.isFrozen(PURSUITS) && Object.isFrozen(PURSUIT_TYPES)).toBe(true);
	});

	it("makes one pair at most for a single pursuit, and none without hunters", () => {
		expect(pursuitPairs("single", 1)).toEqual([{ predator: 0, prey: "prey" }]);
		expect(pursuitPairs("single", 0)).toEqual([]);
		expect(pursuitPairs("chain", 0)).toEqual([]);
		expect(pursuitPairs("hunters", 0)).toEqual([]);
	});

	it("has the front of a chain chase the Prey, and each other group the one ahead", () => {
		expect(pursuitPairs("chain", 1)).toEqual([{ predator: 0, prey: "prey" }]);
		expect(pursuitPairs("chain", 4).map((pair) => pair.prey)).toEqual(["prey", 0, 1, 2]);
	});

	it("has every hunter after the Prey", () => {
		expect(pursuitPairs("hunters", 3).every((pair) => pair.prey === "prey")).toBe(true);
	});
});

describe("pair order (p366, p385)", () => {
	it("runs hunters from the lowest Lead up, ties as they were set up", () => {
		const pairs = [
			{ id: "a", lead: 5, group: { kind: "hunters", order: 0 } },
			{ id: "b", lead: 2, group: { kind: "hunters", order: 2 } },
			{ id: "c", lead: 2, group: { kind: "hunters", order: 1 } }
		];
		expect(pairOrder(pairs).map((pair) => pair.id)).toEqual(["c", "b", "a"]);
	});

	it("runs a chain front to back whatever its Leads", () => {
		const pairs = [
			{ id: "a", lead: 1, group: { kind: "chain", order: 2 } },
			{ id: "b", lead: 9, group: { kind: "chain", order: 0 } },
			{ id: "c", lead: 4, group: { kind: "chain", order: 1 } }
		];
		expect(pairOrder(pairs).map((pair) => pair.id)).toEqual(["b", "c", "a"]);
	});

	it("leaves the list it was given alone, and copes with pairs outside a group", () => {
		const pairs = [{ id: "a", lead: 3, group: { kind: "chain", order: 1 } }, { id: "b", lead: 1 }];
		expect(pairOrder(pairs).map((pair) => pair.id)).toEqual(["b", "a"]);
		expect(pairs.map((pair) => pair.id)).toEqual(["a", "b"]);
		expect(pairOrder([])).toEqual([]);
	});
});

describe("keeping a group's pairs on one step (p366, p385)", () => {
	it("waits for every active pair, ignoring those that have ended", () => {
		const pairs = [{ status: "active", step: "prompts" }, { status: "active", step: "advantages" }, { status: "ended", step: "choose" }];
		expect(pairsReached(pairs, "advantages")).toBe(true);
		expect(pairsReached(pairs, "prompts")).toBe(false);
		expect(pairsReached(pairs, "outside")).toBe(false);
	});

	it("ranks a paused pair with those choosing", () => {
		expect(pairsReached([{ status: "active", step: "paused" }], "choose")).toBe(true);
		expect(pairsReached([{ status: "active", step: "paused" }], "roll")).toBe(false);
	});

	it("holds with no pairs, or none still active", () => {
		expect(pairsReached([], "outside")).toBe(true);
		expect(pairsReached([{ status: "ended", step: "choose" }], "outside")).toBe(true);
	});
});

describe("whether a conflict is being played (p60, p379)", () => {
	it("is only an active conflict not held between rounds", () => {
		expect(beingPlayed({ status: "active", step: "choose" })).toBe(true);
		expect(beingPlayed({ status: "active", step: "held" })).toBe(false);
		expect(beingPlayed({ status: "ended", step: "choose" })).toBe(false);
		expect(beingPlayed(null)).toBe(false);
		expect(beingPlayed(undefined)).toBe(false);
	});
});

describe("cooperating sides (p93, p365)", () => {
	it("sets the helpers' DC at the leader's result less 10, never under 15", () => {
		expect(sideHelp({ leaderResult: 25, helpers: [] }).helperDc).toBe(15);
		expect(sideHelp({ leaderResult: 26, helpers: [] }).helperDc).toBe(16);
		expect(sideHelp({ leaderResult: 3, helpers: [] }).helperDc).toBe(15);
	});

	it("caps synergy at +5", () => {
		const helpers = Array.from({ length: 7 }, () => ({ success: true }));
		expect(sideHelp({ leaderResult: 20, helpers })).toMatchObject({ synergy: 5, unnamed: 0, ruined: false });
	});

	it("reads a helper who hasn't a result yet as failing", () => {
		expect(sideHelp({ leaderResult: 20, helpers: [{ success: null }, { success: true }] }).synergy).toBe(1);
	});

	it("adds the leader's boost only to synergy there is (Student, p27)", () => {
		expect(sideHelp({ leaderResult: 20, helpers: [{ success: true }], boost: 2 }).synergy).toBe(3);
		expect(sideHelp({ leaderResult: 20, helpers: [{ success: false }], boost: 2 }).synergy).toBe(0);
		expect(sideHelp({ leaderResult: 20, helpers: [], boost: 2 }).synergy).toBe(0);
	});

	it("can take the boost past the +5 cap", () => {
		const helpers = Array.from({ length: 6 }, () => ({ success: true }));
		expect(sideHelp({ leaderResult: 20, helpers, boost: 1 }).synergy).toBe(6);
	});
});

describe("a splintered side's team check (p93, p372)", () => {
	it("goes to the lowest bonus, the first of those tied", () => {
		expect(splinterRoller([{ id: "a", bonus: 4 }, { id: "b", bonus: 2 }, { id: "c", bonus: 2 }])).toEqual({ id: "b", bonus: 2 });
		expect(splinterRoller([{ id: "a", bonus: 4 }])).toEqual({ id: "a", bonus: 4 });
	});

	it("is nobody on an empty side", () => {
		expect(splinterRoller([])).toBeNull();
	});
});

describe("Impact (p369)", () => {
	const walker = (result = 15) => ({ foot: true, size: "M", result });
	const car = (result = 15, size = "L") => ({ foot: false, size, result });

	it("deals 1d4 lethal to each on foot (p369), 1d4 more per extra pick, and 4 less to the winner per extra pick", () => {
		expect(impactDamage({ count: 1, speed: null, winner: walker(), loser: walker() })).toEqual({
			winner: { formula: "1d4", amount: 0, minus: 0, types: ["lethal"], ap: 0, takedown: false },
			loser: { formula: "1d4", amount: 0, minus: 0, types: ["lethal"], ap: 0, takedown: false }
		});
		const three = impactDamage({ count: 3, speed: 0, winner: walker(), loser: walker() });
		expect(three.winner).toMatchObject({ formula: "3d4", minus: 8 });
		expect(three.loser).toMatchObject({ formula: "3d4", minus: 0 });
	});

	it("has each vehicle take the other side's check result, with armor-piercing from the other's speed", () => {
		const hit = impactDamage({ count: 2, speed: 30, winner: car(24, "H"), loser: car(18, "M") });
		expect(hit.winner).toEqual({ formula: null, amount: 18, minus: 4, types: ["collision"], ap: 3, takedown: false });
		expect(hit.loser).toEqual({ formula: null, amount: 24, minus: 0, types: ["collision"], ap: 5, takedown: false });
	});

	it("never deals a negative check result, and gives no armor-piercing without a speed", () => {
		const hit = impactDamage({ count: 1, speed: null, winner: car(-3), loser: { foot: false, size: "L" } });
		expect(hit.winner).toMatchObject({ amount: 0, ap: 0 });
		expect(hit.loser).toMatchObject({ amount: 0, ap: 0 });
	});

	it("has a vehicle hit a walker as an object and the walker hit it as a character", () => {
		const hit = impactDamage({ count: 2, speed: 30, winner: walker(), loser: car() });
		expect(hit.winner).toEqual({ formula: "3d6", types: ["collision"], ap: 4, takedown: true, amount: 0, minus: 4 });
		expect(hit.loser).toEqual({ formula: "3", types: ["collision"], ap: 3, takedown: false, amount: 0, minus: 0 });
	});

	it("deals nothing between a walker and a vehicle under 10 MPH", () => {
		expect(impactDamage({ count: 2, speed: 5, winner: walker(), loser: car() })).toEqual({ winner: null, loser: null });
		expect(impactDamage({ count: 1, speed: null, winner: car(), loser: walker() })).toEqual({ winner: null, loser: null });
	});

	it("leaves out a walker too small to hurt a vehicle", () => {
		const hit = impactDamage({ count: 1, speed: 40, winner: car(), loser: { foot: true, size: "D", result: 10 } });
		expect(hit.winner).toBeNull();
		expect(hit.loser).toMatchObject({ formula: "4d6" });
	});
});

describe("Charm and Disappoint (p383, p389)", () => {
	it("moves 1 grade, and 1 more for every 3 picks beyond the first", () => {
		const steps = (count) => dispositionShift("seduction", "charm", count, "predator")?.steps;
		expect([1, 2, 3, 4, 6, 7, 10].map(steps)).toEqual([1, 1, 1, 2, 2, 3, 4]);
		expect(dispositionShift("seduction", "disappoint", 7, "predator").steps).toBe(-3);
	});

	it("does nothing without a pick", () => {
		expect(dispositionShift("seduction", "charm", 0, "predator")).toBeNull();
		expect(dispositionShift("interrogation", "charm", -1, "predator")).toBeNull();
	});

	it("has an interrogation's Charm turn the loser toward the winner for the scene, at best Friendly", () => {
		expect(dispositionShift("interrogation", "charm", 1, "predator")).toEqual({ from: "prey", toward: "predator", steps: 1, limit: "friendly", lasts: "scene" });
	});

	it("has a seduction's turn the Prey toward the Predator for the mission, whoever won", () => {
		expect(dispositionShift("seduction", "charm", 1, "predator")).toEqual({ from: "prey", toward: "predator", steps: 1, limit: "supportive", lasts: "mission" });
		expect(dispositionShift("seduction", "disappoint", 1, "predator")).toMatchObject({ from: "prey", toward: "predator", limit: "hostile" });
	});

	it("knows no other Advantage or conflict", () => {
		expect(dispositionShift("interrogation", "disappoint", 1, "predator")).toBeNull();
		expect(dispositionShift("seduction", "favor", 1, "predator")).toBeNull();
		expect(dispositionShift("brainwashing", "charm", 1, "predator")).toBeNull();
	});
});

describe("disposition shifts that stop at a limit", () => {
	it("orders the grades best to worst", () => {
		expect(DISPOSITION_ORDER[0]).toBe("helpful");
		expect(DISPOSITION_ORDER.at(-1)).toBe("adversarial");
	});

	it("improves as far as asked when the limit allows", () => {
		expect(limitedShift("hostile", 2, "friendly")).toBe("aloof");
		expect(limitedShift("aloof", 2, "supportive")).toBe("intrigued");
	});

	it("stops at the limit, and holds a grade already at or past it", () => {
		expect(limitedShift("intrigued", 4, "supportive")).toBe("supportive");
		expect(limitedShift("friendly", 1, "friendly")).toBe("friendly");
		expect(limitedShift("supportive", 2, "friendly")).toBe("supportive");
	});

	it("worsens to the limit at most, and holds a grade already at or below it", () => {
		expect(limitedShift("friendly", -2, "hostile")).toBe("neutral");
		expect(limitedShift("aloof", -9, "hostile")).toBe("hostile");
		expect(limitedShift("hostile", -1, "hostile")).toBe("hostile");
		expect(limitedShift("adversarial", -1, "hostile")).toBe("adversarial");
	});

	it("reads an unknown grade as Neutral, and no steps as no change", () => {
		expect(limitedShift("smitten", 1, "friendly")).toBe("intrigued");
		expect(limitedShift(undefined, -1, "hostile")).toBe("aloof");
		expect(limitedShift("aloof", 0, "friendly")).toBe("aloof");
	});
});

describe("a seduction's end (p389)", () => {
	it("leaves the Prey Helpful if the Predator wins, Adversarial if the Prey does", () => {
		expect(endingDisposition("seduction", "predator")).toBe("helpful");
		expect(endingDisposition("seduction", "prey")).toBe("adversarial");
	});

	it("sets nothing for other conflicts", () => {
		expect(endingDisposition("interrogation", "predator")).toBeNull();
		expect(endingDisposition("manhunt", "prey")).toBeNull();
	});
});

describe("Shred (p372, p381, p387)", () => {
	it("takes 1, and 1 more for every 2 picks beyond the first, off the lowest", () => {
		const covers = [{ id: "x", rating: 6 }, { id: "y", rating: 4 }];
		const lost = (count) => shredIdentities(covers, count)[0].from - shredIdentities(covers, count)[0].to;
		expect([1, 2, 3, 4, 5].map(lost)).toEqual([1, 1, 2, 2, 3]);
		expect(shredIdentities(covers, 1)).toEqual([{ id: "y", from: 4, to: 3, blown: false }]);
	});

	it("leaves the identities it was given alone", () => {
		const covers = [{ id: "x", rating: 2 }];
		shredIdentities(covers, 5);
		expect(covers).toEqual([{ id: "x", rating: 2 }]);
	});

	it("blows one at 0 and moves the rest to the next lowest", () => {
		const covers = [{ id: "a", rating: 3 }, { id: "b", rating: 1 }, { id: "c", rating: 1 }];
		expect(shredIdentities(covers, 7)).toEqual([
			{ id: "b", from: 1, to: 0, blown: true },
			{ id: "c", from: 1, to: 0, blown: true },
			{ id: "a", from: 3, to: 1, blown: false }
		]);
	});

	it("stops when every identity is blown", () => {
		expect(shredIdentities([{ id: "a", rating: 1 }], 9)).toEqual([{ id: "a", from: 1, to: 0, blown: true }]);
	});

	it("passes over identities already blown", () => {
		expect(shredIdentities([{ id: "a", rating: 0 }, { id: "b", rating: 2 }], 1)).toEqual([{ id: "b", from: 2, to: 1, blown: false }]);
		expect(shredIdentities([{ id: "a", rating: 0 }], 1)).toEqual([]);
	});
});

describe("Fade (p379, p387)", () => {
	it("adds 1, and 1 more for every 2 picks beyond the first, to the lowest", () => {
		const covers = [{ id: "x", rating: 1 }, { id: "y", rating: 3 }];
		const to = (count) => fadeIdentities(covers, count).change.to;
		expect([1, 2, 3, 4, 5].map(to)).toEqual([2, 2, 3, 3, 4]);
		expect(fadeIdentities(covers, 1)).toEqual({ change: { id: "x", from: 1, to: 2 }, create: null });
	});

	it("never takes one past 7", () => {
		expect(fadeIdentities([{ id: "x", rating: 6 }], 9).change).toEqual({ id: "x", from: 6, to: 7 });
		expect(fadeIdentities([{ id: "x", rating: 7 }, { id: "y", rating: 7 }], 3)).toEqual({ change: null, create: null });
	});

	it("makes a new identity at 2 when every one is blown or there are none", () => {
		expect(fadeIdentities([{ id: "x", rating: 0 }], 3)).toEqual({ change: null, create: 2 });
		expect(fadeIdentities([], 1)).toEqual({ change: null, create: 2 });
	});
});

describe("a chase alongside combat (p367)", () => {
	const cue = (extra) => combatCue({ step: "choose", newRound: false, predatorTurn: false, picked: false, ...extra });

	it("starts the next Conflict round with a new combat round, from outside actions or a pause", () => {
		expect(cue({ step: "outside", newRound: true })).toBe("nextRound");
		expect(cue({ step: "paused", newRound: true })).toBe("nextRound");
		expect(cue({ step: "outside", newRound: true, predatorTurn: true, picked: true })).toBe("nextRound");
	});

	it("doesn't skip a round still being played", () => {
		expect(cue({ step: "choose", newRound: true })).toBeNull();
		expect(cue({ step: "roll", newRound: true })).toBeNull();
	});

	it("reveals the Strategies on the Predator's Initiative Count, or asks for those not picked", () => {
		expect(cue({ predatorTurn: true, picked: true })).toBe("reveal");
		expect(cue({ predatorTurn: true, picked: false })).toBe("remindPicks");
		expect(cue({ step: "choose", newRound: true, predatorTurn: true, picked: true })).toBe("reveal");
	});

	it("does nothing otherwise", () => {
		expect(cue({})).toBeNull();
		expect(cue({ step: "outside", predatorTurn: true, picked: true })).toBeNull();
	});
});

describe("sceneRoles (M148)", () => {
	it("gives nothing for an empty selection", () => {
		expect(sceneRoles([], [])).toEqual({});
		expect(sceneRoles()).toEqual({});
	});

	it("makes the controlled tokens the Predator and the targeted ones the Prey", () => {
		expect(sceneRoles(["Actor.a"], ["Actor.b"])).toEqual({ "Actor.a": "predator", "Actor.b": "prey" });
	});

	it("makes a token both controlled and targeted the Prey", () => {
		expect(sceneRoles(["Actor.a", "Actor.b"], ["Actor.b"])).toEqual({ "Actor.a": "predator", "Actor.b": "prey" });
	});

	it("takes a repeated uuid once, and skips empty ones", () => {
		expect(sceneRoles(["Actor.a", "Actor.a", ""], ["Actor.c", "Actor.c", null])).toEqual({ "Actor.a": "predator", "Actor.c": "prey" });
	});
});
