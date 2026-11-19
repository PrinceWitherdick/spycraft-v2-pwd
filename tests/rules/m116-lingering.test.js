import { describe, expect, it } from "vitest";
import { WATCHED_ESCAPES, watchedEscapeSurprise } from "../../module/rules/athletics.js";
import { cardOutcome, changeCard } from "../../module/rules/check-card.js";
import { canvassStatements, detectSearchAnswer, researchClues } from "../../module/rules/check-dcs.js";
import { FOCUSED, LINGERING_BARS, LINGERING_GROUPS, lingeringEffects, lingeringGroupOf } from "../../module/rules/check-tags.js";
import { assembleCheck } from "../../module/rules/checks.js";
import { findCheck } from "../../module/rules/checks-table.js";
import { multitaskLong } from "../../module/rules/concentration.js";
import { ERRED_TO_ZERO, covertResult, pointedOut } from "../../module/rules/detection.js";
import { GROUP_BARRED_CHECKS, cooperativeSizeAllows, summarizeCooperative } from "../../module/rules/group-checks.js";
import { TRAIL_LOST, TRAIL_RETRY_MINUTES, trailStreak } from "../../module/rules/hiding.js";
import { KEPT_RESULTS, KEPT_SOURCES, RESIST_CHECKS, keptOutcome, keptResult, keptSeconds } from "../../module/rules/kept-results.js";
import { CONDITIONING, clearedEpisodes } from "../../module/rules/medicine.js";
import { accomplishmentOf, accomplishmentWhen } from "../../module/rules/mission.js";

/** A card for an active check, as check-card.test.js has it. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

/** An earlier card as keptResult reads it. */
const earlier = (key, tier, at, extra = {}) => ({ key, tier, result: 27, bonus: 9, at, target: "", ...extra });

describe("kept results (p148, p151, p158, p160–161, p163, p170)", () => {
	it("keeps Awareness, Perception, Detect Lie, Resist and Conceal Action for the next minute", () => {
		for (const name of ["awareness", "perception", "detectLie", "resist", "concealAction"]) {
			const key = KEPT_RESULTS[name].from[0];
			const cards = [earlier(key, "criticalSuccess", 100)];
			expect(keptResult(name, cards, { at: 160 }), name).toMatchObject({ result: 27, until: 160 });
			expect(keptResult(name, cards, { at: 161 }), `${name} after the minute`).toBeNull();
		}
	});

	it("keeps only a critical success, never a threat, and never from a kept card", () => {
		expect(keptResult("awareness", [earlier("notice.awareness", "threat", 100)], { at: 110 })).toBeNull();
		expect(keptResult("awareness", [earlier("notice.awareness", "criticalSuccess", 100, { kept: true })], { at: 110 })).toBeNull();
	});

	it("keeps Awareness and Perception apart, as the book words them (p148, p158)", () => {
		expect(keptResult("perception", [earlier("notice.awareness", "criticalSuccess", 100)], { at: 110 })).toBeNull();
		expect(KEPT_RESULTS.awareness.checks).toEqual(["notice.awareness"]);
		expect(KEPT_RESULTS.perception.checks).toEqual(["search.perception"]);
	});

	it("lets one kept Resist result count for every Resist check (p151, p161)", () => {
		const cards = [earlier("resolve.resistIntimidate", "criticalSuccess", 100)];
		const rulesTaking = (key) => Object.keys(KEPT_RESULTS).filter((name) => KEPT_RESULTS[name].checks.includes(key));
		for (const key of RESIST_CHECKS) expect(rulesTaking(key), key).toEqual(["resist"]);
		expect(keptResult("resist", cards, { at: 130 })).toMatchObject({ result: 27 });
	});

	it("keeps Hide a minute a die moving, an hour a die still, 4 dice at most (p163)", () => {
		const rule = KEPT_RESULTS.hide;
		expect(keptSeconds(rule, { dice: 2, moving: true })).toBe(120);
		expect(keptSeconds(rule, { dice: 2 })).toBe(7200);
		expect(keptSeconds(rule, { dice: 7 })).toBe(4 * 3600);
		const moving = [earlier("sneak.hide", "criticalSuccess", 0, { dice: 3, moving: true })];
		expect(keptResult("hide", moving, { at: 180 })).not.toBeNull();
		expect(keptResult("hide", moving, { at: 181 })).toBeNull();
		const still = [earlier("sneak.hide", "criticalSuccess", 0, { dice: 1 })];
		expect(keptResult("hide", still, { at: 3600 })).not.toBeNull();
	});

	it("keeps Tracking for 10 miles against the same quarry, for the caller to confirm (p170)", () => {
		const cards = [earlier("survival.tracking", "criticalSuccess", 0, { target: "Actor.a" })];
		expect(keptResult("tracking", cards, { at: 99999, target: "Actor.a" })).toMatchObject({ miles: 10, until: Infinity });
		expect(keptResult("tracking", cards, { at: 10, target: "Actor.b" })).toBeNull();
		expect(KEPT_RESULTS.tracking.period).toBe("mission");
	});

	it("reads only the latest critical success: one run out isn't revived by an older one", () => {
		const cards = [earlier("notice.awareness", "criticalSuccess", 50), earlier("notice.awareness", "criticalSuccess", 100, { result: 31 })];
		expect(keptResult("awareness", cards, { at: 140 }).result).toBe(31);
		expect(keptResult("awareness", cards, { at: 200 })).toBeNull();
	});

	it("notes the world time on every source check's card", () => {
		expect(KEPT_SOURCES).toEqual(expect.arrayContaining(["notice.awareness", "search.perception", "sneak.hide", "survival.tracking", ...RESIST_CHECKS]));
	});

	it("posts a kept card's result as it was, with no threat, error or boost", () => {
		expect(keptOutcome(27, 25)).toMatchObject({ result: 27, success: true, threat: false, error: false });
		expect(keptOutcome(27, null).success).toBeNull();
		const kept = card({ natural: null, kept: { result: 27, at: 0 }, dc: 30 });
		expect(cardOutcome(kept)).toMatchObject({ result: 27, success: false, error: false, canBoost: false, canActivateError: false });
		expect(cardOutcome({ ...kept, dc: 20 }).success).toBe(true);
	});
});

