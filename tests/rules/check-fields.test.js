import { describe, expect, it } from "vitest";
import {
	CROSS_CHECK_TIME,
	PROJECT_INVESTMENTS,
	RETRY_ERROR_GROWTH,
	crossCheckFor,
	crossCheckable,
	failedAttempts,
	investmentCharge,
	projectInvestment,
	retryCheck,
	retryReadyAt,
	retryWait,
	tagsCrossCheck,
	trySeconds,
	waitedSeconds,
	withoutTags
} from "../../module/rules/check-fields.js";
import { checkMode, checkTime } from "../../module/rules/checks.js";
import { CHECKS, findCheck } from "../../module/rules/checks-table.js";

describe("failedAttempts (p104)", () => {
	it("counts the failures since the last success", () => {
		expect(failedAttempts([])).toEqual({ failures: 0, criticalFailure: false });
		expect(failedAttempts(["failure", "error"])).toEqual({ failures: 2, criticalFailure: false });
		expect(failedAttempts(["failure", "success", "failure"])).toEqual({ failures: 1, criticalFailure: false });
		expect(failedAttempts(["failure", "threat"]).failures).toBe(0);
	});

	it("skips cards not yet settled, and remembers whether the last failure was critical", () => {
		expect(failedAttempts(["criticalFailure", null])).toEqual({ failures: 1, criticalFailure: true });
		expect(failedAttempts(["criticalFailure", "failure"]).criticalFailure).toBe(false);
	});
});

describe("retryCheck (p104, Table 2.9)", () => {
	const once = { failures: 1, criticalFailure: false };

	it("allows a first try whatever the check", () => {
		expect(retryCheck({ retry: false }, { failures: 0 })).toMatchObject({ allowed: true, errorIncrease: 0 });
		expect(retryCheck(null, once).allowed).toBe(true);
	});

	it("refuses a check that can't be retried, or not after a critical failure", () => {
		expect(retryCheck(findCheck("bluff", "deception"), once)).toMatchObject({ allowed: false, reason: "never" });
		const disable = findCheck("security", "disable");
		expect(retryCheck(disable, once).allowed).toBe(true);
		expect(retryCheck(disable, { failures: 1, criticalFailure: true })).toMatchObject({ allowed: false, reason: "criticalFailure" });
	});

	it("widens the error range by 2 a failed try where the check grows harder", () => {
		const genetics = findCheck("science", "genetics");
		expect(retryCheck(genetics, { failures: 2 }).errorIncrease).toBe(2 * RETRY_ERROR_GROWTH);
	});

	it("flags the GC's approval, costs paid again and a Retry entry with terms of its own", () => {
		expect(retryCheck(findCheck("acrobatics", "jump"), once).needsApproval).toBe(true);
		expect(retryCheck(findCheck("mechanics", "build"), once).payAgain).toBe(true);
		expect(retryCheck(findCheck("survival", "tracking"), once).special).toBe(true);
	});
});

describe("Cross-Check (p103)", () => {
	const disguise = findCheck("falsify", "disguise");

	it("marks a secret check that may be made actively, which otherwise stays secret", () => {
		expect(crossCheckable(disguise)).toBe(true);
		expect(checkMode(disguise, "active")).toBe("secret");
		expect(crossCheckable(findCheck("survival", "tracking"))).toBe(false);
	});

	it("takes triple the time", () => {
		expect(checkTime({ count: 1, unit: "minute" }, { factor: CROSS_CHECK_TIME })).toEqual({ count: 3, unit: "minute", multiplier: 3 });
	});

	it("marks only secret checks", () => {
		expect(CHECKS.filter(crossCheckable).every((row) => row.modes.includes("secret"))).toBe(true);
	});
});

describe("projectInvestment (Table 2.8, p103–104)", () => {
	it("reads the row for the DC, taking the one below between rows", () => {
		expect(projectInvestment({ dc: 25, level: "medium" })).toEqual({ dc: 25, multiplier: 1, time: { formula: "2d4", unit: "hour" }, cost: 1000 });
		expect(projectInvestment({ dc: 35, level: "low" })).toMatchObject({ time: { formula: "3d4", unit: "round" }, cost: 50 });
		expect(projectInvestment({ dc: 10, level: "high" })).toMatchObject({ time: { formula: "1", unit: "week" }, cost: 2500 });
		expect(projectInvestment({ dc: 75, level: "high" })).toMatchObject({ time: { formula: "4d4", unit: "month" }, cost: 500000 });
	});

	it("multiplies the DC, time and money for a Large or bigger item", () => {
		expect(projectInvestment({ dc: 20, level: "medium", size: "L" })).toEqual({ dc: 40, multiplier: 2, time: { formula: "(1d4) * 2", unit: "hour" }, cost: 500 });
		expect(projectInvestment({ dc: 20, level: "low", size: "V" })).toMatchObject({ dc: 1280, multiplier: 64, cost: 640 });
		expect(projectInvestment({ dc: 20, level: "low", size: "S" }).multiplier).toBe(1);
	});

	it("needs a DC and a level the table covers", () => {
		expect(projectInvestment({ dc: null, level: "low" })).toBeNull();
		expect(projectInvestment({ dc: 20, level: "special" })).toBeNull();
	});

	it("covers every Project Investment check's level", () => {
		const levels = CHECKS.filter((row) => row.tags.includes("PJI")).map((row) => row.pji);
		expect(levels.every((level) => ["low", "medium", "high", "special"].includes(level))).toBe(true);
		expect(PROJECT_INVESTMENTS.map((row) => row.dc)).toEqual([15, 20, 25, 30, 40, 45, 50, 60]);
	});
});

