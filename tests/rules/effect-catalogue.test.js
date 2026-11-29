import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	AMMO_LOOKS, BLAST_LOOKS, BULLET_IMPACT, CHARGE_MARKER, CONDITION_LOOKS, CONE_LOOKS, EFFECT_KINDS, GROUND_CRACK, HEALING_LOOK, VEHICLE_LOOKS, chargeBlinks,
	shownConditions, vehicleChange, EFFECT_ROWS, HOP_PATH, LINGER_LOOKS, MARKS, MOTIONS, MUZZLE_FLASH, ZONE_ROUNDS, ammoLook, attackExtras,
	barrelPoint, blastLookKey, blastPlan, blastReach, blastScale, coneLookKey, conePoints, lingerSpots, motionOffset, newMarks, ownLook, projectilePath,
	scatter, squaresBetween, strafeGaps
} from "../../module/rules/effect-catalogue.js";
import { AMMO_KINDS } from "../../module/rules/ammo.js";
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

describe("everything else that animates (M162)", () => {
	it("names only paths the free JB2A has", () => {
		const looks = [HEALING_LOOK, ...Object.values(CONDITION_LOOKS), ...Object.values(VEHICLE_LOOKS), CHARGE_MARKER, GROUND_CRACK];
		for (const look of looks) expect(inFreeJb2a(look.path), look.path).toBe(true);
	});

	it("shows the conditions a token holds, and no others", () => {
		expect(shownConditions(new Set(["stunned", "vulnerable", "burning"]))).toEqual(["stunned", "burning"]);
		expect(shownConditions(["prone"])).toEqual([]);
		expect(shownConditions(undefined)).toEqual([]);
	});

	it("bursts on a vehicle's failed save, and blows it up once it's destroyed", () => {
		expect(vehicleChange({ failedSaves: 0, state: "intact" }, { failedSaves: 1, state: "intact" })).toEqual({ hit: true, destroyed: false });
		expect(vehicleChange({ failedSaves: 3, state: "broken" }, { failedSaves: 4, state: "destroyed" })).toEqual({ hit: false, destroyed: true });
		expect(vehicleChange({ failedSaves: 4, state: "destroyed" }, { failedSaves: 5, state: "destroyed" })).toEqual({ hit: true, destroyed: false });
		expect(vehicleChange({ failedSaves: 2, state: "broken" }, { failedSaves: 0, state: "intact" })).toEqual({ hit: false, destroyed: false });
	});

	it("blinks a charge only while it counts down on this scene", () => {
		const armed = { status: "armed", trigger: "timer", scene: "s", point: { x: 0, y: 0 } };
		expect(chargeBlinks(armed, "s")).toBe(true);
		expect(chargeBlinks({ ...armed, trigger: "contact" }, "s")).toBe(false);
		expect(chargeBlinks({ ...armed, status: "triggered" }, "s")).toBe(false);
		expect(chargeBlinks(armed, "other")).toBe(false);
		expect(chargeBlinks({ ...armed, point: null }, "s")).toBe(false);
	});
});

describe("ammunition (M159)", () => {
	it("names only rounds the ammunition list has, and paths the free JB2A has", () => {
		for (const [kind, look] of Object.entries(AMMO_LOOKS)) {
			expect(AMMO_KINDS[kind], kind).toBeTruthy();
			for (const each of [look.impact, look.glow].filter(Boolean)) expect(inFreeJb2a(each.path), each.path).toBe(true);
			if (look.kind) expect(EFFECT_ROWS[look.kind], look.kind).toBeTruthy();
		}
	});

	it("changes a gun's look by its round: a tracer's track, an incendiary's fire, a blank's nothing", () => {
		expect(ammoLook("tracer", "rifle").kind).toBe("tracerRound");
		expect(ammoLook("api", "pistol").impact.path).toBe("jb2a.impact.fire.01.orange");
		expect(ammoLook("nonLethal", "pistol").impact.path).not.toMatch(/orange/);
		expect(ammoLook("blank", "pistol")).toMatchObject({ projectile: false, impact: null });
		expect(ammoLook("standard", "pistol")).toEqual({});
		expect(ammoLook("jhp", "pistol")).toEqual({});
	});

	it("leaves a weapon that isn't a gun alone, but a launcher's illumination round still lights up", () => {
		expect(ammoLook("tracer", "bow")).toEqual({});
		expect(ammoLook("illumination", "grenadeLauncher").glow.duration).toBeGreaterThan(0);
		expect(ammoLook("illumination", "knife")).toEqual({});
	});
});

