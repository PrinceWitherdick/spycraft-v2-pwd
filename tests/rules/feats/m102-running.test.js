/**
 * M102: running straight. A Run keeps to a straight line (p361); Combat Mobility's holder may turn it up to their Dex
 * modifier times, at least once, none sharper than 90° (p174). Equilibrium Basics crosses a precarious surface at any
 * pace with 1 Acrobatics/Balance check (p196), where two are needed past half the Speed (p108).
 */
import { describe, expect, it } from "vitest";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { roundEndReset } from "../../../module/rules/initiative.js";
import { balanceChecks, legDirection, runPath, runProblem, runTurnsAllowed } from "../../../module/rules/running.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const notes = (rules) => rules.filter((rule) => rule.kind === "note");

describe("M102 the packs: a Run's turns and a balance at pace are rules, not notes", () => {
	it("gives Combat Mobility its Dex modifier in turns, at least 1 (p174)", () => {
		const rules = rulesOf(["combat-mobility"], { context: { mod: { dex: 3 } } });
		expect(notes(rules)).toEqual([]);
		for (const rule of rules) expect(ruleProblems(rule), rule.id).toEqual([]);
		expect(effectsOf(rules, "actor", {}).runTurns).toBe(3);
		expect(effectsOf(rulesOf(["combat-mobility"], { context: { mod: { dex: -1 } } }), "actor", {}).runTurns).toBe(1);
		expect(effectsOf(rulesOf(["combat-mobility"], { context: { mod: { dex: 0 } } }), "actor", {}).runTurns).toBe(1);
		// Its other rules stand.
		expect(effectsOf(rules, "actor", {})).toMatchObject({ moveAway: true, totalDefenseMove: 2 });
	});

	it("gives Equilibrium Basics a single Balance check at any pace (p196)", () => {
		const rules = rulesOf(["equilibrium-basics"]);
		expect(notes(rules)).toEqual([]);
		for (const rule of rules) expect(ruleProblems(rule), rule.id).toEqual([]);
		expect(effectsOf(rules, "actor", {})).toMatchObject({ balanceOnce: true, fallShorter: 20 });
	});
});

describe("M102 a Run's line (p174, p361)", () => {
	it("reads a leg's direction as its smallest whole-square step", () => {
		expect(legDirection({ x: 0, y: 0 }, { x: 4, y: 0 })).toEqual({ x: 1, y: 0 });
		expect(legDirection({ x: 2, y: 2 }, { x: 0, y: 0 })).toEqual({ x: -1, y: -1 });
		expect(legDirection({ x: 0, y: 0 }, { x: 4, y: 2 })).toEqual({ x: 2, y: 1 });
		expect(legDirection({ x: 3, y: 3 }, { x: 3, y: 3 })).toBeNull();
	});

	it("counts no turn along one line, however many legs and drags it takes", () => {
		const first = runPath([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 5, y: 0 }]);
		expect(first).toEqual({ heading: { x: 1, y: 0 }, turns: 0, sharp: false });
		// A second drag carries on from the round's heading.
		expect(runPath([{ x: 5, y: 0 }, { x: 9, y: 0 }], first)).toEqual({ heading: { x: 1, y: 0 }, turns: 0, sharp: false });
		// A slanting line is straight too, and a waypoint left where it stood adds nothing.
		expect(runPath([{ x: 0, y: 0 }, { x: 2, y: 1 }, { x: 2, y: 1 }, { x: 6, y: 3 }]).turns).toBe(0);
	});

	it("counts each change of direction, and marks one sharper than 90°", () => {
		// 45° then 90°.
		expect(runPath([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 5, y: 2 }, { x: 7, y: 0 }])).toEqual({ heading: { x: 1, y: -1 }, turns: 2, sharp: false });
		// 135°.
		expect(runPath([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 1, y: 2 }]).sharp).toBe(true);
		// Turning back, across two drags.
		const east = runPath([{ x: 0, y: 0 }, { x: 4, y: 0 }]);
		expect(runPath([{ x: 4, y: 0 }, { x: 1, y: 0 }], east)).toEqual({ heading: { x: -1, y: 0 }, turns: 1, sharp: true });
		// The round's first leg is no turn.
		expect(runPath([{ x: 0, y: 0 }, { x: 0, y: 4 }], { heading: null })).toMatchObject({ turns: 0 });
	});

	it("allows no turn without Combat Mobility, and its Dex modifier's (at least 1) with it", () => {
		expect(runTurnsAllowed({})).toBe(0);
		expect(runTurnsAllowed(undefined)).toBe(0);
		expect(runTurnsAllowed({ runTurns: 1 })).toBe(1);
		expect(runTurnsAllowed({ runTurns: 4 })).toBe(4);
	});

	it("refuses a Run that turns, more often than allowed or sharper than 90°", () => {
		expect(runProblem({ turns: 0, sharp: false }, 0)).toBeNull();
		expect(runProblem({ turns: 1, sharp: false }, 0)).toBe("runStraight");
		expect(runProblem({ turns: 1, sharp: true }, 0)).toBe("runStraight");
		expect(runProblem({ turns: 2, sharp: false }, 2)).toBeNull();
		expect(runProblem({ turns: 3, sharp: false }, 2)).toBe("runTurns");
		expect(runProblem({ turns: 1, sharp: true }, 2)).toBe("runSharp");
	});

	it("starts each round's line afresh", () => {
		const reset = roundEndReset({ jointRound: null, readyAt: null }, 2);
		expect(reset).toMatchObject({ runHeading: null, runTurns: 0, runSharp: false });
	});
});

describe("M102 a precarious surface at pace (p108, p196)", () => {
	it("takes one Balance check up to half the Speed, rounded down, and two faster", () => {
		expect(balanceChecks({ feet: 15, speed: 30 })).toBe(1);
		expect(balanceChecks({ feet: 20, speed: 30 })).toBe(2);
		expect(balanceChecks({ feet: 15, speed: 35 })).toBe(1);
		expect(balanceChecks({ feet: 20, speed: 35 })).toBe(2);
		expect(balanceChecks({ feet: 120, speed: 30 })).toBe(2);
	});

	it("takes one at any pace with Equilibrium Basics", () => {
		expect(balanceChecks({ feet: 120, speed: 30, once: true })).toBe(1);
	});
});
