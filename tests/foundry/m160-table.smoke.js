/**
 * M160: the round at the table. A round that reveals and resolves by itself after a count the GC can stop; the
 * Advantage picker keeping its counts through a render and asking once for fewer than earned; a helper sitting a round
 * out; the changes waiting at the round's end; a hand's round totals, filters and the GC's picks for an NPC side; the
 * winner's player asking for an ending the GC confirms, or passing; and one card a round with "Open the conflict".
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M160).
 */
import { autoCountdown, conflictAction, getConflict, readRoll } from "../../module/actions/conflict.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { click, loc, setSetting, setting, SLOW } from "./helpers.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;

/** A conflict started on the GC's client, and a way to wait on its stored state. */
async function started(input) {
	const answer = await game.system.api.startConflict(input);
	const id = answer.id;
	const until = (predicate, message) => waitFor(() => {
		const conflict = getConflict(id);
		return conflict && predicate(conflict) ? conflict : null;
	}, { message, timeout: 15_000 });
	return { id, until };
}

/** The tracker, open on a conflict, once the selector is drawn. */
async function tracker(id, selector = ".spycraft-conflict__stage") {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
	}, { message: selector });
}

/** Write a stored conflict by hand, as the GC's client keeps it. */
async function patchStored(id, change) {
	const all = foundry.utils.deepClone(setting("conflicts"));
	change(all[id]);
	await setSetting("conflicts", all);
}

