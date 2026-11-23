/**
 * M146 (group C): areas and hang time. A flamethrower's unlit spray (p315), the hot casings of smoke and white
 * phosphorus grenades (p306–307), cruise missiles shot down in flight (p300), and a laser designator painting a
 * laser-guided attack's target (p279, p302). Fixtures are written for these tests.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { HOT_CASING, casingHot, hotCasing } from "../../module/rules/areas.js";
import {
	CRUISE_MISSILE, LASER_DESIGNATOR, cruiseRounds, hasHangTime, isCruiseMissile, isLaserGuided, isTerminalGuided, nextAim, paintRefusal
} from "../../module/rules/combat.js";
import { EFFECTS } from "../../module/rules/feat-rules.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { fieldGearKind } from "../../module/rules/field-gear.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import { upgradeEffects } from "../../module/rules/gear-rules.js";

const pack = (dir, file) => JSON.parse(fs.readFileSync(`packs/src/${dir}/${file}.json`, "utf8"));
const rulesOf = (dir, file) => pack(dir, file).system.rules ?? [];
const notesOf = (dir, file) => rulesOf(dir, file).filter((rule) => rule.kind === "note");

const FLAMETHROWERS = ["hydroar-lc-t1-m1-cal3", "rsa-lpo-50-cal3", "u-s-arsenal-m2a1-cal3", "u-s-arsenal-m9a1-cal3"];
const CRUISE = ["missile-launcher-chemical-cruise-missile", "missile-launcher-cluster-cruise-missile", "missile-launcher-high-explosive-cruise-missile"];

describe("a flamethrower's unlit spray (p315)", () => {
	it("is asked as one box of stress damage and the doused square, only of a trained attacker with that flamethrower", () => {
		for (const file of FLAMETHROWERS) {
			const unlit = rulesOf("weapons", file).filter((rule) => rule.box === "unlit");
			expect(unlit.map((rule) => [rule.key, rule.value]), file).toEqual([["damageTypes", ["stress"]], ["unlitSpray", true]]);
			for (const rule of unlit) {
				const when = { ...rule.when, item: "ft" };
				// Trained with it: asked. Untrained, or another weapon: not offered.
				expect(matchWhen(when, { weapon: { id: "ft", trained: true } }), file).toBeUndefined();
				expect(matchWhen(when, { weapon: { id: "ft", trained: false } }), file).toBe(false);
				expect(matchWhen(when, { weapon: { id: "other", trained: true } }), file).toBe(false);
			}
			expect(notesOf("weapons", file).map((rule) => rule.id), file).toEqual(["target"]);
		}
		expect(EFFECTS.unlitSpray.scope).toBe("attack");
	});
});

describe("hot grenade casings (p306–307)", () => {
	it("burn for 1d6 fire on the smoke and white phosphorus grenades, their notes gone", () => {
		for (const file of ["grenade-smoke-x5-cal2", "grenade-white-phosphorus-x2-cal3"]) {
			const effects = upgradeEffects([], { own: rulesOf("weapons", file) });
			expect(hotCasing(effects.hotCasing), file).toEqual({ dice: "1d6", rounds: 1 });
			expect(notesOf("weapons", file), file).toEqual([]);
		}
		expect(hotCasing(upgradeEffects([], { own: rulesOf("weapons", "grenade-fragmentation-x3-cal3") }).hotCasing)).toBe(null);
		expect(HOT_CASING).toEqual({ dice: "1d6", rounds: 1, types: ["fire"] });
		expect(hotCasing({})).toEqual({ dice: "1d6", rounds: 1 });
	});

	it("stay hot through the round thrown and 1 full round after it, in a fight or on the clock", () => {
		const thrown = { combat: "c", round: 3, time: 100, rounds: 1 };
		expect(casingHot(thrown, { combat: "c", round: 3, time: 100 })).toBe(true);
		expect(casingHot(thrown, { combat: "c", round: 4, time: 106 })).toBe(true);
		expect(casingHot(thrown, { combat: "c", round: 5, time: 112 })).toBe(false);
		const outside = { combat: null, round: null, time: 100, rounds: 1 };
		expect(casingHot(outside, { combat: null, round: null, time: 112 })).toBe(true);
		expect(casingHot(outside, { combat: null, round: null, time: 113 })).toBe(false);
		expect(casingHot(outside, { combat: null, round: null, time: 90 })).toBe(false);
	});
});

describe("cruise missiles in flight (p300)", () => {
	it("have Defense 20 and a +7 Damage save, no hang time, and fly the rounds the GC types", () => {
		expect(CRUISE_MISSILE).toEqual({ defense: 20, save: 7, rounds: 1 });
		for (const file of CRUISE) {
			const doc = pack("upgrades", file);
			expect(isCruiseMissile(doc.name), file).toBe(true);
			expect(hasHangTime({ category: "vehicle", subCategory: doc.system.subCategory, name: doc.name }), file).toBe(false);
			expect(notesOf("upgrades", file), file).toEqual([]);
		}
		expect(isCruiseMissile("Missile launcher, light laser-guided anti-surface")).toBe(false);
		expect(cruiseRounds("3")).toBe(3);
		expect(cruiseRounds(0)).toBe(0);
		expect(cruiseRounds("")).toBe(1);
		expect(cruiseRounds(-2)).toBe(1);
		expect(cruiseRounds("2.7")).toBe(2);
	});
});

describe("a laser designator paints the target (p279, p302)", () => {
	const laser = parseQualities(pack("upgrades", "missile-launcher-light-laser-guided-anti-surface").system.qualities);
	const wire = parseQualities("GUI (wire)");

	it("is field gear by name, and laser guidance is terminal guidance it may paint for", () => {
		expect(fieldGearKind(pack("gear", "laser-designator-cal3").name)).toBe("laserDesignator");
		expect(rulesOf("gear", "laser-designator-cal3")).toEqual([]);
		expect(isLaserGuided(laser)).toBe(true);
		expect(isTerminalGuided(laser)).toBe(true);
		expect(isLaserGuided(wire)).toBe(false);
		expect(LASER_DESIGNATOR.feet).toBe(3000);
	});

	it("lets anyone paint a laser-guided target with a designator on and in range, but the same one every time", () => {
		const on = { on: true, range: 3000 };
		expect(paintRefusal({ painter: "a", attacker: "a" })).toBe(null);
		expect(paintRefusal({ painter: "p", attacker: "a", laser: true, designator: on, feet: 2500 })).toBe(null);
		expect(paintRefusal({ painter: "p", attacker: "a", laser: false, designator: on })).toBe("notLaser");
		expect(paintRefusal({ painter: "p", attacker: "a", laser: true })).toBe("noDesignator");
		expect(paintRefusal({ painter: "p", attacker: "a", laser: true, designator: { on: false, range: 3000 } })).toBe("designatorOff");
		expect(paintRefusal({ painter: "p", attacker: "a", laser: true, designator: on, feet: 3005 })).toBe("outOfRange");
		// With no range on the item, the designator's 3,000 ft.; with no distance known, the GC's.
		expect(paintRefusal({ painter: "p", attacker: "a", laser: true, designator: { on: true }, feet: 3001 })).toBe("outOfRange");
		expect(paintRefusal({ painter: "p", attacker: "a", laser: true, designator: on, feet: null })).toBe(null);
		expect(paintRefusal({ painter: "p", attacker: "a", recorded: "a", laser: true, designator: on })).toBe("otherPainter");
		expect(paintRefusal({ painter: "a", attacker: "a", recorded: "p", laser: true })).toBe("otherPainter");
		expect(paintRefusal({ painter: "p", attacker: "a", recorded: "p", laser: true, designator: on })).toBe(null);
	});

	it("takes a painter's first Aim in the round it was fired, then one a round of the hang time", () => {
		const base = { aimed: false, aims: [], rounds: 2, fired: 1 };
		expect(nextAim({ ...base, round: 1, painted: true })).toEqual({ first: true });
		expect(nextAim({ ...base, round: null, fired: null, painted: true })).toEqual({ first: true });
		// The attacker's own first Aim is the dialog's.
		expect(nextAim({ ...base, round: 1 })).toEqual({ refusal: "guidanceEarly" });
		expect(nextAim({ ...base, aimed: true, round: 1, painted: true })).toEqual({ refusal: "guidanceEarly" });
		expect(nextAim({ ...base, aimed: true, round: 2, painted: true })).toEqual({ first: false });
		expect(nextAim({ ...base, aimed: true, aims: [2], round: 2 })).toEqual({ refusal: "guidanceTwice" });
		expect(nextAim({ ...base, aimed: true, aims: [2, 3], round: 3 })).toEqual({ refusal: "guidanceDone" });
	});
});
