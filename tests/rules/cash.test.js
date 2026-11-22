import { describe, expect, it } from "vitest";
import {
	GAMES,
	PLAYS,
	TABLE_STREAK,
	bluffLimit,
	canPay,
	canPlay,
	cashOnHand,
	gamblingLoss,
	gamblingPayout,
	hagglePercent,
	hagglePrice,
	houseGambler,
	lotPenalty,
	restrictedLotPenalty,
	restrictedPenalty,
	missionEntries,
	missionLedger,
	playLimit
} from "../../module/rules/cash.js";
import { LINGERING_BARS, LINGERING_GROUPS, lingeringEffects, placeKey } from "../../module/rules/check-tags.js";
import { chanceOfSuccess } from "../../module/rules/core-tables.js";
import { ENCOUNTER_DISTANCES, encounterDistance } from "../../module/rules/combat.js";

describe("cash on hand (p219, p224)", () => {
	const entries = [
		{ id: "a", mission: "1", amount: -300, reason: "" },
		{ id: "b", mission: "2", amount: 500, reason: "" },
		{ id: "c", mission: "2", amount: -150, reason: "" }
	];

	it("counts this mission's entries on top of its Spending Cash", () => {
		expect(missionEntries(entries, "2").map((entry) => entry.id)).toEqual(["b", "c"]);
		expect(cashOnHand(400, missionEntries(entries, "2"))).toBe(750);
		expect(cashOnHand(400, [])).toBe(400);
		expect(missionLedger(400, entries, "2")).toEqual({ start: 400, onHand: 750, entries: [entries[1], entries[2]] });
		expect(missionLedger(400, entries, "3")).toEqual({ start: 400, onHand: 400, entries: [] });
		expect(missionLedger(400, undefined, "1").onHand).toBe(400);
	});

	it("pays only what's on hand", () => {
		expect(canPay(400, 400)).toBe(true);
		expect(canPay(400, 401)).toBe(false);
	});
});

describe("Table 2.46: Haggling Results (p167)", () => {
	it("sets the price by how far the buyer or seller wins", () => {
		expect(hagglePercent(30, 20)).toBe(50);
		expect(hagglePercent(26, 20)).toBe(60);
		expect(hagglePercent(24, 20)).toBe(80);
		expect(hagglePercent(23, 20)).toBe(90);
		expect(hagglePercent(20, 20)).toBe(100);
		expect(hagglePercent(18, 20)).toBe(110);
		expect(hagglePercent(15, 20)).toBe(125);
		expect(hagglePercent(11, 20)).toBe(166);
		expect(hagglePercent(10, 20)).toBe(200);
	});

	it("moves the price for the haggler's threat or error (p165)", () => {
		expect(hagglePrice({ streetValue: 1000, side: "buyer", result: 25, opposed: 20 })).toEqual({ percent: 80, price: 800 });
		expect(hagglePrice({ streetValue: 1000, side: "buyer", result: 25, opposed: 20, tier: "threat" }).price).toBe(400);
		expect(hagglePrice({ streetValue: 1000, side: "seller", result: 25, opposed: 20 })).toEqual({ percent: 125, price: 1250 });
		expect(hagglePrice({ streetValue: 1000, side: "seller", result: 25, opposed: 20, tier: "criticalSuccess" }).price).toBe(5000);
		expect(hagglePrice({ streetValue: 1000, side: "seller", result: 25, opposed: 20, tier: "error" }).price).toBe(625);
		expect(hagglePrice({ streetValue: 1000, side: "buyer", result: 25, opposed: 20, tier: "criticalFailure" }).price).toBe(3200);
	});

	it("costs 1 for each item in a lot after the first", () => {
		expect(lotPenalty(1)).toBe(-0);
		expect(lotPenalty(4)).toBe(-3);
	});
});