describe("m160-table", () => {
	it("a round reveals and resolves by itself, and the GC can stop the count", async () => {
		const hunter = await makeActor("agent", { name: "M160 hunter" });
		const quarry = await makeActor("agent", { name: "M160 quarry" });
		await setSetting("conflictAutoAdvance", true);
		const { id, until } = await started({ type: "manhunt", name: "M160 auto", sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } });
		let app = await tracker(id, "[data-action=npcBest][data-side=a]");

		stage("the GC's NPC picks: best, then random");
		expect(app.element.querySelector(".spycraft-strategy-card--best"), "the best cards marked").toBeTruthy();
		expect(app.element.querySelector(".spycraft-strategy-card__mod[data-tooltip]"), "a card's round total with its parts").toBeTruthy();
		await click(app, "[data-action=npcBest][data-side=a]");
		await until((conflict) => conflict.picked.a, "side a's pick");
		app = await tracker(id, "[data-action=npcRandom][data-side=b]");

		stage("the count, stopped");
		await click(app, "[data-action=npcRandom][data-side=b]");
		await until((conflict) => conflict.picked.b, "side b's pick");
		await waitFor(() => autoCountdown(getConflict(id)), { message: "the count to reveal" });
		app = await tracker(id, "[data-action=stopAuto]");
		await click(app, "[data-action=stopAuto]");
		expect(autoCountdown(getConflict(id)), "the count stopped").toBe(null);
		await new Promise((resolve) => setTimeout(resolve, 6000));
		expect(getConflict(id).step, "still waiting on Reveal").toBe("choose");

		stage("the next round's count runs out: reveal, then resolve");
		await conflictAction("reveal", { id });
		await conflictAction("flatRoll", { id, side: "a" }).catch(() => null);
		for (const side of ["a", "b"]) {
			if (!readRoll(getConflict(id), side)) await game.system.api.rollSkillCheck?.(side === "a" ? hunter : quarry, "investigation", { conflict: { id, round: getConflict(id).round, side } });
		}
		const resolved = await until((conflict) => conflict.step !== "roll", "the round to resolve by itself");
		expect(["advantages", "outside"]).toContain(resolved.step);

		stage("one card a round");
		const card = game.messages.contents.findLast((message) => message.flags?.[SYSTEM_ID]?.conflictCard?.id === id && message.flags[SYSTEM_ID].conflictCard.round === resolved.round);
		expect(card, "the round's card").toBeTruthy();
		expect(card.content).toContain(loc("spycraft.conflict.openConflict"));
	}, SLOW);

	it("the picker keeps its counts, shows a choice only with its Advantage, and asks once for fewer", async () => {
		const driver = await makeActor("agent", { name: "M160 driver" });
		const runner = await makeActor("agent", { name: "M160 runner" });
		const { id, until } = await started({ type: "chase", name: "M160 picker", sides: { a: { actors: [driver.uuid] }, b: { actors: [runner.uuid] } } });
		await patchStored(id, (conflict) => {
			conflict.step = "advantages";
			// The winner's Strategy says which Advantages it offers: Go, Go, Go! offers the Lead (p480).
			conflict.strategies = { a: "goGoGo", b: "buyTime" };
			conflict.outcome = { winner: "a", margin: 6, advantages: 3, shift: 0, ruined: [] };
		});
		let app = await tracker(id, ".spycraft-conflict__picker");
		const picker = () => app.element.querySelector(".spycraft-conflict__picker");
		const room = picker().querySelector("[data-extra=roomGrade]");
		if (room) expect(room.hidden, "the Room's grade waits on a Room").toBe(true);
		picker().querySelector("[data-action=stepAdvantage][data-key=lead][data-change='1']").click();
		expect(picker().querySelector("input[name=lead]").value).toBe("1");
		app.render({ parts: ["stage"] });
		app = await tracker(id, ".spycraft-conflict__picker");
		expect(picker().querySelector("input[name=lead]").value, "the count after a render").toBe("1");
		answerDialog(() => "yes");
		picker().querySelector("[data-action=applyAdvantages]").click();
		const applied = await until((conflict) => conflict.step !== "advantages", "the Advantages to apply");
		expect(applied.applied.choices).toEqual({ lead: 1 });
	}, SLOW);

	it("an Advantage's text has the words it opens on in bold, whatever the count", async () => {
		const driver = await makeActor("agent", { name: "M160 bold driver" });
		const runner = await makeActor("agent", { name: "M160 bold runner" });
		const { id } = await started({ type: "chase", name: "M160 bold", sides: { a: { actors: [driver.uuid] }, b: { actors: [runner.uuid] } } });
		await patchStored(id, (conflict) => {
			conflict.step = "advantages";
			conflict.strategies = { a: "goGoGo", b: "buyTime" };
			conflict.outcome = { winner: "a", margin: 6, advantages: 3, shift: 0, ruined: [] };
		});
		const app = await tracker(id, ".spycraft-conflict__picker");
		const entry = app.element.querySelector(".spycraft-conflict__advantage[data-key=crisis]");
		expect(entry, "the Crisis to choose").toBeTruthy();
		const text = entry.querySelector(".spycraft-conflict__advantage-text");
		const whole = loc("spycraft.conflict.advantageText.chase.crisis");
		const lead = whole.slice(0, whole.indexOf(": ") + 1);
		const bold = () => {
			expect(text.textContent.trim()).toBe(whole);
			expect(text.querySelector("strong")?.textContent).toBe(lead);
			expect(Number(getComputedStyle(text.querySelector("strong")).fontWeight)).toBeGreaterThan(Number(getComputedStyle(text).fontWeight));
		};
		bold();
		entry.querySelector("[data-action=stepAdvantage][data-change='1']").click();
		bold();
		const other = app.element.querySelector(".spycraft-conflict__advantage[data-key=lead] .spycraft-conflict__advantage-text");
		if (other) expect(other.querySelector("strong"), "a plain sentence stays plain").toBe(null);
	}, SLOW);

	it("a helper sits the round out, and the changes wait where the GC is looking", async () => {
		const leader = await makeActor("agent", { name: "M160 leader" });
		const helper = await makeActor("agent", { name: "M160 helper" });
		const mark = await makeActor("agent", { name: "M160 mark" });
		const { id, until } = await started({ type: "manhunt", name: "M160 helpers", sides: { a: { actors: [leader.uuid, helper.uuid] }, b: { actors: [mark.uuid] } } });
		await patchStored(id, (conflict) => {
			conflict.sides.a.roller = leader.uuid;
			conflict.sides.a.helpers = [helper.uuid];
			conflict.step = "roll";
		});
		let app = await tracker(id, `[data-action=sitOut][data-helper="${helper.uuid}"]`);
		await click(app, `[data-action=sitOut][data-helper="${helper.uuid}"]`);
		await until((conflict) => conflict.sitOut?.a?.includes(helper.uuid), "the helper sitting out");
		await tracker(id, "[data-action=sitOut][data-out='0']");

		stage("the changes waiting at the round's end");
		await patchStored(id, (conflict) => {
			conflict.step = "outside";
			conflict.changes = [{ id: "m160change", kind: "note", text: "M160: a change waiting", status: "" }];
		});
		app = await tracker(id, ".spycraft-conflict__pending");
		expect(app.element.querySelector(".spycraft-conflict__pending").textContent).toContain("M160: a change waiting");
		// Next round asks first; the harness's default answer is no.
		await click(app, "[data-action=nextRound]");
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(getConflict(id).round, "no next round without the GC's yes").toBe(1);
	}, SLOW);

	it("the winner's ending stays unsettled until a move is taken or passed", async () => {
		const agent = await makeActor("agent", { name: "M160 infiltrator" });
		const outfit = await makeActor("organization", { name: "M160 Outfit" });
		const { id, until } = await started({ type: "infiltration", name: "M160 ending", sides: { a: { actors: [agent.uuid] }, b: { actors: [outfit.uuid] } } });
		await conflictAction("end", { id, winner: "a" });
		await tracker(id, ".spycraft-conflict__unsettled");
		await conflictAction("askEnding", { id, move: "stayInside" });
		const asked = await until((conflict) => conflict.endingAsk, "the ask");
		expect(asked.endingAsk.move).toBe("stayInside");
		await conflictAction("declineEnding", { id });
		await until((conflict) => !conflict.endingAsk, "the ask turned down");
		const app = await tracker(id, "[data-action=passEnding]");
		await click(app, "[data-action=passEnding]");
		await until((conflict) => conflict.ending?.passed, "the pass");
		await waitFor(() => !foundry.applications.instances.get(TRACKER_ID)?.element?.querySelector(".spycraft-conflict__unsettled"), { message: "the tab's mark gone" });
	}, SLOW);
});
