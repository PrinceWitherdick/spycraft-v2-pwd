import { describe, expect, it } from "vitest";
import {
	GRAPPLE,
	NO_GRAPPLE,
	anyoneHeld,
	availableBenefits,
	benefitCount,
	benefitEffect,
	canGrapple,
	contestWinner,
	exitSquares,
	flingSquares,
	freeTrickOpponents,
	freeNeighbours,
	grappleGroup,
	grappleModifiers,
	grappleRecord,
	grapplerLimit,
	grapplingWith,
	inGrapple,
	joinBlock,
	maxGrapplers,
	moveReach,
	releaseHold,
	sameCount,
	sizeSteps,
	squareKey,
	startOutcome,
	takeHold,
	withModifier
} from "../../module/rules/grapple.js";

describe("who may grapple (p359)", () => {
	it("reaches up to 1 Size category bigger", () => {
		expect(sizeSteps("M", "L")).toBe(1);
		expect(sizeSteps("M", "S")).toBe(-1);
		expect(canGrapple("M", "L")).toBe(true);
		expect(canGrapple("M", "H")).toBe(false);
		expect(canGrapple("M", "T")).toBe(true);
	});

	it("limits how many may grapple one target", () => {
		expect(maxGrapplers("M", "S")).toBe(2);
		expect(maxGrapplers("M", "M")).toBe(4);
		expect(maxGrapplers("M", "L")).toBe(8);
		expect(maxGrapplers("M", "H")).toBe(0);
	});
});

describe("the opposed Athletics check (p359–360)", () => {
	it("checks Athletics (Str) with the Armor Check Penalty and Grasp tags", () => {
		expect(GRAPPLE.skill).toBe("athletics");
		expect(GRAPPLE.attribute).toBe("str");
		expect(GRAPPLE.tags).toEqual(["ACP", "GSP"]);
	});

	it("gives the bigger side +4 per category and the other penalties", () => {
		expect(grappleModifiers({ size: "L", opponentSize: "M" })).toEqual([{ label: "size", value: 4 }]);
		expect(grappleModifiers({ size: "M", opponentSize: "L" })).toEqual([]);
		expect(grappleModifiers({ size: "M", opponentSize: "M", second: true, muting: true, convert: true })).toEqual([
			{ label: "grappleSecond", value: -4 },
			{ label: "grappleMute", value: -2 },
			{ label: "convert", value: -4 }
		]);
	});

	it("finds the winner, breaking ties on bonus and then a roll-off", () => {
		const a = { id: "a", result: 18, bonus: 5 };
		const b = { id: "b", result: 18, bonus: 3 };
		expect(contestWinner([a, b]).winner.id).toBe("a");
		expect(contestWinner([{ ...a, bonus: 3 }, b]).needsRollOff).toBe(true);
		expect(contestWinner([{ ...a, bonus: 3, rollOff: 4 }, { ...b, rollOff: 12 }]).winner.id).toBe("b");
	});

	it("counts a winner's critical success or the loser's critical failure", () => {
		expect(contestWinner([{ id: "a", result: 20, bonus: 0, critical: true }, { id: "b", result: 10, bonus: 0 }]).critical).toBe(true);
		expect(contestWinner([{ id: "a", result: 20, bonus: 0 }, { id: "b", result: 10, bonus: 0, criticalFailure: true }]).critical).toBe(true);
		expect(contestWinner([{ id: "a", result: 20, bonus: 0 }, { id: "b", result: 10, bonus: 0, critical: true }]).critical).toBe(false);
	});
});

describe("starting a grapple (p359)", () => {
	it("holds the target and leaves the grappler vulnerable", () => {
		expect(startOutcome({ grapplerWon: true, critical: false })).toEqual({
			grappler: ["vulnerable"], target: ["held"], holds: true, benefits: 0, stepsIn: true, pushedBack: false
		});
		expect(startOutcome({ grapplerWon: true, critical: true }).benefits).toBe(1);
	});

	it("pushes a losing grappler back flat-footed, or sprawled on a critical", () => {
		expect(startOutcome({ grapplerWon: false, critical: false }).grappler).toEqual(["flatFooted"]);
		expect(startOutcome({ grapplerWon: false, critical: true }).grappler).toEqual(["sprawled"]);
		expect(startOutcome({ grapplerWon: false, critical: false }).stepsIn).toBe(false);
	});

	it("wins 1 benefit a later check, 2 with a critical", () => {
		expect(benefitCount(false)).toBe(1);
		expect(benefitCount(true)).toBe(2);
	});
});

