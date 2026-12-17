/**
 * M71: requested gear and the feats' Possessions of one kind (p183–185, p199, p210–211).
 */
import { describe, expect, it } from "vitest";
import {
	POSSESSION_KINDS, REQUESTED_SOURCES, bugIncrement, kindPossessions, kindSlotQuantity, possessionKindOf, requestedChanges,
	requestedContext, takeSingly
} from "../../module/rules/requested-gear.js";
import { MAX_POWER_RATING } from "../../module/rules/check-dcs.js";
import { fitPossessions, possessionFit, possessionRoom, withFavoredGear } from "../../module/rules/gear.js";
import { pickFeatures, signalOf, unbreakableItem } from "../../module/rules/gear-feats.js";
import { weaponDescriptor } from "../../module/rules/feat-rules.js";
import { planPossessions } from "../../module/rules/archetypes.js";

const item = (overrides = {}) => ({ type: "gear", quantity: 1, reloads: null, doses: null, power: null, ...overrides });

describe("what counts as requested (p221–224)", () => {
	it("is mission gear, the team pick, a Request and a Reputation pick, not a Possession, a bundle or an origin's gear", () => {
		expect(REQUESTED_SOURCES).toEqual(["mission", "team", "request", "reputation"]);
		for (const source of ["possession", "lifestyle", "bundle", "origin", ""]) expect(REQUESTED_SOURCES).not.toContain(source);
	});

	it("reads a weapon as its descriptor, with whether it fires on full auto", () => {
		const weapon = weaponDescriptor({ category: "assaultRifle", hands: 2 }, { name: "Colt M16", id: "w1" });
		expect(requestedContext({ weapon, fireModes: ["S", "B", "F"] }).weapon).toMatchObject({ proficiency: "rifle", autofire: true });
		expect(requestedContext({ weapon, fireModes: ["S"] }).weapon.autofire).toBe(false);
		expect(requestedContext({ gearKind: "bug" })).toEqual({ weapon: null, gearKind: "bug" });
	});
});

describe("requestedChanges", () => {
	it("changes nothing without effects", () => {
		expect(requestedChanges(item({ quantity: 4, reloads: 5, doses: 3, power: 2 }), {})).toEqual({});
	});

	it("doubles the reloads a stockpile comes with (15M4 comes with 8 magazines, p183–185, p225)", () => {
		expect(requestedChanges(item({ type: "weapon", reloads: 4 }), { requestShotScale: 2 })).toEqual({ reloads: 8 });
		// A grenade has no stockpile to double.
		expect(requestedChanges(item({ type: "weapon", reloads: null }), { requestShotScale: 2 })).toEqual({});
	});

	it("gives 1 more grenade (Grenade Basics, p183) and twice the bugs (Bug Basics, p210)", () => {
		expect(requestedChanges(item({ type: "weapon", quantity: 3 }), { requestExtra: 1 })).toEqual({ quantity: 4 });
		expect(requestedChanges(item({ quantity: 4 }), { requestQuantityScale: 2 })).toEqual({ quantity: 8 });
	});

	it("gives a poison 1 more dose (Poison Basics, p211)", () => {
		expect(requestedChanges(item({ doses: 3 }), { requestDoses: 1 })).toEqual({ doses: 4 });
		expect(requestedChanges(item(), { requestDoses: 1 })).toEqual({});
	});

	it("raises a cover identity's Power Rating by 1, to 10 at most (Superior Documentation, p211)", () => {
		expect(requestedChanges(item({ power: 3 }), { requestPower: 1 })).toEqual({ power: 1 });
		expect(requestedChanges(item({ power: MAX_POWER_RATING }), { requestPower: 1 })).toEqual({});
		expect(requestedChanges(item({ power: 12 }), { requestPower: 1 }), "never lowers it").toEqual({});
	});
});

