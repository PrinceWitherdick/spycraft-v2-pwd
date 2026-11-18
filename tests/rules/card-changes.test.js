/**
 * The check card's change registry (module/rules/card-changes.js): a feature's changes registered beside its rules,
 * which changeCard applies and allowedActions offers, as the card's own changes are.
 */
import { describe, expect, it } from "vitest";
import { cardChange, cardChanges, d20Face, registerCardChange, rolledAgain } from "../../module/rules/card-changes.js";
import { PLAYER_CHANGES, allowedActions, cardOutcome, changeCard, isPlayerChange } from "../../module/rules/check-card.js";

/** A skill check against DC 15 that failed. */
const failed = (state = {}) => ({
	natural: 5, bonus: 2, cap: null, threat: 20, error: 1, dc: 15, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

const roller = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };

describe("card change registry", () => {
	it("holds every feature's change once check-card.js has loaded", () => {
		const types = cardChanges().map((entry) => entry.type);
		expect(types).toEqual(expect.arrayContaining(["whack", "cheatDeath", "forceReroll", "abort", "forceMiss", "forgoCritical", "takeHit"]));
		for (const type of ["whack", "cheatDeath", "forceReroll", "abort"]) expect(isPlayerChange(type), type).toBe(true);
		for (const type of ["forceMiss", "forgoCritical", "takeHit"]) expect(isPlayerChange(type), type).toBe(false);
		expect(PLAYER_CHANGES.every(isPlayerChange)).toBe(true);
		expect(isPlayerChange("dc")).toBe(false);
		expect(isPlayerChange("nonesuch")).toBe(false);
	});

	it("orders the registered actions by `order`, whatever order their modules loaded in", () => {
		const order = cardChanges().map((entry) => entry.type).filter((type) => ["whack", "cheatDeath", "forceReroll", "abort"].includes(type));
		expect(order).toEqual(["whack", "cheatDeath", "forceReroll", "abort"]);
		// A failed Mechanics check a Wheelman may whack, by a roller who may also Cheat Death: the whack's button first.
		const both = failed({ manualAdjustment: 22, retryable: true, cheatDeath: true });
		const actions = allowedActions(cardOutcome(both), roller, both);
		expect(actions.indexOf("whack")).toBeLessThan(actions.indexOf("cheatDeath"));
		expect(actions.indexOf("reroll") === -1 || actions.indexOf("reroll") < actions.indexOf("whack")).toBe(true);
	});

	it("applies a registered change through changeCard, and offers it where its `allowed` says", () => {
		registerCardChange({
			type: "testMark",
			order: 99,
			allowed: (state, outcome, { isGM }) => isGM && outcome.success === false,
			apply: (state, change, outcome) => (state.marked || outcome.success !== false ? null : { ...state, marked: change.by })
		});
		const state = failed();
		const marked = changeCard(state, { type: "testMark", by: "test" });
		expect(marked.marked).toBe("test");
		expect(changeCard(marked, { type: "testMark", by: "again" }), "refused by its apply").toBeNull();
		expect(allowedActions(cardOutcome(state), { ...roller, isGM: true }, state)).toContain("testMark");
		expect(allowedActions(cardOutcome(state), roller, state)).not.toContain("testMark");
		expect(allowedActions(cardOutcome(state), { ...roller, isGM: true, seesCard: false }, state), "only on a card the user sees").not.toContain("testMark");
		expect(allowedActions(cardOutcome(state), { ...roller, isGM: true }), "only with a state").not.toContain("testMark");
		expect(isPlayerChange("testMark")).toBe(false);
	});

	it("refuses a type nothing knows, and a registration with no apply", () => {
		expect(changeCard(failed(), { type: "nonesuch" })).toBeNull();
		expect(cardChange("nonesuch")).toBeNull();
		expect(() => registerCardChange({ type: "broken" })).toThrow();
	});

	it("rolls a card again with what was spent on it gone (M68)", () => {
		const spent = failed({ natural: 1, boosts: [4], errorDice: 1, errorActivated: true, errorBy: "GC", errorFrom: "", rolledTwice: true, criticalDeclined: true });
		const again = rolledAgain(spent, 14);
		expect(again).toMatchObject({ natural: 14, boosts: [], threatDice: 0, errorDice: 0, threatActivated: false, errorActivated: false, criticalDeclined: false });
		expect(again).not.toHaveProperty("errorBy");
		expect(again).not.toHaveProperty("errorFrom");
		expect(again).not.toHaveProperty("rolledTwice");
		expect([0, 1, 20, 21, 2.5, "7"].map(d20Face)).toEqual([false, true, true, false, false, false]);
	});
});
