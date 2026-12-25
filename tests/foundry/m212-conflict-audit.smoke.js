/**
 * M212: the Dramatic Conflicts audit's fixes on the GC's client. A flat side's natural 20 counts only once the GC pays
 * for it; a Predator's chase win traps the Prey's vehicle for the scene; a favor outlasts its seduction; a GC's
 * publicity edit calls a manhunt off at once; a mismatched chase refuses rounds; a hack reads the software its
 * computer runs.
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M212).
 */
import { conflictAction, getConflict } from "../../module/actions/conflict.js";
import { save } from "../../module/actions/conflict/run.js";
import { accelerateVehicle, isTrapped } from "../../module/actions/vehicles.js";
import { SETTINGS, getSetting, setSetting } from "../../module/settings.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { SLOW, boughtAttributes } from "./helpers.js";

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

/** Change a stored conflict as a handler would, on the GC's client. */
async function rewrite(id, change) {
	const conflict = getConflict(id);
	change(conflict);
	await save(conflict);
	return conflict;
}

const FLAT = (label) => ({ actors: [], bonus: 0, label });

describe("m212-conflict-audit", () => {
	it("a flat side's natural 20 is a critical only once the GC spends a die on it (p98, p365)", async () => {
		const { id } = await started({ type: "seduction", name: "M212 flat threat", sides: { a: FLAT("Flat A"), b: FLAT("Flat B") } });
		await rewrite(id, (conflict) => {
			conflict.step = "roll";
			conflict.flat.a = { result: 25, bonus: 5, natural: 20, threat: true, error: false, critical: false, criticalFailure: false, success: null };
		});
		const before = getSetting(SETTINGS.gcActionDice);
		await setSetting(SETTINGS.gcActionDice, 2);
		try {
			await conflictAction("flatActivate", { id, side: "a", kind: "threat" });
			const paid = await waitFor(() => getConflict(id)?.flat.a.critical && getConflict(id), { message: "the threat activated" });
			expect(paid.flat.a.critical).toBe(true);
			expect(getSetting(SETTINGS.gcActionDice), "1 GC die spent").toBe(1);
			// Once.
			await conflictAction("flatActivate", { id, side: "a", kind: "threat" });
			expect(getSetting(SETTINGS.gcActionDice)).toBe(1);
		} finally {
			await setSetting(SETTINGS.gcActionDice, before);
		}
	}, SLOW);

	it("a Predator's chase win leaves the Prey's vehicle unable to move this scene (p369)", async () => {
		const driver = await makeActor("agent", { name: "M212 Prey driver", system: { attributes: boughtAttributes({ str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 }) } });
		const car = await makeActor("vehicle", {
			name: "M212 Prey car", system: { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G", driver: driver.uuid }
		});
		const hunter = await makeActor("agent", { name: "M212 hunter" });
		const { id, until } = await started({ type: "chase", name: "M212 trapped", sides: { a: { actors: [hunter.uuid] }, b: { actors: [car.uuid] } } });
		await conflictAction("end", { id, winner: "a" });
		await until((conflict) => conflict.status === "ended", "the Predator's win");
		await waitFor(() => isTrapped(car), { message: "the Prey's car trapped" });
		expect(car.system.moving).toBe(false);
		stage("it won't speed up");
		await accelerateVehicle(car);
		expect(car.system.moving, "still stopped").toBe(false);
	}, SLOW);

	it("a favor still owed may be called in after the seduction, with no Lead to move (p389, p492)", async () => {
		const { id, until } = await started({ type: "seduction", name: "M212 favor", sides: { a: FLAT("Seducer"), b: FLAT("Mark") } });
		await rewrite(id, (conflict) => {
			conflict.sides.a.favors = [{ penalty: -6, round: 1 }];
		});
		await conflictAction("end", { id, winner: "none" });
		const ended = await until((conflict) => conflict.status === "ended", "halted");
		const lead = ended.lead;
		await conflictAction("demandFavor", { id, side: "a" });
		const called = await until((conflict) => !(conflict.sides.a.favors ?? []).length, "the favor called in");
		expect(called.lead).toBe(lead);
		expect(called.status).toBe("ended");
	}, SLOW);

	it("a GC's publicity edit at the limit calls the manhunt off at once (p384)", async () => {
		const { id, until } = await started({ type: "manhunt", name: "M212 publicity", sides: { a: FLAT("Hunters"), b: FLAT("Fox") } });
		// Started: the first reveal sets the start Lead; a hunt under way reads the limit on each edit.
		await rewrite(id, (conflict) => {
			conflict.startLead = conflict.lead;
			conflict.setup.authority = "conspiracy";
		});
		await conflictAction("patch", { id, path: "setup.publicity", value: 3 });
		const off = await until((conflict) => conflict.status === "ended", "called off");
		expect(off.winner).toBe(off.predator === "a" ? "b" : "a");
	}, SLOW);

	it("a mismatched chase is settled with its single check, not revealed in rounds (p366)", async () => {
		const runner = await makeActor("agent", { name: "M212 runner" });
		const pilot = await makeActor("agent", { name: "M212 pilot" });
		const jet = await makeActor("vehicle", {
			name: "M212 jet", system: { vehicleType: "performanceAircraft", size: "L", mph: "400/900", accelerationTurning: "6/4", defenseSave: "10/+5", rangeFuel: "5/G", driver: pilot.uuid }
		});
		const { id } = await started({ type: "chase", name: "M212 mismatched", sides: { a: { actors: [jet.uuid] }, b: { actors: [runner.uuid] } } });
		await rewrite(id, (conflict) => {
			conflict.picked = { a: true, b: true };
		});
		const answer = await conflictAction("reveal", { id });
		expect(answer?.warning).toBe("spycraft.conflict.mismatchedSingle");
		expect(getConflict(id).step).toBe("choose");
	}, SLOW);

	it("a hack reads the Trace and Security software its computers run (p279, p374)", async () => {
		const hacker = await makeActor("agent", { name: "M212 hacker" });
		const sysop = await makeActor("agent", { name: "M212 sys-op" });
		const kit = async (actor, programs) => {
			const [computer] = await actor.createEmbeddedDocuments("Item", [{ name: "Computer, Laptop", type: "gear", system: { powerRating: "6" } }]);
			await actor.createEmbeddedDocuments("Item", programs.map(([name, rating]) => ({ name, type: "gear", system: { powerRating: String(rating), runsOn: computer.id } })));
			return computer;
		};
		await kit(hacker, [["Software, Trace", 5]]);
		await kit(sysop, [["Software, Security", 7]]);
		const { id } = await started({ type: "hacking", name: "M212 software", sides: { a: { actors: [hacker.uuid] }, b: { actors: [sysop.uuid] } } });
		const conflict = getConflict(id);
		const invader = conflict.sides[conflict.predator];
		const defender = conflict.sides[conflict.predator === "a" ? "b" : "a"];
		expect(invader.software.trace, "the hacker's Trace software").toBe(5);
		expect(defender.software.security, "the sys-op's Security software").toBe(7);
		expect(conflict.lead, "the system's Security Power Rating sets the start").toBe(7);
	}, SLOW);
});
