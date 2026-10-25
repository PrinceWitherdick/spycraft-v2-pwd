import { describe, expect, it } from "vitest";
import { SIZE_REACH, footprintsOverlap, sizeReach } from "../../module/rules/combat.js";
import { checkSeconds, taskProgress } from "../../module/rules/complex-tasks.js";
import { KNOWLEDGE_TABLE, knowledgeResult, knowledgeRow } from "../../module/rules/knowledge.js";
import { VILLAIN_DEFENSES, villainCheck } from "../../module/rules/npc-qualities.js";

describe("Size and Reach (Table 5.13, p351)", () => {
	it("reaches the own square only at Tiny and smaller, and further as Size grows", () => {
		expect(["N", "F", "D", "T"].map((size) => sizeReach(size))).toEqual([0, 0, 0, 0]);
		expect(sizeReach("S")).toBe(5);
		expect(sizeReach("M")).toBe(5);
		expect(sizeReach("L")).toBe(10);
		expect(sizeReach("H")).toBe(10);
		expect(sizeReach("G")).toBe(15);
		expect(sizeReach("C")).toBe(15);
		expect(sizeReach("E")).toBe(20);
		expect(sizeReach("V")).toBe(20);
		expect(Object.keys(SIZE_REACH)).toHaveLength(12);
	});

	it("reads an unknown Size as Medium", () => {
		expect(sizeReach("?")).toBe(5);
		expect(sizeReach()).toBe(5);
	});

	it("tells when two footprints share a square", () => {
		const cat = { x: 3, y: 3, w: 1, h: 1 };
		expect(footprintsOverlap(cat, { x: 3, y: 3, w: 1, h: 1 })).toBe(true);
		expect(footprintsOverlap(cat, { x: 2, y: 2, w: 2, h: 2 })).toBe(true);
		expect(footprintsOverlap(cat, { x: 4, y: 3, w: 1, h: 1 })).toBe(false);
		expect(footprintsOverlap(cat, { x: 0, y: 0, w: 3, h: 3 })).toBe(false);
	});
});

describe("villains against skill checks (p449–450)", () => {
	it("narrows a henchman's target's threat range by 1 and adds a die", () => {
		expect(villainCheck({ threat: 19, threatCost: 1 }, VILLAIN_DEFENSES.henchman)).toEqual({ threat: 20, threatCost: 2, cut: 1, extraCost: 1 });
	});

	it("narrows a mastermind's by 2, never past 20, and adds 2 dice", () => {
		expect(villainCheck({ threat: 17, threatCost: 1 }, VILLAIN_DEFENSES.mastermind)).toMatchObject({ threat: 19, threatCost: 3 });
		expect(villainCheck({ threat: 20, threatCost: 1 }, VILLAIN_DEFENSES.mastermind)).toMatchObject({ threat: 20, threatCost: 3, cut: 0 });
	});

	it("changes nothing against anyone else", () => {
		expect(villainCheck({ threat: 19, threatCost: 1 }, VILLAIN_DEFENSES.minion)).toEqual({ threat: 19, threatCost: 1, cut: 0, extraCost: 0 });
		expect(villainCheck({ threat: 19 }, undefined)).toEqual({ threat: 19, threatCost: 1, cut: 0, extraCost: 0 });
	});
});

