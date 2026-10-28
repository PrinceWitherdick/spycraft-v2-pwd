import { describe, expect, it } from "vitest";
import {
	DISARM_BONUS, DISARM_FLIGHT, UNARMED_SIZE_STEPS, disarmInRange, disarmModifiers, disarmOutcome, disarmSize
} from "../../module/rules/disarm.js";

/** One side of a Disarm. */
const side = (extra = {}) => ({ weapon: { sizeCategory: "M" }, size: "M", twoHands: false, ranged: false, ...extra });

describe("Disarm constants (p358)", () => {
	it("gives +4 for both hands and +4 per Size category", () => {
		expect(DISARM_BONUS).toEqual({ twoHands: 4, perSize: 4 });
		expect(Object.isFrozen(DISARM_BONUS)).toBe(true);
	});

	it("flies a weapon 1d4+1 squares and counts unarmed as 2 Sizes smaller", () => {
		expect(DISARM_FLIGHT).toBe("1d4 + 1");
		expect(UNARMED_SIZE_STEPS).toBe(-2);
	});
});

describe("disarmSize", () => {
	it("uses the weapon's own Size, or the holder's when the weapon has none", () => {
		expect(disarmSize({ sizeCategory: "S" }, "H")).toBe("S");
		expect(disarmSize({}, "L")).toBe("L");
		expect(disarmSize({ sizeCategory: "" }, "L")).toBe("L");
	});

	it("counts an unarmed character as 2 Sizes below them", () => {
		expect(disarmSize(null, "L")).toBe("S");
		expect(disarmSize(null, "C")).toBe("H");
		expect(disarmSize(null, "T")).toBe("F");
	});

	it("stops at the smallest Size", () => {
		expect(disarmSize(null, "D")).toBe("N");
		expect(disarmSize(null, "F")).toBe("N");
		expect(disarmSize(null, "N")).toBe("N");
	});

	it("takes a Medium holder by default", () => {
		expect(disarmSize(null)).toBe("T");
		expect(disarmSize(null, null)).toBe("T");
		expect(disarmSize(null, "")).toBe("T");
		expect(disarmSize({ sizeCategory: undefined })).toBe("M");
	});
});

describe("disarmModifiers", () => {
	it("gives nothing between two equal one-handed weapons", () => {
		expect(disarmModifiers({ actor: side(), opponent: side() })).toEqual({ actor: [], opponent: [] });
	});

	it("gives each side +4 for holding its weapon in both hands", () => {
		expect(disarmModifiers({ actor: side({ twoHands: true }), opponent: side({ twoHands: true }) })).toEqual({
			actor: [{ label: "twoHands", value: 4 }], opponent: [{ label: "twoHands", value: 4 }]
		});
	});

	it("gives +4 per Size category to whichever weapon is bigger", () => {
		const big = side({ weapon: { sizeCategory: "H" } });
		const small = side({ weapon: { sizeCategory: "S" } });
		expect(disarmModifiers({ actor: big, opponent: small })).toEqual({ actor: [{ label: "size", value: 12 }], opponent: [] });
		expect(disarmModifiers({ actor: small, opponent: big })).toEqual({ actor: [], opponent: [{ label: "size", value: 12 }] });
	});

	it("puts an unarmed Medium actor 2 Sizes under a Medium knife", () => {
		const unarmed = side({ weapon: null });
		expect(disarmModifiers({ actor: unarmed, opponent: side() })).toEqual({ actor: [], opponent: [{ label: "size", value: 8 }] });
	});

	it("drops the Size bonus both ways when the actor uses a ranged weapon, but keeps both hands", () => {
		const rifle = side({ weapon: { sizeCategory: "L" }, twoHands: true, ranged: true });
		const pistol = side({ weapon: { sizeCategory: "T" } });
		expect(disarmModifiers({ actor: rifle, opponent: pistol })).toEqual({ actor: [{ label: "twoHands", value: 4 }], opponent: [] });
		const tiny = side({ weapon: { sizeCategory: "T" }, ranged: true });
		const club = side({ weapon: { sizeCategory: "L" } });
		expect(disarmModifiers({ actor: tiny, opponent: club })).toEqual({ actor: [], opponent: [] });
	});

	it("stacks both hands and Size on the same side, in that order", () => {
		const actor = side({ weapon: { sizeCategory: "L" }, twoHands: true });
		expect(disarmModifiers({ actor, opponent: side() }).actor).toEqual([
			{ label: "twoHands", value: 4 }, { label: "size", value: 4 }
		]);
	});
});