describe("investmentCharge (p103–104, p124, p129, p142–143, p159; M140)", () => {
	it("charges Table 2.8's money at the item's Complexity: Repair and Installation Medium, Optimize Low", () => {
		expect(investmentCharge({ level: "medium", base: 25 })).toBe(1000);
		expect(investmentCharge({ level: "low", base: 20 })).toBe(10);
		expect(investmentCharge({ level: "medium", base: 42 })).toBe(5000);
	});

	it("multiplies it for a Large or bigger item (p103)", () => {
		expect(investmentCharge({ level: "medium", base: 20, size: "H" })).toBe(1000);
	});

	it("charges nothing for time alone, a Complex Task's check, an unpriced level or no DC yet", () => {
		expect(investmentCharge({ level: "low", base: 25, free: true })).toBe(0);
		expect(investmentCharge({ level: "medium", base: 25, complex: true })).toBe(0);
		expect(investmentCharge({ level: "special", base: 25 })).toBe(0);
		expect(investmentCharge({ level: "medium", base: null })).toBe(0);
		expect(investmentCharge(null)).toBe(0);
	});

	it("is the single checks that pay: Optimize, Repair and Installation", () => {
		const paying = CHECKS.filter((row) => ["low", "medium", "high"].includes(row.pji) && !row.pjiFree && !row.complex)
			.map((row) => `${row.skill}.${row.key}`).sort();
		expect(paying).toEqual([
			"computers.optimize", "electronics.optimize", "electronics.repair", "mechanics.optimize", "mechanics.repair", "security.installation"
		]);
	});
});

describe("crossCheckFor (p103, p195, p202)", () => {
	const tagged = { skill: "notice", key: "awareness", tags: ["XCK"], modes: ["secret"] };
	const secret = { skill: "search", key: "perception", tags: [], modes: ["secret", "active"] };
	const active = { skill: "athletics", key: "climb", tags: [], modes: ["active"] };

	it("allows a Cross-Check-tagged check, and none other on its own", () => {
		expect(crossCheckFor(tagged, {})).toBe(true);
		expect(crossCheckFor(secret, {})).toBe(false);
		expect(crossCheckFor(null, {})).toBe(false);
	});

	it("allows any secret check when the rules tag them (Attention to Detail, p202), never an active-only one", () => {
		expect(crossCheckFor(secret, { secretCrossCheck: true })).toBe(true);
		expect(crossCheckFor(active, { secretCrossCheck: true })).toBe(false);
	});

	it("allows a check the rules tag by name, or a group check a helper's rules tagged (Ambush Basics, p195)", () => {
		expect(tagsCrossCheck({ crossCheckTag: ["athletics.climb"] }, active)).toBe(true);
		expect(tagsCrossCheck({ crossCheckTag: ["athletics.climb"] }, secret)).toBe(false);
		expect(tagsCrossCheck({ crossCheckTag: ["athletics.climb"] }, null)).toBe(false);
		expect(crossCheckFor(active, { crossCheckTag: ["athletics.climb"] })).toBe(true);
		expect(crossCheckFor(active, {}, { crossCheck: true })).toBe(true);
	});
});

describe("withoutTags (p197-198)", () => {
	const row = { key: "climb", tags: ["HDO", "VIS", "ACP"] };

	it("takes away the tags the rules drop, leaving the row itself alone", () => {
		expect(withoutTags(row, ["HDO", "VIS"])).toEqual({ key: "climb", tags: ["ACP"] });
		expect(row.tags).toEqual(["HDO", "VIS", "ACP"]);
	});

	it("is the row itself when nothing it carries is dropped", () => {
		expect(withoutTags(row, ["DSP"])).toBe(row);
		expect(withoutTags(row, undefined)).toBe(row);
		expect(withoutTags(null, ["HDO"])).toBeNull();
	});
});

describe("a retry waits out the failed try's time (p104; M141)", () => {
	it("counts a minute or longer, and nothing for a combat action's time or one that varies", () => {
		expect(trySeconds({ count: 1, unit: "minute" })).toBe(60);
		expect(trySeconds({ count: 2, unit: "hour" })).toBe(7200);
		expect(trySeconds({ count: 1, unit: "full" })).toBe(0);
		expect(trySeconds({ count: 1, unit: "half" })).toBe(0);
		expect(trySeconds({ count: null, unit: "minute" })).toBe(0);
		expect(trySeconds(null)).toBe(0);
	});

	it("may be tried again once that time has passed since the try", () => {
		expect(retryReadyAt({ at: 100, seconds: 60 })).toBe(160);
		expect(retryReadyAt({ at: 100, seconds: 0 })).toBe(null);
		expect(retryReadyAt({ at: null, seconds: 60 })).toBe(null);
		expect(retryReadyAt(null)).toBe(null);
	});
});

describe("how long a retry still waits (p104; M141)", () => {
	it("says the time left in the largest unit it fills, rounded up, and nothing once it's passed", () => {
		expect(retryWait(160, 100)).toEqual({ count: 1, unit: "minute" });
		expect(retryWait(100 + 7300, 100)).toEqual({ count: 3, unit: "hour" });
		expect(retryWait(130, 100)).toEqual({ count: 5, unit: "round" });
		expect(retryWait(160, 160)).toBe(null);
		expect(retryWait(null, 100)).toBe(null);
	});
});

describe("False Start's restart cuts a retry's wait (p202; M141)", () => {
	it("waits only up to Table 3.1's restart point", () => {
		expect(waitedSeconds({ count: 1, unit: "hour" }, "tenMinutes")).toBe(600);
		expect(waitedSeconds({ count: 1, unit: "hour" })).toBe(3600);
		expect(waitedSeconds({ count: 4, unit: "hour" }, "hour")).toBe(3600);
		expect(waitedSeconds({ count: 1, unit: "full" }, "round")).toBe(0);
	});
});
