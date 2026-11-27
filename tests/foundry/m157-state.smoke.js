/**
 * M157: a conflict's state. From the player's client: the hand holds only their side, the drawer isn't drawn, a refund
 * of reserve dice needs the spend's token, a settled or unrolled-step prompt can't be skipped, a called Strategy stands,
 * and a feat move names a rule the character has. On the GC's: End and Start Chase run once, a flat roll once, a
 * manhunt waits on its chase, the first card a side rolls counts and a deleted one frees the slot, and a deleted
 * combat lets a chase go on alone.
 *
 * Functions sent to the player's page (asPlayer) are sent as source: each imports the system's modules itself.
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M157).
 */
import { conflictAction, getConflict, readRoll, rollForSide } from "../../module/actions/conflict.js";
import { save } from "../../module/actions/conflict/run.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, messagesSince, stage, waitFor } from "./harness.js";
import { SLOW, agentWithGear, pause } from "./helpers.js";
import { asPlayer, expectPlayerClean, givePlayer } from "./player.js";

const TRACKER = `#${SYSTEM_ID}-conflicts`;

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

/** Run a conflict action from the player's page and return its answer. */
const playerAction = (action, data) => asPlayer(async ({ action: name, data: payload }) => {
	const { conflictAction: act } = await import(`/systems/${game.system.id}/module/actions/conflict.js`);
	return act(name, payload);
}, { action, data });

/** The ended cards posted for a conflict since a count of messages. */
const endedCards = (count, id) => messagesSince(count).filter((message) => message.flags?.[SYSTEM_ID]?.conflictCard?.id === id
	&& message.content.includes(game.i18n.localize("spycraft.conflict.ended")));

