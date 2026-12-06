/**
 * M147: the class abilities M126 left as counters. Crowd Control's crowd and its clashing orders (Counter-Terrorist,
 * p71), the Switcheroo's decoy and real cargo (Transporter, p85), and what a Doppelganger's copy leaves behind
 * (Faceman, p37).
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
	CROWD_PER_CHA, CROWD_ROUND_SECONDS, crowdClashes, crowdLimit, crowdOrderNow, crowdRound, crowdTargets, ordersConflict, sameCrowdRound,
	withCrowdOrder
} from "../../module/rules/class-options.js";
import {
	SWITCHEROO_DC, SWITCHEROO_FETCH, SWITCHEROO_WAIT, doppelgangerCap, doppelgangerLeaves, doppelgangerPlayable, switcherooWait
} from "../../module/rules/class-extras.js";
import { ACTION_COUNTS, expandSourceRules, resolveSourceRules } from "../../module/rules/feat-rules.js";

const ability = (file, id) => JSON.parse(fs.readFileSync(`packs/src/classes/${file}.json`, "utf8")).system.abilities
	.flatMap((entry) => entry.rules ?? []).find((rule) => rule.id === id);

describe("Crowd Control (p71)", () => {
	it("reaches 10 × the Charisma score of NPCs", () => {
		expect(CROWD_PER_CHA).toBe(10);
		expect(crowdLimit(14)).toBe(140);
		expect(crowdLimit(0)).toBe(0);
		expect(crowdLimit("x")).toBe(0);
	});

	it("works its most NPCs out from the pack rule's formula", () => {
		const rule = ability("counter-terrorist", "crowdControl");
		expect(rule.crowd).toEqual({ max: "10 * @score.cha" });
		expect(rule.time).toBe("full");
		expect(ACTION_COUNTS.crowd.counts).toEqual(["max"]);
		const expanded = expandSourceRules([{ ref: "ct", name: "Crowd Control", source: "", context: {}, options: [], rules: [rule] }]);
		const [resolved] = resolveSourceRules(expanded, { score: { cha: 13 } });
		expect(resolved.crowd.max).toBe(130);
	});

	it("orders non-combatant standard NPCs only, no more than the limit, a crowd counting each person", () => {
		expect(crowdTargets([], 100)).toEqual({ count: 0, problem: "none" });
		expect(crowdTargets([{ special: true }], 100).problem).toBe("special");
		expect(crowdTargets([{ special: false, fighting: true }], 100).problem).toBe("fighting");
		expect(crowdTargets([{ special: false, crowd: 60 }, { special: false, crowd: 40 }], 100)).toEqual({ count: 100, problem: "" });
		expect(crowdTargets([{ special: false, crowd: 60 }, { special: false, crowd: 41 }], 100)).toEqual({ count: 101, problem: "many" });
		expect(crowdTargets([{ special: false }, { special: false }], 2).problem).toBe("");
	});

	it("is followed during the next round: the fight's next round, or the round after the clock's moment", () => {
		expect(crowdRound({ combat: "c1", round: 3, time: 500 })).toEqual({ combat: "c1", round: 4, at: 500 });
		expect(crowdRound({ time: 500 })).toEqual({ combat: null, round: null, at: 500 });
	});

	it("knows which orders share a round", () => {
		expect(sameCrowdRound({ combat: "c1", round: 4 }, { combat: "c1", round: 4 })).toBe(true);
		expect(sameCrowdRound({ combat: "c1", round: 4 }, { combat: "c1", round: 5 })).toBe(false);
		expect(sameCrowdRound({ combat: "c1", round: 4 }, { combat: null, at: 0 })).toBe(false);
		expect(sameCrowdRound({ combat: null, at: 100 }, { combat: null, at: 100 + CROWD_ROUND_SECONDS - 1 })).toBe(true);
		expect(sameCrowdRound({ combat: null, at: 100 }, { combat: null, at: 100 + CROWD_ROUND_SECONDS })).toBe(false);
	});

	it("reads orders worded alike as agreeing, and anything else as conflicting", () => {
		expect(ordersConflict("Get down!", "  get   DOWN! ")).toBe(false);
		expect(ordersConflict("Get down!", "Run for the exit!")).toBe(true);
	});

	it("cancels another character's conflicting orders for the same round, and nothing else (p71)", () => {
		const kept = [
			{ id: "a", by: "Actor.b", text: "Run!", combat: "c1", round: 4 },
			{ id: "b", by: "Actor.c", text: "Get down!", combat: "c1", round: 4 },
			{ id: "c", by: "Actor.d", text: "Sit!", combat: "c1", round: 5 },
			{ id: "d", by: "Actor.e", text: "Hide!", combat: "c1", round: 4, cancelled: true }
		];
		const order = { id: "n", by: "Actor.c", text: "Run!", combat: "c1", round: 4 };
		// "a" agrees, "b" is the same character's, "c" is another round and "d" is cancelled already.
		expect(crowdClashes(kept, order)).toEqual([]);
		expect(crowdClashes(kept, { ...order, by: "Actor.z", text: "Stay put!" }).map((entry) => entry.id)).toEqual(["a", "b"]);
	});

	it("keeps the orders whose round may still come, and follows the one for now", () => {
		const old = { id: "o", by: "Actor.b", text: "Run!", combat: "c1", round: 2 };
		const next = { id: "n", by: "Actor.c", text: "Sit!", combat: "c1", round: 4 };
		const kept = withCrowdOrder([old], next, { combat: "c1", round: 3, time: 0 });
		expect(kept.map((entry) => entry.id)).toEqual(["n"]);
		expect(crowdOrderNow(kept, { combat: "c1", round: 3 })).toBeNull();
		expect(crowdOrderNow(kept, { combat: "c1", round: 4 })?.id).toBe("n");
		expect(crowdOrderNow([{ ...next, cancelled: true }], { combat: "c1", round: 4 })).toBeNull();
		// Outside a fight, the round it's given in and the next.
		const calm = [{ id: "q", by: "Actor.b", text: "Run!", combat: null, at: 100 }];
		expect(crowdOrderNow(calm, { time: 99 })).toBeNull();
		expect(crowdOrderNow(calm, { time: 100 })?.id).toBe("q");
		expect(crowdOrderNow(calm, { time: 100 + 2 * CROWD_ROUND_SECONDS - 1 })?.id).toBe("q");
		expect(crowdOrderNow(calm, { time: 100 + 2 * CROWD_ROUND_SECONDS })).toBeNull();
		expect(withCrowdOrder(calm, next, { time: 100 + 2 * CROWD_ROUND_SECONDS }).map((entry) => entry.id)).toEqual(["n"]);
	});
});

describe("The Switcheroo (p85)", () => {
	it("is an Analysis (Wis) check at DC 15, a minute after; the real cargo takes an hour", () => {
		expect(SWITCHEROO_DC).toBe(15);
		expect(SWITCHEROO_WAIT).toBe(60);
		expect(SWITCHEROO_FETCH).toBe(3600);
		expect(ability("transporter", "switcheroo").switcheroo).toBe(true);
	});

	it("refuses the check for the first minute of the game clock", () => {
		expect(switcherooWait(1000, 1000)).toBe(60);
		expect(switcherooWait(1000, 1042)).toBe(18);
		expect(switcherooWait(1000, 1060)).toBe(0);
		expect(switcherooWait(1000, 5000)).toBe(0);
	});
});

describe("Doppelganger (p37)", () => {
	it("is the Faceman's once-a-mission action", () => {
		const rule = ability("faceman", "doppelganger");
		expect(rule.doppelganger).toBe(true);
		expect(rule.uses.per).toBe("mission");
	});

	it("plays a 1,000 Faces persona whose character has a sheet, not blown", () => {
		expect(doppelgangerPlayable({ from: "Actor.a", sheet: true })).toBe(true);
		expect(doppelgangerPlayable({ from: "Actor.a", sheet: true, blown: true })).toBe(false);
		expect(doppelgangerPlayable({ from: "Actor.a", sheet: false })).toBe(false);
		expect(doppelgangerPlayable({ from: null, sheet: true })).toBe(false);
	});

	it("leaves implanted gear and gadgets off the copy", () => {
		expect(doppelgangerLeaves({ type: "weapon", fitted: true })).toBe(true);
		expect(doppelgangerLeaves({ type: "gear", pickCategory: "G" })).toBe(true);
		expect(doppelgangerLeaves({ type: "mechanism" })).toBe(true);
		expect(doppelgangerLeaves({ type: "weapon", gadgetWeapon: true })).toBe(true);
		expect(doppelgangerLeaves({ type: "weapon", pickCategory: "W" })).toBe(false);
		expect(doppelgangerLeaves({ type: "feat" })).toBe(false);
	});

	it("caps a persona above the Faceman's own career level at their class level, and no other", () => {
		// A Level 16 Faceman with 14 Faceman levels: a career level 15 target isn't above them, a 17 is.
		expect(doppelgangerCap({ career: 15, own: 16, classLevel: 14 })).toBe(0);
		expect(doppelgangerCap({ career: 17, own: 16, classLevel: 14 })).toBe(14);
		expect(doppelgangerCap({ career: 16, own: 16, classLevel: 14 })).toBe(0);
		expect(doppelgangerCap({ career: 20, own: 14, classLevel: 0 })).toBe(0);
	});
});