describe("Table 2.45: Gambling Checks (p166)", () => {
	it("prints the games", () => {
		expect(GAMES.poker).toMatchObject({ house: false, attribute: "cha", error: 3 });
		expect(GAMES.roulette).toMatchObject({ house: true, attribute: "wis", error: 2, critical: 2 });
	});

	it("gives the House Threat Level + 15", () => {
		expect(houseGambler(3)).toEqual({ bonus: 18, cap: 38, error: 1 });
	});

	it("pays house games in full and competitive ones less the House's 5%", () => {
		expect(gamblingPayout("baccarat", 100)).toBe(100);
		expect(gamblingPayout("baccarat", 100, { critical: true })).toBe(800);
		expect(gamblingPayout("blackjack", 101, { critical: true })).toBe(252);
		expect(gamblingPayout("billiards", 100)).toBe(95);
		expect(gamblingPayout("poker", 100, { players: 3 })).toBe(285);
		expect(gamblingPayout("poker", 100, { players: 3, critical: true, dice: 3 })).toBe(2280);
	});

	it("pays more for a starred critical bought with more dice", () => {
		expect(gamblingPayout("roulette", 10, { critical: true, dice: 4 })).toBe(350);
		expect(gamblingPayout("horseRacing", 10, { critical: true, dice: 2 })).toBe(100);
		expect(gamblingPayout("craps", 10, { critical: true })).toBe(50);
	});

	it("costs a critical failure 3 bets a die, 12 at most unless cheating", () => {
		expect(gamblingLoss(100)).toBe(100);
		expect(gamblingLoss(100, { gcDice: 2 })).toBe(700);
		expect(gamblingLoss(100, { gcDice: 5 })).toBe(1300);
		expect(gamblingLoss(100, { gcDice: 5, cheated: true })).toBe(1600);
	});

	it("limits bluffing and cheating by the attribute and past errors", () => {
		expect(bluffLimit(3)).toBe(3);
		expect(bluffLimit(-1)).toBe(1);
		expect(bluffLimit(3, { errors: 1, criticalFailures: 1 })).toBe(0);
		expect(playLimit(3, ["success", "error", "failure"])).toBe(2);
		expect(playLimit(2, ["criticalFailure", null])).toBe(0);
	});

	it("bluffs only against other players, and cheats anywhere", () => {
		expect(canPlay("poker", "bluff")).toBe(true);
		expect(canPlay("roulette", "bluff")).toBe(false);
		expect(canPlay("roulette", "cheat")).toBe(true);
		expect(canPlay("roulette", "straight")).toBe(true);
		expect(canPlay("roulette", "palm")).toBe(false);
		expect(PLAYS.bluff).toMatchObject({ skill: "bluff", check: "deception", limit: "cha" });
		expect(PLAYS.cheat).toMatchObject({ skill: "sleightOfHand", check: "concealAction", limit: "wis" });
	});

	it("keeps a hot streak until a loss and a cold one until a win", () => {
		const streak = (tiers) => {
			const { from, error } = lingeringEffects(TABLE_STREAK, tiers);
			return { from: from[0] ?? null, error };
		};
		expect(streak(["threat", "success"])).toEqual({ from: "threat", error: -1 });
		expect(streak(["threat", "failure"])).toEqual({ from: null, error: 0 });
		expect(streak(["error", "failure"])).toEqual({ from: "error", error: 2 });
		expect(streak(["error", "criticalSuccess"])).toEqual({ from: null, error: 0 });
		expect(streak(["threat", "error"])).toEqual({ from: "error", error: 2 });
	});
});

describe("Black Market threats and errors (p165)", () => {
	const group = LINGERING_GROUPS.blackMarket;

	it("keeps an area's threat until a search there fails, and its error until one succeeds, for the mission", () => {
		expect(group).toMatchObject({ checks: ["streetwise.blackMarket"], scope: "area", period: "mission" });
		expect(lingeringEffects(group, ["threat"])).toMatchObject({ from: ["threat"], error: -1 });
		expect(lingeringEffects(group, ["threat", "success"]).from).toEqual(["threat"]);
		expect(lingeringEffects(group, ["threat", "failure"]).from).toEqual([]);
		expect(lingeringEffects(group, ["threat", "error"])).toMatchObject({ from: ["error"], error: 2 });
		expect(lingeringEffects(group, ["error", "criticalSuccess"]).from).toEqual([]);
		// The same area, however it's typed.
		expect(placeKey(" marseille ")).toBe(placeKey("Marseille"));
	});

	it("bars searching within 100 miles of a critical failure for the mission, asking whether this is that far", () => {
		expect(LINGERING_BARS.blackMarket).toMatchObject({ scope: "all", period: "mission", confirm: "hundredMiles" });
		expect(lingeringEffects(group, ["criticalFailure"]).barred).toBe(false);
	});
});

describe("Table 7.1: Chance of Success (p399)", () => {
	it("gives 5% a point between the DC and the bonus", () => {
		expect(chanceOfSuccess(10, 9)).toBe(100);
		expect(chanceOfSuccess(12, 10)).toBe(95);
		expect(chanceOfSuccess(21, 10)).toBe(50);
		expect(chanceOfSuccess(30, 10)).toBe(5);
		expect(chanceOfSuccess(31, 10)).toBe(0);
	});
});

describe("Table 5.1: Base Encounter Distance (p325)", () => {
	it("prints the distances", () => {
		expect(ENCOUNTER_DISTANCES).toEqual({ indoors: null, open: "6d6 * 20", wooded: "4d6 * 10", jungle: "2d6 * 10", mountains: "6d6 * 5" });
	});

	it("can't exceed the farthest anyone sees or hears", () => {
		expect(encounterDistance(600, 400)).toBe(400);
		expect(encounterDistance(300, 400)).toBe(300);
		expect(encounterDistance(300)).toBe(300);
	});
});

describe("restrictedPenalty (p167; M140)", () => {
	it("is −5 a Caliber of the highest-Caliber restricted item", () => {
		expect(restrictedPenalty(1)).toBe(-5);
		expect(restrictedPenalty(3)).toBe(-15);
		expect(restrictedPenalty(5)).toBe(-25);
	});

	it("is nothing when nothing restricted is sold, and −5 at least for a restricted lot", () => {
		expect(restrictedPenalty(0)).toBe(0);
		expect(restrictedLotPenalty(0)).toBe(-5);
		expect(restrictedLotPenalty(2)).toBe(-10);
	});
});
