import { describe, expect, it } from "vitest";
import { HONORABLE, changeCard, composeDc, typedDc } from "../../module/rules/check-card.js";
import { investmentMultiplier } from "../../module/rules/check-fields.js";

/**
 * A card's DC put together from the DC typed (module/rules/check-card.js composeDc): the same order whether the roll
 * sets it or the GC sets it later on the card (p103, p108, p123, p394, p399, p408–409).
 */

/** A card for an active check with no DC yet. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

const CUT = { change: -5, minimum: 10 };
const HONOR = { dice: 1, applied: true };

describe("composeDc", () => {
	it("keeps no DC as none", () => {
		expect(composeDc(null, { addedDc: 5, dcShift: CUT, honorable: HONOR, dcBoosts: [4] })).toBeNull();
	});

	it("is the DC typed with nothing to add", () => {
		expect(composeDc(20)).toBe(20);
		expect(composeDc(20, {})).toBe(20);
	});

	it("multiplies by a build's Size before anything is added (p103)", () => {
		expect(composeDc(20, { dcMultiplier: 2, addedDc: 5 })).toBe(45);
	});

	it("adds what lingers and an old card's Image before the campaign moves it (p108, p394, p408)", () => {
		// 12 + 5 + 3 = 20, cut by 5 to 15: the minimum of 10 doesn't hold it up.
		expect(composeDc(12, { addedDc: 5, imageDc: 3, dcShift: CUT })).toBe(15);
		// The cut never takes a DC below its minimum by itself.
		expect(composeDc(8, { addedDc: 4, dcShift: CUT })).toBe(10);
	});

	it("adds an honorable target's +15 and the GC's dice after the campaign (p123, p399)", () => {
		expect(composeDc(20, { dcShift: CUT, honorable: HONOR, dcBoosts: [3, 4] })).toBe(15 + HONORABLE.dc + 7);
		// Favor for a Favor waives it (p33).
		expect(composeDc(20, { honorable: { ...HONOR, waived: true } })).toBe(20);
	});
});

describe("a DC set on the card", () => {
	it("is put together as the roll's was", () => {
		const state = card({ dcMultiplier: 2, addedDc: 5, dcShift: { change: 5, minimum: null } });
		expect(changeCard(state, { type: "dc", dc: 20 })).toMatchObject({ dc: 50, dcTyped: 20 });
	});

	it("keeps a Large build's Size when the GC sets the DC shown again (p103)", () => {
		const rolled = card({ dc: 40, dcTyped: 20, dcMultiplier: 2 });
		expect(changeCard(rolled, { type: "dc", dc: typedDc(rolled) }).dc).toBe(40);
	});
});

describe("typedDc on a card that keeps no dcTyped", () => {
	it("takes what lingers off, as it does the Image, since the card adds them again", () => {
		// A quick check's lingering +5 (p108): showing 25 and setting it would make 30.
		const quick = card({ dc: 25, addedDc: 5 });
		expect(typedDc(quick)).toBe(20);
		expect(changeCard(quick, { type: "dc", dc: typedDc(quick) }).dc).toBe(25);
		expect(typedDc(card({ dc: 25, imageDc: 5 }))).toBe(20);
	});
});

describe("investmentMultiplier (p103)", () => {
	it("multiplies a priced level's DC by the build's Size", () => {
		expect(investmentMultiplier("medium", "L")).toBe(2);
		expect(investmentMultiplier("high", "V")).toBe(64);
		expect(investmentMultiplier("low")).toBe(1);
	});

	it("leaves a level Table 2.8 doesn't price alone", () => {
		expect(investmentMultiplier("special", "L")).toBe(1);
		expect(investmentMultiplier(undefined, "L")).toBe(1);
	});
});
