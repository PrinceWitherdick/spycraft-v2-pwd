import { describe, expect, it } from "vitest";
import { codeProgress, decipherTime, finishedCode, isRequestedCode, requestedCodeCrack } from "../../module/rules/codes.js";

const check = (kind, result, tier = "success", scene = 1) => ({ kind, result, tier, scene });

describe("setting a code's Challenges up (p155–156)", () => {
	it("widens the error range by 1 for each check after the first, a retry or a new Challenge (the book's example)", () => {
		expect(codeProgress([]).errorIncrease).toBe(0);
		const first = codeProgress([check("new", 22)]);
		expect(first).toMatchObject({ results: [22], errorIncrease: 1, ended: null });
		const retried = codeProgress([check("new", 22), check("retry", 31)]);
		expect(retried).toMatchObject({ results: [31], errorIncrease: 2 });
		expect(codeProgress([check("new", 22), check("retry", 31), check("new", 28)]).errorIncrease).toBe(3);
	});

	it("ends at a result of 20 or less, which still counts", () => {
		expect(codeProgress([check("new", 32), check("new", 28), check("new", 25), check("new", 18), check("new", 40)]))
			.toMatchObject({ results: [32, 28, 25, 18], ended: "low", checks: 4 });
	});

	it("ends at a critical failure with nothing more set up", () => {
		expect(codeProgress([check("new", 30), check("new", 35, "criticalFailure")])).toMatchObject({ results: [30], ended: "criticalFailure" });
	});

	it("sets up the next Challenge too on a critical success, within 10 and the computer's Power Rating", () => {
		expect(codeProgress([check("new", 30, "criticalSuccess")]).results).toEqual([30, 30]);
		expect(codeProgress([check("new", 30, "criticalSuccess")], { power: 1 }).results).toEqual([30]);
	});

	it("ends at 10 Challenges, or when its maker stops", () => {
		const ten = Array.from({ length: 11 }, () => check("new", 30));
		expect(codeProgress(ten)).toMatchObject({ ended: "most", checks: 10 });
		expect(codeProgress([check("new", 30)], { closed: true }).ended).toBe("closed");
		expect(codeProgress([], { closed: true }).ended).toBe(null);
	});

	it("narrows the error range after a threat this scene, and widens it by 2 after an error, neither stacking", () => {
		const threats = [check("new", 30, "threat", 4), check("new", 31, "threat", 4)];
		expect(codeProgress(threats, { scene: 4 })).toMatchObject({ threat: true, errorIncrease: 1 });
		expect(codeProgress(threats, { scene: 5 })).toMatchObject({ threat: false, errorIncrease: 2 });
		const errors = [check("new", 30, "error"), check("new", 31, "error")];
		expect(codeProgress(errors)).toMatchObject({ rattled: true, errorIncrease: 4 });
	});

	it("leaves a check that hasn't settled out", () => {
		expect(codeProgress([check("new", 30, null)])).toMatchObject({ results: [], checks: 0 });
	});
});

describe("a finished code (p156)", () => {
	it("takes its Decipher DC from the lowest result, and its error range and Caliber from half its Challenges", () => {
		expect(finishedCode([32, 28, 25, 18])).toEqual({ challenges: 4, power: 4, dc: 18, error: 2, caliber: 2 });
		expect(finishedCode([30])).toEqual({ challenges: 1, power: 1, dc: 30, error: 1, caliber: 1 });
		expect(finishedCode([])).toBe(null);
	});
});

describe("Table 2.16: Decipher Time (p113)", () => {
	it("reads the difference in Power Ratings", () => {
		expect(decipherTime(9, 2)).toEqual({ count: 15, unit: "minute" });
		expect(decipherTime(4, 3)).toEqual({ count: 4, unit: "hour" });
		expect(decipherTime(3, 3)).toEqual({ count: 1, unit: "day" });
		expect(decipherTime(0, 4)).toEqual({ count: 3, unit: "month" });
		expect(decipherTime(0, 7)).toEqual({ count: 7, unit: "year" });
	});
});

describe("a requested code (p113, p288; F-280)", () => {
	it("is a Tradecraft Code pick, not one of the world's codes written with Mathematics", () => {
		const code = { type: "gear", name: "Code", system: { category: "T" } };
		expect(isRequestedCode(code)).toBe(true);
		expect(isRequestedCode({ ...code, flags: { sys: { code: "abc" } } }, "sys"), "a world code's gear").toBe(false);
		expect(isRequestedCode({ ...code, name: "Codebook" })).toBe(false);
		expect(isRequestedCode({ ...code, system: { category: "E" } })).toBe(false);
	});

	it("is cracked at its Complexity's DC, which Complex Substitution raises by 5 (p38), and its error range on the base 1", () => {
		expect(requestedCodeCrack({ complexity: "20/+1", power: 3, dcBonus: 5, challenges: 3 })).toEqual({ dc: 25, error: 2, power: 3, challenges: 3 });
		// A Complexity that reads the Threat Level, as the Caliber I code's "13+(2×TL)" (p236).
		expect(requestedCodeCrack({ complexity: "13+(2×TL)/+0", power: "1", threatLevel: 4 })).toEqual({ dc: 21, error: 1, power: 1, challenges: 1 });
		// The cracker's count of Challenges, 1 to 10 (p113).
		expect(requestedCodeCrack({ complexity: "20/+0", challenges: 40 }).challenges).toBe(10);
		expect(requestedCodeCrack({ complexity: "" })).toBeNull();
	});
});
