/**
 * M158: chases against the book. A car shot at from another car counts that car's Ratings (p291), and everyone in a
 * chase is moving (Table 6.1); a side holds two cars, each burning fuel with its own driver (p365–369); a Rating
 * follows its vehicle unless the GC typed it; a crash takes a car out, and the last one out ends the chase (p367); and
 * a chase of ships has 2-minute rounds (Table 6.2 **).
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M158).
 */
import { chaseMotion, chaseOperators, conflictAction, getConflict } from "../../module/actions/conflict.js";
import { defenseAgainst } from "../../module/actions/attack.js";
import { crashVehicle } from "../../module/actions/vehicles.js";
import { footRatings } from "../../module/rules/conflicts.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { SLOW, boughtAttributes } from "./helpers.js";

/**
 * A car or a bike with its driver, who has Dex 16 (+3).
 * @param {string} name
 * @param {object} system The vehicle's columns.
 */
async function driven(name, system) {
	const driver = await makeActor("agent", { name: `${name} driver`, system: { attributes: boughtAttributes({ str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 }) } });
	const vehicle = await makeActor("vehicle", { name, system: { defenseSave: "10/+5", rangeFuel: "5/G", ...system, driver: driver.uuid } });
	return { driver, vehicle };
}

const SEDAN = { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3" };
const BIKE = { vehicleType: "personalGround", size: "S", mph: "60/140", accelerationTurning: "5/5" };

/**
 * A conflict started on the GC's client, and a way to wait on its stored state.
 * @param {object} input As startConflict's.
 */
async function started(input) {
	const answer = await game.system.api.startConflict(input);
	const id = answer.id;
	const until = (predicate, message) => waitFor(() => {
		const conflict = getConflict(id);
		return conflict && predicate(conflict) ? conflict : null;
	}, { message });
	return { id, until };
}

describe("m158-chases", () => {
	it("a car shot at from another counts that car's Ratings, and a chase keeps it moving", async () => {
		const one = await driven("M158 sedan", SEDAN);
		const bike = await driven("M158 bike", BIKE);
		const walker = await makeActor("agent", { name: "M158 walker" });

		stage("Ratings against a car (p291)");
		const fromCar = defenseAgainst(bike.vehicle, { attacker: one.driver });
		const fromFoot = defenseAgainst(bike.vehicle, { attacker: walker });
		const attributes = walker.system.attributes;
		const foot = footRatings(attributes.str.mod, attributes.dex.mod);
		const footRaise = Math.max(0, 5 - foot.acceleration) + Math.max(0, 5 - foot.turning);
		expect(fromFoot - fromCar, "the sedan's 3/3 against the bike's 5/5").toBe(footRaise - 4);

		stage("everyone in a chase is moving (Table 6.1)");
		expect(bike.vehicle.system.moving).toBe(false);
		const { id } = await started({ type: "chase", name: "M158 moving", sides: { a: { actors: [one.vehicle.uuid] }, b: { actors: [bike.vehicle.uuid] } } });
		expect(chaseMotion(bike.vehicle)?.mph, "the chase's speed").toBeGreaterThan(0);
		expect(defenseAgainst(bike.vehicle, { attacker: one.driver }) - fromCar, "the driver's Dex").toBe(3);
		await conflictAction("end", { id, winner: "none" });
		expect(chaseMotion(bike.vehicle)).toBeNull();
	}, SLOW);

	it("a side holds two cars; each counts, follows its vehicle, and a crash takes it out", async () => {
		const one = await driven("M158 lead car", SEDAN);
		const two = await driven("M158 second car", { ...SEDAN, mph: "60/150" });
		const bike = await driven("M158 runaway bike", BIKE);
		const { id, until } = await started({
			type: "chase", name: "M158 two cars",
			sides: { a: { actors: [one.vehicle.uuid, two.vehicle.uuid] }, b: { actors: [bike.vehicle.uuid] } }
		});

		stage("both cars on the side");
		let conflict = getConflict(id);
		expect(conflict.sides.a.vehicles).toEqual([one.vehicle.uuid, two.vehicle.uuid]);
		expect(conflict.sides.a.drivers).toEqual([one.driver.uuid, two.driver.uuid]);
		expect(conflict.sides.a.roller, "the leader's driver rolls").toBe(one.driver.uuid);
		expect(conflict.sides.a.helpers).toContain(two.driver.uuid);
		expect(conflict.sides.a.stats.tops).toEqual([100, 150]);
		const combat = await CONFIG.Combat.documentClass.create({});
		await conflictAction("patch", { id, path: "combat", value: combat.id });
		expect([...chaseOperators(combat)].sort()).toEqual([one.driver.uuid, two.driver.uuid, bike.driver.uuid].sort());
		await conflictAction("patch", { id, path: "combat", value: "" });
		await combat.delete();

		stage("the leader's Ratings follow it, unless typed");
		await one.vehicle.update({ "system.accelerationTurning": "4/3" });
		await until((entry) => entry.sides.a.stats.acceleration === 4, "the new Acceleration read");
		await conflictAction("patch", { id, path: "sides.a.stats.acceleration", value: 1 });
		await one.vehicle.update({ "system.accelerationTurning": "5/3" });
		await new Promise((resolve) => setTimeout(resolve, 400));
		conflict = getConflict(id);
		expect(conflict.sides.a.stats.acceleration, "the GC's number stands").toBe(1);
		expect(conflict.sides.a.typed.acceleration).toBe(true);
		await conflictAction("useDocument", { id, path: "sides.a.stats.acceleration" });
		expect(getConflict(id).sides.a.stats.acceleration).toBe(5);

		stage("a crash takes the lead car out, and the second leads");
		await crashVehicle(one.vehicle, { mph: 50, reason: "smoke" });
		conflict = await until((entry) => entry.sides.a.vehicles.length === 1, "the lead car out");
		expect(conflict.sides.a.vehicle).toBe(two.vehicle.uuid);
		expect(conflict.sides.a.roller).toBe(two.driver.uuid);
		expect(conflict.status).toBe("active");

		stage("the last car out ends the chase");
		await crashVehicle(two.vehicle, { mph: 50, reason: "smoke" });
		conflict = await until((entry) => entry.status === "ended", "the chase ended");
		expect(conflict.winner, "the bike got away").toBe("b");
	}, SLOW);

	it("ships against ships take 2 minutes a round (Table 6.2 **)", async () => {
		const ship = { vehicleType: "ship", size: "C", mph: "20/30", accelerationTurning: "0/0" };
		const one = await driven("M158 frigate", ship);
		const two = await driven("M158 cutter", ship);
		const { id } = await started({ type: "chase", name: "M158 ships", sides: { a: { actors: [one.vehicle.uuid] }, b: { actors: [two.vehicle.uuid] } } });
		const conflict = getConflict(id);
		expect(conflict.setup.ships).toBe(true);
		expect(conflict.duration).toBe(120);
		await conflictAction("end", { id, winner: "none" });
	}, SLOW);
});
