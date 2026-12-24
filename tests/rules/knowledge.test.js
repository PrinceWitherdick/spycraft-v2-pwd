import { describe, expect, it } from "vitest";
import {
	FALSE_INFORMATION, KNOWLEDGE_GROUP_KINDS, KNOWLEDGE_KINDS, KNOWLEDGE_SKILL, KNOWLEDGE_TABLE, SHORTCUT, TASK_RETRY_MINUTES,
	knowledgeGroupCheck, knowledgeRanks, knowledgeResult, knowledgeRow, parseKnowledgeCheck
} from "../../module/rules/knowledge.js";

describe("Knowledge constants (module/rules/knowledge.js, p101)", () => {
	it("lists what a Knowledge check is for", () => {
		expect(KNOWLEDGE_KINDS).toEqual(["question", "navigate", "task"]);
		expect(Object.isFrozen(KNOWLEDGE_KINDS)).toBe(true);
	});

	it("holds Table 2.6's DCs and relay times", () => {
		expect(KNOWLEDGE_TABLE.map((row) => [row.key, row.dc, row.relay])).toEqual([
			["common", 10, null],
			["uncommon", 20, "1"],
			["rare", 30, "1d4+1"],
			["obscure", 40, "2d4+2"],
			["lost", 50, "3d4+3"]
		]);
		expect(Object.isFrozen(KNOWLEDGE_TABLE)).toBe(true);
	});

	it("holds the critical shortcut, false information and retry numbers", () => {
		expect(SHORTCUT).toEqual({ step: 10, floor: 60 });
		expect(FALSE_INFORMATION).toBe(-2);
		expect(TASK_RETRY_MINUTES).toBe(5);
	});
});

describe("knowledgeRow", () => {
	it("reads each row at its own DC", () => {
		for (const row of KNOWLEDGE_TABLE) expect(knowledgeRow(row.dc)).toBe(row);
	});

	it("reads a DC between rows as the row below", () => {
		expect(knowledgeRow(19).key).toBe("common");
		expect(knowledgeRow(21).key).toBe("uncommon");
		expect(knowledgeRow(49).key).toBe("obscure");
	});

	it("reads a DC past the table as its last row", () => {
		expect(knowledgeRow(60).key).toBe("lost");
		expect(knowledgeRow(999).key).toBe("lost");
	});

	it("gives nothing under 10 or without a number", () => {
		expect(knowledgeRow(9)).toBeNull();
		expect(knowledgeRow(0)).toBeNull();
		expect(knowledgeRow(-10)).toBeNull();
		expect(knowledgeRow(undefined)).toBeNull();
		expect(knowledgeRow(null)).toBeNull();
		expect(knowledgeRow(Number.NaN)).toBeNull();
		expect(knowledgeRow(Infinity)).toBeNull();
		expect(knowledgeRow("30")).toBeNull();
	});
});

describe("knowledgeResult: questions", () => {
	it("relays a passed answer in Table 2.6's time", () => {
		expect(knowledgeResult({ tier: "success", dc: 10 }).relay).toBeNull();
		expect(knowledgeResult({ tier: "success", dc: 20 }).relay).toBe("1");
		expect(knowledgeResult({ tier: "threat", dc: 30 }).relay).toBe("1d4+1");
		expect(knowledgeResult({ tier: "criticalSuccess", dc: 50 }).relay).toBe("3d4+3");
	});

	it("has nothing to relay on a failure or without a DC", () => {
		for (const tier of ["failure", "error", "criticalFailure", null]) expect(knowledgeResult({ tier, dc: 20 }).relay).toBeUndefined();
		expect(knowledgeResult({ tier: "success" }).relay).toBeUndefined();
		expect(knowledgeResult({ tier: "success", dc: 5 }).relay).toBeUndefined();
	});

	it("answers 1 more question a die spent on a critical success, at least 1", () => {
		expect(knowledgeResult({ tier: "criticalSuccess", dice: 1 }).questions).toBe(1);
		expect(knowledgeResult({ tier: "criticalSuccess", dice: 4 }).questions).toBe(4);
		expect(knowledgeResult({ tier: "criticalSuccess" }).questions).toBe(1);
		expect(knowledgeResult({ tier: "criticalSuccess", dice: 0 }).questions).toBe(1);
		expect(knowledgeResult({ tier: "threat", dice: 3 }).questions).toBe(0);
	});

	it("gives false information at -2 a die on a critical failure, at least 1", () => {
		expect(knowledgeResult({ tier: "criticalFailure", dice: 1 }).falseInformation).toBe(-2);
		expect(knowledgeResult({ tier: "criticalFailure", dice: 3 }).falseInformation).toBe(-6);
		expect(knowledgeResult({ tier: "criticalFailure" }).falseInformation).toBe(-2);
		// -2 × 0 dice comes out as -0, which shows as "0" anywhere it's printed.
		expect(Math.abs(knowledgeResult({ tier: "error", dice: 3 }).falseInformation)).toBe(0);
		expect(knowledgeResult({ tier: "criticalFailure", dice: 2 }).astray).toBe(false);
	});

	it("never retries a question, and gives no travel or increments", () => {
		const result = knowledgeResult({ tier: "criticalSuccess", dice: 2, dc: 20 });
		expect(result.retry).toBe("never");
		expect(result.travel).toBeNull();
		expect(result.increments).toBe(0);
	});

	it("reads an unknown kind as a question", () => {
		expect(knowledgeResult({ kind: "gossip", tier: "success", dc: 20 })).toEqual(knowledgeResult({ kind: "question", tier: "success", dc: 20 }));
	});
});

