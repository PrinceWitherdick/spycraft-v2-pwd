import { describe, expect, it } from "vitest";
import { MANEUVERS as TAUNT_MANEUVERS, TAUNTER_DROPS, tauntProblem } from "../../module/rules/maneuvers.js";
import {
	MANEUVERS, bullRushSquares, maneuverEffects, maneuverTricks, nextAttackUntil, nextAttacksAfter, nextAttacksAgainst,
	sizeAllows, sizeModifiers, sparedEffects, withNextAttack
} from "../../module/rules/maneuvers.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { SKILLS } from "../../module/config.js";

describe("maneuvers (p356–363)", () => {
	it("name real skills and attributes for both sides", () => {
		for (const [key, maneuver] of Object.entries(MANEUVERS)) {
			for (const side of [maneuver.actor, maneuver.opponent]) {
				expect(SKILLS[side.skill], `${key}: ${side.skill}`).toBeDefined();
				expect(SKILLS[side.skill].attributes, `${key}: ${side.attribute}`).toContain(side.attribute);
			}
		}
	});

	it("make a critical add to the win, or replace it (Tire's 2d4+2)", () => {
		expect(maneuverEffects("feint", { actorWon: true, critical: false })).toEqual([{ to: "target", status: "flatFooted" }]);
		expect(maneuverEffects("feint", { actorWon: true, critical: true })).toHaveLength(2);
		expect(maneuverEffects("tire", { actorWon: true, critical: true })).toEqual([{ to: "target", damage: { formula: "2d4 + 2", types: ["subdual"] } }]);
		expect(maneuverEffects("tire", { actorWon: false, critical: true }).map((effect) => effect.to)).toEqual(["actor", "actor"]);
		// An opponent who beats a Taunt or Threaten gains +1 on their next attack, or +2 instead on a critical, for the
		// rest of the combat (p363).
		for (const key of ["taunt", "threaten"]) {
			expect(maneuverEffects(key, { actorWon: false, critical: false })).toEqual([{ to: "target", note: "tauntPlusOne", nextAttack: { value: 1, lasts: "combat" } }]);
			expect(maneuverEffects(key, { actorWon: false, critical: true })).toEqual([{ to: "target", note: "tauntPlusTwo", nextAttack: { value: 2, lasts: "combat" } }]);
		}
	});

	it("give a critical Feint's +2 next attack to whoever it favours, until the following round ends (p359)", () => {
		expect(maneuverEffects("feint", { actorWon: true, critical: true }).at(-1)).toMatchObject({ to: "actor", nextAttack: { value: 2, lasts: "nextRound" } });
		expect(maneuverEffects("feint", { actorWon: false, critical: true }).at(-1)).toMatchObject({ to: "target", nextAttack: { value: 2, lasts: "nextRound" } });
	});

	it("give a critical Trip a final attack at −4, and a critical loss a Trip back (p363)", () => {
		expect(maneuverEffects("trip", { actorWon: true, critical: true }).at(-1)).toMatchObject({ to: "actor", followUp: "finalAttack", penalty: -4 });
		expect(maneuverEffects("trip", { actorWon: false, critical: true }).at(-1)).toMatchObject({ to: "target", followUp: "tripBack" });
	});

	it("push a Bull Rush's target before it's sprawled, and step a loser back (p356)", () => {
		expect(maneuverEffects("bullRush", { actorWon: true, critical: false }).map((effect) => effect.push ? "push" : effect.status))
			.toEqual(["push", "sprawled"]);
		expect(maneuverEffects("bullRush", { actorWon: false, critical: false })[0]).toMatchObject({ to: "actor", stepBack: true });
	});

	it("give the bigger character +4 a Size category, and refuse targets 2 or more bigger", () => {
		expect(sizeModifiers("M", "S")).toEqual({ actor: 4, target: 0 });
		expect(sizeModifiers("S", "M")).toEqual({ actor: 0, target: 4 });
		expect(sizeModifiers("M", "M")).toEqual({ actor: 0, target: 0 });
		expect(sizeAllows("S", "M")).toBe(true);
		expect(sizeAllows("S", "L")).toBe(false);
	});
});

describe("Bull Rush's push (p356)", () => {
	it("is 1 square, 1 more per 4 points of difference and per Size category bigger", () => {
		expect(bullRushSquares(0)).toBe(1);
		expect(bullRushSquares(3)).toBe(1);
		expect(bullRushSquares(4)).toBe(2);
		expect(bullRushSquares(9, 1)).toBe(4);
		expect(bullRushSquares(5, -1)).toBe(2);
		expect(bullRushSquares(-2)).toBe(1);
	});

	it("is 2 squares and 1 more per 2 points on a critical, with the Size squares on top (p357)", () => {
		expect(bullRushSquares(0, 0, true)).toBe(2);
		expect(bullRushSquares(5, 0, true)).toBe(4);
		expect(bullRushSquares(6, 1, true)).toBe(6);
	});

	it("sends the actor reeling as well as sprawled on a critical loss (p357)", () => {
		const statuses = (critical) => maneuverEffects("bullRush", { actorWon: false, critical }).filter((effect) => effect.status).map((effect) => effect.status);
		expect(statuses(false)).toEqual(["sprawled"]);
		expect(statuses(true)).toEqual(["sprawled", "reeling"]);
	});
});

