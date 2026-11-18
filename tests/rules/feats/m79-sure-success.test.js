/**
 * M79: sure successes and Complex Tasks. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cardOutcome } from "../../../module/rules/check-card.js";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { challengeDelta, taskProgress } from "../../../module/rules/complex-tasks.js";
import { CONDITION_READERS } from "../../../module/rules/feat-conditions.js";
import { USE_PERIODS, heldAbilities, rollModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	SUCCEED_OVER, TRACELESS_CHALLENGES, behindTheScenesDc, declareOpposed, declaredResult, examinedChallenges, freeRequestReaches, opposedRescue,
	persistentLeft, persistentOpen, rescueContest, rescuedOutcome, succeedsAnyway, sureRound
} from "../../../module/rules/sure-success.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level. */
function abilityRules(name, level, context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ...context });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const named = (rules, name) => rules.filter((rule) => rule.name === name);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [] }));
const offered = (rules, scope, context) => ruleEffects(rules, scope, context).offered.map((entry) => entry.rule.key);
/** A check card's state: a natural roll, a bonus and a DC, with the usual ranges. */
const card = (natural, bonus, dc, more = {}) => ({ natural, bonus, dc, cap: null, threat: 20, error: 1, take: 0, mode: "active", boostable: true,
	threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...more });

describe("M79 succeeding anyway: the class level + 20, at the lowest grade (p34, p38, p45–49, p74)", () => {
	const SIX = [["Explorer", "All Over the World", 1], ["Hacker", "'L337", 1], ["Scout", "Stalker", 1], ["Sleuth", "Human Nature", 1],
		["Snoop", "Flawless Search", 1], ["Grunt", "\"Put Your Backs Into It!\"", 6]];

	it("leaves no note on the six abilities", () => {
		for (const [cls, ability, level] of SIX) {
			const rules = named(abilityRules(cls, level), ability);
			expect(notes(rules), ability).toEqual([]);
			// "Put Your Backs Into It!" names a DC only, so it has an effect of its own (p74).
			expect(rules.find((rule) => rule.key === (cls === "Grunt" ? "autoSucceedDc" : "autoSucceed"))?.value, ability).toBe(level);
			expect(problems(rules), ability).toEqual([]);
		}
	});

	it("rules fix: \"Put Your Backs Into It!\" covers only Power Lifting and Forced March checks (p74)", () => {
		const rules = named(abilityRules("Grunt", 6), "\"Put Your Backs Into It!\"");
		const at = (check) => effectsOf(rules, "check", { skill: "athletics", check }).autoSucceedDc ?? 0;
		expect(at("powerLifting")).toBe(6);
		expect(at("forcedMarch")).toBe(6);
		expect(at("climb")).toBe(0);
		expect(at("swim")).toBe(0);
	});

	it("review: \"Put Your Backs Into It!\" rescues against a DC, never against an opposing result (p74)", () => {
		const rules = named(abilityRules("Grunt", 6), "\"Put Your Backs Into It!\"");
		expect(effectsOf(rules, "check", { skill: "athletics", check: "powerLifting" }).autoSucceed, "nothing a contest reads").toBeUndefined();
		const rescued = cardOutcome(card(5, 3, 26, { autoSucceedDc: 26 }));
		expect(rescued.success).toBe(true);
		expect(rescued.result).toBe(26);
		expect(cardOutcome(card(5, 3, 27, { autoSucceedDc: 26 })).success, "a DC past it").toBe(false);
		// Beside All Over the World on the same check, the higher of the two holds; they're different abilities (p34).
		expect(cardOutcome(card(5, 3, 26, { autoSucceed: 21, autoSucceedDc: 26 })).success).toBe(true);
	});

	it("succeeds a failure without an error up to the DC it reaches, never past it", () => {
		expect(SUCCEED_OVER).toBe(20);
		expect(succeedsAnyway({ autoSucceed: 25, success: false, against: 25 })).toBe(true);
		expect(succeedsAnyway({ autoSucceed: 25, success: false, against: 26 })).toBe(false);
		expect(succeedsAnyway({ autoSucceed: 25, success: false, error: true, against: 15 }), "an error").toBe(false);
		expect(succeedsAnyway({ autoSucceed: 25, success: true, against: 15 }), "already a success").toBe(false);
		expect(succeedsAnyway({ autoSucceed: 25, success: null, against: null }), "no DC yet").toBe(false);
		expect(succeedsAnyway({ autoSucceed: 0, success: false, against: 5 })).toBe(false);
	});

	it("counts the rescued result as the DC, so nothing reads a margin past it", () => {
		const outcome = cardOutcome(card(5, 3, 18, { autoSucceed: 21 }));
		expect(outcome.success).toBe(true);
		expect(outcome.rescued).toBe(true);
		expect(outcome.result).toBe(18);
		expect(outcome.rolled).toBe(8);
		expect(outcome.threat).toBe(false);
		expect(cardOutcome(card(5, 3, 22, { autoSucceed: 21 })).success, "a DC past it").toBe(false);
		expect(cardOutcome(card(1, 30, 18, { autoSucceed: 21 })).success, "a natural 1 that reaches the DC anyway").toBe(true);
		expect(cardOutcome(card(1, 3, 18, { autoSucceed: 21 })).success, "an error isn't rescued").toBe(false);
		expect(cardOutcome(card(15, 3, 18, { autoSucceed: 21 })).rescued, "a success as rolled").toBeUndefined();
		expect(rescuedOutcome({ result: 9, success: false, threat: false }, 14)).toMatchObject({ result: 14, rolled: 9, success: true });
	});

	it("wins an opposed check anyway when the winner's result is low enough, with no margin or critical", () => {
		const winner = { id: "a", result: 24, critical: true };
		const loser = { id: "b", result: 12, autoSucceed: 25 };
		expect(opposedRescue(winner, loser)).toBe(true);
		expect(opposedRescue({ ...winner, result: 26 }, loser)).toBe(false);
		expect(opposedRescue(winner, { ...loser, error: true })).toBe(false);
		expect(opposedRescue(winner, { ...loser, criticalFailure: true })).toBe(false);
		expect(opposedRescue(winner, { ...loser, ruined: true })).toBe(false);
		const swapped = rescueContest({ winner, loser, critical: true, needsRollOff: false });
		expect(swapped.winner.id).toBe("b");
		expect(swapped.loser.id).toBe("a");
		expect(swapped.critical).toBe(false);
		expect(swapped.rescued).toBe(true);
		const kept = rescueContest({ winner, loser: { ...loser, autoSucceed: 0 }, critical: true, needsRollOff: false });
		expect(kept.winner.id).toBe("a");
	});

	it("wins a Dramatic Conflict round anyway at the lowest grade: 1 Advantage and no shift (p365)", () => {
		const round = sureRound({ predator: { result: 30, bonus: 10, critical: true }, prey: { result: 14, bonus: 8, autoSucceed: 30 } });
		expect(round.winner).toBe("prey");
		expect(round.rescued).toBe("prey");
		expect(round.margin).toBe(0);
		expect(round.advantages).toBe(1);
		expect(round.shift).toBe(0);
		const plain = sureRound({ predator: { result: 30, bonus: 10 }, prey: { result: 14, bonus: 8 } });
		expect(plain.winner).toBe("predator");
		expect(plain.rescued).toBeUndefined();
	});
});