describe("the feats' Possessions of one kind (p210–211)", () => {
	it("are a bug, an injector, a cover identity or a disease sample", () => {
		expect(POSSESSION_KINDS).toEqual(["bug", "injector", "coverIdentity", "diseaseSample"]);
		expect(possessionKindOf("diseaseSample", { gearKind: "diseaseSample" })).toBe(true);
		expect(possessionKindOf("bug", { gearKind: "bug" })).toBe(true);
		expect(possessionKindOf("bug", { gearKind: "coverIdentity" })).toBe(false);
		expect(possessionKindOf("injector", { qualities: ["INJ"] })).toBe(true);
		expect(possessionKindOf("injector", { gearKind: "poison", qualities: [] })).toBe(false);
		expect(possessionKindOf("coverIdentity", { gearKind: "coverIdentity" })).toBe(true);
	});

	it("are each of Caliber ⅓ the career level at most, rounded up", () => {
		expect(kindPossessions([{ kind: "bug" }])).toEqual([{ count: 1, caliber: 1, kind: "bug", quantity: 1 }]);
		expect(kindPossessions([{ kind: "bug" }, { kind: "coverIdentity" }], 3)).toEqual([
			{ count: 1, caliber: 3, kind: "bug", quantity: 1 }, { count: 1, caliber: 3, kind: "coverIdentity" }
		]);
		expect(kindPossessions([{ kind: "gadget" }], 3), "an unknown kind gives nothing").toEqual([]);
		expect(kindPossessions(undefined, 3)).toEqual([]);
		expect(pickFeatures({ kindPossession: [{ kind: "injector" }] }, 4).kindPossessions).toEqual([{ count: 1, caliber: 2, kind: "injector" }]);
		expect(withFavoredGear([], pickFeatures({ kindPossession: [{ kind: "bug" }] }, 20)), "Caliber V at most").toEqual([{ count: 1, caliber: 5, kind: "bug", quantity: 1 }]);
	});

	it("hold Bug Basics' 1 bug, not the table's pack of 4 (F-276, p210)", () => {
		const slots = [{ count: 1, caliber: 2, kind: "bug", quantity: 1 }];
		expect(fitPossessions(slots, [{ caliber: 1, gearKind: "bug", quantity: 4 }]).unplaced, "a pack of 4").toBe(1);
		expect(fitPossessions(slots, [{ caliber: 1, gearKind: "bug", quantity: 1 }]).unplaced).toBe(0);
		expect(possessionFit({ caliber: 1, itemKind: "bug", quantity: 4 })).toMatchObject({ gearKind: "bug", quantity: 4 });
		const open = fitPossessions(slots, []).slots;
		expect(kindSlotQuantity(open, "bug", 1), "the next bug comes singly").toBe(1);
		expect(kindSlotQuantity(open, "bug", 3), "above the slot's Caliber").toBeNull();
		expect(kindSlotQuantity(fitPossessions(slots, [{ caliber: 1, gearKind: "bug", quantity: 1 }]).slots, "bug", 1), "filled").toBeNull();
		expect(kindSlotQuantity(open, "coverIdentity", 1)).toBeNull();
	});

	it("take a pack of bugs as the 1 bug Bug Basics' slot holds, once (F-276, p210)", () => {
		const slots = fitPossessions([{ count: 1, caliber: 2, kind: "bug", quantity: 1 }, { count: 2, caliber: 1 }], []).slots;
		const pack = () => ({ name: "Bug, audio (×4)", system: { caliber: 1, quantity: 4 } });
		const first = pack();
		expect(takeSingly(first, slots, "bug")).toBe(true);
		expect(first).toEqual({ name: "Bug, audio", system: { caliber: 1, quantity: 1 } });
		const second = pack();
		expect(takeSingly(second, slots, "bug"), "the slot is used").toBe(false);
		expect(second.system.quantity).toBe(4);
		expect(takeSingly({ name: "Lockpicking Kit", system: { caliber: 1 } }, slots, "")).toBe(false);
	});

	it("join Table 4.2's slots after Favored Gear's", () => {
		const slots = withFavoredGear([{ count: 2, caliber: 1 }], { favored: 1, favoredCaliber: 2, kindPossessions: [{ count: 1, caliber: 2, kind: "bug" }] });
		expect(slots).toEqual([{ count: 2, caliber: 1 }, { count: 1, caliber: 2 }, { count: 1, caliber: 2, kind: "bug" }]);
		expect(withFavoredGear([{ count: 2, caliber: 1 }], { kindPossessions: [{ count: 1, caliber: 1, kind: "bug" }] }))
			.toEqual([{ count: 2, caliber: 1 }, { count: 1, caliber: 1, kind: "bug" }]);
	});

	it("take only their kind, and an item of the kind goes in one first", () => {
		const slots = [{ count: 1, caliber: 2 }, { count: 1, caliber: 2, kind: "bug" }];
		// A bug takes the bug slot, leaving the other for anything.
		expect(fitPossessions(slots, [{ caliber: 2, gearKind: "bug" }, { caliber: 2 }]).unplaced).toBe(0);
		// Two items of no kind: the bug slot takes neither.
		expect(fitPossessions(slots, [2, 2]).unplaced).toBe(1);
		// An injector takes an injector slot; a poison doesn't.
		const injector = [{ count: 1, caliber: 1, kind: "injector" }];
		expect(fitPossessions(injector, [{ caliber: 1, qualities: ["INJ"] }]).unplaced).toBe(0);
		expect(fitPossessions(injector, [{ caliber: 1, gearKind: "poison", qualities: [] }]).unplaced).toBe(1);
		// The slot says its kind.
		expect(fitPossessions(slots, []).slots).toEqual([{ caliber: 2, count: 1, used: 0 }, { caliber: 2, count: 1, used: 0, kind: "bug" }]);
	});

	it("leave no room for an item of no kind", () => {
		expect(possessionRoom([{ count: 1, caliber: 3, kind: "coverIdentity" }], [])).toBe(0);
		expect(possessionRoom([{ count: 1, caliber: 1 }, { count: 1, caliber: 3, kind: "bug" }], [{ caliber: 3, gearKind: "bug" }])).toBe(1);
	});

	it("leave an injector slot's room for an item with the INJ quality (Poison Basics, p211)", () => {
		const slots = [{ count: 1, caliber: 1 }, { count: 1, caliber: 2, kind: "injector" }];
		const full = [1];
		expect(possessionRoom(slots, full)).toBe(0);
		expect(possessionRoom(slots, full, "", ["INJ"])).toBe(2);
		expect(possessionRoom(slots, full, "poison", [])).toBe(0);
		// A wished-for injector goes in the injector slot when the others are full.
		const catalog = [{ name: "Blowgun", caliber: 1, qualities: ["INJ"] }, { name: "Crowbar", caliber: 1, qualities: [] }];
		expect(planPossessions({ slots, held: full, wishlist: ["Crowbar", "Blowgun"], catalog }).map((entry) => entry.name)).toEqual(["Blowgun"]);
	});
});

