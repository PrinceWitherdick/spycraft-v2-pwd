import { describe, expect, it } from "vitest";
import { DC_BOOSTS, DEFENSE_BOOST, GC_COSTS, dcBoostLimit, dramaticInitiative } from "../../module/rules/action-dice.js";
import { defenseParts } from "../../module/rules/character.js";
import { allowedActions, canBoostDc, cardOutcome, changeCard, dcBoostTotal, typedDc } from "../../module/rules/check-card.js";
import { conditionModifiers } from "../../module/rules/conditions.js";

/** A skill check's card with a DC of 20. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: 20, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

/** An attack's card that hit a Defense of 15. */
const attack = (state = {}) => card({ dc: 15, attack: { kind: "ranged", target: { uuid: "Actor.npc", name: "Guard", cover: 0 } }, ...state });

const gm = { isGM: true, ownsRoller: false, hasOpponent: false, seesCard: true };

describe("the GC's spends (p399–400, p426)", () => {
	it("prices cheating fate and a dramatic scene at 4 dice", () => {
		expect(GC_COSTS).toMatchObject({ promote: 2, cheatFate: 4, dramaticScene: 4 });
	});

	it("allows 1 d12 on a DC, or 3 in a dramatic scene", () => {
		expect(DC_BOOSTS).toEqual({ standard: 1, dramatic: 3 });
		expect(dcBoostLimit(false)).toBe(1);
		expect(dcBoostLimit(true)).toBe(3);
	});

	it("doubles an opponent's Initiative in a dramatic scene, to at most 50", () => {
		expect(dramaticInitiative(14)).toBe(28);
		expect(dramaticInitiative(30)).toBe(50);
		// The cap never lowers a count, and doubling never lowers a low one.
		expect(dramaticInitiative(55)).toBe(55);
		expect(dramaticInitiative(0)).toBe(0);
		expect(dramaticInitiative(-3)).toBe(-3);
	});
});

describe("boosting a DC on the card (p399, p426)", () => {
	it("adds the d12 to the DC, once outside a dramatic scene", () => {
		const boosted = changeCard(card(), { type: "dcBoost", total: 7, limit: 1 });
		expect(boosted).toMatchObject({ dc: 27, dcBoosts: [7] });
		expect(cardOutcome(boosted).success).toBe(false);
		expect(changeCard(boosted, { type: "dcBoost", total: 3, limit: 1 })).toBeNull();
	});

	it("takes up to 3 in a dramatic scene", () => {
		let state = card();
		for (const total of [2, 4, 6]) state = changeCard(state, { type: "dcBoost", total, limit: 3 });
		expect(state).toMatchObject({ dc: 32, dcBoosts: [2, 4, 6] });
		expect(dcBoostTotal(state)).toBe(12);
		expect(changeCard(state, { type: "dcBoost", total: 1, limit: 3 })).toBeNull();
	});

	it("shows the DC as typed again, so setting it doesn't add the boosts twice", () => {
		// A card that keeps no dcTyped (an attack, a quick check) shows its DC without the GC's dice.
		const boosted = changeCard(card(), { type: "dcBoost", total: 7, limit: 1 });
		expect(typedDc(boosted)).toBe(20);
		expect(changeCard(boosted, { type: "dc", dc: typedDc(boosted) }).dc).toBe(27);
		expect(typedDc({ ...boosted, dcTyped: 18 })).toBe(18);
		expect(typedDc(card({ dc: null }))).toBeNull();
	});

	it("comes before the roller does anything with the roll", () => {
		expect(changeCard(card({ boosts: [3] }), { type: "dcBoost", total: 7, limit: 1 })).toBeNull();
		expect(changeCard(card({ natural: 20, threatDice: 1, threatActivated: true }), { type: "dcBoost", total: 7, limit: 1 })).toBeNull();
		expect(changeCard(card({ natural: 1, errorDice: 1, errorActivated: true }), { type: "dcBoost", total: 7, limit: 1 })).toBeNull();
	});

	it("waits for a DC the GC hasn't set, and keeps it when the DC is set again", () => {
		const waiting = changeCard(card({ dc: null }), { type: "dcBoost", total: 5, limit: 1 });
		expect(waiting).toMatchObject({ dc: null, dcBoosts: [5] });
		expect(changeCard(waiting, { type: "dc", dc: 18 })).toMatchObject({ dc: 23, dcTyped: 18 });
	});

	it("isn't for saves or Initiative checks, nor when the caller allows none", () => {
		expect(changeCard(card({ save: { key: "fortitude" } }), { type: "dcBoost", total: 5, limit: 1 })).toBeNull();
		expect(changeCard(card({ initiative: { combat: "c" } }), { type: "dcBoost", total: 5, limit: 1 })).toBeNull();
		expect(changeCard(card(), { type: "dcBoost", total: 5, limit: 0 })).toBeNull();
	});

	it("is a GC button while it's allowed", () => {
		expect(allowedActions(cardOutcome(card()), { ...gm, dcBoostLimit: 1 }, card())).toContain("dcBoost");
		expect(allowedActions(cardOutcome(card()), { ...gm, dcBoostLimit: 0 }, card())).not.toContain("dcBoost");
		const player = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true, dcBoostLimit: 1 };
		expect(allowedActions(cardOutcome(card()), player, card())).not.toContain("dcBoost");
	});
});

describe("raising an NPC's Defense against a hit (p426)", () => {
	it("adds the dice to Defense while the attack still hits, which may make it miss", () => {
		const hit = attack();
		expect(canBoostDc(hit, cardOutcome(hit), Infinity)).toBe(true);
		const first = changeCard(hit, { type: "dcBoost", total: 1, limit: Infinity });
		expect(first).toMatchObject({ dc: 16, dcBoosts: [1] });
		expect(cardOutcome(first).success).toBe(true);
		const missed = changeCard(first, { type: "dcBoost", total: 5, limit: Infinity });
		expect(cardOutcome(missed).success).toBe(false);
		expect(changeCard(missed, { type: "dcBoost", total: 2, limit: Infinity })).toBeNull();
	});

	it("only in a dramatic scene, and not once damage is rolled", () => {
		expect(canBoostDc(attack(), cardOutcome(attack()), 0)).toBe(false);
		const rolled = attack({ attack: { kind: "ranged", target: { uuid: "Actor.npc", cover: 0 }, damageMessage: "m" } });
		expect(canBoostDc(rolled, cardOutcome(rolled), Infinity)).toBe(false);
	});
});

describe("a die boosting Defense (p64, p399)", () => {
	it("is +2 Defense that being vulnerable leaves", () => {
		expect(DEFENSE_BOOST).toBe(2);
		const mods = conditionModifiers(["defenseBoost"]);
		expect(mods.defense).toBe(2);
		expect(defenseParts({ classBonus: 3, dexMod: 1, conditions: mods }).total).toBe(16);
		const vulnerable = conditionModifiers(["defenseBoost", "vulnerable"]);
		expect(defenseParts({ classBonus: 3, dexMod: 1, conditions: vulnerable }).total).toBe(15);
	});
});
