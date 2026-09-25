import { describe, expect, it } from "vitest";
import { SKILLS } from "../../module/config.js";
import { findCheck } from "../../module/rules/checks-table.js";
import {
	DISPOSITION_ORDER,
	FONDNESS_CHECKS,
	INTIMACY_CHECKS,
	dispositionCheck,
	dispositionSteps,
	joinsCombat,
	loyaltyChoice,
	priorityTime,
	shiftDisposition,
	snitchKnowledge,
	strongestDisposition
} from "../../module/rules/disposition.js";

describe("Table 7.14 (p459)", () => {
	it("runs Helpful to Adversarial through Neutral", () => {
		expect(DISPOSITION_ORDER).toEqual(["helpful", "supportive", "friendly", "intrigued", "neutral", "aloof", "unfriendly", "hostile", "adversarial"]);
	});

	it("names only real checks", () => {
		for (const key of [...INTIMACY_CHECKS, ...FONDNESS_CHECKS]) {
			const [skill, check] = key.split(".");
			expect(SKILLS, key).toHaveProperty(skill);
			expect(findCheck(skill, check), key).toBeTruthy();
		}
	});

	it("changes Intimacy and Fondness checks", () => {
		expect(dispositionCheck("bluff", "deception", "friendly")).toEqual({ column: "intimacy", modifier: -4, threat: 0, error: 1 });
		expect(dispositionCheck("impress", "persuasion", "friendly")).toEqual({ column: "fondness", modifier: 2, threat: 1, error: 0 });
		expect(dispositionCheck("impress", "persuasion", "hostile")).toEqual({ column: "fondness", modifier: -4, threat: 0, error: 2 });
		expect(dispositionCheck("impress", "persuasion", "supportive", { bonus: 1 }).modifier).toBe(5);
		expect(dispositionCheck("impress", "persuasion", "aloof", { bonus: 1 }).modifier).toBe(-1);
		expect(dispositionCheck("notice", "awareness", "helpful")).toBeNull();
	});
});

describe("shifting (p459)", () => {
	it("moves no more than 2 grades from the mission's start", () => {
		expect(shiftDisposition({ grade: "neutral", steps: 1 })).toEqual({ grade: "intrigued", limited: false });
		expect(shiftDisposition({ grade: "intrigued", start: "neutral", steps: 2 })).toEqual({ grade: "friendly", limited: true });
		expect(shiftDisposition({ grade: "neutral", start: "neutral", steps: -3 })).toEqual({ grade: "unfriendly", limited: true });
		expect(shiftDisposition({ grade: "helpful", steps: 1 })).toEqual({ grade: "helpful", limited: false });
		expect(dispositionSteps("neutral", "friendly")).toBe(2);
	});
});

describe("loyalty, combat and priority", () => {
	it("sides with the strongest feeling first, and settles for the last", () => {
		const sides = [{ id: "a", grade: "neutral" }, { id: "b", grade: "friendly" }, { id: "c", grade: "aloof" }];
		expect(loyaltyChoice(sides, [15, 9]).id).toBe("a");
		expect(loyaltyChoice(sides, [14]).id).toBe("b");
		expect(loyaltyChoice(sides, [15, 11]).id).toBe("c");
		expect(loyaltyChoice([{ id: "a", grade: "hostile" }], [5]).id).toBeNull();
		expect(loyaltyChoice([{ id: "a", grade: "hostile" }], [4]).id).toBe("a");
	});

	it("joins a fight on the disposition's roll", () => {
		expect(joinsCombat("friendly", 6)).toBe(true);
		expect(joinsCombat("friendly", 7)).toBe(false);
		expect(strongestDisposition(["intrigued", "hostile", "neutral"])).toBe("hostile");
		expect(strongestDisposition(["friendly", "unfriendly"])).toBe("friendly");
	});

	it("scales time by Priority, rounding up", () => {
		expect(priorityTime(10, "friendly")).toBe(5);
		expect(priorityTime(10, "supportive")).toBe(4);
		expect(priorityTime(10, "hostile")).toBe(30);
	});
});

describe("snitches (Table 7.15, p462)", () => {
	it("gives what the margin earns, within the NPC's Competence and role", () => {
		expect(snitchKnowledge({ margin: 34, competence: 3 })).toBe(3);
		expect(snitchKnowledge({ margin: 34, competence: 9, villain: true })).toBe(8);
		expect(snitchKnowledge({ margin: 34, competence: 9 })).toBe(3);
		expect(snitchKnowledge({ margin: 4, competence: 5 })).toBe(1);
		expect(snitchKnowledge({ margin: -1, competence: 5 })).toBe(0);
	});
});
