/**
 * M154: running a crowd. Group Initiative by kind, the surprise picker's quick picks, passing over those who can't
 * act, an NPC's health as a word and a standard NPC's as a bar, and a group attack's members, targets and rows.
 */
import { describe, expect, it } from "vitest";
import {
	HEALTH_WORDS,
	attacksTogether,
	groupCounts,
	groupRow,
	healthWord,
	initiativeRolls,
	nearestSeen,
	nextActingTurn,
	STANDARD_BAR_CAP,
	standardHealthBar,
	surprisePick,
	toughLeft
} from "../../module/rules/crowd.js";
import { damageSaveDc } from "../../module/rules/damage.js";

describe("Initiative rolled by kind (p325)", () => {
	it("rolls players' characters alone and everyone else with their own kind, whatever the side", () => {
		const rolls = initiativeRolls([
			{ id: "a1", playerOwned: true, kind: "agent1" },
			{ id: "t1", playerOwned: false, kind: "thug" },
			{ id: "t2", playerOwned: false, kind: "thug" },
			{ id: "g1", playerOwned: false, kind: "guard" },
			{ id: "ally", playerOwned: false, kind: "cop" }
		]);
		expect(rolls.own).toEqual(["a1"]);
		expect(rolls.groups).toEqual([["t1", "t2"], ["g1"], ["ally"]]);
	});

	it("has nothing to group with no one but agents", () => {
		expect(initiativeRolls([{ id: "a", playerOwned: true, kind: "x" }]).groups).toEqual([]);
	});
});

describe("the surprise picker's quick picks", () => {
	const entries = [
		{ id: "agent", side: 1, agent: true },
		{ id: "thug", side: -1, agent: false },
		{ id: "bystander", side: 0, agent: false },
		{ id: "guard", side: -1, agent: false }
	];

	it("ticks every opponent", () => {
		expect(surprisePick(entries, "opponents")).toEqual(["thug", "guard"]);
	});

	it("ticks every agent", () => {
		expect(surprisePick(entries, "agents")).toEqual(["agent"]);
	});
});

describe("passing over those who can't act (p342–344)", () => {
	const turns = [{ id: "a" }, { id: "b", unable: true }, { id: "c", defeated: true }, { id: "d" }];

	it("passes over a combatant who can't act, and names them", () => {
		expect(nextActingTurn(turns, 0, { passing: true })).toEqual({ next: 2, passed: ["b"] });
	});

	it("passes the defeated too with Skip Defeated", () => {
		expect(nextActingTurn(turns, 0, { passing: true, skipDefeated: true })).toEqual({ next: 3, passed: ["b"] });
	});

	it("gives the next turn as usual with passing over off", () => {
		expect(nextActingTurn(turns, 0)).toEqual({ next: 1, passed: [] });
	});

	it("ends the round when no one after can act", () => {
		expect(nextActingTurn([{ id: "a" }, { id: "b", unable: true }], 0, { passing: true })).toEqual({ next: null, passed: ["b"] });
	});

	it("keeps to the surprise round's winners, passing only those among them", () => {
		const eligible = new Set(["b", "d"]);
		expect(nextActingTurn(turns, -1, { eligible, passing: true })).toEqual({ next: 3, passed: ["b"] });
	});

	it("starts from the top before the first turn", () => {
		expect(nextActingTurn(turns, -1, { passing: true })).toEqual({ next: 0, passed: [] });
	});
});

describe("a standard NPC's bar (p334)", () => {
	it("runs to the scene damage that makes the save DC 20", () => {
		const cap = STANDARD_BAR_CAP;
		expect(damageSaveDc(cap)).toBe(20);
		expect(damageSaveDc(cap - 1)).toBeLessThan(20);
		expect(cap).toBe(20);
	});

	it("drops with the scene's damage and stops at 0", () => {
		expect(standardHealthBar(0)).toEqual({ value: 20, max: 20 });
		expect(standardHealthBar(7)).toEqual({ value: 13, max: 20 });
		expect(standardHealthBar(45)).toEqual({ value: 0, max: 20 });
	});

	it("leaves tough's failures as pips", () => {
		expect(toughLeft(2, 1)).toBe(1);
		expect(toughLeft(1, 3)).toBe(0);
		expect(toughLeft(undefined, 0)).toBe(0);
	});
});

