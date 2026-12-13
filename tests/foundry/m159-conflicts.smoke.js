/**
 * M159: the other conflicts against the book. A hack from one of the system's own terminals works at its Power Rating
 * less 2 (p374); a won system is held from its owner (p376); Seize Control's device stands until the next reveal
 * (p375); an interrogation's money offer reads its doublings off the Prey's bribe minimum (Table 6.11 ††); a manhunt's
 * escaped Prey can't be found again this scene (p388); and a seduction's end gives an agent Prey a personal shift
 * (p460).
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M159).
 */
import { bribeFloor, conflictAction, getConflict, sideStrategies } from "../../module/actions/conflict.js";
import { endScene } from "../../module/actions/scene.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import { SLOW, loc, setting } from "./helpers.js";

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** An Electronic gear pick. */
const electronic = (name, system = {}) => ({ name, type: "gear", system: { category: "E", caliber: 1, ...system } });

/** A side of characters, by actor. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });

/** Start a conflict on the GC's client. */
const start = (type, a, b) => game.system.api.startConflict({ type, name: `M159 ${type}`, sides: { a, b } });

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

const effectsOf = (kind) => setting("intel").effects.filter((effect) => effect.kind === kind);

describe("m159-conflicts", () => {
	it("a hack from one of the system's terminals works at its Power Rating less 2, and a won system is held from its owner", async () => {
		const hacker = await makeActor("agent", { name: "M159 hacker" });
		await own(hacker, electronic("Computer, laptop", { powerRating: "3" }));
		const owner = await makeActor("agent", { name: "M159 owner" });
		const desktop = await own(owner, electronic("Computer, desktop", { powerRating: "8" }));
		const { id } = await start("hacking", side(hacker), side(owner));
		await conflictAction("patch", { id, path: "sides.b.computer", value: desktop.uuid });
		await until(id, (conflict) => conflict.sides.b.stats.computer === 8, "the defender's computer");
		expect(getConflict(id).sides.a.stats.computer, "the laptop").toBe(3);

		stage("Internal Access at a terminal (p374)");
		await conflictAction("patch", { id, path: "setup.access", value: "internal" });
		await conflictAction("patch", { id, path: "setup.terminal", value: true });
		await until(id, (conflict) => conflict.sides.a.stats.computer === 6, "the terminal's 8 − 2");
		await conflictAction("patch", { id, path: "setup.terminal", value: false });
		await until(id, (conflict) => conflict.sides.a.stats.computer === 3, "back to the laptop");

		stage("Seize Control's device, until the next reveal (p375)");
		await conflictAction("seizeDevice", { id, side: "a", device: "Lobby camera" });
		const seized = await until(id, (conflict) => conflict.sides.a.seized?.length === 1, "the device seized");
		expect(seized.sides.a.seized[0]).toEqual({ name: "Lobby camera", round: seized.round });

		stage("a won system is held from its owner (p376)");
		await conflictAction("end", { id, winner: "a" });
		await waitFor(() => effectsOf("control").some((effect) => effect.computer === desktop.uuid), { message: "the hacker's control" });
		const sheet = await renderSheet(desktop);
		await waitFor(() => sheet.element?.textContent.includes(loc("spycraft.coreCommand.heldLine", { name: getConflict(id).sides.a.label })), {
			message: "the sheet names who holds it"
		});
		await sheet.close();
	}, SLOW);

	it("a hacker with no computer has Power Rating 0, and with Internal Access works at a terminal (p373–374; F-047)", async () => {
		const hacker = await makeActor("agent", { name: "M159 bare hacker" });
		const sysop = await makeActor("agent", { name: "M159 bare sysop" });
		const { id } = await start("hacking", side(hacker), side(sysop));
		const bare = await until(id, (conflict) => conflict.sides.a.stats.computer === 0 && conflict.sides.b.stats.computer === 0, "both at Power Rating 0");
		// 'L337 Moves needs Power Rating 7+ (Table 6.7, p374): closed, not "can't be checked".
		const leet = sideStrategies(bare, "a").find((entry) => entry.strategy.key === "l337Moves");
		expect(leet?.met, "'L337 Moves closed").toBe(false);

		stage("Internal Access with no computer of their own: the system's terminal");
		const desktop = await own(sysop, electronic("Computer, desktop", { powerRating: "6" }));
		await conflictAction("patch", { id, path: "sides.b.computer", value: desktop.uuid });
		await until(id, (conflict) => conflict.sides.b.stats.computer === 6, "the defender's computer");
		await conflictAction("patch", { id, path: "setup.access", value: "internal" });
		await until(id, (conflict) => conflict.sides.a.stats.computer === 4, "the terminal's 6 − 2");
	}, SLOW);

	it("a computer's purge waits on the game clock, and the GC may finish it now", async () => {
		const owner = await makeActor("agent", { name: "M159 sysop" });
		const rig = await own(owner, electronic("Computer, desktop", { powerRating: "4" }));
		await rig.update({ "system.foreign": [{ name: "Back door kit", power: 6, kind: "", by: "", running: false }] });
		await rig.setFlag(SYSTEM_ID, "pendingCommands", [{ id: "job", command: "purge", due: game.time.worldTime + 3600, label: "a system purge" }]);
		const sheet = await renderSheet(rig);
		const finish = await waitFor(() => sheet.element?.querySelector("[data-play=finishCommands]"), { message: "the Finish now button" });
		finish.click();
		await waitFor(() => !rig.system.foreign.length && !(rig.getFlag(SYSTEM_ID, "pendingCommands") ?? []).length, { message: "the purge finished" });
		await sheet.close();
	}, SLOW);

	it("an interrogation's money offer reads its doublings off the Prey's bribe minimum (Table 6.11 ††)", async () => {
		const cop = await makeActor("agent", { name: "M159 cop" });
		const suspect = await makeActor("npc", { name: "M159 suspect" });
		const { id } = await start("interrogation", side(cop), side(suspect));
		await conflictAction("patch", { id, path: "setup.incentives.money", value: true });
		const minimum = bribeFloor(getConflict(id));
		expect(minimum).toBeGreaterThan(0);
		await conflictAction("patch", { id, path: "setup.moneyOffer", value: minimum * 4 });
		await until(id, (conflict) => conflict.setup.moneyDoublings === 2 && !conflict.setup.moneyShort, "two doublings");
		await conflictAction("patch", { id, path: "setup.moneyOffer", value: minimum - 1 });
		await until(id, (conflict) => conflict.setup.moneyShort, "short of the minimum");
		await conflictAction("end", { id, winner: "none" });
	}, SLOW);

	it("a manhunt's escaped Prey can't be found again this scene (p388)", async () => {
		const hunter = await makeActor("agent", { name: "M159 hunter" });
		const other = await makeActor("agent", { name: "M159 second hunter" });
		const runner = await makeActor("npc", { name: "M159 runner" });
		const first = await start("manhunt", side(hunter), side(runner));
		await conflictAction("end", { id: first.id, winner: "b" });
		await waitFor(() => effectsOf("barred").some((effect) => effect.scene != null), { message: "the scene's bar" });
		const again = await start("manhunt", side(other), side(runner));
		expect(again?.id, "anyone's manhunt of the runner this scene").toBeFalsy();
		await endScene();
		await waitFor(() => !effectsOf("barred").some((effect) => effect.scene != null), { message: "the bar lapses" });
		const later = await start("manhunt", side(other), side(runner));
		expect(later?.id, "a new scene").toBeTruthy();
		await conflictAction("end", { id: later.id, winner: "none" });
	}, SLOW);

	it("a seduction's end gives an agent Prey a personal shift in place of a disposition (p460)", async () => {
		const seducer = await makeActor("npc", { name: "M159 seducer" });
		const mark = await makeActor("agent", { name: "M159 mark" });
		const { id } = await start("seduction", side(seducer), side(mark));
		await conflictAction("end", { id, winner: "a" });
		const ended = await until(id, (conflict) => conflict.status === "ended", "the seduction's end");
		const personal = (ended.changes ?? []).filter((entry) => entry.kind === "personal");
		expect(personal.map((entry) => [entry.actor, entry.toward, entry.steps])).toEqual([[mark.uuid, seducer.uuid, 1]]);
	}, SLOW);
});