describe("m157-state", () => {
	it("a player's client writes only what it should", async () => {
		const agent = await agentWithGear();
		await givePlayer(agent);
		const { id } = await started({ type: "chase", name: "M157 player chase", sides: { a: { actors: [agent.uuid] }, b: { actors: [], bonus: 0, label: "Flat" } } });

		stage("the player's window");
		await waitFor(() => asPlayer((css) => Boolean(document.querySelector(css)), `${TRACKER} [data-action=pick][data-side=a]`), { message: "the player's hand" });
		expect(await asPlayer((css) => Boolean(document.querySelector(css)), `${TRACKER} [data-action=pick][data-side=b]`), "the other side's hand").toBe(false);
		expect(await asPlayer((css) => Boolean(document.querySelector(css)), `${TRACKER} .spycraft-conflict__drawer`), "the GC's drawer").toBe(false);

		stage("reserve dice: a refund needs its spend");
		await conflictAction("patch", { id, path: "sides.a.reserve", value: 2 });
		const minted = await playerAction("refundReserve", { id, side: "a", count: 5, token: "made-up" });
		expect(minted?.warning).toBe("spycraft.conflict.noRefund");
		expect(getConflict(id).sides.a.reserve).toBe(2);
		const spent = await playerAction("spendReserve", { id, side: "a", count: 1 });
		expect(spent?.spent).toBe(true);
		expect(getConflict(id).sides.a.reserve).toBe(1);
		const refunded = await playerAction("refundReserve", { id, side: "a", count: 5, token: spent.token });
		expect(refunded?.refunded, "only what was spent").toBe(1);
		expect(getConflict(id).sides.a.reserve).toBe(2);
		expect((await playerAction("refundReserve", { id, side: "a", count: 1, token: spent.token }))?.warning, "once").toBe("spycraft.conflict.noRefund");
		expect(getConflict(id).sides.a.reserve).toBe(2);

		stage("a prompt skipped only while it waits");
		await rewrite(id, (conflict) => {
			conflict.prompts = [{ id: "m157prompt", kind: "crisis", side: "a", dc: 15, status: "fail", flat: null }];
		});
		expect((await playerAction("promptSkip", { id, prompt: "m157prompt" }))?.warning, "at the choose step").toBe("spycraft.conflict.skipTooLate");
		await rewrite(id, (conflict) => {
			conflict.step = "prompts";
		});
		expect((await playerAction("promptSkip", { id, prompt: "m157prompt" }))?.warning, "a failed one").toBe("spycraft.conflict.skipTooLate");
		expect(getConflict(id).prompts[0].status).toBe("fail");

		stage("a called Strategy stands");
		await rewrite(id, (conflict) => {
			conflict.step = "choose";
			conflict.prompts = [];
			conflict.calls = { b: { strategy: "goGoGo", value: 0 } };
		});
		expect((await playerAction("pick", { id, side: "a", strategy: "goGoGo" }))?.warning).toBe("spycraft.conflict.calledLocked");
		expect(getConflict(id).picked.a).toBe(false);

		stage("a feat move the character hasn't got");
		await rewrite(id, (conflict) => {
			conflict.calls = {};
		});
		const move = await playerAction("featMove", { id, side: "a", actor: agent.uuid, ref: "feat:none/lower" });
		expect(move?.warning).toBe("spycraft.vehicleFeats.noSuchMove");
		await expectPlayerClean();
		await conflictAction("end", { id, winner: "none" });
	}, SLOW);

	it("End, Start Chase and a flat roll run once", async () => {
		const flat = (label) => ({ actors: [], bonus: 0, label });

		stage("End twice");
		const chase = await started({ type: "chase", name: "M157 end twice", sides: { a: flat("A"), b: flat("B") } });
		const before = game.messages.size;
		await Promise.all([conflictAction("end", { id: chase.id, winner: "a" }), conflictAction("end", { id: chase.id, winner: "a" })]);
		await pause(200);
		expect(endedCards(before, chase.id).length, "one ending card").toBe(1);

		stage("a flat roll twice");
		const rolled = await started({ type: "chase", name: "M157 flat roll", sides: { a: flat("A"), b: flat("B") } });
		await rewrite(rolled.id, (conflict) => {
			conflict.step = "roll";
		});
		await conflictAction("flatRoll", { id: rolled.id, side: "a" });
		const first = getConflict(rolled.id).flat.a;
		const again = await conflictAction("flatRoll", { id: rolled.id, side: "a" });
		expect(again?.warning).toBe("spycraft.conflict.rolledAlready");
		expect(getConflict(rolled.id).flat.a).toEqual(first);
		await conflictAction("end", { id: rolled.id, winner: "none" });

		stage("Start Chase twice, and the manhunt waits on it");
		const hunt = await started({ type: "manhunt", name: "M157 manhunt", sides: { a: flat("Hunters"), b: flat("Prey") } });
		await rewrite(hunt.id, (conflict) => {
			conflict.step = "outside";
			conflict.applied = { choices: { chase: 1 }, lead: { from: 5, to: 5 } };
		});
		const [one, two] = await Promise.all([conflictAction("startChase", { id: hunt.id }), conflictAction("startChase", { id: hunt.id })]);
		const ids = [one?.id, two?.id].filter(Boolean);
		expect(ids.length, "one chase").toBe(1);
		expect([one?.warning, two?.warning]).toContain("spycraft.conflict.chaseStarted");
		expect(getConflict(hunt.id).chase?.id).toBe(ids[0]);
		expect((await conflictAction("nextRound", { id: hunt.id }))?.warning).toBe("spycraft.conflict.chaseFirst");
		await conflictAction("end", { id: ids[0], winner: "none" });
		await waitFor(() => messagesSince(0).some((message) => message.content.includes(game.i18n.localize("spycraft.conflict.chaseNoWinner"))), { message: "the manhunt's line" });
		expect(getConflict(hunt.id).status, "the manhunt goes on").toBe("active");
		expect((await conflictAction("nextRound", { id: hunt.id }))?.warning ?? null).toBe(null);
		await conflictAction("end", { id: hunt.id, winner: "none" });
	}, SLOW);

	it("the first card a side rolls counts, and a deleted one frees the slot", async () => {
		const agent = await agentWithGear();
		const { id, until } = await started({ type: "chase", name: "M157 cards", sides: { a: { actors: [agent.uuid] }, b: { actors: [], bonus: 0, label: "Flat" } } });
		await rewrite(id, (conflict) => {
			conflict.step = "roll";
		});
		const slot = "1||a";

		stage("two cards for one side");
		await rollForSide(getConflict(id), "a");
		const claimed = await until((conflict) => conflict.cards?.[slot], "the first card claimed");
		const firstId = claimed.cards[slot];
		await rollForSide(getConflict(id), "a");
		await pause(300);
		expect(getConflict(id).cards[slot], "the first still counts").toBe(firstId);
		const second = game.messages.contents.findLast((message) => cardState(message)?.conflict?.id === id && message.id !== firstId);
		expect(Boolean(second), "a second card was posted").toBe(true);
		expect(readRoll(getConflict(id), "a")?.result).toBe(cardOutcome(cardState(game.messages.get(firstId))).result);

		stage("the window's hint");
		await ConflictTracker.show(id);
		await waitFor(() => document.querySelector(`${TRACKER} .spycraft-conflict__faceoff`)?.textContent.includes(game.i18n.localize("spycraft.conflict.deleteToReroll")), { message: "the reroll hint" });

		stage("deleting the card frees the slot");
		await game.messages.get(firstId).delete();
		await until((conflict) => !conflict.cards?.[slot], "the slot freed");
		await rollForSide(getConflict(id), "a");
		const next = await until((conflict) => conflict.cards?.[slot], "a new card claimed");
		expect(next.cards[slot]).not.toBe(firstId);
		await conflictAction("end", { id, winner: "none" });
	}, SLOW);

	it("a deleted combat lets a chase go on by itself", async () => {
		const { id, until } = await started({ type: "chase", name: "M157 combat", sides: { a: { actors: [], label: "A" }, b: { actors: [], label: "B" } } });
		const combat = await CONFIG.Combat.documentClass.create({});
		await conflictAction("patch", { id, path: "combat", value: combat.id });
		expect(getConflict(id).combat).toBe(combat.id);
		await combat.delete();
		await until((conflict) => conflict.combat === "", "the combat cleared");
		await conflictAction("end", { id, winner: "none" });
	}, SLOW);
});