describe("an NPC's health in one word (Q2)", () => {
	it("has four words", () => {
		expect(HEALTH_WORDS).toEqual(["unhurt", "hurt", "badlyHurt", "down"]);
	});

	it("reads a standard NPC's scene damage and tough", () => {
		expect(healthWord({ kind: "standard", sceneDamage: 0 })).toBe("unhurt");
		expect(healthWord({ kind: "standard", sceneDamage: 4 })).toBe("hurt");
		expect(healthWord({ kind: "standard", sceneDamage: 10 })).toBe("badlyHurt");
		expect(healthWord({ kind: "standard", sceneDamage: 0, toughUsed: 1 })).toBe("badlyHurt");
	});

	it("reads a special NPC's vitality and wounds", () => {
		const full = { vitality: { value: 40, max: 40 }, wounds: { value: 12, max: 12 } };
		expect(healthWord({ kind: "special", ...full })).toBe("unhurt");
		expect(healthWord({ kind: "special", ...full, vitality: { value: 30, max: 40 } })).toBe("hurt");
		expect(healthWord({ kind: "special", ...full, vitality: { value: 10, max: 40 } })).toBe("badlyHurt");
		expect(healthWord({ kind: "special", ...full, wounds: { value: 11, max: 12 } })).toBe("badlyHurt");
	});

	it("says down for anyone out of the fight", () => {
		for (const id of ["dead", "dying", "unconscious", "helpless"]) expect(healthWord({ kind: "standard", statuses: [id] })).toBe("down");
	});
});

describe("attacking with a group (M154)", () => {
	it("takes two or more tokens of one actor, no vehicles", () => {
		expect(attacksTogether([{ actorId: "x", type: "npc" }, { actorId: "x", type: "npc" }])).toBe(true);
		expect(attacksTogether([{ actorId: "x", type: "npc" }])).toBe(false);
		expect(attacksTogether([{ actorId: "x", type: "npc" }, { actorId: "y", type: "npc" }])).toBe(false);
		expect(attacksTogether([{ actorId: "v", type: "vehicle" }, { actorId: "v", type: "vehicle" }])).toBe(false);
	});

	it("aims at the nearest opponent seen", () => {
		expect(nearestSeen([
			{ id: "far", feet: 40, seen: true },
			{ id: "hidden", feet: 5, seen: false },
			{ id: "near", feet: 15, seen: true },
			{ id: "off", feet: null, seen: true }
		])).toBe("near");
		expect(nearestSeen([{ id: "hidden", feet: 5, seen: false }])).toBeNull();
	});

	it("asks who's seen nearest first, only until one is", () => {
		const asked = [];
		const seen = (id, answer) => () => (asked.push(id), answer);
		expect(nearestSeen([
			{ id: "far", feet: 40, seen: seen("far", true) },
			{ id: "tie", feet: 15, seen: seen("tie", true) },
			{ id: "hidden", feet: 5, seen: seen("hidden", false) },
			{ id: "later", feet: 15, seen: seen("later", true) }
		])).toBe("tie");
		expect(asked).toEqual(["hidden", "tie"]);
	});

	it("rows each attack and counts the hits still to roll", () => {
		const rows = [
			groupRow({ success: true, threat: true }, false),
			groupRow({ success: true }, true),
			groupRow({ success: false, error: true }, false),
			groupRow({ success: null }, false)
		];
		expect(rows.map((row) => row.result)).toEqual(["hit", "hit", "miss", "open"]);
		expect(rows[0].threat).toBe(true);
		expect(rows[2].error).toBe(true);
		expect(groupCounts(rows)).toEqual({ hits: 2, misses: 1, waiting: 1, live: 0 });
	});
});
