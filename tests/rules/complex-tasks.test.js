import { describe, expect, it } from "vitest";
import { CHALLENGES, PRESSURE_STRESS, challengeDelta, pressureStress, subplotChallenge, taskProgress } from "../../module/rules/complex-tasks.js";
import { NO_CAMPAIGN, campaignEffects, complexChallenges } from "../../module/rules/campaign-qualities.js";

const challenge = (success, extra = {}) => ({ kind: "challenge", success, ...extra });
const pressure = (success, extra = {}) => ({ kind: "pressure", success, ...extra });

describe("Complex Tasks (p101–102)", () => {
	it("usually take 2 to 10 Challenges", () => {
		expect(CHALLENGES.min).toBe(2);
		expect(CHALLENGES.max).toBe(10);
	});

	it("count a success as 1 Challenge and a critical success as 2", () => {
		const progress = taskProgress({ need: 4 }, [challenge(true), challenge(false), challenge(true, { critical: true })]);
		expect(progress).toMatchObject({ done: 3, complete: false, failed: false, next: "challenge" });
		expect(taskProgress({ need: 4 }, [challenge(true), challenge(true, { critical: true }), challenge(true)]).complete).toBe(true);
	});

	it("never count past the Challenges needed, and stop counting once complete", () => {
		const done = taskProgress({ need: 2 }, [challenge(true, { critical: true }), challenge(false, { criticalFailure: true, errorDice: 2 })]);
		expect(done).toMatchObject({ done: 2, complete: true, next: null });
	});

	it("undo as many Challenges as dice spent on a critical failure, failing below 0", () => {
		const undone = taskProgress({ need: 5 }, [challenge(true), challenge(true), challenge(false, { criticalFailure: true, errorDice: 1 })]);
		expect(undone.done).toBe(1);
		const lost = taskProgress({ need: 5 }, [challenge(true), challenge(false, { criticalFailure: true, errorDice: 2 }), challenge(true)]);
		expect(lost).toMatchObject({ failed: true, done: 0, next: null });
	});

	it("raise the error range after each failure by the GC's choice", () => {
		expect(taskProgress({ need: 5, errorRise: 2 }, [challenge(false), challenge(true), challenge(false)]).errorIncrease).toBe(4);
		expect(taskProgress({ need: 5 }, [challenge(false)]).errorIncrease).toBe(0);
	});

	it("say how many Challenges are left, less any The Notebook cut (p35)", () => {
		expect(taskProgress({ need: 5 }, [challenge(true)]).remaining).toBe(4);
		expect(taskProgress({ need: 6, cuts: [{ count: 2 }] }, [challenge(true)]).remaining).toBe(3);
		expect(taskProgress({ need: 3, cuts: [{ count: 4 }] }, []).remaining).toBe(0);
		expect(taskProgress({ need: 2 }, [challenge(true, { critical: true })]).remaining).toBe(0);
	});

	it("wait for a DC before counting a check", () => {
		const progress = taskProgress({ need: 3 }, [challenge(null), challenge(true)]);
		expect(progress).toMatchObject({ done: 1, pending: 1 });
	});

	describe("under pressure", () => {
		it("need a passed Resolve (Con) check before each Challenge", () => {
			expect(taskProgress({ need: 3, pressure: true }, []).next).toBe("pressure");
			expect(taskProgress({ need: 3, pressure: true }, [pressure(false)]).next).toBe("pressure");
			expect(taskProgress({ need: 3, pressure: true }, [pressure(true)]).next).toBe("challenge");
			expect(taskProgress({ need: 3, pressure: true }, [pressure(true), challenge(true)]).next).toBe("pressure");
		});

		it("end on a critical success, and raise later error ranges on a critical failure", () => {
			const immune = taskProgress({ need: 3, pressure: true }, [pressure(true, { critical: true }), challenge(true)]);
			expect(immune).toMatchObject({ immune: true, next: "challenge" });
			const shaken = taskProgress({ need: 3, pressure: true }, [pressure(false, { criticalFailure: true }), pressure(true)]);
			expect(shaken).toMatchObject({ errorIncrease: 1, next: "challenge" });
		});

		it("cost 1d6 stress on a failure", () => {
			expect(pressureStress(pressure(false))).toBe(PRESSURE_STRESS);
			expect(pressureStress(pressure(true))).toBeNull();
			expect(pressureStress(pressure(null))).toBeNull();
			expect(pressureStress(challenge(false))).toBeNull();
		});
	});

	it("take a Challenge off under speed-frame and add one under thriller (p101, p410)", () => {
		expect(complexChallenges(NO_CAMPAIGN, 5)).toBe(5);
		expect(complexChallenges(campaignEffects(["speedFrame"]), 5)).toBe(4);
		expect(complexChallenges(campaignEffects(["thriller"]), 5)).toBe(6);
	});
});

describe("a Challenge's effect on the count (p101–102)", () => {
	it.each([
		[challenge(true, { critical: true }), 2],
		[challenge(true), 1],
		[challenge(false), 0],
		[challenge(false, { criticalFailure: true, errorDice: 3 }), -3],
		[challenge(null), 0]
	])("%o counts %d", (result, delta) => {
		expect(challengeDelta(result)).toBe(delta);
	});
});

describe("a Subplot's Complex Task (p56–59)", () => {
	it("moves by the difference a card makes, so a later boost or a deleted card counts", () => {
		expect(subplotChallenge({ progress: 2, need: 5, before: 0, after: 1 })).toEqual({ progress: 3, completed: false, failed: false, applied: 1 });
		expect(subplotChallenge({ progress: 3, need: 5, before: 1, after: 2 })).toEqual({ progress: 4, completed: false, failed: false, applied: 2 });
		expect(subplotChallenge({ progress: 4, need: 5, before: 2, after: 0 })).toEqual({ progress: 2, completed: false, failed: false, applied: 0 });
	});

	it("completes at its last Challenge and fails below 0", () => {
		expect(subplotChallenge({ progress: 4, need: 5, after: 2 })).toEqual({ progress: 5, completed: true, failed: false, applied: 1 });
		expect(subplotChallenge({ progress: 1, need: 5, after: -2 })).toEqual({ progress: 0, completed: false, failed: true, applied: -1 });
	});

	it("takes back only what a card really moved the count by", () => {
		// A critical failure at 0 moves nothing, so deleting its card leaves 0.
		const failed = subplotChallenge({ progress: 0, need: 5, after: -2 });
		expect(subplotChallenge({ progress: failed.progress, need: 5, before: failed.applied, after: 0 }).progress).toBe(0);
		// A critical success one short of the end moves it 1, so deleting it goes back 1.
		const finished = subplotChallenge({ progress: 4, need: 5, after: 2 });
		expect(subplotChallenge({ progress: finished.progress, need: 5, before: finished.applied, after: 0 }).progress).toBe(4);
	});
});
