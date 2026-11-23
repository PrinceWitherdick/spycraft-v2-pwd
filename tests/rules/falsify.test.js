import { describe, expect, it } from "vitest";
import {
	AUTHENTICATE_MOST_QUESTIONS,
	COVER_UP,
	FACADE_UNIT_SECONDS,
	authenticateResult,
	coverTask,
	coverUpEffects,
	facadeEdge,
	facadeObserver,
	forgeryForm,
	observerRows,
	recheckAfter,
	recheckDue,
	seesThrough,
	seesThroughForm,
	watchAfter
} from "../../module/rules/falsify.js";

describe("disguises and forgeries as standing DCs (p131–132)", () => {
	it("makes no façade of a cover identity, whose Power Rating sets a DC", () => {
		expect(forgeryForm("identity3")).toBe(null);
		expect(forgeryForm("mediaMajor")).toBe("media");
		expect(forgeryForm("item30")).toBe("item");
		expect(forgeryForm(null)).toBe(null);
	});

	it("lets Authenticate see through items and Examine Media through media, and Notice or Search through either", () => {
		expect(seesThroughForm("analysis.authenticate", "item")).toBe(true);
		expect(seesThroughForm("analysis.authenticate", "media")).toBe(false);
		expect(seesThroughForm("analysis.examineMedia", "media")).toBe(true);
		expect(seesThroughForm("notice.awareness", "media")).toBe(true);
		expect(seesThroughForm("athletics.climb", "item")).toBe(false);
	});

	it("keeps the forger's knowledge with the façade and leaves familiarity and attitude to each observer", () => {
		const picks = [
			{ group: "forgery", row: "item30" },
			{ group: "knowledge", row: "intimate" },
			{ group: "familiarity", row: "personal" }
		];
		expect(facadeObserver("forgery", picks)).toEqual({ modifier: -10, error: 4 });
		expect(observerRows("forgery", { familiarity: "personal", attitude: "suspicious" })).toEqual({ modifier: 14, error: 0 });
		expect(observerRows("disguise", { familiarity: "stranger" })).toEqual({ modifier: 0, error: 3 });
		expect(observerRows("disguise", { attitude: "indifferent" })).toEqual({ modifier: -4, error: 1 });
	});

	it("widens the error range on a critical success, the threat range on a critical failure, and exposes it after an error", () => {
		expect(facadeEdge("criticalSuccess")).toEqual({ error: 2, threat: 0, exposed: false });
		expect(facadeEdge("criticalFailure")).toEqual({ error: 0, threat: 2, exposed: false });
		expect(facadeEdge("error")).toEqual({ error: 0, threat: 0, exposed: true });
		expect(facadeEdge("success")).toEqual({ error: 0, threat: 0, exposed: false });
	});

	it("sees through on a higher result, a tie going to the higher bonus", () => {
		expect(seesThrough({ result: 21, bonus: 2 }, { result: 20, bonus: 9 })).toBe(true);
		expect(seesThrough({ result: 20, bonus: 9 }, { result: 20, bonus: 5 })).toBe(true);
		expect(seesThrough({ result: 20, bonus: 5 }, { result: 20, bonus: 5 })).toBe(false);
		expect(seesThrough({ result: 12, bonus: 9 }, { result: 20, bonus: 5 })).toBe(false);
	});

	it("checks again after 1, 2, then 4 of the unit, until seeing through or a critical failure", () => {
		expect([1, 2, 3, 4].map(recheckAfter)).toEqual([1, 2, 4, 8]);
		const first = watchAfter(null, { tier: "failure", seen: false });
		expect(first).toEqual({ checks: 1, seen: false, fooled: false });
		expect(watchAfter(first, { tier: "criticalFailure", seen: false })).toEqual({ checks: 2, seen: false, fooled: true });
		expect(watchAfter(first, { tier: "success", seen: true })).toEqual({ checks: 2, seen: true, fooled: false });
	});
});

