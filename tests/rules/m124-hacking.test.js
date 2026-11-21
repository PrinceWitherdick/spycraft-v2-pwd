import { describe, expect, it } from "vitest";
import {
	ALONGSIDE_COMBAT,
	TRANSFER_PENALTY,
	actQualifies,
	combatRoundsFor,
	incentivesOf,
	refusedByFreePrey,
	situationModifiers,
	tortureThreshold,
	transferPenalty,
	transferSeconds,
	violenceThreshold
} from "../../module/rules/conflicts.js";
import { CORE_COMMANDS, REMOTE_PENALTY, SEARCH_TIMES, lockedOutOf, pagesPerRound } from "../../module/rules/core-commands.js";

/** An interrogation's stored state, for situationModifiers. */
const interrogation = (setup) => ({ type: "interrogation", predator: "a", sides: { a: {}, b: {} }, setup: { situation: "imprisoned", hope: "none", duress: "none", ...setup } });

describe("a hack alongside a combat (p373, Table 6.6)", () => {
	it("may run beside a combat, as a chase may", () => {
		expect(ALONGSIDE_COMBAT).toEqual(["chase", "hacking"]);
	});

	it("spans as many combat rounds as its length in 6-second rounds", () => {
		expect(combatRoundsFor(6)).toBe(1);
		expect(combatRoundsFor(30)).toBe(5);
		expect(combatRoundsFor(40)).toBe(7);
		expect(combatRoundsFor(null)).toBe(1);
	});
});

describe("file transfers (p375–376)", () => {
	it("take their full rounds after any Research, and cost −4 while they outlast the round", () => {
		expect(transferSeconds({ rounds: 3 })).toBe(18);
		expect(transferSeconds({ rounds: 1, researchSeconds: 120 })).toBe(126);
		expect(TRANSFER_PENALTY).toBe(-4);
		expect(transferPenalty(18, 6)).toBe(-4);
		expect(transferPenalty(6, 6)).toBe(0);
		expect(transferPenalty(0, 6)).toBe(0);
	});

	it("shows on the hacker's opposed check", () => {
		const hack = { type: "hacking", predator: "a", duration: 6, sides: { a: {}, b: {} }, setup: { silhouettes: 0, transfers: { a: { seconds: 30 } } } };
		expect(situationModifiers(hack, "predator").find((row) => row.label === "transfer")?.value).toBe(-4);
		expect(situationModifiers(hack, "prey").find((row) => row.label === "transfer")).toBeUndefined();
	});
});

describe("the core commands the GC played (p376)", () => {
	it("reads pages a round by the lower of Int and Wis above 10", () => {
		expect(pagesPerRound(15, 12)).toBe(3);
		expect(pagesPerRound(9, 18)).toBe(1);
		expect(pagesPerRound(14, 14)).toBe(5);
	});

	it("makes a check through a peripheral at −4, and searches in Table 2.33's time", () => {
		expect(REMOTE_PENALTY).toBe(-4);
		expect(SEARCH_TIMES.personalComputer).toEqual({ formula: "1d6", times: 1, unit: "minute" });
		expect(SEARCH_TIMES.internet).toEqual({ formula: "2d6", times: 10, unit: "minute" });
	});

	it("keeps a restricted user out", () => {
		expect(lockedOutOf(["Actor.a"], "Actor.a")).toBe(true);
		expect(lockedOutOf(["Actor.a"], "Actor.b")).toBe(false);
		expect(lockedOutOf(undefined, "Actor.a")).toBe(false);
	});

	it("carries out every one it builds", () => {
		for (const key of ["viewFile", "usePeripheral", "searchSystem", "alterRecords", "authorizeUser"]) expect(CORE_COMMANDS[key].data, key).toBe(true);
		expect(CORE_COMMANDS.changeNetwork.data, "still the GC's").toBe(false);
	});
});

describe("interrogation violence and torture (p382–383)", () => {
	it("needs 5 lethal damage or 1/4 the wounds for violence, and 10 or 1/3 or a critical injury for torture", () => {
		expect(violenceThreshold(12)).toBe(3);
		expect(violenceThreshold(40)).toBe(5);
		expect(tortureThreshold(12)).toBe(4);
		expect(tortureThreshold(45)).toBe(10);
		expect(actQualifies("violence", { damage: 3, wounds: 12 })).toBe(true);
		expect(actQualifies("violence", { damage: 2, wounds: 12 })).toBe(false);
		expect(actQualifies("torture", { damage: 1, wounds: 45, critical: true })).toBe(true);
		expect(actQualifies("torture", { damage: 9, wounds: 45 })).toBe(false);
	});

	it("isn't submitted to by a Prey free to leave, who takes no incentive either", () => {
		expect(refusedByFreePrey({ situation: "leave" }, "duress", "actTorture")).toBe(true);
		expect(refusedByFreePrey({ situation: "leave" }, "duress", "threatDeath")).toBe(false);
		expect(refusedByFreePrey({ situation: "leave" }, "incentive", "money")).toBe(true);
		expect(refusedByFreePrey({ situation: "imprisoned" }, "duress", "actTorture")).toBe(false);
		const free = situationModifiers(interrogation({ situation: "leave", duress: "actTorture", incentives: { money: true } }), "predator");
		expect(free.find((row) => row.label === "duress")).toBeUndefined();
		expect(free.find((row) => row.label === "incentive")).toBeUndefined();
	});
});

describe("interrogation incentives stack (Table 6.11, p383)", () => {
	it("adds every incentive's row, money with its doublings", () => {
		const rows = situationModifiers(interrogation({ incentives: { money: true, protection: true }, moneyDoublings: 1 }), "predator");
		expect(rows.find((row) => row.label === "incentive")).toEqual({ label: "incentive", value: 2 + 2 + 6, error: 2 });
	});

	it("reads an older conflict's single incentive as a list of one, and 'none' as none", () => {
		expect(incentivesOf({ incentive: "money" })).toEqual(["money"]);
		expect(incentivesOf({ incentive: "none" })).toEqual([]);
		expect(incentivesOf({ incentives: ["immunity", "none", "bogus"] })).toEqual(["immunity"]);
		const old = situationModifiers(interrogation({ incentive: "money" }), "predator");
		expect(old.find((row) => row.label === "incentive")?.value).toBe(2);
	});
});
