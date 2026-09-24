import { describe, expect, it } from "vitest";
import { allowedActions, cardOutcome, changeCard } from "../../module/rules/check-card.js";

/** A card for an active check with no DC yet. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

describe("cardOutcome", () => {
	it("adds boosts to the result", () => {
		expect(cardOutcome(card({ boosts: [4, 9] }))).toMatchObject({ result: 30, boost: 13, canBoost: true });
	});

	it("offers the threat only on a threat, and the error only on an error", () => {
		expect(cardOutcome(card({ natural: 20 }))).toMatchObject({ canActivateThreat: true, canActivateError: false });
		expect(cardOutcome(card({ natural: 1 }))).toMatchObject({ canActivateThreat: false, canActivateError: true });
	});
});

describe("changeCard (p63–64)", () => {
	it("boosts until an error is activated", () => {
		expect(changeCard(card(), { type: "boost", total: 6 }).boosts).toEqual([6]);
		expect(changeCard(card({ natural: 1, errorDice: 1 }), { type: "boost", total: 6 })).toBeNull();
	});

	it("won't boost a roll that can't be boosted", () => {
		expect(changeCard(card({ boostable: false }), { type: "boost", total: 6 })).toBeNull();
	});

	it("activates a threat for its price, then takes more dice", () => {
		const state = card({ natural: 20, threatCost: 2 });
		expect(changeCard(state, { type: "threat", dice: 1 })).toBeNull();
		const activated = changeCard(state, { type: "threat", dice: 2 });
		expect(activated.threatDice).toBe(2);
		expect(changeCard(activated, { type: "threat", dice: 1 }).threatDice).toBe(3);
	});

	it("won't activate a threat on a check that failed", () => {
		expect(changeCard(card({ natural: 20, dc: 40 }), { type: "threat", dice: 1 })).toBeNull();
	});

	it("activates an error only before any boost", () => {
		const errored = card({ natural: 1 });
		expect(changeCard(errored, { type: "error", dice: 1, by: "GC" })).toMatchObject({ errorDice: 1, errorBy: "GC" });
		expect(changeCard({ ...errored, boosts: [3] }, { type: "error", dice: 1 })).toBeNull();
	});

	it("takes more dice for a bigger critical failure", () => {
		const activated = changeCard(card({ natural: 1 }), { type: "error", dice: 1 });
		expect(changeCard(activated, { type: "error", dice: 2 }).errorDice).toBe(3);
	});

	it("sets or clears the DC", () => {
		expect(changeCard(card(), { type: "dc", dc: 25 }).dc).toBe(25);
		expect(changeCard(card({ dc: 25 }), { type: "dc", dc: null }).dc).toBeNull();
		expect(changeCard(card(), { type: "dc", dc: 2.5 })).toBeNull();
	});

	it("refuses unknown changes and missing cards", () => {
		expect(changeCard(card(), { type: "nonsense" })).toBeNull();
		expect(changeCard(null, { type: "dc", dc: 10 })).toBeNull();
	});
});

describe("allowedActions (p63–64)", () => {
	const roller = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };
	const opponent = { isGM: false, ownsRoller: false, hasOpponent: true, seesCard: true };
	const gm = { isGM: true, ownsRoller: true, hasOpponent: false, seesCard: true };

	it("lets the roller boost and activate threats", () => {
		expect(allowedActions(cardOutcome(card({ natural: 20 })), roller)).toEqual(["boost", "threat"]);
	});

	it("leaves errors to the GM or another player's agent", () => {
		const errored = cardOutcome(card({ natural: 1 }));
		expect(allowedActions(errored, roller)).toEqual(["boost"]);
		expect(allowedActions(errored, opponent)).toEqual(["error"]);
		expect(allowedActions(errored, gm)).toEqual(["boost", "error", "dc"]);
	});

	it("keeps offering more dice once an error is activated", () => {
		expect(allowedActions(cardOutcome(card({ natural: 1, errorDice: 1 })), opponent)).toEqual(["error"]);
	});

	it("shows a blind card's roller only the boost", () => {
		expect(allowedActions(cardOutcome(card({ natural: 20 })), { ...roller, seesCard: false })).toEqual(["boost"]);
	});
});
