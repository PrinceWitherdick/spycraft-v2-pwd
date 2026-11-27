/**
 * M158: chases against the book. A vehicle's Defense against an attacker in another vehicle (p291), several vehicles a
 * side and the shape a stored conflict keeps them in (p365–369), who is out of the chase (p367, p292–293), the fastest
 * vehicle's bonus (Table 6.1 **), Ship against Ship (Table 6.2 **) and the distance between groups of a chain that
 * aren't one pair (p366). Page numbers are PDF pages. The sides are hand-made: no actor stands behind them.
 */
import { describe, expect, it } from "vitest";
import { vehicleDefense } from "../../module/rules/combat.js";
import {
	CONFLICT_VERSION,
	cantGoOn,
	chaseClasses,
	chaseTops,
	dropFromSide,
	fastestVehicle,
	groupGap,
	pilotIndex,
	shipsOnly,
	sideClasses,
	sideDrivers,
	sideTops,
	sideVehicles,
	upgradeConflict
} from "../../module/rules/chase-fleet.js";
import { attackerRatings, chaseDistance, chaseSpeed, crisisRollers, promptModifiers, roundLength, situationModifiers } from "../../module/rules/conflicts.js";

/**
 * A chase with a side of two cars (a, the Predator) and one of a motorcycle (b), as M158 stores it.
 * @param {object} [extra]
 * @returns {object}
 */
function chase(extra = {}) {
	return {
		type: "chase",
		version: CONFLICT_VERSION,
		lead: 5,
		round: 1,
		predator: "a",
		setup: { room: "open", ships: false },
		sides: {
			a: {
				label: "Pursuers", actors: ["car1", "car2", "d1", "d2"], roller: "d1", helpers: ["d2"],
				vehicle: "car1", vehicles: ["car1", "car2"], drivers: ["d1", "d2"],
				stats: { acceleration: 3, turning: 2, top: 120, chaseClass: "standardGround", mode: "vehicle", tops: [120, 150], classes: ["standardGround", "standardGround"] }
			},
			b: {
				label: "Rider", actors: ["bike", "r1"], roller: "r1", helpers: [],
				vehicle: "bike", vehicles: ["bike"], drivers: ["r1"],
				stats: { acceleration: 5, turning: 5, top: 140, chaseClass: "personalGround", mode: "personal", tops: [140], classes: ["personalGround"] }
			}
		},
		...extra
	};
}

describe("a vehicle attacked from another (p291)", () => {
	it("counts the attacker's vehicle's Ratings, not their Str and Dex", () => {
		const ride = { acceleration: 4, turning: 1 };
		expect(attackerRatings({ vehicle: ride, str: 0, dex: 3 })).toEqual({ acceleration: 4, turning: 1 });
		const target = { base: 10, vehicle: { acceleration: 5, turning: 3 } };
		expect(vehicleDefense({ ...target, attacker: attackerRatings({ vehicle: ride, str: 0, dex: 3 }) })).toBe(10 + 1 + 2);
	});

	it("rates an attacker on foot by their Str and Dex modifiers, at least 0 (p366)", () => {
		expect(attackerRatings({ str: 2, dex: -1 })).toEqual({ acceleration: 2, turning: 0 });
		expect(attackerRatings({ str: 0, dex: 0, rating: 4 }), "flight sets both").toEqual({ acceleration: 4, turning: 4 });
	});

	it("reads a vehicle with no Ratings as 0", () => {
		expect(attackerRatings({ vehicle: { acceleration: null } })).toEqual({ acceleration: 0, turning: 0 });
	});
});