describe("disarmInRange", () => {
	it("needs Reach for an unarmed or melee attempt, on the edge included", () => {
		expect(disarmInRange({ feet: 0, ranged: false, reach: 5, cqb: 30 })).toBe(true);
		expect(disarmInRange({ feet: 10, ranged: false, reach: 10, cqb: 30 })).toBe(true);
		expect(disarmInRange({ feet: 11, ranged: false, reach: 10, cqb: 30 })).toBe(false);
	});

	it("needs CQB Range for a ranged attempt, on the edge included", () => {
		expect(disarmInRange({ feet: 30, ranged: true, reach: 5, cqb: 30 })).toBe(true);
		expect(disarmInRange({ feet: 31, ranged: true, reach: 5, cqb: 30 })).toBe(false);
	});

	it("doesn't know when the distance is missing or not a number", () => {
		expect(disarmInRange({ feet: undefined, ranged: false, reach: 5, cqb: 30 })).toBeNull();
		expect(disarmInRange({ feet: Number.NaN, ranged: false, reach: 5, cqb: 30 })).toBeNull();
		expect(disarmInRange({ feet: Infinity, ranged: true, reach: 5, cqb: 30 })).toBeNull();
	});
});

describe("disarmOutcome", () => {
	it("drops the weapon in an adjacent square on a plain win", () => {
		expect(disarmOutcome({ actorWon: true })).toEqual({
			drop: true, landing: "adjacent", take: false, flatFooted: false, counter: false, finalAttack: false
		});
	});

	it("lets the winner choose where it lands on an activated or unactivated threat", () => {
		expect(disarmOutcome({ actorWon: true, winner: { threat: true } })).toMatchObject({ landing: "choose", take: false });
	});

	it("lets the winner take the weapon on a critical", () => {
		expect(disarmOutcome({ actorWon: true, winner: { threat: true, critical: true } })).toEqual({
			drop: true, landing: "choose", take: true, flatFooted: false, counter: false, finalAttack: false
		});
	});

	it("leaves a losing actor flat-footed, and nothing more on a plain loss", () => {
		expect(disarmOutcome({ actorWon: false })).toEqual({
			drop: false, landing: null, take: false, flatFooted: true, counter: false, finalAttack: false
		});
	});

	it("gives the opponent a free Disarm back on the actor's error", () => {
		expect(disarmOutcome({ actorWon: false, loser: { error: true } })).toMatchObject({ counter: true, finalAttack: false });
	});

	it("gives the opponent a free Disarm and a final attack on the actor's critical failure", () => {
		expect(disarmOutcome({ actorWon: false, loser: { error: true, criticalFailure: true } })).toEqual({
			drop: false, landing: null, take: false, flatFooted: true, counter: true, finalAttack: true
		});
	});

	it("keeps a safe loser steady but still open to a final attack on a critical (Expert Disarm, p176)", () => {
		expect(disarmOutcome({ actorWon: false, winner: { critical: true }, safe: true })).toEqual({
			drop: false, landing: null, take: false, flatFooted: false, counter: false, finalAttack: true
		});
	});

	it("ignores safe when the actor wins", () => {
		expect(disarmOutcome({ actorWon: true, winner: { critical: true }, safe: true })).toEqual(
			disarmOutcome({ actorWon: true, winner: { critical: true } })
		);
	});

	it("treats a loser's error on a win the same as a threat", () => {
		expect(disarmOutcome({ actorWon: true, loser: { error: true } })).toEqual(disarmOutcome({ actorWon: true, winner: { threat: true } }));
	});
});