describe("attacks without A-A (M163)", () => {
	it("plays every kind's own free path, a knife's throw, and fallbacks the free JB2A has", () => {
		for (const kind of EFFECT_KINDS) {
			const look = ownLook(kind);
			expect(look.path, kind).toBe(EFFECT_ROWS[kind].path);
			expect(["range", "melee", "ontoken"]).toContain(look.menu);
			// Where the installed JB2A has none of them, the row's own path stands.
			const without = ownLook(kind, { hasPath: (path) => path !== EFFECT_ROWS[kind].path });
			expect(inFreeJb2a(without.path), `${kind}'s fallback ${without.path}`).toBe(true);
		}
		expect(ownLook("knife").thrownPath).toBe("jb2a.dagger.throw.01.white");
		expect(ownLook("knife", { hasPath: (path) => !path.includes("throw") }).thrownPath).toBeNull();
		expect(ownLook("club").thrownPath).toBeNull();
		expect(ownLook("whip", { hasPath: (path) => !path.includes("trail") }).path).toBe("jb2a.mace.melee.01.white");
		expect(ownLook("machineGun").options).toMatchObject({ repeat: 3, repeatDelay: 120 });
		expect(ownLook(null)).toBeNull();
	});

	it("counts the squares between two tokens as the grid counts a diagonal", () => {
		expect(squaresBetween({ x: 50, y: 50 }, { x: 150, y: 50 }, 100)).toBe(1);
		expect(squaresBetween({ x: 50, y: 50 }, { x: 150, y: 150 }, 100)).toBe(1);
		expect(squaresBetween({ x: 50, y: 50 }, { x: 350, y: 150 }, 100)).toBe(3);
	});
});

describe("flash, impact, movement and marks (M158)", () => {
	it("names only paths the free JB2A has", () => {
		for (const path of [MUZZLE_FLASH.path, BULLET_IMPACT.path, MARKS.critical.path, MARKS.error.path]) expect(inFreeJb2a(path), path).toBe(true);
	});

	it("flashes and strikes for a firearm, without the flash through a suppressor", () => {
		expect(attackExtras("pistol")).toEqual({ flash: true, impact: BULLET_IMPACT, motion: null });
		expect(attackExtras("pistol", { suppressed: true })).toEqual({ flash: false, impact: BULLET_IMPACT, motion: null });
		expect(attackExtras("shotgunShot").impact).toBe(BULLET_IMPACT);
	});

	it("kicks a long gun or heavy weapon back, and lunges with a melee weapon or a blow", () => {
		expect(attackExtras("rifle").motion).toBe("recoil");
		expect(attackExtras("machineGun").motion).toBe("recoil");
		expect(attackExtras("rocketLauncher")).toEqual({ flash: false, impact: null, motion: "recoil" });
		expect(attackExtras("knife").motion).toBe("lunge");
		expect(attackExtras("unarmed").motion).toBe("lunge");
		expect(attackExtras("grenade")).toEqual({ flash: false, impact: null, motion: null });
		expect(attackExtras(null)).toEqual({ flash: false, impact: null, motion: null });
	});

	it("puts the barrel at the edge of the shooter's token, toward the target", () => {
		expect(barrelPoint({ x: 0, y: 0 }, { x: 300, y: 400 }, 50)).toEqual({ x: 30, y: 40 });
		expect(barrelPoint({ x: 0, y: 0 }, { x: 10, y: 0 }, 50)).toEqual({ x: 10, y: 0 });
		expect(barrelPoint({ x: 5, y: 5 }, { x: 5, y: 5 }, 50)).toEqual({ x: 5, y: 5 });
	});

	it("moves a token out and back by a tenth of a square or so: a recoil away, a lunge toward, a shake across", () => {
		for (const motion of Object.keys(MOTIONS)) {
			for (const at of [0, 1]) {
				const offset = motionOffset(motion, at, { x: 1, y: 0 }, 100);
				expect(Math.abs(offset.x) + Math.abs(offset.y), `${motion} at ${at}`).toBeLessThan(1e-9);
			}
		}
		expect(motionOffset("recoil", 0.5, { x: 3, y: 0 }, 100).x).toBeCloseTo(-MOTIONS.recoil.distance * 100);
		expect(motionOffset("lunge", 0.5, { x: 0, y: -2 }, 100).y).toBeCloseTo(-MOTIONS.lunge.distance * 100);
		const shake = motionOffset("shake", 0.1, { x: 1, y: 0 }, 100);
		expect(shake.x).toBeCloseTo(0);
		expect(Math.abs(shake.y)).toBeGreaterThan(0);
		expect(Math.abs(shake.y)).toBeLessThanOrEqual(MOTIONS.shake.distance * 100);
		expect(motionOffset("nothing", 0.5, null, 100)).toEqual({ x: 0, y: 0 });
	});

	it("marks a critical hit or an error only as it's activated", () => {
		expect(newMarks({ critical: false }, { critical: true })).toEqual({ critical: true, error: false });
		expect(newMarks({ critical: true }, { critical: true })).toEqual({ critical: false, error: false });
		expect(newMarks({ criticalFailure: false }, { criticalFailure: true })).toEqual({ critical: false, error: true });
		expect(newMarks({ critical: true }, { critical: false })).toEqual({ critical: false, error: false });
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
