import { describe, expect, it } from "vitest";
import { changeCard } from "../../module/rules/check-card.js";
import { SIGNALS } from "../../module/rules/tutorial.js";
import {
	checkMark, checkSignals, damageSignals, fightSignals, forPlayer, gcSettles, healthSignals, requestSignals
} from "../../module/rules/tutorial-signals.js";

const PARTS = { "Actor.a": "agent", "Actor.g": "guard", "Actor.p": "porter" };
const whoIs = (uuid) => PARTS[uuid] ?? null;

/** A check card's state as the roll posts it. */
const card = (more = {}) => ({
	actor: "Actor.a", skill: "athletics", check: "climb", natural: 10, modifiers: [], bonus: 0, dc: 20, cap: null, threat: 20, error: 1, threatCost: 1, errorCost: 1,
	mode: "active", boostable: true, boosts: [], threatDice: 0, errorDice: 0, ...more
});
/** The signals of one change to a card. */
const changed = (state, change) => {
	const next = changeCard(state, change);
	return checkSignals(next, { whoIs, before: checkMark(state) });
};
const names = (signals) => signals.map((entry) => entry.signal);

describe("a check card", () => {
	it("says who rolled what, and how it went", () => {
		expect(checkSignals(card(), { whoIs })).toEqual([expect.objectContaining({
			signal: "check", who: "agent", skill: "athletics", check: "climb", outcome: "failure", natural: 10, threat: false, error: false, secret: false
		})]);
		expect(checkSignals(card({ natural: 20 }), { whoIs })[0]).toMatchObject({ outcome: "success", threat: true });
		expect(checkSignals(card({ natural: 1 }), { whoIs })[0]).toMatchObject({ outcome: "failure", error: true });
	});

	it("says nothing of a roll by anyone else", () => {
		expect(checkSignals(card({ actor: "Actor.other" }), { whoIs })).toEqual([]);
		expect(checkSignals(null, { whoIs, after: {} })).toEqual([]);
	});

	it("is an attack, a save or an Initiative check by its parts", () => {
		expect(checkSignals(card({ attack: { target: { uuid: "Actor.g" } }, dc: 10 }), { whoIs })[0])
			.toMatchObject({ signal: "attack", who: "agent", target: "guard", outcome: "success" });
		expect(checkSignals(card({ save: { key: "will" } }), { whoIs })[0].signal).toBe("save");
		expect(checkSignals(card({ initiative: { combat: "c" }, dc: null }), { whoIs })[0]).toMatchObject({ signal: "initiative", outcome: undefined });
	});

	it("says a capped or secret result is one", () => {
		expect(checkSignals(card({ natural: 19, cap: 15 }), { whoIs })[0].capped).toBe(true);
		expect(checkSignals(card({ mode: "secret" }), { whoIs })[0].secret).toBe(true);
	});

	it("tells a boost from an activated threat or error, with how the check stands after it", () => {
		expect(changed(card(), { type: "boost", total: 10 })).toEqual([expect.objectContaining({ signal: "boost", outcome: "success" })]);
		expect(changed(card(), { type: "boost", total: 1 })[0].outcome).toBe("failure");
		expect(changed(card({ natural: 20 }), { type: "threat", dice: 1 })).toEqual([expect.objectContaining({ signal: "threatSpent", critical: true })]);
		expect(names(changed(card({ natural: 1 }), { type: "error", dice: 1 }))).toEqual(["errorSpent"]);
	});

	it("settles when a DC arrives after the roll, once", () => {
		const rolled = card({ dc: null });
		expect(checkSignals(rolled, { whoIs })[0].outcome).toBeUndefined();
		expect(changed(rolled, { type: "dc", dc: 5 })).toEqual([expect.objectContaining({ signal: "settled", outcome: "success" })]);
		expect(changed(card(), { type: "dc", dc: 5 })).toEqual([]);
	});

	it("settles a check to go unseen once everyone has rolled, not by a DC", () => {
		const hidden = card({ skill: "sneak", check: "hide", dc: null, apply: { kind: "detection" } });
		const before = checkMark(hidden);
		const now = (noticed) => checkSignals(hidden, { whoIs, before, after: checkMark(hidden, noticed) });
		expect(now(null)).toEqual([]);
		expect(now(false)).toEqual([expect.objectContaining({ signal: "settled", check: "hide", outcome: "success" })]);
		expect(now(true)[0].outcome).toBe("failure");
	});
});

