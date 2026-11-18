import { describe, expect, it } from "vitest";
import {
	LEAD_IN_PROBLEMS, bonusSteps, cameNear, closeDr, flankBarredByLevel, leadInFeet, leadInProblem, stanceBarsCheck, stanceMoveBlock
} from "../../module/rules/style-moves.js";
import { attackDefense } from "../../module/rules/combat.js";
import { drAgainstHit } from "../../module/rules/hits.js";
import { movementAction } from "../../module/rules/movement.js";
import { reactionTriggered } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";

const sq = (x, y) => ({ x, y });
const keys = (...squares) => new Set(squares.map(({ x, y }) => `${x},${y}`));
/** Chebyshev feet on a 5-ft. grid, as a square grid with no diagonal rule measures. */
const feet = (a, b) => 5 * Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const open = { taken: keys(), walled: () => false, opponents: [] };

describe("moving before an attack (p181, p187, p189)", () => {
	it("goes the trick's feet, or the character's Speed", () => {
		expect(leadInFeet({ feet: 5 }, 30)).toBe(5);
		expect(leadInFeet({ speed: true }, 30)).toBe(30);
		expect(leadInFeet({ speed: true }, undefined)).toBe(0);
		expect(leadInFeet(null, 30)).toBe(0);
	});

	it("staying put is no move, and always allowed", () => {
		expect(leadInProblem({ feet: 5, toward: 10 }, { ...open, from: sq(1, 1), to: sq(1, 1), feet: 0, allowed: 5 })).toBeNull();
	});

	it("may not go past its reach, into a taken square, or through a wall", () => {
		const from = sq(0, 0);
		expect(leadInProblem({ feet: 5 }, { ...open, from, to: sq(2, 0), feet: 10, allowed: 5 })).toBe("tooFar");
		expect(leadInProblem({ feet: 5 }, { ...open, from, to: sq(1, 0), feet: 5, allowed: 5 })).toBeNull();
		expect(leadInProblem({ feet: 5 }, { ...open, taken: keys(sq(1, 0)), from, to: sq(1, 0), feet: 5, allowed: 5 })).toBe("taken");
		const walled = (a, b) => a.x === 1 && b.x === 2;
		expect(leadInProblem({ speed: true }, { ...open, walled, from, to: sq(3, 0), feet: 15, allowed: 30 })).toBe("walled");
	});

	it("stops beside an opponent on the way, unless it passes freely (Leap, Shadow Walk)", () => {
		const input = { ...open, opponents: [sq(2, 1)], from: sq(0, 0), to: sq(4, 0), feet: 20, allowed: 30 };
		expect(leadInProblem({ speed: true }, input)).toBe("mustStop");
		expect(leadInProblem({ speed: true, through: true }, input)).toBeNull();
		// Ending beside one is fine: that's where the attack is made from.
		expect(leadInProblem({ speed: true }, { ...input, to: sq(1, 0), feet: 5 })).toBeNull();
		// Starting beside one, only the bonus step leaves (p328).
		expect(leadInProblem({ speed: true }, { ...input, opponents: [sq(0, 1)], to: sq(3, 0), feet: 15 })).toBe("mustStop");
	});

	it("brings the character the trick's feet nearer the target (Spear Charge, Driving Punch: 10 ft.)", () => {
		const target = sq(6, 0);
		const toward = (to) => ({ before: feet(sq(0, 0), target), after: feet(to, target) });
		const input = (to) => ({ ...open, opponents: [target], from: sq(0, 0), to, feet: feet(sq(0, 0), to), allowed: 30, target: toward(to) });
		expect(leadInProblem({ speed: true, toward: 10 }, input(sq(5, 0)))).toBeNull();
		expect(leadInProblem({ speed: true, toward: 10 }, input(sq(1, 0)))).toBe("toward");
		expect(leadInProblem({ speed: true, toward: 10 }, { ...input(sq(5, 0)), target: null })).toBe("toward");
		expect(LEAD_IN_PROBLEMS).toContain("toward");
	});
});

describe("stances and the round's movement (p180–181, p187, p189–191)", () => {
	it("Coiled Stance gives a second bonus 5-ft. step: 10 ft. costs nothing", () => {
		expect(bonusSteps(null)).toBe(1);
		expect(bonusSteps({ steps: 2 })).toBe(2);
		expect(movementAction({ feet: 10, speed: 30, step: 5 * bonusSteps({ steps: 2 }) }).action).toBe("step");
		expect(movementAction({ feet: 10, speed: 30, step: 5 }).action).toBe("standardMove");
	});

	it("a stance holds the round to its feet, or rules out a Run (Guard and Open Stance)", () => {
		expect(stanceMoveBlock(null, { feet: 100, action: "run" })).toBeNull();
		expect(stanceMoveBlock({ speedMax: 5 }, { feet: 10, action: "standardMove" })).toBe("stance");
		expect(stanceMoveBlock({ speedMax: 5 }, { feet: 5, action: "step" })).toBeNull();
		expect(stanceMoveBlock({ noRun: true }, { feet: 60, action: "twoMoves" })).toBeNull();
		expect(stanceMoveBlock({ noRun: true }, { feet: 90, action: "run" })).toBe("stanceRun");
		expect(stanceMoveBlock({ noRun: true }, { feet: 200, action: "over" })).toBe("stanceRun");
	});

	it("Guard Stance rules out Acrobatics/Tumble checks, not other Acrobatics checks (p190)", () => {
		const guard = { bars: ["acrobatics.tumble"] };
		expect(stanceBarsCheck(guard, "acrobatics", "tumble")).toBe(true);
		expect(stanceBarsCheck(guard, "acrobatics", "jump")).toBe(false);
		expect(stanceBarsCheck(guard, "acrobatics")).toBe(false);
		expect(stanceBarsCheck({ bars: ["athletics"] }, "athletics", "climb")).toBe(true);
		expect(stanceBarsCheck(null, "acrobatics", "tumble")).toBe(false);
	});

	it("an opponent comes near when their move ends beside the holder, from somewhere that wasn't (Striking Stance, p181)", () => {
		const holder = sq(5, 5);
		expect(cameNear(sq(1, 5), sq(4, 5), holder)).toBe(true);
		expect(cameNear(sq(4, 4), sq(4, 6), holder)).toBe(false);
		expect(cameNear(sq(1, 5), sq(3, 5), holder)).toBe(false);
		expect(cameNear(sq(1, 5), sq(5, 5), holder)).toBe(true);
	});
});

