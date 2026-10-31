import { postNote } from "../chat/cards.js";
import { cardState, registerCardControls } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { FALL_CATCH, fallCatch } from "../rules/falling.js";
import { SYSTEM_ID } from "../system-id.js";
import { applyDamage } from "./damage.js";
import { shownName } from "./scene.js";

/**
 * Catching yourself in a fall (p115–116). A Climb check that fails by 5 or more drops the climber: its card offers
 * them a free Climb check at the surface's DC + 10 (none at DC 30 or more). That check's success stops the fall
 * partway, at a point the GC picks, for 1d6 subdual that DR doesn't reduce; its failure leaves the fall to the Fall
 * tool.
 *
 * Flags: a Climb card's `catchTried`; the catching card's state `catchFall` ({from}); `catchSettled` once applied.
 */

const TRIED_FLAG = "catchTried";
const SETTLED_FLAG = "catchSettled";

/**
 * The faller's button on a Climb card that dropped them.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function catchControls(message, state) {
	if (state?.skill !== "athletics" || state.check !== "climb" || state.catchFall || message.getFlag(SYSTEM_ID, TRIED_FLAG)) return [];
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return [];
	// Spider Mastery catches a fall along a surface up to DC 40 (p198).
	const { dc, fell } = fallCatch(state.dc ?? null, cardOutcome(state).result ?? null, { upTo: actor.system.featEffects?.catchFallUpTo ?? 0 });
	if (!fell || dc == null) return [];
	return [{
		action: "catchFall", icon: "fa-solid fa-hand", label: t("spycraft.fallCatch.button", { dc }),
		run: async () => {
			await message.setFlag(SYSTEM_ID, TRIED_FLAG, true);
			const { rollSkillCheck } = await import("./check.js");
			return rollSkillCheck(actor, "athletics", { check: "climb", dc, fresh: true, cardExtra: { catchFall: { from: message.id } } });
		}
	}];
}

/**
 * Settle a catching check once its outcome is known: the subdual for a catch, or a note sending the fall to the
 * Fall tool. The active GC.
 * @param {ChatMessage} message
 */
async function settleCatch(message) {
	if (!game.user.isActiveGM || message.getFlag(SYSTEM_ID, SETTLED_FLAG)) return;
	const state = cardState(message);
	if (!state?.catchFall) return;
	const outcome = cardOutcome(state);
	if (outcome.success == null) return;
	await message.setFlag(SYSTEM_ID, SETTLED_FLAG, true);
	const actor = fromUuidSync(state.actor);
	if (!actor) return;
	if (!outcome.success) return postNote(actor, t("spycraft.fallCatch.missed", { name: shownName(actor) }));
	const roll = await new Roll(FALL_CATCH.damage).evaluate();
	await applyDamage(actor, { amounts: [roll.total], types: ["subdual"], ignoreDr: true, reason: t("spycraft.fallCatch.reason") });
	return postNote(actor, t("spycraft.fallCatch.caught", { name: shownName(actor), amount: roll.total }));
}

/** Hook up the button and the settling. */
export function registerFallCatch() {
	registerCardControls(catchControls);
	Hooks.on("createChatMessage", (message) => settleCatch(message).catch((error) => console.error(error)));
	Hooks.on("updateChatMessage", (message) => settleCatch(message).catch((error) => console.error(error)));
}