describe("Cover Up (p131)", () => {
	it("applies an effect for each 5 over the DC, at least two on a threat and three on a critical success", () => {
		expect(coverUpEffects("success", { result: 34, dc: 20 })).toEqual({ tampering: 2, sloppy: 0 });
		expect(coverUpEffects("success", { result: 22, dc: 20 })).toEqual({ tampering: 0, sloppy: 0 });
		expect(coverUpEffects("threat", { result: 22, dc: 20 })).toEqual({ tampering: 2, sloppy: 0 });
		expect(coverUpEffects("criticalSuccess", { result: 26, dc: 20 })).toEqual({ tampering: 3, sloppy: 0 });
		expect(coverUpEffects("failure", { result: 10, dc: 20 })).toEqual({ tampering: 0, sloppy: 0 });
	});

	it("leaves the GC one sloppy effect on an error, and one more a die on a critical failure, up to 4", () => {
		expect(coverUpEffects("error", { result: 5, dc: 20 })).toEqual({ tampering: 0, sloppy: 1 });
		expect(coverUpEffects("criticalFailure", { result: 5, dc: 20, errorDice: 2 })).toEqual({ tampering: 0, sloppy: 3 });
		expect(coverUpEffects("criticalFailure", { result: 5, dc: 20, errorDice: 9 }).sloppy).toBe(COVER_UP.sloppiest);
	});

	it("adds Challenges, DC and error range within their limits", () => {
		const task = { need: 9, dc: 25, baseError: 1, coverUp: null };
		const covered = coverTask(task, { challenges: 2, dc: 5, error: 6 });
		// 10 Challenges at most in the mystery, DC +20 and +4 error range at most.
		expect(covered).toEqual({ need: 10, dc: 45, baseError: 1, coverUp: { challenges: 1, dc: 20, error: 4 } });
		expect(coverTask(covered, { dc: 1 }).dc).toBe(45);
		expect(coverTask(covered, { dc: -1 }).dc).toBe(40);
	});

	it("caps the cover-ups' DC at +20 across checks", () => {
		const once = coverTask({ need: 4, dc: 20, baseError: 1 }, { dc: 3 });
		expect(once.coverUp.dc).toBe(15);
		const twice = coverTask(once, { dc: 3 });
		expect(twice).toMatchObject({ dc: 40, coverUp: { dc: 20 } });
	});

	it("takes sloppy steps off, to 1 Challenge, DC 10 and error range 1", () => {
		const task = { need: 2, dc: 15, baseError: 1, coverUp: { challenges: 0, dc: 0, error: 1 } };
		const sloppy = coverTask(task, { challenges: -3, dc: -2, error: -3 });
		expect(sloppy).toEqual({ need: 1, dc: 10, baseError: 1, coverUp: { challenges: -1, dc: -5, error: 0 } });
	});
});

describe("Authenticate's verdict and questions (p112; M141)", () => {
	it("finds a genuine item genuine and a fake fake on a success, and can't tell on a failure", () => {
		expect(authenticateResult("success", { fake: false })).toEqual({ verdict: "genuine", wrong: false, questions: 0 });
		expect(authenticateResult("success", { fake: true })).toEqual({ verdict: "fake", wrong: false, questions: 0 });
		expect(authenticateResult("failure", { fake: true })).toEqual({ verdict: null, wrong: false, questions: 0 });
		expect(authenticateResult(null, { fake: false })).toBe(null);
	});

	it("reverses the verdict on an error or critical failure, which the examiner can't know", () => {
		expect(authenticateResult("error", { fake: false })).toEqual({ verdict: "fake", wrong: true, questions: 0 });
		expect(authenticateResult("criticalFailure", { fake: true })).toEqual({ verdict: "genuine", wrong: true, questions: 0 });
	});

	it("asks 1 question about the maker on a threat, and 1 more per die on a critical success, 5 at most", () => {
		expect(authenticateResult("threat", { fake: false }).questions).toBe(1);
		expect(authenticateResult("criticalSuccess", { fake: true, dice: 2 }).questions).toBe(3);
		expect(authenticateResult("criticalSuccess", { fake: false, dice: 9 }).questions).toBe(AUTHENTICATE_MOST_QUESTIONS);
		expect(AUTHENTICATE_MOST_QUESTIONS).toBe(5);
	});
});

describe("a façade's next look on the clock (p132; M141)", () => {
	it("makes an observer who bought a disguise due again 1, 2 and 4 hours on, and a forgery's in days", () => {
		const first = watchAfter(null, { tier: "failure", seen: false, now: 1000, unit: "hour" });
		expect(first.dueAt).toBe(1000 + 3600);
		const second = watchAfter(first, { tier: "failure", seen: false, now: 5000, unit: "hour" });
		expect(second.dueAt).toBe(5000 + 2 * 3600);
		const third = watchAfter(second, { tier: "failure", seen: false, now: 0, unit: "day" });
		expect(third.dueAt).toBe(4 * FACADE_UNIT_SECONDS.day);
		// One who saw through it, or was fooled for good, never looks again.
		expect(watchAfter(first, { tier: "success", seen: true, now: 0, unit: "hour" }).dueAt).toBeUndefined();
		expect(watchAfter(first, { tier: "criticalFailure", seen: false, now: 0, unit: "hour" }).dueAt).toBeUndefined();
	});

	it("is due once the clock reaches the time, and only once", () => {
		const watch = { checks: 1, seen: false, fooled: false, dueAt: 3600 };
		expect(recheckDue(watch, 3599)).toBe(false);
		expect(recheckDue(watch, 3600)).toBe(true);
		expect(recheckDue({ ...watch, prompted: true }, 9000)).toBe(false);
		expect(recheckDue({ ...watch, seen: true }, 9000)).toBe(false);
		expect(recheckDue({ checks: 1, seen: false, fooled: false }, 9000)).toBe(false);
	});
});