describe("knowledgeResult: navigation", () => {
	it("takes 10% off the travel time a die on a critical success", () => {
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 1 }).travel).toBe(90);
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess" }).travel).toBe(90);
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 3 }).travel).toBe(70);
	});

	it("stops the shortcut at 60%", () => {
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 4 }).travel).toBe(60);
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 5 }).travel).toBe(60);
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 10 }).travel).toBe(60);
	});

	it("keeps the usual travel time without a critical success", () => {
		for (const tier of ["success", "threat", "failure", "criticalFailure"]) {
			expect(knowledgeResult({ kind: "navigate", tier, dice: 3 }).travel).toBeNull();
		}
	});

	it("goes astray on a critical failure, with no false-information modifier", () => {
		expect(knowledgeResult({ kind: "navigate", tier: "criticalFailure" })).toMatchObject({ astray: true, falseInformation: 0 });
		expect(knowledgeResult({ kind: "navigate", tier: "failure" }).astray).toBe(false);
	});

	it("has no relay, extra questions or increments, and retries with the GC's leave", () => {
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 2, dc: 30 })).toMatchObject({
			relay: undefined, questions: 0, increments: 0, retry: "permission"
		});
	});
});

describe("knowledgeResult: other tasks", () => {
	it("gains 1 increment a die on a critical success, at least 1", () => {
		expect(knowledgeResult({ kind: "task", tier: "criticalSuccess", dice: 3 }).increments).toBe(3);
		expect(knowledgeResult({ kind: "task", tier: "criticalSuccess" }).increments).toBe(1);
		expect(knowledgeResult({ kind: "task", tier: "success", dice: 3 }).increments).toBe(0);
	});

	it("goes astray on a critical failure", () => {
		expect(knowledgeResult({ kind: "task", tier: "criticalFailure", dice: 2 })).toMatchObject({ astray: true, falseInformation: 0 });
	});

	it("gives no travel, questions or relay, and retries with the GC's leave", () => {
		expect(knowledgeResult({ kind: "task", tier: "criticalSuccess", dc: 20 })).toMatchObject({
			relay: undefined, questions: 0, travel: null, retry: "permission"
		});
	});
});

describe("knowledgeResult: dice spent", () => {
	it("reads bad dice counts as none, so the minimum of 1 applies", () => {
		expect(knowledgeResult({ tier: "criticalSuccess", dice: -3 }).questions).toBe(1);
		expect(knowledgeResult({ tier: "criticalSuccess", dice: Number.NaN }).questions).toBe(1);
		expect(knowledgeResult({ tier: "criticalSuccess", dice: undefined }).questions).toBe(1);
	});

	it("drops fractions of a die", () => {
		expect(knowledgeResult({ tier: "criticalSuccess", dice: 2.9 }).questions).toBe(2);
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 2.5 }).travel).toBe(80);
	});
});

describe("Knowledge checks as group checks (p101)", () => {
	it("lets only a task-based check become an opposed, directed, team or cooperative check", () => {
		expect(KNOWLEDGE_GROUP_KINDS).toEqual(["navigate", "task"]);
		expect(knowledgeGroupCheck("navigate")).toEqual({ skill: KNOWLEDGE_SKILL, check: "navigate", attribute: "int" });
		expect(knowledgeGroupCheck("task")).toEqual({ skill: KNOWLEDGE_SKILL, check: "task", attribute: "int" });
		expect(knowledgeGroupCheck("question"), "a check for information").toBe(null);
	});

	it("reads a group check's choice of one", () => {
		expect(parseKnowledgeCheck("knowledge|navigate|int")).toEqual({ skill: "knowledge", check: "navigate", attribute: "int" });
		expect(parseKnowledgeCheck("knowledge|question|int")).toBe(null);
		expect(parseKnowledgeCheck("athletics|climb|str"), "a skill's check").toBe(null);
		expect(parseKnowledgeCheck("")).toBe(null);
	});

	it("has the career level stand for ranks in a directed check (p94; our reading)", () => {
		expect(knowledgeRanks(7)).toBe(7);
		expect(knowledgeRanks(undefined)).toBe(0);
	});
});