describe("M79 Long Con: a Charisma-based check set to the DC + 1 in a Complex Task or Dramatic Conflict (p70)", () => {
	const at = (level, cha = 0) => named(abilityRules("Con Artist", level, { mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha } }), "Long Con");

	it("asks on a Charisma-based Challenge, and on one in a conflict, as often as the Cha modifier (at least 1)", () => {
		const rules = at(8, 3);
		expect(offered(rules, "check", { attribute: "cha", complexTask: "challenge", conflict: null })).toEqual(["declareResult"]);
		expect(offered(rules, "check", { attribute: "cha", complexTask: "", conflict: { type: "seduction" } })).toEqual(["declareResult"]);
		expect(offered(rules, "check", { attribute: "cha", complexTask: "", conflict: null }), "neither").toEqual([]);
		expect(offered(rules, "check", { attribute: "int", complexTask: "challenge", conflict: null }), "not Cha-based").toEqual([]);
		expect(offered(rules, "check", { attribute: "cha", complexTask: "pressure", conflict: null }), "a pressure check").toEqual([]);
		const uses = rules.filter((rule) => rule.key === "declareResult").map((rule) => rule.uses);
		expect(uses).toEqual([{ per: "task", max: 3 }, { per: "conflict", max: 3 }]);
		expect(at(8, -1).filter((rule) => rule.key === "declareResult").map((rule) => rule.uses.max)).toEqual([1, 1]);
		expect(USE_PERIODS).toContain("task");
		// M111: the seduced target's cut is a rule now (Long Con's seducedTask and seducedLead), not a note.
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
	});

	it("sets the result to the DC + 1, never an error or threat, and can't be boosted", () => {
		expect(declaredResult(20)).toMatchObject({ result: 21, success: true, threat: false, error: false });
		expect(declaredResult(null)).toBeNull();
		const high = cardOutcome(card(20, 5, 20, { declared: true }));
		expect(high.result).toBe(21);
		expect(high.threat).toBe(false);
		expect(high.canBoost).toBe(false);
		const low = cardOutcome(card(1, 5, 20, { declared: true }));
		expect(low.success).toBe(true);
		expect(low.error).toBe(false);
		expect(low.canActivateError).toBe(false);
		expect(cardOutcome(card(10, 5, null, { declared: true })).success, "no DC yet: as rolled").toBeNull();
	});

	it("review: All or Nothing can't err a set result, and a conflict round's has no threat, error or boost before it's set", () => {
		const allOrNothing = cardOutcome(card(2, 5, 20, { declared: true, anyError: true, error: 3 }));
		expect(allOrNothing.error).toBe(false);
		expect(allOrNothing.success).toBe(true);
		expect(allOrNothing.result).toBe(21);
		const threat = cardOutcome(card(20, 5, null, { declared: true }));
		expect(threat.threat).toBe(false);
		expect(threat.canActivateThreat).toBe(false);
		expect(threat.canBoost).toBe(false);
		const error = cardOutcome(card(1, 5, null, { declared: true }));
		expect(error.error).toBe(false);
		expect(error.canActivateError).toBe(false);
		expect(cardOutcome(card(20, 5, null)).threat, "without Long Con").toBe(true);
	});

	it("takes the other side's result + 1 in a conflict round; when both set theirs, neither does", () => {
		const set = declareOpposed({ predator: { result: 9, declared: true, critical: true }, prey: { result: 27 } });
		expect(set.declared).toBe("predator");
		expect(set.rolls.predator).toMatchObject({ result: 28, critical: false, criticalFailure: false });
		const round = sureRound({ predator: { result: 9, bonus: 4, declared: true }, prey: { result: 27, bonus: 9 } });
		expect(round.winner).toBe("predator");
		expect(round.declared).toBe("predator");
		expect(round.margin).toBe(1);
		const both = declareOpposed({ predator: { result: 9, declared: true }, prey: { result: 27, declared: true } });
		expect(both.declared).toBeNull();
		expect(both.rolls.prey.result).toBe(27);
	});
});