describe("a Resist error hands the opponent a threat (p151, p161)", () => {
	it("turns the roller's success into a threat they may activate", () => {
		const state = card({ natural: 12, dc: 15 });
		expect(cardOutcome(state).threat).toBe(false);
		const granted = changeCard(state, { type: "grantedThreat", by: "Target" });
		expect(granted.grantedThreat).toEqual({ by: "Target" });
		expect(cardOutcome(granted)).toMatchObject({ threat: true, canActivateThreat: true });
		expect(changeCard(granted, { type: "threat", dice: 1 }).threatDice).toBe(1);
		expect(changeCard(granted, { type: "grantedThreat" }), "once").toBeNull();
	});

	it("gives nothing to a failed check", () => {
		const granted = changeCard(card({ natural: 2, dc: 30 }), { type: "grantedThreat" });
		expect(cardOutcome(granted).threat).toBe(false);
	});
});

describe("Conceal Action, Stash Item and Forensics carry over (p114, p161–164)", () => {
	it("groups them, each with its scope", () => {
		expect(lingeringGroupOf("sleightOfHand.concealAction")).toBe("concealAction");
		expect(LINGERING_GROUPS.concealAction).toMatchObject({ scope: "spot", period: "scene", tiers: { threat: FOCUSED } });
		expect(LINGERING_GROUPS.stashPerson).toMatchObject({ checks: ["sleightOfHand.stashItemPerson"], scope: "target" });
		expect(LINGERING_GROUPS.stashScenery).toMatchObject({ checks: ["sneak.stashItemScenery"], scope: "spot" });
		expect(LINGERING_GROUPS.forensics).toMatchObject({ checks: ["analysis.forensics"], scope: "task", period: "scene" });
	});

	it("bars a critical failure's checks until the character moves on, or in that area (p161–164)", () => {
		expect(LINGERING_BARS.concealAction).toMatchObject({ confirm: "movedThirty", period: "scene" });
		expect(LINGERING_BARS.stashScenery).toMatchObject({ confirm: "movedThirty" });
		expect(LINGERING_BARS.stashPerson).toMatchObject({ confirm: "otherArea" });
		// The bar is the LINGERING_BARS', not the group's own.
		expect(lingeringEffects(LINGERING_GROUPS.concealAction, ["criticalFailure"]).barred).toBe(false);
	});

	it("gives Forensics −1 error range after a threat, +5 DC after an error (p114)", () => {
		const group = LINGERING_GROUPS.forensics;
		expect(lingeringEffects(group, ["threat"])).toMatchObject({ error: -1, dc: 0 });
		expect(lingeringEffects(group, ["error"])).toMatchObject({ dc: 5 });
		expect(lingeringEffects(group, ["error", "success"]).dc).toBe(0);
		expect(lingeringEffects(group, ["threat", "failure"]).error).toBe(0);
	});

	it("fails an erred Conceal Action or Stash Item at a result of 0 (p161–164)", () => {
		for (const key of ERRED_TO_ZERO) {
			expect(covertResult(key, 24, "error"), key).toBe(0);
			expect(covertResult(key, 24, "criticalFailure"), key).toBe(0);
			expect(covertResult(key, 24, "success"), key).toBe(24);
		}
		expect(covertResult("sneak.hide", 24, "error"), "Hide keeps its result").toBe(24);
	});
});

