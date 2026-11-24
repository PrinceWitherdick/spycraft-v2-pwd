import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	BLAST_LOOKS, CONE_LOOKS, HOP_PATH, LINGER_LOOKS, ZONE_ROUNDS, blastLookKey, blastPlan, blastReach, blastScale, coneLookKey, conePoints, lingerSpots,
	projectilePath, scatter, strafeGaps
} from "../../module/rules/effect-catalogue.js";
import { ROOT } from "../../scripts/files.js";

// JB2A_DnD5e 0.9.4's Sequencer paths (tests/fixtures/jb2a-free-paths.json; docs/testing.md has the refresh line).
const JB2A_FREE = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/jb2a-free-paths.json"), "utf8"));
const inFreeJb2a = (path) => JB2A_FREE.paths.some((known) => known === path || known.startsWith(`${path}.`));

/** The same "random" numbers every run. */
function seeded(values) {
	let index = 0;
	return () => values[index++ % values.length];
}

describe("the blasts the system draws (M157)", () => {
	it("names only paths the free JB2A has", () => {
		const paths = [
			...Object.values(BLAST_LOOKS), ...Object.values(CONE_LOOKS), ...Object.values(LINGER_LOOKS)
		].map((look) => look.path);
		paths.push(HOP_PATH, blastPlan({ look: "explosion", maximum: 100 }).scorch.path);
		for (const path of paths) expect(inFreeJb2a(path), path).toBe(true);
	});

	it("sizes a blast by its dice at their highest: a grenade small, a satchel charge large, more huge", () => {
		expect(blastScale(20)).toBe("small");
		expect(blastScale(40)).toBe("small");
		expect(blastScale(50)).toBe("large");
		expect(blastScale(61)).toBe("huge");
		expect(blastScale(Number.NaN)).toBe("small");
	});

	it("shakes the screen for large and huge explosions, and scorches the ground for huge ones", () => {
		expect(blastPlan({ look: "explosion", maximum: 20 })).toMatchObject({ shake: 0, scorch: null, count: 1 });
		expect(blastPlan({ look: "explosion", maximum: 50 }).shake).toBeGreaterThan(0);
		const huge = blastPlan({ look: "fire", maximum: 100 });
		expect(huge.shake).toBeGreaterThan(blastPlan({ look: "fire", maximum: 50 }).shake);
		expect(huge.scorch.path).toBe("jb2a.scorched_earth.black");
		// Smoke and a flash neither shake nor scorch.
		expect(blastPlan({ look: "smoke", maximum: 100 })).toMatchObject({ shake: 0, scorch: null });
		expect(blastPlan({ look: "flash", maximum: 100 })).toMatchObject({ shake: 0, scorch: null });
	});

	it("shows a calm viewer no shake, and a flash/bang's flash as smoke", () => {
		expect(blastPlan({ look: "explosion", maximum: 100, calm: true }).shake).toBe(0);
		expect(blastPlan({ look: "flash", maximum: 30 }).path).toBe(BLAST_LOOKS.flash.path);
		expect(blastPlan({ look: "flash", maximum: 30, calm: true }).path).toBe(BLAST_LOOKS.smoke.path);
		// A scorch isn't a flash; it stays.
		expect(blastPlan({ look: "explosion", maximum: 100, calm: true }).scorch).not.toBeNull();
	});

	it("tints gas and scatters a cluster's bomblets", () => {
		expect(blastPlan({ look: "gas", maximum: 0 }).tint).toBe(BLAST_LOOKS.gas.tint);
		expect(blastPlan({ look: "cluster", maximum: 0 }).count).toBeGreaterThan(1);
		expect(blastPlan({ look: "nothing", maximum: 0 }).path).toBe(BLAST_LOOKS.explosion.path);
	});

	it("picks a blast's look from its area and damage types", () => {
		expect(blastLookKey({ kind: "blast" }, ["explosive"])).toBe("explosion");
		expect(blastLookKey({ kind: "blast", fire: true }, ["fire"])).toBe("fire");
		expect(blastLookKey({ kind: "blast" }, ["fire"])).toBe("fire");
		expect(blastLookKey({ kind: "blast" }, ["flash", "bang"])).toBe("flash");
		expect(blastLookKey({ kind: "cluster" }, ["explosive"])).toBe("cluster");
		expect(coneLookKey(["fire"])).toBe("fire");
		expect(coneLookKey(["lethal"])).toBe("shrapnel");
		expect(coneLookKey()).toBe("shrapnel");
	});

	it("reaches as far as the blast's shaded squares: Ground Zero an increment across, each ring an increment more (p346)", () => {
		expect(blastReach(1, 0)).toBe(0.5);
		expect(blastReach(2, 0)).toBe(1);
		expect(blastReach(2, 3)).toBe(7);
		expect(blastReach(0, -1)).toBe(0.5);
	});
});