describe("a side's vehicles (p365–369)", () => {
	it("keeps its leader first, and each vehicle's driver by the same index", () => {
		const side = chase().sides.a;
		expect(sideVehicles(side)).toEqual(["car1", "car2"]);
		expect(sideDrivers(side)).toEqual(["d1", "d2"]);
		expect(pilotIndex(side, "d2")).toBe(1);
		expect(pilotIndex(side, "someone")).toBe(0);
		expect(pilotIndex({ actors: ["runner"], roller: "runner" }), "on foot").toBeNull();
	});

	it("reads a side saved before M158 as one vehicle its roller drives", () => {
		const old = { vehicle: "van", roller: "pat", stats: { top: 90, chaseClass: "standardGround" } };
		expect(sideVehicles(old)).toEqual(["van"]);
		expect(sideDrivers(old)).toEqual(["pat"]);
		expect(sideTops(old)).toEqual([90]);
		expect(sideClasses(old)).toEqual(["standardGround"]);
		expect(sideVehicles({ roller: "pat" })).toEqual([]);
	});

	it("brings a stored conflict up to this version, once", () => {
		const old = { type: "chase", sides: { a: { vehicle: "van", roller: "pat", stats: {} }, b: { vehicle: "", roller: "kim", stats: {} } } };
		const upgraded = upgradeConflict(old);
		expect(upgraded.version).toBe(CONFLICT_VERSION);
		expect(upgraded.sides.a).toMatchObject({ vehicles: ["van"], drivers: ["pat"], typed: {}, shift: {} });
		expect(upgraded.sides.b).toMatchObject({ vehicles: [], drivers: [] });
		const current = chase();
		const before = structuredClone(current);
		expect(upgradeConflict(current)).toEqual(before);
	});

	it("goes at the slowest vehicle's share of top MPH, every vehicle counted (Table 6.1 *)", () => {
		const conflict = chase({ setup: { room: "close" } });
		expect(chaseTops(conflict)).toEqual([120, 150, 140]);
		expect(chaseSpeed("close", chaseTops(conflict))).toBe(90);
	});

	it("takes the leader's top MPH and row from what the GC typed", () => {
		const conflict = chase();
		conflict.sides.a.stats.top = 60;
		conflict.sides.a.stats.chaseClass = "heavyGround";
		expect(sideTops(conflict.sides.a)).toEqual([60, 150]);
		expect(sideClasses(conflict.sides.a)).toEqual(["heavyGround", "standardGround"]);
	});

	it("measures a Lead point by the shortest of any vehicle in it (p366)", () => {
		const conflict = chase();
		conflict.sides.a.stats.classes = ["standardGround", "heavyGround"];
		const { classes, closing } = chaseClasses(conflict);
		expect(classes).toEqual(["standardGround", "heavyGround", "personalGround"]);
		expect(closing).toEqual([false, false, false]);
		expect(chaseDistance(classes, closing).feet).toBe(30);
	});

	it("has each vehicle's driver make the Crisis check (p369)", () => {
		expect(crisisRollers("chase", chase().sides.a)).toEqual(["d1", "d2"]);
		expect(crisisRollers("chase", chase().sides.b)).toEqual(["r1"]);
		const unmanned = { ...chase().sides.a, drivers: ["d1", ""] };
		expect(crisisRollers("chase", unmanned), "a vehicle no one drives is the GC's roll").toEqual(["d1", ""]);
	});
});

describe("the fastest vehicle (Table 6.1 **)", () => {
	it("is the one vehicle with the highest top MPH, of every vehicle in the chase", () => {
		expect(fastestVehicle(chase())).toEqual({ side: "a", index: 1, top: 150 });
		const tied = chase();
		tied.sides.b.stats.top = 150;
		expect(fastestVehicle(tied)).toBeNull();
	});

	it("gives its bonus to that vehicle's pilot, not the side's leader", () => {
		const conflict = chase();
		expect(situationModifiers(conflict, "predator"), "the leader drives the slower car").toEqual([]);
		expect(promptModifiers(conflict, "predator", { pilot: "d2" })).toEqual({ value: 6, error: 0, labels: ["topSpeed"] });
		expect(promptModifiers(conflict, "predator", { pilot: "d1" }).value).toBe(0);
		expect(promptModifiers(conflict, "prey", { pilot: "r1" }).value).toBe(0);
	});

	it("goes to the leader when the leader's vehicle is the fastest", () => {
		const conflict = chase();
		conflict.sides.a.stats.tops = [120, 100];
		expect(situationModifiers(conflict, "prey")).toEqual([{ label: "topSpeed", value: 6, error: 0 }]);
		expect(promptModifiers(conflict, "prey", { maneuver: false }).value, "only Maneuver checks").toBe(0);
	});
});

