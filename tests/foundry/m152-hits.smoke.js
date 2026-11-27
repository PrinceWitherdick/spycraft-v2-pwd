/**
 * M152: applying hits. A player's Apply through the GC's client, the GC's Undo, Change target, what's waiting and the
 * Next Round question, and a folded save.
 *
 * The harness logs in one GC, so the player's side runs the GC's query handler with a stand-in player, as M149's tests
 * of the other queries do.
 */
import { postDamageCard } from "../../module/chat/damage-card.js";
import { waitingIn } from "../../module/chat/waiting.js";
import { rollSave } from "../../module/actions/save.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import { SLOW, clickCard, fight, flagOf, linked, makePlayer, newMessage, pause, rendered, tokenOf, tokensDrawn, viewScene } from "./helpers.js";

const OWNER = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;

/** An agent and a target agent on the map in a started fight, and a damage card from one to the other. */
async function shotAt(damage = 6, options = {}) {
	const shooter = await makeActor("agent", { name: "Smoke M152 Shooter", ...linked, ...options.shooter });
	const target = await makeActor("agent", { name: "Smoke M152 Target", ...linked, ...options.target });
	await viewScene([{ actor: shooter, x: 5, y: 5 }, { actor: target, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	await tokensDrawn(shooter, target);
	const combat = await fight([tokenOf(shooter), tokenOf(target)], [20, 10]);
	await combat.startCombat();
	const card = await postDamageCard(shooter, {
		attacker: shooter.uuid, target: target.uuid, targetName: target.name, formula: String(damage), hits: [{ total: damage, boosted: false }], types: ["lethal"]
	});
	return { shooter, target, combat, card };
}

/** Apply a damage card from the GC's side and wait for its report. */
async function applied(card) {
	const count = game.messages.size;
	await clickCard(card, "[data-damage-action=apply]");
	return newMessage(count, (message) => flagOf(message, "hitUndo"), "the damage report");
}

const health = (actor) => ({ vitality: actor.system.vitality.value, wounds: actor.system.wounds.value });

describe("m152-hits", () => {
	it("the GC's Undo puts the hit back and lets the card apply again", async () => {
		const { target, card } = await shotAt(6);
		const before = health(target);
		const report = await applied(card);
		await waitFor(() => target.system.vitality.value < before.vitality, { message: "the hit landed" });
		await rendered(report, (element) => element.querySelector("[data-hit-undo=undo]"));
		await clickCard(report, "[data-hit-undo=undo]");
		await waitFor(() => flagOf(game.messages.get(report.id), "hitUndo")?.undone, { message: "the report marked undone" });
		expect(health(target), "health as it was").toEqual(before);
		await waitFor(() => !flagOf(game.messages.get(card.id), "damage").applied.length, { message: "the card unapplied" });
		await rendered(game.messages.get(card.id), (element) => element.querySelector("[data-damage-action=apply]"));
	}, SLOW);

	it("an Undo is refused once a later hit on the same character stands", async () => {
		const { shooter, target, card } = await shotAt(3);
		const first = await applied(card);
		const second = await postDamageCard(shooter, {
			attacker: shooter.uuid, target: target.uuid, targetName: target.name, formula: "3", hits: [{ total: 3, boosted: false }], types: ["lethal"]
		});
		await applied(second);
		const after = health(target);
		await rendered(first, (element) => element.querySelector("[data-hit-undo=undo]"));
		await clickCard(first, "[data-hit-undo=undo]");
		await pause(300);
		expect(flagOf(game.messages.get(first.id), "hitUndo").undone, "not undone").toBe(false);
		expect(health(target), "health unchanged").toEqual(after);
	}, SLOW);

	it("the GC's client applies a player's hit on their own character, and refuses someone else's", async () => {
		const player = await makePlayer();
		const stranger = await makePlayer();
		try {
			const { target, card } = await shotAt(5, { target: { ownership: { [player.id]: OWNER() } } });
			const handler = CONFIG.queries[`${SYSTEM_ID}.applyHit`];
			expect(await handler({ messageId: card.id }, { user: stranger }), "a stranger refused").toBe(false);
			const before = target.system.vitality.value;
			expect(await handler({ messageId: card.id }, { user: player }), "the target's player applies it").toBe(true);
			await waitFor(() => target.system.vitality.value < before, { message: "the hit landed" });
			expect(await handler({ messageId: card.id }, { user: player }), "not twice").toBe(false);
		} finally {
			await stranger.delete();
			await player.delete();
		}
	}, SLOW);

	it("the GC's client applies a hit a player rolled on a card of theirs", async () => {
		const player = await makePlayer();
		try {
			const { target, card } = await shotAt(4, { shooter: { ownership: { [player.id]: OWNER() } } });
			// The player's card: the GC's copy, given the player as its author.
			const own = await ChatMessage.implementation.create({ ...card.toObject(), _id: undefined, author: player.id });
			const before = target.system.vitality.value;
			const handler = CONFIG.queries[`${SYSTEM_ID}.applyHit`];
			// The GC's card isn't the player's, even with their attacker on it.
			expect(await handler({ messageId: card.id }, { user: player }), "the GC's card refused").toBe(false);
			expect(await handler({ messageId: own.id }, { user: player }), "their own card applies").toBe(true);
			await waitFor(() => target.system.vitality.value < before, { message: "the hit landed" });
		} finally {
			await player.delete();
		}
	}, SLOW);

	it("Change target binds a damage card to the GC's target", async () => {
		const { shooter, card } = await shotAt(4);
		const other = await makeActor("agent", { name: "Smoke M152 Other", ...linked });
		await canvas.scene.createEmbeddedDocuments("Token", [(await other.getTokenDocument({ x: 900, y: 500 })).toObject()]);
		await tokensDrawn(shooter, other);
		tokenOf(other).setTarget(true, { releaseOthers: true });
		await rendered(card, (element) => element.querySelector("[data-damage-extra=retarget]"));
		await clickCard(card, "[data-damage-extra=retarget]");
		await waitFor(() => flagOf(game.messages.get(card.id), "damage").target === other.uuid, { message: "the card rebound" });
	}, SLOW);

	it("the waiting list names an unapplied hit, and Next Round asks once", async () => {
		const { combat, card } = await shotAt(2);
		expect(waitingIn(combat).entries.map((entry) => entry.id), "the card waits").toContain(card.id);
		await ui.combat.render({ force: true });
		await waitFor(() => ui.combat.element?.querySelector(`.spycraft-waiting [data-message-id="${card.id}"]`), { message: "the entry drawn" });
		const round = combat.round;
		answerDialog(() => "no");
		await combat.nextRound();
		expect(combat.round, "the round kept").toBe(round);
		// Asked once: the second Next Round goes ahead.
		await combat.nextRound();
		await waitFor(() => combat.round === round + 1, { message: "the round ended" });
		await applied(game.messages.get(card.id));
		await waitFor(() => !waitingIn(combat).entries.some((entry) => entry.id === card.id), { message: "the entry gone" });
	}, SLOW);

	it("a passed save with nothing left to do folds into its caller's card", async () => {
		const agent = await makeActor("agent", { name: "Smoke M152 Saver" });
		const count = game.messages.size;
		const { foldsSave } = await import("../../module/rules/apply-hits.js");
		const { cardOutcome } = await import("../../module/rules/check-card.js");
		const rolled = await rollSave(agent, "reflex", { dc: -50, reason: "Smoke blast", fold: (card) => foldsSave(cardOutcome(card), card.save) });
		expect(Boolean(rolled?.folded), "folded").toBe(true);
		expect(game.messages.size, "no card posted").toBe(count);
		const failed = await rollSave(agent, "reflex", { dc: 99, reason: "Smoke blast", fold: (card) => foldsSave(cardOutcome(card), card.save) });
		expect(failed?.id, "a failed save posts its card").toBeTruthy();
		// The chat log draws a new card a moment after it's made.
		expect(await rendered(failed), "drawn").toBeTruthy();
	}, SLOW);
});
