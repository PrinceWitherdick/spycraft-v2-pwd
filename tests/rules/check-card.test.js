import { describe, expect, it } from "vitest";
import { allowedActions, applyDue, cardFluid, cardOutcome, changeCard, coverHitOf, stopsBleeding } from "../../module/rules/check-card.js";

/** A card for an active check with no DC yet. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: null, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

describe("cardOutcome", () => {
	it("adds boosts to the result", () => {
		expect(cardOutcome(card({ boosts: [4, 9] }))).toMatchObject({ result: 30, boost: 13, canBoost: true });
	});

	it("never boosts a check taken as 10 or 20, whatever the card says (p91)", () => {
		expect(cardOutcome(card({ take: 10, natural: 10 })).canBoost).toBe(false);
		expect(cardOutcome(card({ take: 20, natural: 20 })).canBoost).toBe(false);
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
		// Generous boosts a roll only once, even with several Pointmen (p41; M148).
		const helped = changeCard(card(), { type: "boost", total: 4, helper: "Actor.a" });
		expect(helped.helpers).toEqual(["Actor.a"]);
		expect(changeCard(helped, { type: "boost", total: 5, helper: "Actor.b" })).toBeNull();
		expect(changeCard(helped, { type: "boost", total: 5 }).boosts).toEqual([4, 5]);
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

	it("holds an error to 2 dice in all under comedy of errors (p408)", () => {
		const limited = card({ natural: 1, errorLimit: 2 });
		expect(changeCard(limited, { type: "error", dice: 3 })).toBeNull();
		const activated = changeCard(limited, { type: "error", dice: 1 });
		expect(changeCard(activated, { type: "error", dice: 2 })).toBeNull();
		const full = changeCard(activated, { type: "error", dice: 1 });
		expect(full.errorDice).toBe(2);
		expect(cardOutcome(full).canActivateError).toBe(false);
		// A price above the limit can't be paid at all.
		expect(cardOutcome(card({ natural: 1, errorLimit: 2, errorCost: 3 })).canActivateError).toBe(false);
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

describe("attack, save and Initiative cards (M5)", () => {
	const attack = (state = {}) => card({ cap: null, dc: 15, attack: { fluid: [{ event: "kick", value: -2 }] }, ...state });
	const save = (state = {}) => card({ cap: null, dc: 15, threat: 21, error: 0, noCriticals: true, save: { key: "fortitude", against: "" }, ...state });

	it("never threatens or errs on a save or Initiative check (p325, p349)", () => {
		expect(cardOutcome(save({ natural: 20, bonus: 5 }))).toMatchObject({ threat: false, canActivateThreat: false });
		expect(cardOutcome(save({ natural: 1, bonus: -3 }))).toMatchObject({ error: false, canActivateError: false });
	});

	it("counts a Triumph as a 1-die critical hit, and lets more dice follow (p333)", () => {
		const triumph = attack({ natural: 12, bonus: 70 });
		expect(cardOutcome(triumph)).toMatchObject({ triumph: true, critical: true, criticalDice: 1, canActivateThreat: true });
		expect(changeCard(triumph, { type: "threat", dice: 2 })).toMatchObject({ threatDice: 2 });
		expect(cardOutcome(changeCard(triumph, { type: "threat", dice: 2 })).criticalDice).toBe(3);
	});

	it("activates a laser's threat for no dice (p340)", () => {
		const laser = attack({ natural: 20, threatCost: 0 });
		const activated = changeCard(laser, { type: "threat", dice: 0 });
		expect(activated).toMatchObject({ threatDice: 0, threatActivated: true });
		expect(cardOutcome(activated).critical).toBe(true);
	});

	it("keeps a standard NPC's threats as threats (p331)", () => {
		expect(cardOutcome(attack({ natural: 20, noCritical: true })).canActivateThreat).toBe(false);
	});

	it("charges a dependable weapon's error an extra die (p303)", () => {
		const miss = attack({ natural: 1, errorCost: 2 });
		expect(changeCard(miss, { type: "error", dice: 1 })).toBeNull();
		expect(changeCard(miss, { type: "error", dice: 2 })).toMatchObject({ errorDice: 2, errorActivated: true });
	});

	it("offers damage after a hit, once, to the attacker", () => {
		const hit = attack({ natural: 12 });
		const user = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };
		expect(allowedActions(cardOutcome(hit), user, hit)).toContain("damage");
		const rolled = changeCard(hit, { type: "damage", message: "abc" });
		expect(allowedActions(cardOutcome(rolled), user, rolled)).not.toContain("damage");
		expect(changeCard(attack({ natural: 2 }), { type: "damage", message: "abc" })).toBeNull();
	});

	it("lets the GM apply a failed save's result once", () => {
		const failed = save({ natural: 3, save: { key: "fortitude", consequence: { type: "ouch" } } });
		const gm = { isGM: true, ownsRoller: false, hasOpponent: false, seesCard: true };
		expect(allowedActions(cardOutcome(failed), gm, failed)).toContain("resolve");
		expect(changeCard(failed, { type: "resolve" }).save.applied).toBe(true);
		expect(changeCard(save({ natural: 18, save: { key: "fortitude", consequence: { type: "ouch" } } }), { type: "resolve" })).toBeNull();
	});

	it("works out the fluid Initiative a card earns (Table 5.2)", () => {
		expect(cardFluid(attack({ natural: 12 }))).toEqual([{ event: "kick", value: -2 }]);
		expect(cardFluid(attack({ natural: 12, bonus: 70 }))).toContainEqual({ event: "triumph", value: 10 });
		expect(cardFluid(attack({ natural: 1, errorDice: 2, errorActivated: true }))).toContainEqual({ event: "criticalMiss", value: -4 });
		expect(cardFluid(save({ natural: 3 }))).toEqual([{ event: "failedSave", value: -2 }]);
		expect(cardFluid(save({ natural: 3, save: { key: "will", against: "stress" } }))).toEqual([{ event: "failedStressSave", value: -5 }]);
		expect(cardFluid(save({ natural: 3, boosts: [9] }))).toEqual([]);
		expect(cardFluid(card())).toEqual([]);
	});

	it("charges a skill check's critical failure too, but not an Initiative check (Table 5.2)", () => {
		expect(cardFluid(card({ natural: 1, errorDice: 2, errorActivated: true }))).toEqual([{ event: "criticalMiss", value: -4 }]);
		expect(cardFluid(card({ natural: 1, errorDice: 1, initiative: { combat: "c", combatant: "x" } }))).toEqual([]);
	});

	it("rolls damage for a miss that only the cover stopped, and for any hit behind total cover (p347)", () => {
		const user = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };
		// Defense 15 behind ½ cover (+4): DC 19, and a 17 hits the cover.
		const covered = attack({ natural: 12, dc: 19, attack: { target: { uuid: "t", name: "T", cover: 4 } } });
		expect(coverHitOf(covered)).toBe(true);
		expect(allowedActions(cardOutcome(covered), user, covered)).toContain("damage");
		expect(changeCard(covered, { type: "damage", message: "abc" })).not.toBeNull();
		expect(coverHitOf(attack({ natural: 5, dc: 19, attack: { target: { uuid: "t", name: "T", cover: 4 } } }))).toBe(false);
		const total = attack({ natural: 18, dc: 23, attack: { target: { uuid: "t", name: "T", cover: 8 } } });
		expect(cardOutcome(total).success).toBe(true);
		expect(coverHitOf(total)).toBe(true);
	});

	it("lets the GM shake a Triumph's witnesses once (p333)", () => {
		const gm = { isGM: true, ownsRoller: false, hasOpponent: false, seesCard: true };
		const triumph = attack({ natural: 12, bonus: 70 });
		expect(allowedActions(cardOutcome(triumph), gm, triumph)).toContain("triumphWitnesses");
		const done = changeCard(triumph, { type: "triumphWitnesses" });
		expect(allowedActions(cardOutcome(done), gm, done)).not.toContain("triumphWitnesses");
	});

	it("lets the GM stop bleeding with a First Aid check of 20 or more (p342)", () => {
		const gm = { isGM: true, ownsRoller: false, hasOpponent: false, seesCard: true };
		const firstAid = card({ skill: "medicine", check: "firstAid", natural: 15 });
		expect(stopsBleeding(firstAid, cardOutcome(firstAid))).toBe(true);
		expect(allowedActions(cardOutcome(firstAid), gm, firstAid)).toContain("stopBleeding");
		expect(stopsBleeding(card({ skill: "medicine", check: "firstAid", natural: 10 }), cardOutcome(card({ natural: 10 })))).toBe(false);
		expect(changeCard(firstAid, { type: "stopBleeding" }).bleedingStopped).toBe(true);
	});
});

describe("a check's result applied from the card (M26)", () => {
	const user = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };

	it("waits for the DC, unless the check has none", () => {
		const pending = card({ apply: { kind: "firstAid", by: "gm" } });
		expect(applyDue(pending, cardOutcome(pending))).toBe(false);
		const bind = card({ apply: { kind: "bind", by: "gm", noDc: true } });
		expect(applyDue(bind, cardOutcome(bind))).toBe(true);
	});

	it("is the GC's to apply, or the roller's for their own body, once", () => {
		const firstAid = card({ dc: 15, apply: { kind: "firstAid", by: "gm" } });
		expect(allowedActions(cardOutcome(firstAid), user, firstAid)).not.toContain("applyResult");
		expect(allowedActions(cardOutcome(firstAid), { ...user, isGM: true }, firstAid)).toContain("applyResult");
		const push = card({ dc: 15, apply: { kind: "exertion", by: "owner" } });
		expect(allowedActions(cardOutcome(push), user, push)).toContain("applyResult");
		const applied = changeCard(push, { type: "applyResult" });
		expect(applied.apply.applied).toBe(true);
		expect(changeCard(applied, { type: "applyResult" })).toBeNull();
	});

	it("keeps the roller from applying an error the GC may still activate", () => {
		const push = card({ natural: 1, dc: 15, apply: { kind: "exertion", by: "owner" } });
		expect(allowedActions(cardOutcome(push), user, push)).not.toContain("applyResult");
		expect(allowedActions(cardOutcome(push), { ...user, isGM: true }, push)).toContain("applyResult");
	});
});