describe("a damage card", () => {
	const state = (more) => ({ attacker: "Actor.a", target: "Actor.g", applied: [], ...more });

	it("says whose damage it is, then whom it was applied to", () => {
		expect(damageSignals(state(), { whoIs })).toEqual([{ signal: "damage", who: "agent", target: "guard" }]);
		const applied = state({ applied: [{ uuid: "Actor.g" }, { uuid: "Actor.other" }] });
		expect(damageSignals(applied, { whoIs, before: 0 })).toEqual([{ signal: "damageApplied", who: "agent", target: "guard" }]);
		expect(damageSignals(applied, { whoIs, before: 2 })).toEqual([]);
	});

	it("says both of a card that applied itself, and nothing of anyone else's", () => {
		expect(names(damageSignals(state({ applied: [{ uuid: "Actor.g" }] }), { whoIs }))).toEqual(["damage", "damageApplied"]);
		expect(damageSignals(state({ attacker: "Actor.x", target: "Actor.y" }), { whoIs })).toEqual([]);
	});

	it("says nothing when an undone hit is taken off it", () => {
		expect(damageSignals(state(), { whoIs, before: 1 })).toEqual([]);
	});
});

it("a request says what each of the run's characters was asked", () => {
	const asked = { kind: "skill", skill: "athletics", check: "climb", dc: 20, participants: [{ actor: "Actor.a" }, { actor: "Actor.other" }] };
	expect(requestSignals(asked, { whoIs })).toEqual([{ signal: "request", kind: "skill", skill: "athletics", check: "climb", dc: 20, target: "agent" }]);
	expect(requestSignals(null, { whoIs })).toEqual([]);
});

describe("a fight", () => {
	const at = (round, turn, who) => ({ round, turn, who });

	it("starts with its first round and turn", () => {
		expect(fightSignals(null, at(0, null, null))).toEqual([]);
		expect(fightSignals(at(0, "1", "agent"), at(1, "1", "agent"))).toEqual([
			{ signal: "fightStart", round: 1 }, { signal: "round", round: 1 }, { signal: "turn", who: "agent", round: 1 }
		]);
	});

	it("tells a turn from a round, and says nothing of its other changes", () => {
		expect(fightSignals(at(1, "1", "agent"), at(1, "2", "guard"))).toEqual([{ signal: "turn", who: "guard", round: 1 }]);
		expect(names(fightSignals(at(1, "2", "guard"), at(2, "2", "guard")))).toEqual(["round", "turn"]);
		expect(fightSignals(at(1, "1", "agent"), at(1, "1", "agent"))).toEqual([]);
	});

	it("ends only if it began", () => {
		expect(fightSignals(at(3, "1", "agent"), null)).toEqual([{ signal: "fightEnd", round: 3 }]);
		expect(fightSignals(at(0, null, null), null)).toEqual([]);
	});
});

describe("a character's health", () => {
	const at = (vitality, wounds, down = false) => ({ vitality, wounds, down });

	it("says which track healed, and when they fall", () => {
		expect(healthSignals("agent", at(4, 10), at(9, 10))).toEqual([{ signal: "healed", who: "agent", track: "vitality" }]);
		expect(healthSignals("agent", at(4, 10), at(0, 0, true))).toEqual([{ signal: "down", who: "agent" }]);
		expect(healthSignals("agent", at(0, 0, true), at(0, 0, true))).toEqual([]);
	});

	it("says nothing the first time it's read", () => {
		expect(healthSignals("agent", null, at(0, 0, true))).toEqual([]);
	});
});

describe("what a player may hear", () => {
	const [open] = checkSignals(card(), { whoIs });
	const [secret] = checkSignals(card({ mode: "secret" }), { whoIs });

	it("is all of an open roll", () => {
		expect(forPlayer(open)).toBe(open);
		expect(gcSettles(open)).toBe(false);
	});

	it("is only whose a secret roll was and what for", () => {
		expect(forPlayer(secret)).toEqual({ signal: "check", who: "agent", actor: "Actor.a", kind: "check", secret: true, skill: "athletics", check: "climb" });
		expect(gcSettles(secret)).toBe(true);
	});

	it("is nothing of a result that's the GC's to say", () => {
		expect(forPlayer({ ...open, signal: "settled" })).toBeNull();
		expect(gcSettles({ ...open, signal: "settled" })).toBe(true);
	});
});

it("every signal is one a script may wait for", () => {
	const all = [
		...checkSignals(card(), { whoIs }), ...changed(card(), { type: "boost", total: 1 }), ...changed(card({ natural: 20 }), { type: "threat", dice: 1 }),
		...changed(card({ dc: null }), { type: "dc", dc: 1 }), ...damageSignals({ attacker: "Actor.a", applied: [{ uuid: "Actor.g" }] }, { whoIs }),
		...fightSignals(null, { round: 1, turn: "1", who: null }), ...fightSignals({ round: 1 }, null), ...healthSignals("agent", { vitality: 0, wounds: 0 }, { vitality: 1, wounds: 0, down: true })
	];
	for (const { signal } of all) expect(SIGNALS).toContain(signal);
});