describe("M79 Behind Closed Doors: 1 more Challenge, or 1 more Advantage (p79)", () => {
	const rules = named(abilityRules("Politico", 4), "Behind Closed Doors");

	it("keeps one box outside a conflict, for +3 error and threat range and 1 more Challenge", () => {
		const context = { skill: "impress", attribute: "cha", conflict: null };
		const refs = new Set([...rollModifiers(rules, "skill", context, { field: "threat" }).offered, ...rollModifiers(rules, "skill", context, { field: "error" }).offered,
			...ruleEffects(rules, "check", context).offered].map((entry) => entry.ref));
		expect(refs.size).toBe(1);
		const ticked = refs;
		expect(rollModifiers(rules, "skill", context, { field: "threat", ticked }).modifiers.map((entry) => entry.value)).toEqual([3]);
		expect(rollModifiers(rules, "skill", context, { field: "error", ticked }).modifiers.map((entry) => entry.value)).toEqual([3]);
		expect(ruleEffects(rules, "check", context, { ticked }).effects.challengeBonus).toBe(1);
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
	});

	it("in a conflict, a box of its own: +3 error range only, and 1 more Advantage", () => {
		const context = { skill: "impress", attribute: "cha", conflict: { type: "seduction" } };
		const box = [...rollModifiers(rules, "skill", context, { field: "error" }).offered, ...ruleEffects(rules, "check", context).offered];
		const ticked = new Set(box.map((entry) => entry.ref));
		expect(ticked.size).toBe(1);
		expect(rollModifiers(rules, "skill", context, { field: "threat", ticked }).modifiers).toEqual([]);
		expect(rollModifiers(rules, "skill", context, { field: "error", ticked }).modifiers.map((entry) => entry.value)).toEqual([3]);
		expect(ruleEffects(rules, "check", context, { ticked }).effects.moreAdvantages).toBe(1);
	});

	it("completes 1 more Challenge on a success, and a critical success 3", () => {
		expect(challengeDelta({ success: true, extra: 1 })).toBe(2);
		expect(challengeDelta({ success: true, critical: true, extra: 1 })).toBe(3);
		expect(challengeDelta({ success: false, extra: 1 })).toBe(0);
		expect(challengeDelta({ success: true })).toBe(1);
		const progress = taskProgress({ need: 4 }, [{ kind: "challenge", success: true, extra: 1 }, { kind: "challenge", success: true, extra: 1 }]);
		expect(progress.complete).toBe(true);
	});

	it("wins 1 more Advantage with the round", () => {
		const round = sureRound({ predator: { result: 22, bonus: 5, moreAdvantages: 1 }, prey: { result: 20, bonus: 5 } });
		expect(round.advantages).toBe(2);
		expect(round.moreAdvantages).toBe(1);
		expect(sureRound({ predator: { result: 18, bonus: 5, moreAdvantages: 1 }, prey: { result: 20, bonus: 5 } }).advantages, "a lost round").toBe(1);
	});
});