describe("Defense, DR and flanking (p181, p186–187, p189)", () => {
	it("Turning Punch counts the dodge bonus twice, after anything that halves it", () => {
		const defense = { total: 16, dodge: 3, size: 0 };
		expect(attackDefense(defense)).toBe(16);
		expect(attackDefense(defense, { doubleDodge: true })).toBe(19);
		expect(attackDefense(defense, { doubleDodge: true, extraDodge: 2 })).toBe(23);
		expect(attackDefense(defense, { doubleDodge: true, ignoreDodge: true })).toBe(13);
		expect(attackDefense({ total: 10, dodge: 0 }, { doubleDodge: true })).toBe(10);
	});

	it("Closed Stance's DR counts in a shared square, Sticky Fingers' beside the character too; the better one counts", () => {
		expect(closeDr({ sharedSquareDr: 2 }, { shared: true, adjacent: true })).toBe(2);
		expect(closeDr({ sharedSquareDr: 2 }, { shared: false, adjacent: true })).toBe(0);
		expect(closeDr({ adjacentDr: 5 }, { shared: false, adjacent: true })).toBe(5);
		expect(closeDr({ adjacentDr: 5 }, { shared: true, adjacent: false })).toBe(5);
		expect(closeDr({ sharedSquareDr: 2, adjacentDr: 5 }, { shared: true, adjacent: true })).toBe(5);
		expect(closeDr({}, { shared: true, adjacent: true })).toBe(0);
	});

	it("a hit meets the close DR beside the character's own, doubled by hollow points like the rest", () => {
		const combat = { dr: { melee: 1, ranged: 1 }, naturalDr: 0 };
		expect(drAgainstHit(combat, { against: "melee", closeDr: 2 })).toBe(3);
		expect(drAgainstHit(combat, { against: "melee", closeDr: 2, drMultiplier: 2 })).toBe(6);
		expect(drAgainstHit(combat, { against: "melee", closeDr: 2, ignoreDr: true })).toBe(0);
		expect(drAgainstHit(combat, { against: "melee" })).toBe(1);
	});

	it("Whirling Stance keeps a lower career level from flanking", () => {
		expect(flankBarredByLevel(true, 6, 5)).toBe(true);
		expect(flankBarredByLevel(true, 6, 6)).toBe(false);
		expect(flankBarredByLevel(false, 6, 1)).toBe(false);
	});
});

describe("the M69 rule fields", () => {
	const trick = (fields) => ruleProblems({ kind: "trick", key: "smoke", text: "Smoke", ...fields });
	it("a trick's move first, target statuses and sprawled Coup de Grace are checked", () => {
		expect(trick({ moveFirst: { speed: true, toward: 10 } })).toEqual([]);
		expect(trick({ moveFirst: { feet: 5 } })).toEqual([]);
		expect(trick({ moveFirst: { feet: 7 } })).toContain("a move first goes the Speed or feet, in 5s");
		expect(trick({ moveFirst: { speed: true, toward: 3 } })).toContain("toward is feet, in 5s");
		expect(trick({ against: ["flatFooted"] })).toEqual([]);
		expect(trick({ against: [] })).toContain("against lists the statuses a target needs");
		expect(trick({ actions: ["coupDeGrace"], coupSprawled: true })).toEqual([]);
		expect(trick({ coupSprawled: true })).toContain("coupSprawled goes on a Coup de Grace trick");
	});

	it("a stance's noRun, steps and bars are checked", () => {
		const stance = (fields) => ruleProblems({ kind: "stance", key: "smoke", text: "Smoke", ...fields });
		expect(stance({ noRun: true, steps: 2, bars: ["acrobatics.tumble"] })).toEqual([]);
		expect(stance({ noRun: "yes" })).toContain("noRun is true or left out");
		expect(stance({ steps: 1 })).toContain("a stance's steps are a whole number past 1");
		expect(stance({ bars: "acrobatics" })).toContain("a stance's bars are skill or check keys");
	});

	it("an approach reaction is a final attack never set off by an attack card", () => {
		const approach = { kind: "reaction", trigger: "approach", text: "Smoke" };
		expect(ruleProblems(approach)).toEqual([]);
		expect(ruleProblems({ ...approach, attack: false })).toContain("an approach reaction is the holder's final attack");
		expect(ruleProblems({ ...approach, side: "target" })).toContain("an approach reaction is the holder's final attack");
		expect(reactionTriggered(approach, { success: true }, 10)).toBe(false);
		expect(ruleProblems({ kind: "reaction", trigger: "hit", text: "Cleave", cleave: true })).toEqual([]);
		expect(ruleProblems({ kind: "reaction", trigger: "hit", text: "Cleave", cleave: true, attack: false })).toContain("cleave marks a reaction's final attack");
	});
});
