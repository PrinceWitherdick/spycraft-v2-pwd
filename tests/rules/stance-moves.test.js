import { describe, expect, it } from "vitest";
import {
	PUSH_BLOCKED, STANCE_ENDS, dodgeAgainst, plainDefenseAgainst, pushOutcome, pushSquare, shiftSquares, stanceEnds, stanceInitiative, stanceKept, withDodge
} from "../../module/rules/stance-moves.js";
import { attackFluid, turnStartReset } from "../../module/rules/initiative.js";
import { CONDITION_SWAPS, ROUND_END_STATUSES, conditionModifiers, swappedCondition } from "../../module/rules/conditions.js";
import { reactionTriggered } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";

const sq = (x, y) => ({ x, y });
const keys = (...squares) => new Set(squares.map(({ x, y }) => `${x},${y}`));

describe("stances end by the book (p178, p185, p190)", () => {
	it("helpless, prone or sprawled ends a stance, not flat-footed", () => {
		expect(STANCE_ENDS).toEqual(["helpless", "prone", "sprawled"]);
		expect(stanceEnds(null)).toBe(STANCE_ENDS);
		expect(stanceEnds({ endsOn: ["helpless"] })).toEqual(["helpless"]);
	});

	it("an attack of another kind ends it; Dueling Mastery keeps an unarmed stance with a melee weapon", () => {
		expect(stanceKept({ attacks: "melee" }, "melee")).toBe(true);
		expect(stanceKept({ attacks: "melee" }, "unarmed")).toBe(false);
		expect(stanceKept({ attacks: "melee" }, "firearm")).toBe(false);
		expect(stanceKept({ attacks: "unarmed" }, "unarmed")).toBe(true);
		expect(stanceKept({ attacks: "unarmed" }, "melee")).toBe(false);
		expect(stanceKept({ attacks: "unarmed" }, "melee", { meleeInUnarmedStance: true })).toBe(true);
		expect(stanceKept({ attacks: "unarmed" }, "hurled", { meleeInUnarmedStance: true })).toBe(false);
		expect(stanceKept({}, "firearm")).toBe(true);
	});

	it("Prone Stance turns sprawled into prone", () => {
		expect(CONDITION_SWAPS.sprawlProne).toEqual({ sprawled: "prone" });
		expect(swappedCondition("sprawled", { sprawlProne: true })).toBe("prone");
		expect(swappedCondition("sprawled", {})).toBe("sprawled");
	});

	it("Power Stance gives the Strength score as it's entered (p180)", () => {
		expect(stanceInitiative({ enterInitiative: 16 })).toBe(16);
		expect(stanceInitiative({})).toBe(0);
		expect(stanceInitiative(null)).toBe(0);
	});
});

describe("pushes (p180, p185, p187, p190)", () => {
	it("go straight away from the pusher, diagonals too", () => {
		expect(pushSquare(sq(0, 0), sq(1, 0))).toEqual(sq(2, 0));
		expect(pushSquare(sq(2, 2), sq(1, 1))).toEqual(sq(0, 0));
		expect(pushSquare(sq(0, 0), sq(0, 3))).toEqual(sq(0, 4));
		expect(pushSquare(sq(1, 1), sq(1, 1))).toBe(null);
	});

	it("a taken or walled-off square blocks the push, for 1d4 subdual", () => {
		expect(pushOutcome(sq(0, 0), sq(1, 0), keys())).toEqual({ square: sq(2, 0), blocked: false });
		expect(pushOutcome(sq(0, 0), sq(1, 0), keys(sq(2, 0)))).toEqual({ square: null, blocked: true });
		expect(PUSH_BLOCKED).toEqual({ formula: "1d4", types: ["subdual"] });
	});
});

describe("shifts (p180–181, p187, p189)", () => {
	it("the far side is the square across the target, when it's free", () => {
		expect(shiftSquares("farSide", { mover: sq(0, 0), target: sq(1, 1), blocked: keys() })).toEqual([sq(2, 2)]);
		expect(shiftSquares("farSide", { mover: sq(0, 0), target: sq(1, 1), blocked: keys(sq(2, 2)) })).toEqual([]);
	});

	it("a step is any free square beside the mover, never the target's", () => {
		const squares = shiftSquares("step", { mover: sq(5, 5), target: sq(6, 5), blocked: keys(sq(5, 4)) });
		expect(squares).toHaveLength(6);
		expect(squares).not.toContainEqual(sq(6, 5));
		expect(squares).not.toContainEqual(sq(5, 4));
	});

	it("Circle's squares are beside the target, never the mover's own", () => {
		const squares = shiftSquares("besideTarget", { mover: sq(4, 5), target: sq(5, 5), blocked: keys() });
		expect(squares).toHaveLength(7);
		expect(squares).not.toContainEqual(sq(4, 5));
	});
});