describe("Tracking loses the trail (p169–170)", () => {
	const of = (...tiers) => tiers.map((tier) => ({ tier }));
	it("loses the quarry after three failures in a row", () => {
		expect(trailStreak(of("failure", "error"))).toMatchObject({ failures: 2, lost: false });
		expect(trailStreak(of("failure", "error", "failure")).lost).toBe(true);
		expect(trailStreak(of("failure", "failure", "success", "failure")).lost).toBe(false);
		expect(TRAIL_LOST).toEqual({ failures: 3, opposedFailures: 2 });
	});

	it("loses it after two failed checks in a row against covered tracks", () => {
		expect(trailStreak([{ tier: "failure", opposed: true }, { tier: "failure", opposed: true }]).lost).toBe(true);
		expect(trailStreak([{ tier: "failure", opposed: true }, { tier: "failure" }])).toMatchObject({ opposedFailures: 0, lost: false });
	});

	it("skips unsettled checks, and a retry needs more searching", () => {
		expect(trailStreak([{ tier: "failure" }, { tier: null }, { tier: "failure" }]).failures).toBe(2);
		expect(TRAIL_RETRY_MINUTES).toEqual({ outdoors: 60, indoors: 10 });
	});
});

describe("pointing out and escaping while watched (p116, p120, p163)", () => {
	it("leaves the told out of the hidden list", () => {
		expect(pointedOut(["a", "b", "c"], ["b", "c"])).toEqual(["a"]);
		expect(pointedOut(["a"], ["a"])).toEqual([]);
	});

	it("hides tied bonds and static restraints, not a net, and a critical success while watched surprises", () => {
		expect(WATCHED_ESCAPES).toEqual(["knots", "zipTies", "handcuffs"]);
		expect(watchedEscapeSurprise("criticalSuccess", true)).toBe(true);
		expect(watchedEscapeSurprise("criticalSuccess", false)).toBe(false);
		expect(watchedEscapeSurprise("threat", true)).toBe(false);
	});
});

describe("limits on checks (p100, p103, p148, p442, Table 2.9)", () => {
	it("multi-tasks alongside a check of a full round or more", () => {
		expect(multitaskLong({ count: 1, unit: "half" })).toBe(false);
		expect(multitaskLong({ count: 1, unit: "free" })).toBe(false);
		expect(multitaskLong({ count: 1, unit: "full" })).toBe(true);
		expect(multitaskLong({ count: 1, unit: "minute" })).toBe(true);
		expect(multitaskLong({ count: null, unit: "varies" })).toBe(true);
	});

	it("takes helpers only on an item of Small Size or more", () => {
		expect(cooperativeSizeAllows("S")).toBe(true);
		expect(cooperativeSizeAllows("H")).toBe(true);
		expect(cooperativeSizeAllows("T")).toBe(false);
		expect(cooperativeSizeAllows(null)).toBe(true);
		const helper = { id: "b", name: "b", role: "helper", bonus: 0, outcome: { success: true } };
		const leader = { id: "a", name: "a", role: "leader", bonus: 0, outcome: { result: 20 } };
		expect(summarizeCooperative({ participants: [leader, helper], dc: 20, cooperative: "cha", leaderChaMod: 3, size: "T" }))
			.toMatchObject({ maxHelpers: 0, tooSmall: true, tooMany: true });
		expect(summarizeCooperative({ participants: [leader, helper], dc: 20, cooperative: "cha", leaderChaMod: 3, size: "M" }))
			.toMatchObject({ maxHelpers: 3, tooMany: false });
		for (const key of ["athletics.smash", "mechanics.repair", "electronics.build", "security.installation"]) {
			expect(findCheck(...key.split(".")).cooperativeSize, key).toBe(true);
		}
	});

	it("makes the Accomplishment check alone, its critical success for 2 dice (p148, p442)", () => {
		expect(GROUP_BARRED_CHECKS).toContain("profession.accomplishment");
		const row = findCheck("profession", "accomplishment");
		expect(row.criticalMinDice).toBe(2);
		const skill = { ranks: 4, misc: 0, insight: 0, resultCap: 30, focusSkill: false };
		expect(assembleCheck({ skill, attributeMod: 0, check: row }).threatCost).toBe(2);
		expect(assembleCheck({ skill, attributeMod: 0, check: row, choices: { multitasking: true } }).threatCost).toBe(3);
		expect(assembleCheck({ skill, attributeMod: 0, check: {} }).threatCost, "any other check").toBe(1);
		const state = card({ natural: 20, dc: 15, threatCost: 2 });
		expect(changeCard(state, { type: "threat", dice: 1 })).toBeNull();
		expect(changeCard(state, { type: "threat", dice: 2 }).threatDice).toBe(2);
	});

	it("writes the tier into the ledger's entry, a freelancer at the start and anyone else at the end", () => {
		expect(accomplishmentOf("criticalSuccess")).toBe("critical");
		expect(accomplishmentOf("threat")).toBe("threat");
		expect(accomplishmentOf("success")).toBe("success");
		expect(accomplishmentOf("failure")).toBe("none");
		expect(accomplishmentOf("criticalFailure")).toBe("error");
		expect(accomplishmentOf(null)).toBeNull();
		expect(accomplishmentWhen("freelance")).toBe("start");
		expect(accomplishmentWhen("faction")).toBe("end");
	});
});

