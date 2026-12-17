/**
 * M162: the record, undo and teaching. A round's record in the conflict's history and the strip under the board that
 * opens it; the GC's nudge of the Lead logged; the Lead bar's arrow; Undo last step for reveal,
 * resolve, the Advantages and next round, refused across an ending; the ending card's story; the guide's "?"; Enter
 * taking the step's main action; and an agent's Strategies from their sheet.
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M162).
 */
import { conflictAction, getConflict, sideAdvantages, sideStrategies, undoFor } from "../../module/actions/conflict.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { click, setSetting, setting } from "./helpers.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;

/** The tracker, open on a conflict, once the selector is drawn. */
async function tracker(id, selector = ".spycraft-conflict__stage") {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
	}, { message: selector });
}

/** Wait on a conflict's stored state. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message, timeout: 15_000 });

/** Both flat sides pick the first Strategy open to them. */
async function pickBoth(id) {
	for (const side of ["a", "b"]) {
		const option = sideStrategies(getConflict(id), side).find((entry) => entry.met !== false);
		await conflictAction("pick", { id, side, strategy: option.strategy.key });
	}
	return until(id, (conflict) => conflict.picked.a && conflict.picked.b, "both picks");
}

/** Play a round of two flat sides to its Advantages, which the winner takes as 1 of the first offered. */
async function playRound(id) {
	await pickBoth(id);
	await conflictAction("reveal", { id });
	await until(id, (conflict) => conflict.step === "roll", "the reveal");
	for (const side of ["a", "b"]) await conflictAction("flatRoll", { id, side });
	const rolled = await until(id, (conflict) => conflict.flat.a && conflict.flat.b, "both flat rolls");
	if (rolled.flat.a.result === rolled.flat.b.result) await conflictAction("rollOff", { id });
	await conflictAction("resolve", { id });
	const resolved = await until(id, (conflict) => conflict.step !== "roll", "the resolve");
	if (resolved.step !== "advantages") return resolved;
	const [key] = sideAdvantages(resolved, resolved.outcome.winner);
	await conflictAction("advantages", { id, choices: { [key]: Math.min(1, resolved.outcome.advantages) } });
	return until(id, (conflict) => conflict.step !== "advantages", "the Advantages");
}

