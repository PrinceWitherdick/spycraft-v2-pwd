import { describe, expect, it } from "vitest";
import { drawsFire, footprint, movesThrough, zoneActive } from "../../module/rules/suppression.js";

const zone = { square: { i: 5, j: 5 }, combat: "c", round: 2, combatant: "s", triggered: [] };

describe("how long a suppressed square lasts (p363)", () => {
	it("covers the rest of the round and the next until the shooter's turn", () => {
		expect(zoneActive(zone, { id: "c", round: 2, turn: 4, shooterTurn: 1 })).toBe(true);
		expect(zoneActive(zone, { id: "c", round: 3, turn: 0, shooterTurn: 2 })).toBe(true);
		expect(zoneActive(zone, { id: "c", round: 3, turn: 2, shooterTurn: 2 })).toBe(false);
		expect(zoneActive(zone, { id: "c", round: 4, turn: 0, shooterTurn: 2 })).toBe(false);
		expect(zoneActive(zone, { id: "other", round: 2, turn: 0, shooterTurn: 0 })).toBe(false);
		expect(zoneActive(zone, null)).toBe(false);
	});

	it("lasts outside combat until it's cleared", () => {
		expect(zoneActive({ ...zone, combat: null }, null)).toBe(true);
	});
});

describe("moving through the square", () => {
	it("covers a big token's spaces", () => {
		expect(footprint({ i: 1, j: 1 }, { width: 2, height: 2 })).toHaveLength(4);
	});

	it("counts entering or crossing, not setting off from it", () => {
		const square = { i: 5, j: 5 };
		expect(movesThrough([{ i: 5, j: 3 }, { i: 5, j: 4 }, { i: 5, j: 5 }, { i: 5, j: 6 }], {}, square)).toBe(true);
		expect(movesThrough([{ i: 5, j: 3 }, { i: 5, j: 4 }], {}, square)).toBe(false);
		expect(movesThrough([{ i: 5, j: 5 }, { i: 5, j: 6 }], {}, square)).toBe(false);
		expect(movesThrough([{ i: 4, j: 3 }, { i: 4, j: 4 }], { width: 2, height: 2 }, square)).toBe(true);
	});

	it("draws a final attack from each opponent once", () => {
		const shooter = { id: "s", disposition: 1 };
		expect(drawsFire(zone, { id: "e", disposition: -1 }, shooter)).toBe(true);
		expect(drawsFire(zone, { id: "f", disposition: 1 }, shooter)).toBe(false);
		expect(drawsFire(zone, { id: "n", disposition: 0 }, shooter)).toBe(true);
		// A secret token is a hostile one, so a hostile shooter's teammate.
		expect(drawsFire(zone, { id: "h", disposition: -2 }, { id: "s", disposition: -1 })).toBe(false);
		expect(drawsFire({ ...zone, triggered: ["e"] }, { id: "e", disposition: -1 }, shooter)).toBe(false);
	});
});
