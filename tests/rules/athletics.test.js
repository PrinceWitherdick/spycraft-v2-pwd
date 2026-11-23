import { describe, expect, it } from "vitest";
import {
	FORCED_MARCH_LOADS,
	RESTRAINTS,
	RUN_UP_FEET,
	TOW_MOST,
	canRunJump,
	liftOnClimb,
	skydiveSpotting,
	swimFeet,
	towLimit,
	bindingFrom,
	escapeTime,
	exertionBonuses,
	exertionDue,
	exertionEffect,
	exertionPicks,
	jumpDistance,
	overlandRates
} from "../../module/rules/athletics.js";

describe("Bind and Escape (p115–116)", () => {
	it("makes the Bind result + 10 the Escape DC, with an expert knot on a critical success", () => {
		expect(bindingFrom("success", 18)).toEqual({ dc: 28, error: 0, loose: false, unwatched: false });
		expect(bindingFrom("criticalSuccess", 30).error).toBe(2);
		expect(bindingFrom("error", 3)).toMatchObject({ loose: true, unwatched: false });
		expect(bindingFrom("criticalFailure", 3)).toMatchObject({ loose: true, unwatched: true });
	});

	it("prints Table 2.20", () => {
		expect(RESTRAINTS.handcuffs).toMatchObject({ dc: 30, error: 2, rounds: 10 });
		expect(RESTRAINTS.zipTies).toMatchObject({ dc: 25, error: 2, rounds: 5 });
		expect(RESTRAINTS.net).toMatchObject({ dc: 20, error: 1 });
	});

	it("takes a round off per point over the DC, half on a threat, a free action on a critical success", () => {
		expect(escapeTime("handcuffs", "success", 4)).toEqual({ count: 6, unit: "round" });
		expect(escapeTime("handcuffs", "success", 20)).toEqual({ count: 1, unit: "round" });
		expect(escapeTime("handcuffs", "threat", 1)).toEqual({ count: 5, unit: "round" });
		expect(escapeTime("net", "success", 3)).toEqual({ count: 1, unit: "full" });
		expect(escapeTime("knots", "criticalSuccess", 0)).toEqual({ count: 1, unit: "free" });
		expect(escapeTime("knots", "failure", -2)).toBeNull();
	});
});

describe("Speed Push, Power Lifting and Forced March (p116–119)", () => {
	it("buys a pick per 10 past the DC, counting no result above 50", () => {
		expect(exertionPicks(29, 20)).toBe(0);
		expect(exertionPicks(41, 20)).toBe(2);
		expect(exertionPicks(70, 20)).toBe(3);
	});

	it("gives +10 ft. for 2 minutes and 2d6 a minute, as the book's example", () => {
		// 40 against DC 20: 2 picks, one to Speed and one to time.
		expect(exertionEffect("speedPush", "success", { result: 40, dc: 20, steps: 1 }).boost)
			.toEqual({ kind: "speedPush", amount: 10, periods: 2, dice: 2, die: "d6" });
	});

	it("costs 1d4s on a threat, and nothing for a critical success's base", () => {
		expect(exertionEffect("powerLifting", "threat", { result: 25, dc: 20 }).boost).toMatchObject({ amount: 2, dice: 1, die: "d4" });
		expect(exertionEffect("powerLifting", "criticalSuccess", { result: 31, dc: 20, steps: 1 }).boost)
			.toMatchObject({ amount: 6, periods: 1, dice: 1, die: "d6" });
		expect(exertionEffect("speedPush", "criticalSuccess", { result: 22, dc: 20 }).boost.dice).toBe(0);
	});

	it("hurts with no boost on an error or critical failure", () => {
		expect(exertionEffect("forcedMarch", "error", { result: 2, dc: 20 })).toEqual({ harm: { subdual: "1d6" } });
		expect(exertionEffect("forcedMarch", "criticalFailure", { result: 2, dc: 20 })).toEqual({ harm: { subdual: "1d6", lethal: "1d6" } });
		expect(exertionEffect("forcedMarch", "failure", { result: 18, dc: 20 })).toEqual({});
	});

	it("charges each period as it ends, and adds the boost while it lasts", () => {
		const boost = { kind: "speedPush", amount: 10, periods: 2, start: 1000, paid: 0 };
		expect(exertionDue(boost, 1059)).toEqual({ due: 0, ended: false });
		expect(exertionDue(boost, 1060)).toEqual({ due: 1, ended: false });
		expect(exertionDue({ ...boost, paid: 1 }, 1300)).toEqual({ due: 1, ended: true });
		expect(exertionBonuses({ speedPush: boost }, 1100)).toEqual({ speed: 10, strength: 0, overland: 0 });
		expect(exertionBonuses({ speedPush: boost }, 1120)).toEqual({ speed: 0, strength: 0, overland: 0 });
		expect(exertionDue({ kind: "forcedMarch", periods: 1, start: 0 }, 3600)).toEqual({ due: 1, ended: true });
	});

	it("prints Table 2.21 and Table 2.22", () => {
		expect(FORCED_MARCH_LOADS.heavy).toEqual({ dc: 20, error: 4 });
		expect(FORCED_MARCH_LOADS.extreme).toBeNull();
		expect(overlandRates(30)).toEqual({
			base: { mph: 3, perDay: 24 }, plains: { mph: 2.4, perDay: 18 }, arctic: { mph: 1.8, perDay: 12 }, jungle: { mph: 1.2, perDay: 6 }
		});
		expect(overlandRates(35).base).toEqual({ mph: 3.5, perDay: 28 });
	});
});

