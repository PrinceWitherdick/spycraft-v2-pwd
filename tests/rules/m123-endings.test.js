import { describe, expect, it } from "vitest";
import { KEEP_TABS_LEAD, LEGAL_ACTION, SLOW_AMBUSH_DICE, STAY_INSIDE_LEAD, stringAlongState } from "../../module/rules/conflict-endings.js";
import { standingValue } from "../../module/rules/mission.js";
import { PERFORMANCE_CLOSE, chaseDistance, crisisRollers, largePreyCount, resolveCrisis } from "../../module/rules/conflicts.js";
import { CALLED_OFF, barredBy, conflictBars, spurnedCap, spurnedEffect, turnedBy, wonOverBy, wonOverFor } from "../../module/rules/intel.js";
import { CONFRONT_TYPES, leftForConfront } from "../../module/rules/own-gear.js";

describe("an infiltration's endings (p381)", () => {
	it("restarts at Lead 2 once the infiltrator inside seeks a benefit", () => {
		expect(STAY_INSIDE_LEAD).toBe(2);
	});

	it("strings the infiltrator along at Lead 8, 1 more error range and 2 more dice each time", () => {
		expect(stringAlongState(1)).toEqual({ lead: 8, error: 1, dice: 2 });
		expect(stringAlongState(2)).toEqual({ lead: 8, error: 2, dice: 4 });
	});

	it("charges legal action as 4 Reputation or $200,000 Net Worth, on the campaign's money scale", () => {
		expect(LEGAL_ACTION).toEqual({ reputation: 4, netWorth: 200000 });
		expect(standingValue("reputation", LEGAL_ACTION)).toBe(4);
		expect(standingValue("netWorth", LEGAL_ACTION)).toBe(200000);
		expect(standingValue("netWorth", LEGAL_ACTION, 0.01)).toBe(2000);
	});

	it("gives a slow ambush 4 free dice", () => {
		expect(SLOW_AMBUSH_DICE).toBe(4);
	});
});

describe("a manhunt's endings and bar (p384, p388)", () => {
	it("keeps tabs from Lead 1", () => {
		expect(KEEP_TABS_LEAD).toBe(1);
	});

	it("bars a Predator whose manhunt was called off from hunting anyone this mission", () => {
		const parties = { predator: ["Actor.hunter"], prey: ["Actor.fox"] };
		const [bar] = conflictBars("manhunt", "prey", parties, CALLED_OFF);
		expect(bar).toEqual({ kind: "barred", conflict: "manhunt", by: [], against: ["Actor.hunter"], any: true });
		expect(barredBy([bar], "manhunt", { predator: ["Actor.hunter"], prey: ["Actor.someoneElse"] })).toBe(bar);
		expect(barredBy([bar], "manhunt", { predator: ["Actor.other"], prey: ["Actor.fox"] })).toBeNull();
	});

	it("doesn't bar one the Prey won some other way, or the Predator won", () => {
		const parties = { predator: ["Actor.hunter"], prey: ["Actor.fox"] };
		expect(conflictBars("manhunt", "prey", parties, "spycraft.conflict.conceded")).toEqual([]);
		expect(conflictBars("manhunt", "predator", parties, CALLED_OFF)).toEqual([]);
	});

	it("counts each member of the Prey group above 3 (Table 6.14, p386)", () => {
		expect([2, 3, 4, 6].map(largePreyCount)).toEqual([0, 0, 1, 3]);
	});
});

describe("a spurned seduction (p390)", () => {
	it("locks the Prey's disposition toward its Predator from rising", () => {
		const effect = spurnedEffect("seduction", "prey", { predator: ["Actor.romeo"], prey: ["Actor.target"] });
		expect(effect).toEqual({ kind: "spurned", by: ["Actor.target"], against: ["Actor.romeo"] });
		expect(spurnedCap([effect], "Actor.target", "Actor.romeo")).toBe(true);
		expect(spurnedCap([effect], "Actor.target", "Actor.someoneElse")).toBe(false);
		expect(spurnedEffect("seduction", "predator", { predator: ["a"], prey: ["b"] })).toBeNull();
		expect(spurnedEffect("interrogation", "prey", { predator: ["a"], prey: ["b"] })).toBeNull();
	});
});

describe("Conspiracy's second stage (p379)", () => {
	it("wins over one already turned: no longer turned, and joining the Predator's side", () => {
		const effects = [
			{ kind: "conspiracy", turned: ["Actor.guard"], by: ["Actor.agent"] },
			{ kind: "conspiracy", turned: [], won: ["Actor.guard"], by: ["Actor.agent"] }
		];
		expect(wonOverBy(effects, "Actor.guard")).toBe(effects[1]);
		expect(turnedBy(effects, "Actor.guard")).toBeNull();
		expect(turnedBy(effects.slice(0, 1), "Actor.guard")).toBe(effects[0]);
		expect(wonOverFor(effects, ["Actor.agent"])).toEqual(["Actor.guard"]);
		expect(wonOverFor(effects, ["Actor.stranger"])).toEqual([]);
	});
});

describe("a performance aircraft closing in (Table 6.2, p367)", () => {
	it("closes to 200 ft. a Lead point against another aircraft only", () => {
		expect(chaseDistance(["performanceAircraft", "lightAircraft"]).feet).toBe(200);
		expect(chaseDistance(["performanceAircraft", "performanceAircraft"]).feet).toBe(1000);
		expect(chaseDistance(["performanceAircraft", "performanceAircraft"], [true, false]).feet).toBe(PERFORMANCE_CLOSE);
		expect(chaseDistance(["performanceAircraft", "standardGround"], [true, false]).feet).toBe(50);
	});
});

describe("a Confront carries only Possessions (p387)", () => {
	it("leaves behind weapons and armor that aren't Possessions", () => {
		expect(CONFRONT_TYPES).toEqual(["weapon", "armor"]);
		expect(leftForConfront("weapon", "mission", ["possession"])).toBe(true);
		expect(leftForConfront("weapon", "possession", ["possession"])).toBe(false);
		expect(leftForConfront("gear", "mission", ["possession"])).toBe(false);
	});
});

describe("each participant makes the Crisis (p369, p372)", () => {
	it("names every character of a side, but one driver for a vehicle", () => {
		expect(crisisRollers("brainwashing", { roller: "A", helpers: ["B", "C"] })).toEqual(["A", "B", "C"]);
		expect(crisisRollers("chase", { roller: "A", helpers: ["B"], vehicle: "V" })).toEqual(["A"]);
		expect(crisisRollers("chase", { roller: "", helpers: [] })).toEqual([""]);
	});

	it("fails a side only when every participant failed, each skip shifting the Lead", () => {
		expect(resolveCrisis("chase", { predator: ["fail", "pass"], prey: ["pass"] }).winner).toBeNull();
		expect(resolveCrisis("chase", { predator: ["fail", "fail"], prey: ["pass"] })).toMatchObject({ winner: "prey", failed: ["predator"] });
		const skipped = resolveCrisis("brainwashing", { predator: ["skip", "skip"], prey: ["pass"] });
		expect(skipped.shift).toBe(2 * resolveCrisis("brainwashing", { predator: "skip", prey: "pass" }).shift);
		expect(resolveCrisis("chase", { predator: "fail", prey: "pass" }).winner, "the old single result still reads").toBe("prey");
	});
});
