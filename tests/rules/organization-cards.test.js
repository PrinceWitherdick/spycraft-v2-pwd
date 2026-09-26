import { describe, expect, it } from "vitest";
import { allowedActions, cardOutcome, changeCard } from "../../module/rules/check-card.js";

/**
 * What organizations add to the check card: an Image's DC on a DC the GC
 * sets after the roll (Table 6.20, p394), and applying an Economy check's
 * outcome (p152).
 */

/** A card for an active check with no DC yet. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

const GM = { isGM: true, ownsRoller: true, hasOpponent: false, seesCard: true };
const PLAYER = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };

describe("a check aimed at an organization's facet (Table 6.20)", () => {
	it("adds the Image to a DC set on the card", () => {
		expect(changeCard(card({ imageDc: 15 }), { type: "dc", dc: 20 }).dc).toBe(35);
		expect(changeCard(card(), { type: "dc", dc: 20 }).dc).toBe(20);
	});

	it("clears the DC without adding anything", () => {
		expect(changeCard(card({ imageDc: 15, dc: 35 }), { type: "dc", dc: null }).dc).toBeNull();
	});
});

describe("an Economy check's card (p152)", () => {
	const economy = { organization: "org", cost: 100000, founding: false };

	it("lets the GM apply it once the result is known", () => {
		expect(allowedActions(cardOutcome(card({ dc: 20, economy })), GM, card({ dc: 20, economy }))).toContain("economy");
		expect(allowedActions(cardOutcome(card({ dc: 20, economy })), PLAYER, card({ dc: 20, economy }))).not.toContain("economy");
		expect(allowedActions(cardOutcome(card({ economy })), GM, card({ economy }))).not.toContain("economy");
	});

	it("is applied only once", () => {
		const applied = changeCard(card({ dc: 20, economy }), { type: "economy" });
		expect(applied.economy.applied).toBe(true);
		expect(changeCard(applied, { type: "economy" })).toBeNull();
		expect(allowedActions(cardOutcome(applied), GM, applied)).not.toContain("economy");
		expect(changeCard(card({ dc: 20 }), { type: "economy" })).toBeNull();
	});
});