describe("tricks made with a maneuver (p187–191)", () => {
	const sweep = { kind: "trick", key: "sweep", text: "Sweep", actions: ["trip"], spare: { lose: ["flatFooted"], critLose: ["tripBack"] } };

	it("are the tricks whose actions name the maneuver", () => {
		const rules = [sweep, { kind: "trick", key: "haymaker", text: "Haymaker" }, { kind: "note", actions: ["trip"] }];
		expect(maneuverTricks(rules, "trip").map((rule) => rule.key)).toEqual(["sweep"]);
		expect(maneuverTricks(rules, "feint")).toEqual([]);
	});

	it("spare a lost Trip's flat-footed, and a critical loss only its Trip back (Sweep, p187)", () => {
		const lost = (critical) => sparedEffects(maneuverEffects("trip", { actorWon: false, critical }), sweep, { actorWon: false, critical });
		expect(lost(false)).toEqual([]);
		expect(lost(true)).toEqual([{ to: "actor", status: "flatFooted" }]);
		// A win is untouched, and so is a loss with no trick.
		const won = maneuverEffects("trip", { actorWon: true, critical: true });
		expect(sparedEffects(won, sweep, { actorWon: true, critical: true })).toEqual(won);
		expect(sparedEffects(maneuverEffects("trip", { actorWon: false, critical: false }), null, { actorWon: false, critical: false })).toHaveLength(1);
	});

	it("check their fields", () => {
		const trick = (fields) => ruleProblems({ id: "t", kind: "trick", key: "t", text: "T", ...fields });
		expect(trick({ actions: ["trip"], win: { damage: { from: "unarmed", times: 2 }, flashBang: true } })).toEqual([]);
		expect(trick({ actions: ["trip"], win: { save: { key: "fortitude", dc: "10 + @damage", condition: "fatigued", rounds: "1d4" } } })).toEqual([]);
		expect(trick({ actions: ["threaten"], oncePerOpponent: "combat", win: { stress: "max(0, @bab - @targetBab)" } })).toEqual([]);
		expect(trick({ actions: ["bullRush"], modifier: 2 })).toEqual([]);
		expect(trick({ actions: ["trip"], win: { push: 1 } })).toContain("unknown trick win push");
		// The statuses the actor takes have a grapple trick's shape (Body Slam's sprawled, p187).
		expect(trick({ actions: ["trip"], win: { self: { add: ["sprawled"] } } })).toEqual([]);
		expect(trick({ actions: ["trip"], win: { self: ["sprawled"] } })).toContain("a trick's self is {add, remove}, lists of statuses");
		expect(trick({ actions: ["trip"], win: { damage: { from: "weapon" } } })).toContain("a maneuver trick deals unarmed damage");
		expect(trick({ actions: ["trip"], spare: { win: [] } })).toContain("odd spare win");
		expect(trick({ win: { defense: 2 } })).toHaveLength(1);
	});
});

describe("next-attack bonuses (p359, p363)", () => {
	it("last until the following round ends, or the combat", () => {
		expect(nextAttackUntil("nextRound", 3)).toBe(4);
		expect(nextAttackUntil("combat", 3)).toBeNull();
	});

	it("count against their opponent while in force, and go once an attack on them is made", () => {
		let entries = withNextAttack([], { source: "feint", opponent: "Actor.a", value: 2, until: 4 });
		entries = withNextAttack(entries, { source: "taunt", opponent: "Actor.a", value: 1, until: null });
		entries = withNextAttack(entries, { source: "threaten", opponent: "Actor.b", value: 1, until: null });
		expect(nextAttacksAgainst(entries, "Actor.a", 4).map((entry) => entry.value)).toEqual([2, 1]);
		expect(nextAttacksAgainst(entries, "Actor.a", 5).map((entry) => entry.value)).toEqual([1]);
		expect(nextAttacksAfter(entries, "Actor.a", 4).map((entry) => entry.source)).toEqual(["threaten"]);
		// The same source gives its bonus once.
		expect(withNextAttack(entries, { source: "feint", opponent: "Actor.a", value: 2, until: 5 })).toHaveLength(3);
	});
});

describe("a won Taunt (p363; M142)", () => {
	it("leaves the loser taunted, still printing that they must attack", () => {
		expect(TAUNT_MANEUVERS.taunt.win).toEqual([{ to: "target", note: "mustAttack", taunted: true }]);
	});

	it("allows only an attack on the taunter", () => {
		expect(tauntProblem({ attack: true, atTaunter: true })).toBeNull();
		expect(tauntProblem({ attack: true, atTaunter: false })).toBe("tauntedTarget");
		expect(tauntProblem({ attack: false })).toBe("tauntedAction");
	});

	it("ends when the taunter drops", () => {
		expect(TAUNTER_DROPS).toEqual(["unconscious", "dying", "dead", "destroyed"]);
	});
});
