import { cardState, registerDiceReserve } from "../../chat/check-card.js";
import { t } from "../../i18n.js";
import { CONFLICT_HOOK, SETTINGS, getSetting } from "../../settings.js";
import { QUERY } from "./constants.js";
import { getConflict } from "./reading.js";
import { indexMessage, linkKey, linkedCards, syncHelp } from "./rolls.js";
import { conflictAction, runAction } from "./run.js";
import { onCombatUpdate } from "./combat.js";
import { registerToolSource } from "../gear.js";
import { insideTools, learnInside } from "./actions-endings.js";

// ---------- Starting and registering ----------

/**
 * Start a conflict (GM).
 * @param {object} input {type, name, pursuit, sides: {a, b}, hunters}; side a is the Predator.
 * @returns {Promise<{id: string}|null>}
 */
export const startConflict = (input) => conflictAction("create", input);

/** Conflicts whose helpers' cards wait to reach their leaders, so a burst of updates syncs once. */
const pendingHelp = new Map();

/**
 * Pass a helper's card to its leader soon, on the active GM's client only.
 * @param {{id: string, side: string, prompt?: string|null}} link
 */
function scheduleHelp(link) {
	if (!String(link.prompt ?? "").startsWith("help:") || game.users.activeGM !== game.user) return;
	const key = `${link.id}|${link.side}`;
	clearTimeout(pendingHelp.get(key));
	pendingHelp.set(key, setTimeout(() => {
		pendingHelp.delete(key);
		const conflict = getConflict(link.id);
		if (conflict?.step === "roll") syncHelp(conflict, link.side);
	}, 100));
}

/** Called during init. */
export function registerConflicts() {
	CONFIG.queries[QUERY] = async (data, { user }) => runAction(data?.action, data ?? {}, user);
	const refresh = (message) => {
		if (!indexMessage(message)) return;
		scheduleHelp(cardState(message).conflict);
		Hooks.callAll(CONFLICT_HOOK);
	};
	Hooks.on("createChatMessage", refresh);
	Hooks.on("updateChatMessage", refresh);
	Hooks.on("deleteChatMessage", (message) => {
		const link = cardState(message)?.conflict;
		if (!link) return;
		if (linkedCards.get(linkKey(link)) === message.id) linkedCards.delete(linkKey(link));
		Hooks.callAll(CONFLICT_HOOK);
	});
	Hooks.on("updateCombat", onCombatUpdate);
	// An infiltrator staying inside may Request with the organization's Tools (p381; M123).
	registerToolSource(insideTools);
	// An infiltrator inside learns what the organization gains as it comes (p381; M123).
	Hooks.on("updateActor", (actor) => learnInside(actor).catch((error) => console.error(error)));
	Hooks.once("ready", () => {
		for (const message of game.messages) indexMessage(message);
	});
	// A manhunt's Chase dice boost only the chase's own checks (p387).
	registerDiceReserve("conflict", {
		available(state) {
			const link = state?.conflict;
			const conflict = link?.id ? getSetting(SETTINGS.conflicts)?.[link.id] : null;
			return conflict?.status === "active" ? (conflict.sides[link.side]?.reserve ?? 0) : 0;
		},
		label: (_state, count) => t("spycraft.conflict.reserveBoost", { count }),
		async spend(state, count) {
			const answer = await conflictAction("spendReserve", { id: state.conflict.id, side: state.conflict.side, count });
			return Boolean(answer?.spent);
		},
		refund: (state, count) => conflictAction("refundReserve", { id: state.conflict.id, side: state.conflict.side, count })
	});
}