describe("Knowledge checks (p101, Table 2.6)", () => {
	it("reads Table 2.6's row from the DC", () => {
		expect(KNOWLEDGE_TABLE.map((row) => row.dc)).toEqual([10, 20, 30, 40, 50]);
		expect(knowledgeRow(30)).toMatchObject({ key: "rare", relay: "1d4+1" });
		expect(knowledgeRow(35).key).toBe("rare");
		expect(knowledgeRow(5)).toBeNull();
		expect(knowledgeRow(null)).toBeNull();
	});

	it("relays a passed question's answer in the row's time", () => {
		expect(knowledgeResult({ kind: "question", tier: "success", dc: 10 }).relay).toBeNull();
		expect(knowledgeResult({ kind: "question", tier: "threat", dc: 40 }).relay).toBe("2d4+2");
		expect(knowledgeResult({ kind: "question", tier: "failure", dc: 40 }).relay).toBeUndefined();
		expect(knowledgeResult({ kind: "navigate", tier: "success", dc: 20 }).relay).toBeUndefined();
	});

	it("answers a question more a die on a critical success", () => {
		expect(knowledgeResult({ kind: "question", tier: "criticalSuccess", dice: 3, dc: 20 }).questions).toBe(3);
	});

	it("cuts travel 10% a die, to 60% at least", () => {
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 2 }).travel).toBe(80);
		expect(knowledgeResult({ kind: "navigate", tier: "criticalSuccess", dice: 6 }).travel).toBe(60);
		expect(knowledgeResult({ kind: "navigate", tier: "success" }).travel).toBeNull();
	});

	it("gains a task 1 increment a die", () => {
		expect(knowledgeResult({ kind: "task", tier: "criticalSuccess", dice: 2 }).increments).toBe(2);
	});

	it("gives false information at −2 a die, or sends a task astray", () => {
		expect(knowledgeResult({ kind: "question", tier: "criticalFailure", dice: 2 })).toMatchObject({ falseInformation: -4, astray: false });
		expect(knowledgeResult({ kind: "navigate", tier: "criticalFailure", dice: 1 })).toMatchObject({ falseInformation: 0, astray: true });
	});

	it("never retries a question, and a task only with leave", () => {
		expect(knowledgeResult({ kind: "question", tier: "failure" }).retry).toBe("never");
		expect(knowledgeResult({ kind: "task", tier: "failure" }).retry).toBe("permission");
	});
});

describe("Complex Tasks with a time limit (p102)", () => {
	const pass = (at, seconds = 60) => ({ kind: "challenge", success: true, at, seconds });

	it("counts a check's time from its table entry", () => {
		expect(checkSeconds({ count: 1, unit: "full" })).toBe(6);
		expect(checkSeconds({ count: 2, unit: "minute" })).toBe(120);
		expect(checkSeconds({ count: null, unit: "varies" })).toBe(0);
		expect(checkSeconds(null)).toBe(0);
	});

	it("completes when the last Challenge is done in time", () => {
		const progress = taskProgress({ need: 2, deadline: 1000 }, [pass(0), pass(0)], { now: 0 });
		expect(progress).toMatchObject({ complete: true, failed: false, busyUntil: 120 });
	});

	it("runs checks rolled at once one after another, and fails when the last comes too late", () => {
		const progress = taskProgress({ need: 3, deadline: 150 }, [pass(0), pass(0), pass(0)], { now: 0 });
		expect(progress).toMatchObject({ complete: false, failed: true, late: true, done: 2 });
	});

	it("fails when the clock passes the limit with the task unfinished", () => {
		expect(taskProgress({ need: 3, deadline: 500 }, [pass(0)], { now: 400 })).toMatchObject({ failed: false, next: "challenge" });
		expect(taskProgress({ need: 3, deadline: 500 }, [pass(0)], { now: 501 })).toMatchObject({ failed: true, late: true, next: null });
	});

	it("waits on a Challenge rolled in time that has no DC yet, unless it couldn't finish the task", () => {
		const waiting = { kind: "challenge", success: null, at: 0, seconds: 60 };
		expect(taskProgress({ need: 2, deadline: 120 }, [pass(0), waiting], { now: 130 })).toMatchObject({ failed: false, pending: 1 });
		expect(taskProgress({ need: 2, deadline: 120 }, [pass(0), { ...waiting, success: true }], { now: 130 })).toMatchObject({ complete: true });
		expect(taskProgress({ need: 4, deadline: 120 }, [pass(0), waiting], { now: 130 })).toMatchObject({ failed: true, late: true });
	});

	it("ignores the clock without a limit", () => {
		expect(taskProgress({ need: 2 }, [pass(0, 99999), pass(0, 99999)], { now: 1e9 })).toMatchObject({ complete: true });
	});
});
