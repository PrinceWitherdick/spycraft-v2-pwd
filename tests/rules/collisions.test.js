import { describe, expect, it } from "vitest";
import { COLLISION, COLLISION_STEP, collisionDamage, collisionSize } from "../../module/rules/collisions.js";

describe("Table 5.6: Collision Damage (p337)", () => {
	it("has a row for every Size up to Enormous, smallest first", () => {
		expect(Object.keys(COLLISION)).toEqual(["N", "F", "D", "T", "S", "M", "L", "H", "G", "C", "E"]);
		expect(Object.isFrozen(COLLISION)).toBe(true);
		expect(COLLISION_STEP).toBe(10);
	});

	it("matches the table's damage per 10 MPH and armor-piercing changes", () => {
		const rows = Object.fromEntries(Object.entries(COLLISION).map(([key, row]) => [key, [row.object?.join(" ") ?? null, row.character?.join(" ") ?? null, row.ap]]));
		expect(rows).toEqual({
			N: [null, null, 0],
			F: [null, null, 0],
			D: ["1 subdual", null, -4],
			T: ["1d2 subdual", "1 subdual", -2],
			S: ["1d4 subdual", "1d2 subdual", -1],
			M: ["1d4 lethal", "1 lethal", 0],
			L: ["1d6 lethal", "1d3 lethal", 1],
			H: ["1d8 lethal", "1d4 lethal", 2],
			G: ["1d12 lethal", "1d6 lethal", 4],
			C: ["2d10 lethal", "1d10 lethal", 6],
			E: ["2d12 lethal", "1d12 lethal", 8]
		});
	});

	it("gives takedown to Large and bigger only", () => {
		const takedown = Object.entries(COLLISION).filter(([, row]) => row.takedown).map(([key]) => key);
		expect(takedown).toEqual(["L", "H", "G", "C", "E"]);
	});
});

describe("collision Sizes", () => {
	it("keeps the table's own letters", () => {
		for (const key of Object.keys(COLLISION)) expect(collisionSize(key)).toBe(key);
	});

	it("reads Vast as Enormous and anything unknown as Medium", () => {
		expect(collisionSize("V")).toBe("E");
		expect(collisionSize("X")).toBe("M");
		expect(collisionSize(undefined)).toBe("M");
		expect(collisionSize("toString")).toBe("M");
	});
});

describe("collision damage (p336–337)", () => {
	it("rolls the object's dice once per full 10 MPH", () => {
		expect(collisionDamage({ size: "H", mph: 30 })).toEqual({ formula: "3d8", types: ["collision"], ap: 5, takedown: true });
		expect(collisionDamage({ size: "C", mph: 20 })).toMatchObject({ formula: "4d10" });
		expect(collisionDamage({ size: "E", mph: 10 })).toMatchObject({ formula: "2d12", ap: 9 });
	});

	it("rounds the speed down to full 10s", () => {
		expect(collisionDamage({ size: "M", mph: 19 })).toMatchObject({ formula: "1d4", ap: 1 });
		expect(collisionDamage({ size: "M", mph: 10 })).toMatchObject({ formula: "1d4", ap: 1 });
		expect(collisionDamage({ size: "M", mph: 9.99 })).toBeNull();
	});

	it("deals nothing below 10 MPH, at no speed, or with a bad speed", () => {
		expect(collisionDamage({ size: "E", mph: 0 })).toBeNull();
		expect(collisionDamage({ size: "E", mph: -40 })).toBeNull();
		expect(collisionDamage({ size: "E", mph: "fast" })).toBeNull();
		expect(collisionDamage({ size: "E" })).toBeNull();
	});

	it("reads a speed given as text", () => {
		expect(collisionDamage({ size: "M", mph: "20" })).toMatchObject({ formula: "2d4" });
	});

	it("multiplies a flat amount rather than rolling it", () => {
		expect(collisionDamage({ size: "D", mph: 30 })).toEqual({ formula: "3", types: ["subdual"], ap: 0, takedown: false });
		expect(collisionDamage({ size: "T", mph: 50, character: true })).toEqual({ formula: "5", types: ["subdual"], ap: 3, takedown: false });
	});

	it("uses the character column when a character does the hitting", () => {
		expect(collisionDamage({ size: "L", mph: 20, character: true })).toEqual({ formula: "2d3", types: ["collision"], ap: 3, takedown: true });
		expect(collisionDamage({ size: "D", mph: 50, character: true })).toBeNull();
		expect(collisionDamage({ size: "F", mph: 50, character: true })).toBeNull();
	});

	it("keeps subdual as subdual, and makes lethal collision damage its own type", () => {
		expect(collisionDamage({ size: "S", mph: 20 }).types).toEqual(["subdual"]);
		expect(collisionDamage({ size: "M", mph: 20 }).types).toEqual(["collision"]);
	});

	it("never lowers armor-piercing below 0", () => {
		expect(collisionDamage({ size: "D", mph: 10 }).ap).toBe(0);
		expect(collisionDamage({ size: "D", mph: 40 }).ap).toBe(0);
		expect(collisionDamage({ size: "D", mph: 50 }).ap).toBe(1);
		expect(collisionDamage({ size: "T", mph: 20 }).ap).toBe(0);
	});

	it("reads Vast as Enormous and an unknown Size as Medium", () => {
		expect(collisionDamage({ size: "V", mph: 20 })).toEqual(collisionDamage({ size: "E", mph: 20 }));
		expect(collisionDamage({ size: "?", mph: 20 })).toEqual(collisionDamage({ size: "M", mph: 20 }));
	});

	// p336 changes the armor-piercing "by each object or person's Size" (Table 5.6). The system reads that as the
	// Size of whatever hits, as the table's damage and takedown columns are. The p337 example (a Large car at 40 MPH
	// and a Medium man) gives armor-piercing (4) both ways. Reading by the target's Size, the car would take 5,
	// which contradicts the example. Reading by the hitter's, the man would take 5, but that's the example's only
	// mismatch: his damage (4d6) and takedown are the Large car's, and the car's damage (4) and armor-piercing (4) are
	// the Medium man's. So the example most likely left out the Large row's +1, and the hitter's reading stays.
	it("adds the hitter's Size row to the armor-piercing (p336)", () => {
		expect(collisionDamage({ size: "L", mph: 40 })).toEqual({ formula: "4d6", types: ["collision"], ap: 5, takedown: true });
		expect(collisionDamage({ size: "M", mph: 40, character: true })).toEqual({ formula: "4", types: ["collision"], ap: 4, takedown: false });
	});
});