describe("m162-record", () => {
	it("a round goes in the history, the strip opens it, and a nudge is logged", async () => {
		await setSetting("conflictAutoAdvance", false);
		const answer = await game.system.api.startConflict({ type: "seduction", name: "M162 record", sides: { a: { actors: [], label: "M162 charmer" }, b: { actors: [], label: "M162 mark" } } });
		const id = answer.id;

		stage("round 1 played: its record and the Lead's arrow");
		const after = await playRound(id);
		expect(after.history?.length, "one round recorded").toBe(1);
		const [record] = after.history;
		expect(record.kind).toBe("round");
		expect(record.strategies.a && record.strategies.b, "the Strategies").toBeTruthy();
		expect(record.from, "the Lead at the reveal").toBe(after.startLead);
		let app = await tracker(id, ".spycraft-conflict__record [data-action=showRecord]");
		await click(app, ".spycraft-conflict__record [data-action=showRecord][data-index='0']");
		app = await tracker(id, ".spycraft-conflict__record-shown");
		expect(app.element.querySelector(".spycraft-conflict__record-shown").textContent, "the round's words").toContain("1");
		if (after.lead !== after.startLead) expect(app.element.querySelector(".spycraft-conflict__arrow"), "the Lead's arrow").toBeTruthy();

		stage("the GC's nudge");
		await conflictAction("patch", { id, path: "lead", value: Math.min(9, getConflict(id).lead + 1) });
		const nudged = await until(id, (conflict) => conflict.history.some((entry) => entry.kind === "nudge"), "the nudge logged");
		// The harness has no toMatchObject.
		const { kind, round } = nudged.history.at(-1);
		expect({ kind, round }).toEqual({ kind: "nudge", round: 1 });

		stage("the Lead's tile slides, and a redraw goes on with it");
		const board = () => app.element.querySelector(".spycraft-conflict__leadbar");
		const tile = () => board().querySelector(".spycraft-conflict__cell--here");
		const middle = ({ left, right }) => (left + right) / 2;
		const lead = getConflict(id).lead;
		await waitFor(() => Number(tile()?.textContent) === lead && !tile().getAnimations().length, { message: "the nudge's slide ended" });
		const next = lead >= 5 ? lead - 3 : lead + 3;
		await conflictAction("patch", { id, path: "lead", value: next });
		const [motion] = await waitFor(() => {
			const motions = Number(tile()?.textContent) === next ? tile().getAnimations() : [];
			return motions.length ? motions : null;
		}, { message: "the tile sliding" });
		expect(board().querySelector(".spycraft-conflict__arrow").getAnimations().length, "the arrow grows with it").toBe(1);
		motion.pause();
		motion.currentTime = 0;
		const home = middle(board().querySelectorAll(".spycraft-conflict__track > li")[lead].getBoundingClientRect());
		expect(Math.abs(middle(tile().getBoundingClientRect()) - home) <= 3, "it sets out from the cell it left").toBe(true);
		await app.render({ parts: ["board"] });
		// On a slow machine the slide may be over by now, which leaves the tile at rest.
		const [resumed] = tile().getAnimations();
		if (resumed) expect(resumed.currentTime > 0, "the redraw goes on with the slide").toBe(true);
		await waitFor(() => !tile().getAnimations().length, { message: "the tile at rest" });
		await app.render({ parts: ["board"] });
		expect(tile().getAnimations().length, "no slide without a move").toBe(0);
		await conflictAction("delete", { id });
	});

	it("Undo last step takes back each step, and is refused across an ending", async () => {
		await setSetting("conflictAutoAdvance", false);
		const answer = await game.system.api.startConflict({ type: "seduction", name: "M162 undo", sides: { a: { actors: [], label: "M162 undo a" }, b: { actors: [], label: "M162 undo b" } } });
		const id = answer.id;
		await pickBoth(id);

		stage("undo the reveal: back to Choose with both picks kept");
		await conflictAction("reveal", { id });
		await until(id, (conflict) => conflict.step === "roll", "the reveal");
		expect(undoFor(id).refusal, "the reveal can be taken back").toBe("");
		let app = await tracker(id, "[data-action=undo]");
		answerDialog((_dialog, element) => {
			expect(element.querySelector("ul")?.textContent ?? "", "the leftovers list the chat card").toContain("chat");
			return "yes";
		});
		await click(app, "[data-action=undo]");
		const back = await until(id, (conflict) => conflict.step === "choose", "back to Choose");
		expect(back.picked.a && back.picked.b, "both picks kept").toBeTruthy();
		await conflictAction("reveal", { id });
		await until(id, (conflict) => conflict.step === "roll", "the reveal again");

		stage("undo the resolve: the rolls stand, the winner goes");
		for (const side of ["a", "b"]) await conflictAction("flatRoll", { id, side });
		const rolled = await until(id, (conflict) => conflict.flat.a && conflict.flat.b, "both flat rolls");
		if (rolled.flat.a.result === rolled.flat.b.result) await conflictAction("rollOff", { id });
		await conflictAction("resolve", { id });
		await until(id, (conflict) => conflict.step !== "roll", "the resolve");
		answerDialog(() => "yes");
		await conflictAction("undo", { id });
		const unresolved = await until(id, (conflict) => conflict.step === "roll", "back to Roll");
		expect(unresolved.outcome, "no winner").toBe(null);
		expect(unresolved.flat.a, "the roll stands").toBeTruthy();

		stage("one step deep: nothing more to take back");
		expect(undoFor(id).entry, "nothing kept").toBe(null);

		stage("refused across an ending");
		await conflictAction("resolve", { id });
		await until(id, (conflict) => conflict.step !== "roll", "the resolve again");
		await conflictAction("end", { id, winner: "a" });
		await until(id, (conflict) => conflict.status === "ended", "the end");
		expect(undoFor(id).refusal, "refused once ended").toBe("ended");
		app = await tracker(id);
		expect(app.element.querySelector("[data-action=undo]"), "no Undo on an ended conflict").toBe(null);

		stage("the ending card's story");
		const card = game.messages.contents.findLast((message) => message.flags?.[SYSTEM_ID]?.conflictCard?.id === id && !message.flags[SYSTEM_ID].conflictCard.round);
		expect(card?.content ?? "", "the story's heading").toContain(game.i18n.localize("spycraft.conflict.record.story"));
		await conflictAction("delete", { id });
	});

	// F-053: a step that deals stress is one the GC can take back, as a Lead Advantage is.
	it("Undo last step is offered after Stress Advantages (F-053)", async () => {
		await setSetting("conflictAutoAdvance", false);
		// Special, so the stress lands on its track: a standard NPC makes a Damage save against it instead (p334).
		const prisoner = await makeActor("npc", { name: "M162 prisoner", system: { category: "special" } });
		const answer = await game.system.api.startConflict({
			type: "interrogation", name: "M162 stress undo", sides: { a: { actors: [], label: "M162 cop" }, b: { actors: [prisoner.uuid] } }
		});
		const id = answer.id;
		for (const side of ["a", "b"]) await conflictAction("pick", { id, side, strategy: "waitingGame" });
		await until(id, (conflict) => conflict.picked.a && conflict.picked.b, "both picks");
		await conflictAction("reveal", { id });
		await until(id, (conflict) => conflict.step === "roll", "the reveal");
		// The round's winner, as a resolve would set it: the cop by 4, with 1 Advantage.
		// Conflicts live in the world store (module/world-store.js), read through the settings helper.
		const all = foundry.utils.deepClone(setting("conflicts"));
		all[id] = { ...all[id], step: "advantages", outcome: { winner: "a", margin: 4, advantages: 1, shift: 0, ruined: [] } };
		await setSetting("conflicts", all);
		const ready = await until(id, (conflict) => conflict.step === "advantages", "the Advantages step");
		expect(sideAdvantages(ready, "a"), "Waiting Game's Stress").toContain("stress");
		const before = prisoner.system.stress ?? 0;
		await conflictAction("advantages", { id, choices: { stress: 1 } });
		await until(id, (conflict) => conflict.step !== "advantages", "the Advantages");
		await waitFor(() => (prisoner.system.stress ?? 0) > before || prisoner.statuses.size, { message: "the stress on the prisoner" });
		const { entry, refusal } = undoFor(id);
		expect(refusal, "the Stress Advantages can be taken back").toBe("");
		expect(entry?.left ?? [], "the stress listed as left").toContain("stress");
		const app = await tracker(id, "[data-action=undo]");
		expect(app.element.querySelector("[data-action=undo]"), "the board's Undo").toBeTruthy();
		await conflictAction("delete", { id });
	});

	it("Enter takes the step's main action, the guide's ? opens its page, and Intel the Intel window", async () => {
		await setSetting("conflictAutoAdvance", false);
		const answer = await game.system.api.startConflict({ type: "seduction", name: "M162 keys", sides: { a: { actors: [], label: "M162 keys a" }, b: { actors: [], label: "M162 keys b" } } });
		const id = answer.id;
		await pickBoth(id);
		const app = await tracker(id, "[data-action=reveal][data-main]");
		app.element.querySelector(".spycraft-conflict__board").focus?.();
		app.element.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		await until(id, (conflict) => conflict.step === "roll", "Enter revealed");

		stage("the ? opens the GC's Guide on Dramatic Conflicts");
		await click(app, "[data-action=conflictHelp]");
		await waitFor(() => [...foundry.applications.instances.values()].find((window) => window.document?.name === "GC's Guide" && window.rendered), { message: "the GC's Guide" });

		stage("the board's Intel button opens the Intel window (F-048)");
		await click(app, "[data-action=openIntel]");
		const intel = await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-intel`)?.rendered && foundry.applications.instances.get(`${SYSTEM_ID}-intel`), { message: "the Intel window" });
		await intel.close({ animate: false });
		const toolkit = await game.system.api.openGmToolkit("intel");
		await click(toolkit, ".tab[data-tab=intel] [data-action=openIntel]");
		await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-intel`)?.rendered, { message: "the Intel window from Game Control" });
		await foundry.applications.instances.get(`${SYSTEM_ID}-intel`).close({ animate: false });
		await toolkit.close({ animate: false });
		await conflictAction("delete", { id });
	});

	it("an agent's Strategies from their sheet", async () => {
		const agent = await makeActor("agent", { name: "M162 practice" });
		const sheet = await agent.sheet.render({ force: true });
		await click(sheet, "[data-action=strategies]");
		const hand = await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-strategies-${agent.id}`)?.element?.querySelector(".spycraft-strategy-card"), { message: "the hand" });
		expect(hand, "a card").toBeTruthy();
		const app = foundry.applications.instances.get(`${SYSTEM_ID}-strategies-${agent.id}`);
		const type = app.element.querySelector("[data-choice=type]");
		type.value = "hacking";
		type.dispatchEvent(new Event("change"));
		await waitFor(() => app.element.querySelector("[data-choice=type]")?.value === "hacking" && !app.element.querySelector("[data-choice=vehicle]"), { message: "a hack's hand, with no vehicle" });
		await app.close({ animate: false });
		await sheet.close({ animate: false });
	});

	it("an agent's Strategies open on the vehicle they drive, not on foot (F-046)", async () => {
		const { StrategyHand } = await import("../../module/apps/StrategyHand.js");
		const agent = await makeActor("agent", { name: "Smoke Rider" });
		const bike = await makeActor("vehicle", { name: "Smoke motorcycle", system: { vehicleType: "personalGround", driver: agent.uuid } });
		await StrategyHand.show(agent);
		const hand = await waitFor(() => {
			const window = foundry.applications.instances.get(`${SYSTEM_ID}-strategies-${agent.id}`);
			return window?.rendered && window.element.querySelector("select[data-choice=vehicle]") ? window : null;
		}, { message: "the agent's Strategies" });
		expect(hand.element.querySelector("select[data-choice=vehicle]").value).toBe(bike.uuid);
		await hand.close({ animate: false });
	});
});