describe("cones, sprays and sweeps", () => {
	it("aims a single jet straight ahead, and a spray evenly across the cone's 90°", () => {
		const [jet] = conePoints({ x: 0, y: 0 }, 0, 100, 1);
		expect(jet.x).toBeCloseTo(100);
		expect(jet.y).toBeCloseTo(0);
		const spray = conePoints({ x: 0, y: 0 }, 90, 100, 3);
		// Rotated 90° (down the canvas): the edges at 45° and 135°, the middle straight down.
		expect(spray[0].x).toBeCloseTo(70.71);
		expect(spray[0].y).toBeCloseTo(70.71);
		expect(spray[1].x).toBeCloseTo(0);
		expect(spray[1].y).toBeCloseTo(100);
		expect(spray[2].x).toBeCloseTo(-70.71);
	});

	it("scatters points within the reach given", () => {
		const points = scatter({ x: 50, y: 50 }, 20, ZONE_ROUNDS, seeded([0.1, 0.9, 0.5, 0.25, 0.75, 0.6]));
		expect(points).toHaveLength(ZONE_ROUNDS);
		for (const point of points) expect(Math.hypot(point.x - 50, point.y - 50)).toBeLessThanOrEqual(20 + 1e-9);
		expect(scatter({ x: 0, y: 0 }, 10, 0)).toEqual([]);
	});

	it("puts a round in each empty square between a Strafe's targets, in the order strafed (p363)", () => {
		const gaps = strafeGaps([
			{ point: { x: 400, y: 0 }, square: 5 },
			{ point: { x: 100, y: 0 }, square: 2 },
			{ point: { x: 500, y: 0 }, square: 6 }
		]);
		// Squares 3 and 4 between the first two; none between squares 5 and 6.
		expect(gaps).toEqual([{ x: 200, y: 0 }, { x: 300, y: 0 }]);
		expect(strafeGaps([{ point: { x: 0, y: 0 }, square: 1 }])).toEqual([]);
	});

	it("flies a ranged kind's own projectile, and none for a melee kind", () => {
		expect(projectilePath("grenade")).toBe("jb2a.throwable.throw.bomb.01.black");
		expect(projectilePath("molotov")).toBe("jb2a.throwable.throw.flask.01.orange");
		expect(projectilePath("knife")).toBeNull();
		expect(projectilePath(null)).toBeNull();
	});
});

describe("what a blast leaves", () => {
	it("burns in each of a fire's squares", () => {
		const shapes = [{ type: "rectangle", x: 100, y: 200, width: 100, height: 100 }, { type: "rectangle", x: 0, y: 0, width: 200, height: 100 }];
		expect(lingerSpots(shapes, 100, true)).toEqual([
			{ x: 150, y: 250, size: 1 },
			{ x: 50, y: 50, size: 1 },
			{ x: 150, y: 50, size: 1 }
		]);
	});

	it("fills a cloud's circle with one effect its size", () => {
		expect(lingerSpots([{ type: "circle", x: 300, y: 300, radius: 250 }], 100, false)).toEqual([{ x: 300, y: 300, size: 5 }]);
		expect(lingerSpots([{ type: "polygon", points: [] }], 100, false)).toEqual([]);
		expect(lingerSpots(undefined, 100, true)).toEqual([]);
	});

	it("loops flames on fire, plumes on smoke and a tinted fog on gas", () => {
		expect(LINGER_LOOKS.fire.perSquare).toBe(true);
		expect(LINGER_LOOKS.smoke.perSquare).toBe(false);
		expect(LINGER_LOOKS.gas.tint).toBeTruthy();
	});
});