describe("dodge for 1 full round (p177, p180, p187, p189)", () => {
	it("adds up the entries against the attacker or everyone, as dodge bonuses stack (p330; F-220)", () => {
		let entries = withDodge([], "card1", { opponent: "", dodge: 1 });
		entries = withDodge(entries, "card2", { opponent: "Actor.a", dodge: 2 });
		expect(dodgeAgainst(entries, "Actor.a")).toBe(3);
		expect(dodgeAgainst(entries, "Actor.b")).toBe(1);
		expect(dodgeAgainst(withDodge(entries, "card1", null), "Actor.b")).toBe(0);
		expect(withDodge(entries, "card2", { opponent: "Actor.a", dodge: 2 })).toHaveLength(2);
	});

	it("adds plain Defense bonuses to the dodge, apart from it (Fake Out, p187)", () => {
		let entries = withDodge([], "card1", { opponent: "", dodge: 2 });
		entries = withDodge(entries, "fakeOut", { opponent: "Actor.a", dodge: 2, plain: true });
		expect(dodgeAgainst(entries, "Actor.a")).toBe(2);
		expect(plainDefenseAgainst(entries, "Actor.a")).toBe(2);
		expect(plainDefenseAgainst(entries, "Actor.b")).toBe(0);
		expect(entries.find((entry) => entry.source === "fakeOut").plain).toBe(true);
		expect(entries.find((entry) => entry.source === "card1")).not.toHaveProperty("plain");
	});

	it("runs out as the character's count comes round", () => {
		const record = { counted: false, readyRound: null, anticipated: [], refreshRound: null, refreshSpoiled: false };
		expect(turnStartReset({ ...record, dodges: [{ source: "x", opponent: "", dodge: 1 }] }, 2).fields.dodges).toEqual([]);
		expect(turnStartReset(record, 2).fields).not.toHaveProperty("dodges");
	});
});

describe("Initiative and statuses", () => {
	it("Furious Stance adds to the count for each attack (p179)", () => {
		expect(attackFluid({ action: "standardAttack", effects: { attackInitiative: 1 } })).toContainEqual({ event: "other", value: 1, label: "" });
		// Named for its stance on the round's modifiers and the round-end card (F-125).
		expect(attackFluid({ action: "standardAttack", effects: { attackInitiative: 1, attackInitiativeLabel: "Furious Stance" } }))
			.toContainEqual({ event: "other", value: 1, label: "Furious Stance" });
		expect(attackFluid({ action: "standardAttack" })).toEqual([]);
	});

	it("Ready Stance's −2 with attacks ends with the round (p187)", () => {
		expect(ROUND_END_STATUSES).toContain("readyStanceHit");
		expect(conditionModifiers(["readyStanceHit"]).attack).toBe(-2);
	});

	it("a reaction may fire on any settled attack, hit or miss", () => {
		expect(reactionTriggered({ trigger: "attack" }, { success: true })).toBe(true);
		expect(reactionTriggered({ trigger: "attack" }, { success: false })).toBe(true);
		expect(reactionTriggered({ trigger: "attack" }, { success: null })).toBe(false);
	});

	it("the new rule fields are checked", () => {
		expect(ruleProblems({ kind: "reaction", trigger: "hit", text: "x", shift: "sideways", attack: false })).toContain("unknown shift sideways");
		expect(ruleProblems({ kind: "reaction", trigger: "hit", text: "x", shift: "step" })).toContain("a shift, maneuver or turned damage makes no attack");
		expect(ruleProblems({ kind: "onHit", text: "x", push: 3 })).toContain("a push is feet, in 5s");
		expect(ruleProblems({ kind: "action", key: "a", text: "x", dodge: { value: 2, against: "one" } })).toContain("a dodge needs a value and whom it's against");
		expect(ruleProblems({ kind: "stance", key: "s", text: "S", attacks: "ranged" })).toContain("unknown stance attacks ranged");
	});
});
