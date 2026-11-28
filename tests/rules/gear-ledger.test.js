import { describe, expect, it } from "vitest";
import { emptyPickCategory, gearScope, loadZones, picksOverrun } from "../../module/rules/gear-ledger.js";

describe("gearScope", () => {
	it("puts a Mission Gear row under the mission, and the rest under owned", () => {
		const mission = new Set(["a", "b"]);
		expect(gearScope({ id: "a" }, mission)).toBe("mission");
		expect(gearScope({ id: "c" }, mission)).toBe("owned");
	});

	it("takes no ids as none", () => {
		expect(gearScope({ id: "a" }, undefined)).toBe("owned");
	});
});

describe("the picks (p220–221)", () => {
	it("calls a category empty only with no class, spent or reserve pick", () => {
		expect(emptyPickCategory({ class: 0, spent: 0, reserve: 0 })).toBe(true);
		expect(emptyPickCategory({ class: 1, spent: 0, reserve: 0 })).toBe(false);
		expect(emptyPickCategory({ class: 0, spent: 0, reserve: 1 })).toBe(false);
	});

	it("counts the total's overrun, else the categories'", () => {
		expect(picksOverrun({ total: { spent: 7, allowed: 5 }, categories: [{ over: 1 }] })).toBe(2);
		expect(picksOverrun({ total: { spent: 5, allowed: 5 }, categories: [{ over: 1 }, { over: -2 }, { over: 2 }] })).toBe(3);
		expect(picksOverrun({ total: { spent: 4, allowed: 5 }, categories: [{ over: 0 }] })).toBe(0);
	});
});

describe("loadZones (Table 4.3, p220)", () => {
	// Strength 10's row: light 33, medium 66, heavy 100.
	const capacity = { light: 33, medium: 66, heavy: 100 };

	it("splits the bar into the three loads' shares of the heavy limit", () => {
		const { zones } = loadZones(capacity, 0);
		expect(zones.map((zone) => zone.key)).toEqual(["light", "medium", "heavy"]);
		expect(zones.map((zone) => zone.to)).toEqual([33, 66, 100]);
		expect(zones.map((zone) => zone.share)).toEqual([0.33, 0.33, 0.34]);
	});

	it("puts the marker at the weight, below the light limit", () => {
		expect(loadZones(capacity, 20)).toMatchObject({ marker: 0.2, over: false });
	});

	it("puts it on each limit", () => {
		expect(loadZones(capacity, 33).marker).toBe(0.33);
		expect(loadZones(capacity, 66).marker).toBe(0.66);
		expect(loadZones(capacity, 100)).toMatchObject({ marker: 1, over: false });
	});

	it("pins it to the bar's end past the heavy limit, and says so", () => {
		expect(loadZones(capacity, 140)).toMatchObject({ marker: 1, over: true });
	});

	it("draws an empty bar for a zero capacity, the marker at the end for any weight", () => {
		const none = { light: 0, medium: 0, heavy: 0 };
		expect(loadZones(none, 0)).toMatchObject({ marker: 0, over: false });
		expect(loadZones(none, 0).zones.every((zone) => zone.share === 0)).toBe(true);
		expect(loadZones(none, 5)).toMatchObject({ marker: 1, over: true });
	});
});
