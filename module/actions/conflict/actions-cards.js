import { postNote } from "../../chat/cards.js";
import { cardState, rewriteCheckCard } from "../../chat/check-card.js";
import { t } from "../../i18n.js";
import { SIDES } from "../../rules/conflicts.js";
import { getConflict } from "./reading.js";
import { acceptsCard, cardSlot, linkedCard, readRoll } from "./rolls.js";
import { save } from "./run.js";
import { HANDLERS } from "./handlers.js";
import { noteLeftover } from "./undo-notes.js";

// ---------- The check cards a conflict accepts (M157) ----------

/**
 * Whether a side's card reads differently from the result the round was resolved with: a boost, or a threat or error
 * activated since.
 * @param {object|null} now
 * @param {object|null} then
 * @returns {boolean}
 */
const rollChanged = (now, then) => Boolean(now && then)
	&& (now.result !== then.result || ["critical", "criticalFailure", "threat", "ruined"].some((key) => Boolean(now[key]) !== Boolean(then[key])));

/**
 * Mark a conflict's opposed-check cards as settled, so they refuse boosts with the reason (M157). GM only.
 * @param {object} conflict
 */
export async function settleCards(conflict) {
	if (!conflict.cards) return;
	for (const side of SIDES) {
		const message = linkedCard(conflict, side);
		const state = cardState(message);
		if (!state?.conflict || state.conflict.settled) continue;
		noteLeftover("cards");
		await rewriteCheckCard(message, { ...state, conflict: { ...state.conflict, settled: true } });
	}
}

Object.assign(HANDLERS, {
	/** The GC's client records the first card a side's player rolls for a slot (rolls.js acceptsCard). */
	claimCard: {
		gm: true,
		async run(conflict, { messageId }) {
			const message = game.messages.get(messageId);
			if (!message || !acceptsCard(conflict, message)) return null;
			conflict.cards = { ...conflict.cards, [cardSlot(cardState(message).conflict)]: message.id };
			await save(conflict);
			return null;
		}
	},

	/** A deleted card frees its slot, so the side may roll again. */
	freeCard: {
		gm: true,
		async run(conflict, { messageId, slot }) {
			if (conflict.cards?.[slot] !== messageId) return null;
			const { [slot]: _gone, ...rest } = conflict.cards;
			conflict.cards = rest;
			await save(conflict);
			return null;
		}
	},

	/**
	 * A side's card changed after the round was resolved: while its Advantages wait, the round is resolved again from
	 * what it was before (M157). Once they're chosen, the cards are settled and take no more boosts.
	 */
	cardChanged: {
		gm: true,
		async run(conflict, { messageId }) {
			if (conflict.status !== "active" || conflict.step !== "advantages" || conflict.applied || !conflict.unresolved) return null;
			const side = SIDES.find((key) => linkedCard(conflict, key)?.id === messageId);
			if (!side || !rollChanged(readRoll(conflict, side), conflict.rolled?.[side])) return null;
			const restored = foundry.utils.deepClone(conflict.unresolved);
			restored.strategyUsedBefore = conflict.strategyUsed ?? null;
			restored.lockNextBefore = { winner: conflict.outcome?.winner ?? "", lockNext: conflict.lockNext ?? {} };
			await save(restored);
			await postNote(null, t("spycraft.conflict.resolvedAgain", { name: conflict.name, round: conflict.round }), { mode: "public" });
			return HANDLERS.resolve.run(getConflict(conflict.id), { internal: true, again: true }, game.user);
		}
	}
});
