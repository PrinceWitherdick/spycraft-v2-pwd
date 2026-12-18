/**
 * M150: actions against the book. Bull Rush's move (p356), the stance changes' half actions (p355, p358, p362), and
 * Incidental actions (p354).
 */
import { describe, expect, it } from "vitest";
import { stanceAction } from "../../module/rules/close-combat.js";
import { strafeSquares } from "../../module/rules/combat.js";
import { weaponExposure } from "../../module/rules/contagions.js";
import { shockedItem } from "../../module/rules/repair.js";
import { failedSaveFluid } from "../../module/rules/initiative.js";
import { bullRushCharge } from "../../module/rules/maneuvers.js";
import { incidentalCharge, incidentalFields, incidentalRefund } from "../../module/rules/readiness.js";

describe("Bull Rush takes in its move (p356)", () => {
	it("gives back a Standard Move made before it", () => {
		// A Standard Move (1 half), then the Bull Rush's full action (2): 2 in all.
		expect(bullRushCharge({ spent: 3, movedHalves: 1 })).toEqual({ spent: 2, movedHalves: 1 });
	});

	it("covers a move after it, up to Speed", () => {
		expect(bullRushCharge({ spent: 2, movedHalves: 0 })).toEqual({ spent: 2, movedHalves: 1 });
	});

	it("gives back only one Standard Move of a longer move", () => {
		expect(bullRushCharge({ spent: 4, movedHalves: 2 })).toEqual({ spent: 3, movedHalves: 2 });
	});
});

describe("stance changes are half actions (p355, p358, p362)", () => {
	it("names the action each change is", () => {
		expect(stanceAction("gained", ["crouched"])).toBe("crouch");
		expect(stanceAction("gained", ["prone"])).toBe("dropProne");
		expect(stanceAction("lost", ["prone"])).toBe("standUp");
		expect(stanceAction("lost", ["sprawled"])).toBe("standUp");
		expect(stanceAction("lost", ["crouched"])).toBe("crouch");
		expect(stanceAction("gained", ["sprawled"])).toBe(null);
	});
});

describe("Incidental actions (p354)", () => {
	it("is free after the round's movement, once", () => {
		expect(incidentalCharge({ moving: true })).toEqual({ time: "free", fields: { incidental: true } });
		expect(incidentalCharge({ moving: true, used: true })).toEqual({ time: "half", fields: {} });
	});

	it("costs a half action before any movement, given back when one follows", () => {
		const before = incidentalCharge({ moving: false });
		expect(before).toEqual({ time: "half", fields: { incidentalOwed: true } });
		expect(incidentalRefund({ spent: 2, incidentalOwed: true })).toEqual({ spent: 1, incidental: true, incidentalOwed: false });
		// A second one before the movement isn't owed back as well.
		expect(incidentalCharge({ moving: false, owed: true })).toEqual({ time: "half", fields: {} });
	});

	it("leaves the round as it was when a feat made the action cheaper (Quick Draw, p177; F-144)", () => {
		const before = incidentalCharge({ moving: false });
		expect(incidentalFields(before, { time: "half", charged: "half" })).toEqual({ incidentalOwed: true });
		// Quick Draw's free Draw costs nothing, so no half action is owed back when a move follows.
		expect(incidentalFields(before, { time: "half", charged: "free" })).toEqual({});
		const moving = incidentalCharge({ moving: true });
		expect(incidentalFields(moving, { time: "free", charged: "free" })).toEqual({ incidental: true });
		// Not charged the Incidental time at all (a grenade's half action, p306).
		expect(incidentalFields(moving, { time: "half", charged: "half" })).toEqual({});
	});

	it("gives nothing back when nothing is owed", () => {
		expect(incidentalRefund({ spent: 2 })).toEqual({});
		expect(incidentalRefund({ spent: 2, incidental: true, incidentalOwed: true })).toEqual({});
	});
});

describe("failed saves cost the count (Table 5.2, p326)", () => {
	it("costs 5 against stress or explosive damage, 2 otherwise", () => {
		expect(failedSaveFluid("stress")).toEqual({ event: "failedStressSave", value: -5 });
		expect(failedSaveFluid("explosive")).toEqual({ event: "failedExplosiveSave", value: -5 });
		expect(failedSaveFluid("")).toEqual({ event: "failedSave", value: -2 });
	});

	it("costs a blast's save against being stunned 2, as a plain failed save", () => {
		expect(failedSaveFluid("explosive", { type: "blastStun" })).toEqual({ event: "failedSave", value: -2 });
	});
});

describe("electrical damage on items (p338)", () => {
	it("harms only what's repaired with Electronics", () => {
		expect(shockedItem({ type: "gear", system: { category: "E" } })).toBe(true);
		expect(shockedItem({ type: "mechanism", system: {} })).toBe(true);
		expect(shockedItem({ type: "vehicle", system: {} })).toBe(false);
		expect(shockedItem({ type: "weapon", system: { category: "melee" } })).toBe(false);
	});
});

describe("Strafe's squares (p363)", () => {
	it("attacks a target once in each strafed square it stands in", () => {
		const chain = strafeSquares([{ id: "big", square: 1, spans: 2 }, { id: "small", square: 3 }]);
		expect(chain.map(({ id, square, pass }) => [id, square, pass])).toEqual([["big", 1, 0], ["big", 2, 1], ["small", 3, 0]]);
	});
});

describe("a contact dose on a weapon (p337)", () => {
	it("goes in with any melee or unarmed hit, hurt or not, and with no other", () => {
		expect(weaponExposure({ contact: true, touch: true, wounds: 0, lethal: false })).toEqual({ exposed: true, save: null });
		expect(weaponExposure({ contact: true, touch: false, wounds: 3 })).toEqual({ exposed: false, save: null });
		// One in a wound still needs the wound.
		expect(weaponExposure({ special: true, wounds: 0 })).toEqual({ exposed: false, save: null });
	});
});
