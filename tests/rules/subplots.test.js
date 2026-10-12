import { describe, expect, it } from "vitest";
import { subplotCounts } from "../../module/rules/mission.js";
import {
	SUBPLOT_KINDS,
	activationCheck,
	activationDice,
	climaxReached,
	crossroadsAllowed,
	crossroadsStanding,
	debtOwed,
	ledgerEntry,
	legacySubplot,
	nemesisTier,
	subplotDc,
	subplotProgress,
	subplotThreatLevel,
	surpriseDice
} from "../../module/rules/subplots.js";

describe("Subplot kinds (p56–61)", () => {
	it("lists the 15 sample Subplots and a custom one", () => {
		expect(Object.keys(SUBPLOT_KINDS)).toHaveLength(16);
	});

	it("sets Challenge and save DCs from the Subplot's Threat Level", () => {
		expect(subplotDc("amnesia", 6)).toBe(21);
		expect(subplotDc("mistakenIdentity", 6)).toBe(21);
		expect(subplotDc("fear", 6)).toBe(16);
		expect(subplotDc("compulsion", 3)).toBe(13);
		expect(subplotDc("liaison", 6)).toBeNull();
		expect(subplotDc("wanted", 6)).toBeNull();
	});

	it("tracks progress by kind", () => {
		expect(subplotProgress({ kind: "fear", progress: 10 })).toEqual({ done: 10, need: 10, met: true });
		expect(subplotProgress({ kind: "liaison", progress: 2, challenges: 5 })).toEqual({ done: 2, need: 5, met: false });
		// An unset Complex Task counts as the shortest, 3 Challenges.
		expect(subplotProgress({ kind: "amnesia", progress: 3 }).met).toBe(true);
		expect(subplotProgress({ kind: "debt" }, { careerLevel: 4 }).need).toBe(200000);
		expect(subplotProgress({ kind: "discredited", target: 2 }, { standing: -3 })).toEqual({ done: -3, need: 2, met: false });
	});
});

describe("activation and Threat Level (p55–58)", () => {
	it("raises the Threat Level by the GC's raise (up to 2), a Crossroads Title and a finale", () => {
		expect(subplotThreatLevel({ threatLevel: 5 })).toBe(5);
		expect(subplotThreatLevel({ threatLevel: 5, raise: 3 })).toBe(7);
		expect(subplotThreatLevel({ threatLevel: 5, crossroads: "hardened" })).toBe(9);
		expect(subplotThreatLevel({ threatLevel: 5, finale: true })).toBe(6);
	});

	it("gives the GC 1 die, and 1 per level raised", () => {
		expect(activationDice()).toBe(1);
		expect(activationDice(2)).toBe(3);
	});

	it("holds the GC to 1 Subplot a character and 3 a mission", () => {
		expect(activationCheck({ a: 1, b: 1, c: 1 })).toEqual({ characters: [], mission: false, total: 3 });
		expect(activationCheck({ a: 2, b: 1, c: 1 })).toEqual({ characters: ["a"], mission: true, total: 4 });
	});

	it("rolls the climax on twice the missions active or less, as the book's example", () => {
		expect(climaxReached(4, 2)).toBe(true);
		expect(climaxReached(5, 2)).toBe(false);
	});

	it("works out surprise dice, a nemesis' Tier and a debt", () => {
		expect(surpriseDice(1)).toBe(1);
		expect(surpriseDice(3)).toBe(3);
		expect(nemesisTier(2)).toBe(3);
		expect(nemesisTier(3)).toBe(4);
		expect(nemesisTier(12)).toBe(5);
		expect(debtOwed(7)).toBe(350000);
	});
});

describe("Crossroads Subplots (Table 1.16, p55–56)", () => {
	it("needs the level, the completed Subplots and the lower Titles", () => {
		expect(crossroadsAllowed("seasoned", { careerLevel: 2, completed: 2 }).allowed).toBe(true);
		expect(crossroadsAllowed("seasoned", { careerLevel: 1, completed: 2 }).level).toBe(false);
		expect(crossroadsAllowed("weathered", { careerLevel: 9, completed: 5 }).order).toBe(false);
		expect(crossroadsAllowed("weathered", { careerLevel: 9, completed: 5, held: "seasoned" }).allowed).toBe(true);
	});

	it("marks each Title earned, held, unearned, ready or locked", () => {
		const statuses = (input) => crossroadsStanding(input).map((row) => row.status);
		expect(statuses({ careerLevel: 1, completed: 0 })).toEqual(["locked", "locked", "locked", "locked"]);
		expect(statuses({ careerLevel: 2, completed: 2 })).toEqual(["ready", "locked", "locked", "locked"]);
		expect(statuses({ careerLevel: 9, completed: 5, held: "seasoned" })).toEqual(["held", "ready", "locked", "locked"]);
		// A Title set by hand without its level, below one taken in order.
		expect(statuses({ careerLevel: 9, completed: 5, held: "hardened" })).toEqual(["earned", "earned", "unearned", "locked"]);
	});
});

describe("what the ledger reads (p55)", () => {
	it("counts a Subplot at its own Threat Level", () => {
		const entries = [
			ledgerEntry({ name: "Crossroads", active: true, crossroads: "seasoned", raise: 1 }),
			ledgerEntry({ name: "Idle", active: false }),
			ledgerEntry({ name: "Done", active: true, completed: true })
		];
		expect(subplotCounts(entries)).toEqual({ active: 1, completed: 1, raised: { active: 3, completed: 0 } });
	});

	it("keeps a moved Dossier row counting as it did", () => {
		expect(legacySubplot({ name: "Old", completed: false })).toEqual({
			name: "Old", system: { kind: "custom", active: true, completed: false, awarded: false }
		});
		expect(ledgerEntry({ name: "Row" }).active).toBe(true);
	});
});