describe("M79 Persistent: take 10 on as many Challenges as 1 action die rolls (p32)", () => {
	it("is a switch on the Advocate, with no note left", () => {
		const rules = named(abilityRules("Advocate", 1), "Persistent");
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", {}).persistentTask).toBe(true);
		expect(problems(rules)).toEqual([]);
	});

	it("is open before the first Challenge only, once a task", () => {
		expect(persistentOpen({}, 0)).toBe(true);
		expect(persistentOpen({}, 1)).toBe(false);
		expect(persistentOpen({ persistent: { count: 3 } }, 0)).toBe(false);
	});

	it("counts down the Challenges taken as 10 through it, pressure checks aside", () => {
		expect(persistentLeft({ count: 3 }, 1)).toBe(2);
		expect(persistentLeft({ count: 3 }, 5)).toBe(0);
		expect(persistentLeft(null, 0)).toBe(0);
		const progress = taskProgress({ need: 5, pressure: true }, [
			{ kind: "pressure", success: true }, { kind: "challenge", success: true, persistent: true },
			{ kind: "pressure", success: true }, { kind: "challenge", success: false }
		]);
		expect(progress.challenges).toBe(2);
		expect(progress.persistentUsed).toBe(1);
	});
});

describe("M79 Traceless: an Analysis Complex Task examining the holder needs 2 more Challenges, 10 at most (p198)", () => {
	it("adds 2 to the target's Analysis checks, with no note left", () => {
		const rules = rulesOf(["traceless"]);
		expect(rules.filter((rule) => rule.kind === "note").map((rule) => rule.text)).toEqual([]);
		expect(effectsOf(rules, "against", { skill: "analysis", check: "forensics" }).aimedChallenges).toBe(2);
		expect(effectsOf(rules, "against", { skill: "investigation", check: "research" }).aimedChallenges).toBeUndefined();
	});

	it("never takes a task past 10, and leaves one already past it", () => {
		expect(TRACELESS_CHALLENGES).toEqual({ more: 2, most: 10 });
		expect(examinedChallenges(5, 2)).toBe(7);
		expect(examinedChallenges(9, 2)).toBe(10);
		expect(examinedChallenges(10, 2)).toBe(10);
		expect(examinedChallenges(12, 2)).toBe(12);
		expect(examinedChallenges(5, 0)).toBe(5);
	});
});

describe("M79 Behind the Scenes: a free Request that succeeds by itself, DC 20, 30 or 40 (p32)", () => {
	it("is a free Request a mission as often as the starting dice, its top DC growing with the stage", () => {
		for (const [level, dc] of [[2, 20], [11, 30], [19, 40]]) {
			const rules = named(abilityRules("Advocate", level), "Behind the Scenes");
			expect(notes(rules), String(level)).toEqual([]);
			const [rule] = rules;
			expect(rule.key).toBe("freeRequest");
			expect(rule.max, String(level)).toBe(dc);
			expect(rule.uses).toEqual({ per: "mission", max: 3 });
			expect(behindTheScenesDc(level >= 19 ? 3 : level >= 11 ? 2 : 1)).toBe(dc);
			expect(problems(rules)).toEqual([]);
		}
	});

	it("reaches a DC no higher than its own, and any with no limit", () => {
		expect(freeRequestReaches(20, 20)).toBe(true);
		expect(freeRequestReaches(30, 20)).toBe(false);
		expect(freeRequestReaches(40, undefined)).toBe(true);
		expect(freeRequestReaches(null, 20), "money has no DC").toBe(true);
	});
});

describe("M79 conditions: any conflict or none, and a Complex Task's check", () => {
	it("reads conflict: true and false, and complexTask", () => {
		expect(CONDITION_READERS.conflict(true, { conflict: { type: "chase" } })).toBe(true);
		expect(CONDITION_READERS.conflict(true, { conflict: null })).toBe(false);
		expect(CONDITION_READERS.conflict(false, { conflict: null })).toBe(true);
		expect(CONDITION_READERS.conflict(false, {})).toBeUndefined();
		expect(CONDITION_READERS.conflict("chase", { conflict: { type: "chase" } })).toBe(true);
		expect(CONDITION_READERS.complexTask("challenge", { complexTask: "challenge" })).toBe(true);
		expect(CONDITION_READERS.complexTask("challenge", { complexTask: "" })).toBe(false);
		expect(CONDITION_READERS.complexTask("challenge", {})).toBeUndefined();
		expect(abilityKey("Long Con")).toBe("long con");
	});
});