describe("Jump (p109)", () => {
	it("jumps 22 ft. with a 27 on a running jump, as the book's example", () => {
		expect(jumpDistance("running", { result: 27 })).toEqual({ feet: 22, max: null });
	});

	it("divides by the jump's interval and scales by Speed", () => {
		expect(jumpDistance("standing", { result: 15 })).toEqual({ feet: 5, max: null });
		// The Sprint example: 10 ft. at Speed 40 becomes 13 ft.
		expect(jumpDistance("running", { result: 15, speed: 40 }).feet).toBe(13);
	});

	it("stops at the jump's multiple of height, and fails below the DC", () => {
		expect(jumpDistance("running", { result: 60, height: 6 })).toEqual({ feet: 36, max: 36 });
		expect(jumpDistance("runningHigh", { result: 30, height: 5 }).max).toBe(8);
		expect(jumpDistance("backward", { result: 9 })).toBeNull();
	});
});

describe("running jumps under a load or in armor (Table 2.11, p109; M141)", () => {
	it("needs a 20-ft. run up, and can't be made with a heavy load or worse", () => {
		expect(RUN_UP_FEET).toBe(20);
		expect(canRunJump({ load: "medium", armor: "M" })).toEqual({ allowed: true, reason: null });
		expect(canRunJump({ load: "heavy" })).toEqual({ allowed: false, reason: "load" });
		expect(canRunJump({ load: "overloaded" }).allowed).toBe(false);
	});

	it("can't be made in full armor, the heaviest class", () => {
		expect(canRunJump({ load: "light", armor: "F" })).toEqual({ allowed: false, reason: "armor" });
		expect(canRunJump({ load: "light", armor: "P" }).allowed).toBe(true);
		expect(canRunJump().allowed).toBe(true);
	});
});

describe("Swim's distance, towing and lifting on a climb (p116, p119–120; M141)", () => {
	it("swims ¼ the Speed, ½ on a critical success, rounded down, and nothing on a failure", () => {
		expect(swimFeet("success", 30)).toBe(7);
		expect(swimFeet("threat", 40)).toBe(10);
		expect(swimFeet("criticalSuccess", 30)).toBe(15);
		expect(swimFeet("failure", 30)).toBe(null);
		expect(swimFeet(null, 30)).toBe(null);
	});

	it("tows up to 2 people within twice the heaviest load at ⅛ the Speed", () => {
		expect(TOW_MOST).toBe(2);
		expect(swimFeet("success", 30, { towing: true })).toBe(3);
		expect(swimFeet("criticalSuccess", 40, { towing: true })).toBe(5);
		expect(towLimit(200)).toBe(400);
		expect(towLimit(undefined)).toBe(null);
	});

	it("lifts twice the heaviest load ¼ the Speed a round, ½ when the one lifted helps", () => {
		expect(liftOnClimb(30, 150)).toEqual({ pounds: 300, feet: 7, helped: 15 });
		expect(liftOnClimb(30, null).pounds).toBe(null);
	});
});

describe("spotting a skydiver (Table 2.12, p111; M141)", () => {
	it("gives each dive's Notice or Search DC and the parachute's open time", () => {
		expect(skydiveSpotting("standard")).toEqual({ dc: 20, open: { dice: "3d4", unit: "minute" } });
		expect(skydiveSpotting("tier1")).toEqual({ dc: 30, open: { dice: "3d4", unit: "round" } });
		expect(skydiveSpotting("tier2")).toEqual({ dc: 35, open: { dice: "2d4", unit: "round" } });
		expect(skydiveSpotting("tier3")).toEqual({ dc: 40, open: { dice: "1d4", unit: "round" } });
		// The lowest opening is open only to the round's end.
		expect(skydiveSpotting("tier4")).toEqual({ dc: 50, open: null });
	});
});