describe("what a check tells you (p138–140, p145)", () => {
	it("counts Canvass Area's statements", () => {
		expect(canvassStatements("success", { result: 24, dc: 20 })).toEqual({ count: 1 });
		expect(canvassStatements("threat", { result: 31, dc: 20 })).toEqual({ count: 3 });
		expect(canvassStatements("criticalSuccess", { result: 31, dc: 20 })).toEqual({ count: 0, all: true });
		expect(canvassStatements("error", { result: 10, dc: 20 })).toEqual({ count: 0 });
		expect(canvassStatements(null, { result: 10, dc: null })).toBeNull();
	});

	it("counts Research's clues, 5 at most", () => {
		expect(researchClues("success")).toEqual({ count: 1 });
		expect(researchClues("criticalSuccess", { dice: 2 })).toEqual({ count: 3 });
		expect(researchClues("criticalSuccess", { dice: 9 })).toEqual({ count: 5 });
		expect(researchClues("error")).toEqual({ count: 0, inaccurate: 1 });
		expect(researchClues("failure")).toEqual({ count: 0 });
	});

	it("tells whether someone was searched, and on a critical success how long ago", () => {
		const now = 200000;
		expect(detectSearchAnswer("success", { searches: [now - 7200], now })).toMatchObject({ searched: true, latest: now - 7200 });
		expect(detectSearchAnswer("success", { searches: [], now })).toMatchObject({ searched: false, latest: null });
		expect(detectSearchAnswer("criticalSuccess", { searches: [now - 90000, now - 7300], now }).since).toEqual({ unit: "hour", count: 2 });
		expect(detectSearchAnswer("criticalSuccess", { searches: [now - 3 * 86400 - 5], now }).since).toEqual({ unit: "day", count: 3 });
		expect(detectSearchAnswer("error", { searches: [now - 10], now }).searched).toBe(false);
		expect(detectSearchAnswer("error", { searches: [], now }).searched).toBe(true);
		expect(detectSearchAnswer("failure", { searches: [1], now })).toBeNull();
		expect(detectSearchAnswer("success", { searches: [now + 10], now }).searched, "a later search doesn't count").toBe(false);
	});

	it("clears the treated conditioning episode, and a second on a critical success", () => {
		const episodes = [
			{ id: "1", kind: "seduction" }, { id: "2", kind: "brainwashing" }, { id: "3", kind: "brainwashing" }
		];
		expect(clearedEpisodes(episodes, "2", 1)).toEqual({ left: [episodes[0], episodes[2]], cleared: [episodes[1]] });
		expect(clearedEpisodes(episodes, "2", 2).cleared).toEqual([episodes[1], episodes[2]]);
		expect(clearedEpisodes(episodes, "1", 2).cleared).toEqual([episodes[0], episodes[1]]);
		expect(clearedEpisodes(episodes, "9", 1).cleared).toEqual([]);
		expect(CONDITIONING).toEqual(expect.arrayContaining(["seduction", "brainwashing"]));
	});
});
