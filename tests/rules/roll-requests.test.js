import { describe, expect, it } from "vitest";
import { checkRanges } from "../../module/rules/checks.js";
import {
	REQUEST_LIMITS,
	clampRequest,
	mayRollRequest,
	requestMode,
	requestRows
} from "../../module/rules/roll-requests.js";

describe("clampRequest", () => {
	it("keeps whole numbers within the limits", () => {
		expect(clampRequest({ threat: "2", error: 1.7, modifier: -3 })).toEqual({ threat: 2, error: 1, modifier: -3 });
		expect(clampRequest({ threat: 99, error: -99, modifier: 9 })).toEqual({
			threat: REQUEST_LIMITS.threat.max,
			error: REQUEST_LIMITS.error.min,
			modifier: 4
		});
	});

	it("reads blanks as nothing", () => {
		expect(clampRequest({ threat: "", error: null })).toEqual({ threat: 0, error: 0, modifier: 0 });
	});

	it("drops threat and error adjustments from a save, which can't threaten or err (p349)", () => {
		expect(clampRequest({ kind: "save", threat: 2, error: 2, modifier: 2 })).toEqual({ threat: 0, error: 0, modifier: 2 });
	});

	it("widens and narrows the ranges through the check's own increases", () => {
		expect(checkRanges({ threatIncrease: 2, errorIncrease: 1 })).toEqual({ threat: 18, error: 2 });
		// Narrowed past nothing: no roll threatens, and the error range stops at 0.
		expect(checkRanges({ threatIncrease: -1, errorIncrease: -3 })).toEqual({ threat: 21, error: 0 });
	});
});

describe("requestMode", () => {
	it("forces a save active and a Knowledge check passive", () => {
		expect(requestMode("save", "secret")).toBe("active");
		expect(requestMode("knowledge", "active")).toBe("passive");
	});

	it("forces a skill check's mode only when the GC picks one", () => {
		expect(requestMode("skill", "")).toBeNull();
		expect(requestMode("skill", "secret")).toBe("secret");
		expect(requestMode("skill", "sideways")).toBeNull();
	});
});

describe("requestRows", () => {
	const participants = [{ actor: "a", name: "Ace" }, { actor: "b", name: "Bee" }, { actor: "c", name: "Cee" }];

	it("shows who's waiting, who rolled, and hides secret and passive results (p91)", () => {
		const outcomes = new Map([
			["a", { mode: "active", result: 17, success: true }],
			["b", { mode: "secret", result: 25, success: true }]
		]);
		expect(requestRows(participants, outcomes)).toEqual([
			{ id: "a", name: "Ace", status: "rolled", result: 17, success: true },
			{ id: "b", name: "Bee", status: "hidden", result: null, success: null },
			{ id: "c", name: "Cee", status: "waiting", result: null, success: null }
		]);
	});

	it("leaves success open until the card has a DC", () => {
		const outcomes = new Map([["a", { mode: "active", result: 12, success: null }]]);
		expect(requestRows(participants, outcomes)[0].success).toBeNull();
	});
});

describe("mayRollRequest", () => {
	const participants = [{ actor: "a" }, { actor: "b" }];

	it("lets each agent asked roll once", () => {
		const rolled = new Set(["a"]);
		expect(mayRollRequest(participants, rolled, "a")).toBe(false);
		expect(mayRollRequest(participants, rolled, "b")).toBe(true);
		expect(mayRollRequest(participants, rolled, "z")).toBe(false);
	});
});