describe("out of the chase (p367, p369, p292–293)", () => {
	it("knows a vehicle destroyed or immobilized, and a runner who can't go on", () => {
		expect(cantGoOn({ vehicle: true, state: "destroyed" })).toBe("destroyed");
		expect(cantGoOn({ vehicle: true, state: "broken", immobilized: true })).toBe("immobilized");
		expect(cantGoOn({ vehicle: true, state: "broken" })).toBeNull();
		for (const status of ["dead", "unconscious", "held", "paralyzed"]) expect(cantGoOn({ vehicle: false, statuses: [status] })).toBe("runner");
		expect(cantGoOn({ vehicle: false, statuses: ["fatigued", "stunned"] })).toBeNull();
	});

	it("takes a vehicle out with its driver, and the next vehicle leads", () => {
		const { side, empty, removed } = dropFromSide(chase().sides.a, ["car1"]);
		expect(empty).toBe(false);
		expect(removed.sort()).toEqual(["car1", "d1"]);
		expect(side).toMatchObject({ vehicle: "car2", vehicles: ["car2"], drivers: ["d2"], roller: "d2", helpers: [], actors: ["car2", "d2"] });
		expect(side.stats).toMatchObject({ top: 150, tops: [150], classes: ["standardGround"] });
	});

	it("keeps the leader when another vehicle goes", () => {
		const { side, empty } = dropFromSide(chase().sides.a, ["car2"]);
		expect(empty).toBe(false);
		expect(side).toMatchObject({ vehicle: "car1", vehicles: ["car1"], drivers: ["d1"], roller: "d1", helpers: [] });
		expect(side.stats.top).toBe(120);
	});

	it("leaves a side empty when its last vehicle goes", () => {
		const { side, empty } = dropFromSide(chase().sides.b, ["bike", "r1"]);
		expect(empty).toBe(true);
		expect(side).toMatchObject({ vehicles: [], vehicle: "", roller: "" });
	});

	it("leaves a side on foot empty when its last runner goes, and passes the roll on before that", () => {
		const runners = { actors: ["kim", "lee"], roller: "kim", helpers: ["lee"], stats: { top: null } };
		const first = dropFromSide(runners, ["kim"]);
		expect(first.empty).toBe(false);
		expect(first.side).toMatchObject({ roller: "lee", helpers: [], actors: ["lee"] });
		expect(dropFromSide(first.side, ["lee"]).empty).toBe(true);
	});

	it("changes nothing for someone it doesn't hold", () => {
		const { removed, empty } = dropFromSide(chase().sides.b, ["car1"]);
		expect(removed).toEqual([]);
		expect(empty).toBe(false);
	});
});

describe("Ship against Ship (Table 6.2 **)", () => {
	it("is every vehicle on both sides a ship", () => {
		const ships = chase();
		ships.sides.a.stats = { ...ships.sides.a.stats, chaseClass: "ship", classes: ["ship", "ship"] };
		ships.sides.b.stats = { ...ships.sides.b.stats, chaseClass: "ship", classes: ["ship"] };
		expect(shipsOnly(ships)).toBe(true);
		ships.sides.a.stats.classes = ["ship", "submarine"];
		expect(shipsOnly(ships)).toBe(false);
		expect(shipsOnly(chase())).toBe(false);
	});

	it("takes 2 minutes a round, set as the chase begins", () => {
		expect(roundLength(chase({ setup: { room: "open", ships: true } }))).toBe(120);
		expect(roundLength(chase())).toBe(6);
	});
});

describe("a chain's groups that aren't one pair (p366)", () => {
	it("stand each pair's distance behind the group they chase", () => {
		// The Prey, a hunter 100 ft. behind it, and a second hunter 60 ft. behind the first.
		const feet = [100, 60];
		expect(groupGap("chain", feet, { order: 1, role: "predator" }, { order: 0, role: "prey" })).toBe(160);
		expect(groupGap("chain", feet, { order: 0, role: "prey" }, { order: 1, role: "predator" })).toBe(160);
		expect(groupGap("chain", feet, { order: 1, role: "prey" }, { order: 0, role: "predator" }), "one hunter, seen from both its pairs").toBe(0);
	});

	it("stand several hunters each their own distance behind the Prey", () => {
		expect(groupGap("hunters", [100, 40], { order: 0, role: "predator" }, { order: 1, role: "predator" })).toBe(60);
	});
});