describe("grapple benefits (p359–360)", () => {
	const holder = { selfHeld: false, selfPinned: false, opponentHeld: true, opponentPinned: false, holding: true };

	it("offers what the standing allows", () => {
		const options = availableBenefits(holder);
		expect(options).toContain("pin");
		expect(options).toContain("throw");
		expect(options).toContain("grappleSecond");
		expect(options).not.toContain("escapeHold");
		expect(options).not.toContain("useWeapon");
		expect(options).not.toContain("breakPin");
	});

	it("lets the held escape or break a pin", () => {
		const options = availableBenefits({ selfHeld: true, selfPinned: true, opponentHeld: false, opponentPinned: false, holding: false });
		expect(options).toEqual(["breakPin", "drawWeapon", "escapeHold", "manipulateGear", "mute"]);
	});

	it("uses a pinned opponent's weapon, but grapples no second one while pinning", () => {
		const options = availableBenefits({ ...holder, opponentPinned: true });
		expect(options).toContain("useWeapon");
		expect(options).not.toContain("pin");
		expect(options).not.toContain("grappleSecond");
	});

	it("says what each does", () => {
		expect(benefitEffect("pin").opponent.add).toEqual(["pinned"]);
		expect(benefitEffect("escapeHold").releases).toBe(true);
		const sprawl = benefitEffect("sprawl", { strMod: 2 });
		expect(sprawl.self.add).toEqual(["prone"]);
		expect(sprawl.opponent.add).toEqual(["sprawled"]);
		expect(withModifier(sprawl.flat, sprawl.strength)).toBe("1d4 + 2");
		expect(benefitEffect("throw", { strMod: 0 }).extra).toBe(1);
		expect(benefitEffect("throw", { strMod: 3 }).extra).toBe(3);
		expect(benefitEffect("mute").mutes).toBe(true);
		expect(benefitEffect("disarm").damage).toBe("none");
	});

	it("flags the benefits that move tokens", () => {
		expect(benefitEffect("escapeHold").escapes).toBe(true);
		expect(benefitEffect("move").moves).toBe(true);
		expect(benefitEffect("throw").throws).toBe(true);
		expect(benefitEffect("grappleSecond").second).toBe(true);
		expect(benefitEffect("pin").moves).toBeUndefined();
	});

	it("moves a 5-ft. step with every opponent held, a Standard Move with every one pinned", () => {
		expect(moveReach({ allHeld: true, allPinned: false })).toBe("step");
		expect(moveReach({ allHeld: true, allPinned: true })).toBe("standardMove");
		expect(moveReach({ allHeld: false, allPinned: false })).toBe(null);
	});
});

describe("multiple grapplers (p359)", () => {
	it("lets the smallest grappler set how many may grapple a target", () => {
		expect(grapplerLimit(["M", "M"], "M")).toBe(4);
		expect(grapplerLimit(["L", "M"], "M")).toBe(2);
		expect(grapplerLimit([], "M")).toBe(0);
	});

	it("starts a grapple together on one Initiative Count or Joint Action", () => {
		const a = { id: "a", initiative: 15, jointLeader: "", jointRound: null };
		expect(sameCount(a, { id: "b", initiative: 15 }, 2)).toBe(true);
		expect(sameCount(a, { id: "b", initiative: 12 }, 2)).toBe(false);
		expect(sameCount({ ...a, jointLeader: "a", jointRound: 2 }, { id: "b", initiative: 12, jointLeader: "a", jointRound: 2 }, 2)).toBe(true);
		expect(sameCount(a, { id: "b", initiative: 12, jointLeader: "a", jointRound: 1 }, 2)).toBe(false);
	});

	it("says why someone can't join", () => {
		const fine = { canGrapple: true, adjacent: true, sameCount: true, holding: 0, count: 1, limit: 4 };
		expect(joinBlock(fine)).toBe(null);
		expect(joinBlock({ ...fine, canGrapple: false })).toBe("tooBig");
		expect(joinBlock({ ...fine, adjacent: false })).toBe("notAdjacent");
		expect(joinBlock({ ...fine, sameCount: false })).toBe("notSameCount");
		expect(joinBlock({ ...fine, holding: 1 })).toBe("holdingOne");
		expect(joinBlock({ ...fine, count: 4 })).toBe("full");
		expect(joinBlock({ ...fine, count: 3 })).toBe(null);
	});

	it("loses to the other side when a helper's critical failure ruins a side's check (p93)", () => {
		const result = contestWinner([{ id: "a", result: 25, bonus: 5, ruined: true }, { id: "b", result: 10, bonus: 0 }]);
		expect(result.winner.id).toBe("b");
		expect(result.critical).toBe(false);
		expect(contestWinner([{ id: "a", result: 25, bonus: 0, ruined: true }, { id: "b", result: 10, bonus: 0, ruined: true }]).winner.id).toBe("a");
	});
});

