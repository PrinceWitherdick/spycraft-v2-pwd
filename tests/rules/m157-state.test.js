/**
 * M157: a conflict's state. The Lead held from 0 to 10 (p365), Fade raised to 7 and never lowered (p379, p387), a
 * seduction's grade set outright (p390), Table 6.6 and 6.15 read off their rows (p373, p387), a quick version taken
 * back, a settled conflict card that takes no boosts, and the steps a group compares. Page numbers are PDF pages.
 */
import { describe, expect, it } from "vitest";
import { cardOutcome } from "../../module/rules/check-card.js";
import { quickCancellable } from "../../module/rules/conflict-endings.js";
import { fadeIdentities, pairsReached } from "../../module/rules/conflict-play.js";
import { stageActions, stageOf } from "../../module/rules/conflict-view.js";
import { applyAdvantages, clampLead, demandFavor, fadeCovers, hackTimeMultiplier, profilingDelay } from "../../module/rules/conflicts.js";
import { moveDisposition, newMissionDisposition } from "../../module/rules/disposition.js";
import { decode } from "../../module/world-store.js";

describe("the Lead (p365)", () => {
	it("is a whole number from 0 to 10", () => {
		expect([11, -3, 4.7, "5", "7"].map(clampLead)).toEqual([10, 0, 4, 5, 7]);
	});

	it("isn't a number when it was never one", () => {
		expect([NaN, "", "five", undefined].map(clampLead)).toEqual([null, null, null, null]);
	});

	it("doesn't pass 0 when a Favor is called (p389)", () => {
		const conflict = { lead: 0, predator: "a", sides: { a: { favors: [] }, b: { favors: [{ penalty: 1 }] } } };
		expect(demandFavor(conflict, "b").conflict.lead).toBe(0);
	});
});

describe("Fade (p379, p387)", () => {
	it("never lowers a cover above 7", () => {
		expect(fadeCovers([9], 1)).toEqual([9]);
		expect(fadeIdentities([{ id: "x", rating: 8 }], 1)).toEqual({ change: null, create: null });
	});

	it("raises a new cover with the picks beyond the first", () => {
		expect([1, 2, 3, 5, 13].map((count) => fadeCovers([], count)[0])).toEqual([2, 2, 3, 4, 7]);
		expect(fadeIdentities([], 5).create).toBe(4);
	});
});

describe("a grade set outright (p390)", () => {
	it("clears what lasted a scene or a mission, so New Mission keeps a seduction's grade", () => {
		const before = { grade: "unfriendly", start: "neutral", temporary: -1, scene: -1 };
		const { entry } = moveDisposition(before, { to: "helpful" });
		expect(entry).toMatchObject({ grade: "helpful", temporary: 0, scene: 0 });
		expect(newMissionDisposition(entry).grade).toBe("helpful");
	});

	it("lasts a mission when asked, counting only its own move", () => {
		const { entry, moved } = moveDisposition({ grade: "neutral", start: "neutral", temporary: 3 }, { to: "friendly", lasts: "mission" });
		expect(moved).toBeGreaterThan(0);
		expect(entry.temporary).toBe(moved);
	});
});

describe("the tables off their rows", () => {
	it("gives Table 6.6's multiplier for what isn't a number (p373)", () => {
		expect([NaN, undefined, "x"].map(hackTimeMultiplier)).toEqual([1, 1, 1]);
		expect(hackTimeMultiplier(9)).toBe(1 / 5);
	});

	it("reads Table 6.15 at a Lead that isn't whole (p387)", () => {
		expect(profilingDelay(2.5)).toEqual(profilingDelay(2));
		expect(profilingDelay(NaN)).toEqual(profilingDelay(0));
		expect(profilingDelay(6).arrival).toBe("days");
	});
});

describe("a quick version taken back", () => {
	const quick = { status: "active", quick: { kind: "task", message: "m" }, step: "quick", prompts: [] };
	it("may be cancelled while its task or contest runs", () => {
		expect(quickCancellable(quick)).toBe(true);
		expect(quickCancellable({ ...quick, status: "ended" })).toBe(false);
		expect(quickCancellable({ ...quick, quick: null })).toBe(false);
	});

	it("may be cancelled while the interrogation's one check is unrolled", () => {
		const check = { status: "active", quick: { kind: "check" }, step: "prompts", prompts: [{ kind: "quick", status: "", flat: null }] };
		expect(quickCancellable(check)).toBe(true);
		expect(quickCancellable(check, { rolled: true })).toBe(false);
		expect(quickCancellable({ ...check, prompts: [{ kind: "quick", status: "pass" }] })).toBe(false);
	});

	it("is the GC's button at the quick stage and among the checks", () => {
		expect(stageOf({ status: "active", step: "quick" })).toBe("quick");
		expect(stageActions({ isGM: true, stage: "quick", cancelQuick: true }).map((button) => button.action)).toEqual(["cancelQuick"]);
		expect(stageActions({ isGM: true, stage: "checks", cancelQuick: true }).map((button) => button.action)).toContain("cancelQuick");
		expect(stageActions({ isGM: true, stage: "quick" })).toEqual([]);
	});
});

describe("a group's steps", () => {
	it("ranks a held or quick pair", () => {
		expect(pairsReached([{ status: "active", step: "held" }], "choose")).toBe(true);
		expect(pairsReached([{ status: "active", step: "quick" }], "roll")).toBe(true);
		expect(pairsReached([{ status: "active", step: "held" }], "roll")).toBe(false);
	});
});

describe("a settled conflict card", () => {
	const card = (state = {}) => ({
		natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
		boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
	});
	it("takes no more boosts once its round is settled", () => {
		expect(cardOutcome(card({ conflict: { id: "c", side: "a", round: 1 } })).canBoost).toBe(true);
		expect(cardOutcome(card({ conflict: { id: "c", side: "a", round: 1, settled: true } })).canBoost).toBe(false);
	});

	it("still reads its threat", () => {
		expect(cardOutcome(card({ natural: 20, conflict: { settled: true } })).canActivateThreat).toBe(true);
	});
});

describe("the world store", () => {
	it("drops a hole two writes left, so a list of effects never holds one", () => {
		expect(decode({ __list: 4, 0: { id: "a" }, 1: { id: "b" }, 3: { id: "d" } })).toEqual([{ id: "a" }, { id: "b" }, { id: "d" }]);
	});
});

describe("applyAdvantages and the Lead", () => {
	it("never moves the card's Lead past 0", () => {
		const conflict = {
			type: "chase", lead: 1, predator: "a", round: 1, setup: { room: "open", smash: { side: null, points: 0 } },
			sides: { a: { stats: {} }, b: { stats: {} } }, outcome: { winner: "a", advantages: 4 }
		};
		const result = applyAdvantages(conflict, { winner: "predator", choices: { lead: 4 }, levels: { predator: 1, prey: 1 } });
		expect(result.lead.to).toBe(0);
		expect(result.conflict.lead).toBe(0);
	});
});
