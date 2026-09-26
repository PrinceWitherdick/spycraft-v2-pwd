import { describe, expect, it } from "vitest";
import {
	GRAPPLE,
	NO_GRAPPLE,
	availableBenefits,
	benefitCount,
	benefitEffect,
	canGrapple,
	contestWinner,
	grappleModifiers,
	grappleRecord,
	grapplingWith,
	inGrapple,
	maxGrapplers,
	releaseHold,
	sizeSteps,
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
			grappler: ["vulnerable"], target: ["held"], holds: true, benefits: 0, pushedBack: false
		});
		expect(startOutcome({ grapplerWon: true, critical: true }).benefits).toBe(1);
	});

	it("pushes a losing grappler back flat-footed, or sprawled on a critical", () => {
		expect(startOutcome({ grapplerWon: false, critical: false }).grappler).toEqual(["flatFooted"]);
		expect(startOutcome({ grapplerWon: false, critical: true }).grappler).toEqual(["sprawled"]);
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