describe("the grapple's square (p359)", () => {
	const records = {
		a: { holding: ["b"], heldBy: [], muting: null },
		b: { holding: [], heldBy: ["a", "c"], muting: null },
		c: { holding: ["b"], heldBy: [], muting: null },
		d: { holding: [], heldBy: [], muting: null }
	};
	const recordOf = (id) => records[id] ?? NO_GRAPPLE;

	it("finds everyone linked by holds", () => {
		expect([...grappleGroup("a", recordOf)].sort()).toEqual(["a", "b", "c"]);
		expect([...grappleGroup("d", recordOf)]).toEqual(["d"]);
		expect(anyoneHeld(["a", "b"], recordOf)).toBe(true);
		expect(anyoneHeld(["a", "c"], recordOf)).toBe(false);
	});

	it("sends those leaving to free squares in Initiative order, straight across first", () => {
		const from = { x: 5, y: 5 };
		const { exits, waiting } = exitSquares({
			leaving: [{ id: "slow", initiative: 8 }, { id: "fast", initiative: 17 }],
			from,
			blocked: new Set([squareKey({ x: 5, y: 4 })])
		});
		expect(exits).toEqual([{ id: "fast", square: { x: 6, y: 5 } }, { id: "slow", square: { x: 5, y: 6 } }]);
		expect(waiting).toEqual([]);
	});

	it("keeps those with nowhere to go waiting in the square", () => {
		const from = { x: 0, y: 0 };
		const blocked = new Set(freeNeighbours(from, new Set()).slice(1).map(squareKey));
		const { exits, waiting } = exitSquares({ leaving: [{ id: "a", initiative: 10 }, { id: "b", initiative: 5 }], from, blocked });
		expect(exits).toEqual([{ id: "a", square: { x: 0, y: -1 } }]);
		expect(waiting).toEqual(["b"]);
	});
});

describe("Fling (p191; F-164)", () => {
	// Feet as the grid counts them: every second diagonal costs 10 ft. (p328), so 1–1–2.
	const feetTo = (from) => (to) => {
		const [dx, dy] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
		const diagonal = Math.min(dx, dy);
		return (Math.max(dx, dy) - diagonal + diagonal + Math.floor(diagonal / 2)) * 5;
	};

	it("lands the opponent in an empty square up to 15 ft. away, the nearest first", () => {
		const from = { x: 5, y: 5 };
		const squares = flingSquares(from, 15, { step: 5, blocked: new Set([squareKey({ x: 5, y: 4 })]), feetTo: feetTo(from) });
		expect(squares.slice(0, 3)).toEqual([{ x: 4, y: 5 }, { x: 6, y: 5 }, { x: 5, y: 6 }]);
		expect(squares).not.toContainEqual({ x: 5, y: 4 });
		expect(squares).toContainEqual({ x: 8, y: 5 });
		expect(squares).not.toContainEqual({ x: 9, y: 5 });
		// Three squares on the diagonal measure 20 ft.
		expect(squares).not.toContainEqual({ x: 8, y: 8 });
		expect(squares).toContainEqual({ x: 7, y: 7 });
		expect(squares.every((to) => feetTo(from)(to) <= 15)).toBe(true);
	});

	it("leaves out squares a wall cuts off, and finds none when all are taken", () => {
		const from = { x: 0, y: 0 };
		const walled = (_a, b) => b.x > 0;
		expect(flingSquares(from, 15, { step: 5, blocked: new Set(), feetTo: feetTo(from), walled }).some((to) => to.x > 0)).toBe(false);
		const all = new Set();
		for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) all.add(squareKey({ x, y }));
		expect(flingSquares(from, 15, { step: 5, blocked: all, feetTo: feetTo(from) })).toEqual([]);
	});
});

describe("grapple records", () => {
	it("tracks who holds whom and releases both ways", () => {
		const held = takeHold(grappleRecord(NO_GRAPPLE), grappleRecord(null), { holder: "a", held: "b" });
		expect(held.holder.holding).toEqual(["b"]);
		expect(held.held.heldBy).toEqual(["a"]);
		expect(grapplingWith(held.held, "a")).toBe(true);
		const muted = { ...held.holder, muting: "b" };
		const freed = releaseHold(muted, held.held, { a: "a", b: "b" });
		expect(inGrapple(freed.a)).toBe(false);
		expect(inGrapple(freed.b)).toBe(false);
		expect(freed.a.muting).toBe(null);
	});
});

describe("free-action grapple tricks (p187, p190, p191; F-175)", () => {
	const held = [{ uuid: "a", held: true, pinned: false }, { uuid: "b", held: false, pinned: true }];
	it("are open against an opponent held now, by the trick's need", () => {
		expect(freeTrickOpponents("opponentHeld", held)).toEqual(["a", "b"]);
		expect(freeTrickOpponents("opponentPinned", held)).toEqual(["b"]);
		expect(freeTrickOpponents("opponentPinned", [])).toEqual([]);
		expect(freeTrickOpponents(undefined, held)).toEqual(["a", "b"]);
	});
});