describe("the bugs a character plants (Bug Basics, p210)", () => {
	it("have twice the range increment, whatever their source", () => {
		expect(bugIncrement(200, 2)).toBe(400);
		expect(bugIncrement(null, 2)).toBeNull();
		expect(signalOf({ power: 2, increment: 200, source: "", category: "E", kind: "bug" }, { bugRangeScale: 2 }).increment).toBe(400);
		expect(signalOf({ power: 2, increment: 200, source: "", category: "E", kind: "jammer" }, { bugRangeScale: 2 }).increment).toBe(200);
	});

	it("stack with Electronic Warrior's 25% on the character's own gear (p199)", () => {
		expect(signalOf({ power: 2, increment: 200, source: "mission", category: "E", kind: "bug" }, { bugRangeScale: 2, electronicRange: 25 }))
			.toEqual({ power: 2, increment: 500 });
	});
});

describe("Signature Gear's item (p199)", () => {
	it("is named by the feat's pick, in any case", () => {
		const effects = { unbreakable: [{ name: "Walther PPK" }] };
		expect(unbreakableItem("Walther PPK, .32 ACP", effects)).toBe(true);
		expect(unbreakableItem("walther ppk", effects)).toBe(true);
		expect(unbreakableItem("Colt M16", effects)).toBe(false);
		expect(unbreakableItem("Walther PPK", { unbreakable: [{ name: "" }] }), "an unnamed pick spares nothing").toBe(false);
		expect(unbreakableItem("Walther PPK", {})).toBe(false);
		// F-153: mission gear of the same name isn't the item Favored Gear gave (p199).
		expect(unbreakableItem("Walther PPK", effects, "mission"), "a mission copy").toBe(false);
		expect(unbreakableItem("Walther PPK", effects, "possession")).toBe(true);
	});
});
