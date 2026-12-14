import { cardState, registerCardNotes, registerDiceReserve } from "../../chat/check-card.js";
import { t } from "../../i18n.js";
import { CONFLICT_HOOK, SETTINGS, getSetting } from "../../settings.js";
import { QUERY, SIDE_PICK_QUERY } from "./constants.js";
import { controlsSide, getConflict, rememberPick } from "./reading.js";
import { queryAsker } from "../../foundry-compat.js";
import { cardSlot, indexMessage, linkKey, linkedCards, slotOpen, syncHelp } from "./rolls.js";
import { conflictAction, runAction } from "./run.js";
import { onCombatDelete, onCombatUpdate } from "./combat.js";
import { registerToolSource } from "../gear.js";
import { insideTools, learnInside } from "./actions-endings.js";
import { registerFleet } from "./actions-fleet.js";
import { registerAuto } from "./actions-table.js";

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

/**
 * A conflict as the world keeps it, not copied: only for a quick look at whether it's there and where it stands.
 * @param {string|undefined} id
 * @returns {object|null}
 */
const storedConflict = (id) => (id ? getSetting(SETTINGS.conflicts)?.[id] ?? null : null);

/**
 * On the active GM's client, ask a conflict to take a card into its slot, or, for one it holds, to look at it again
 * (actions-cards.js; M157).
 * @param {ChatMessage} message
 * @param {"claimCard"|"cardChanged"} action
 */
function cardAction(message, action) {
	const link = cardState(message)?.conflict;
	if (!link?.id || game.users.activeGM !== game.user || !storedConflict(link.id)) return;
	runAction(action, { id: link.id, messageId: message.id }, game.user).catch((error) => console.error(error));
}

/**
 * A teammate's pick for a side this client's user plays, from the active GC's client (F-055): kept as this client's own
 * pick, so the window shows the card. Told who sent it on its own: on v13 the GC's id is the sender's word, which
 * queryAsker takes here (allowGm) because the pick only shows a card on this client and changes nothing in the world.
 * @param {{id: string, round: number, side: string, strategy: string, pick: string, userId?: string}} data
 * @param {{user?: User}} [context] Core's context.
 * @returns {Promise<boolean>}
 */
async function rememberTeammatePick(data, context = {}) {
	const sender = queryAsker(data, context, game.users, { allowGm: true });
	const conflict = data?.id ? getConflict(data.id) : null;
	if (!sender?.isGM || !conflict || !controlsSide(conflict, data.side)) return false;
	await rememberPick({ id: data.id, round: data.round }, data.side, data.strategy, data.pick);
	Hooks.callAll(CONFLICT_HOOK);
	return true;
}
// registerQueryAskers leaves it as it is: it reads its sender itself.
rememberTeammatePick.withAsker = true;

/** Called during init. */
export function registerConflicts() {
	CONFIG.queries[QUERY] = async (data, { user }) => runAction(data?.action, data ?? {}, user);
	CONFIG.queries[SIDE_PICK_QUERY] = rememberTeammatePick;
	const refresh = (message) => {
		if (!indexMessage(message)) return;
		scheduleHelp(cardState(message).conflict);
		Hooks.callAll(CONFLICT_HOOK);
	};
	Hooks.on("createChatMessage", (message) => {
		refresh(message);
		cardAction(message, "claimCard");
	});
	Hooks.on("updateChatMessage", (message) => {
		refresh(message);
		cardAction(message, "cardChanged");
	});
	Hooks.on("deleteChatMessage", (message) => {
		const link = cardState(message)?.conflict;
		if (!link) return;
		if (linkedCards.get(linkKey(link)) === message.id) linkedCards.delete(linkKey(link));
		// A deleted card frees its slot, so the side can roll again (M157).
		if (game.users.activeGM === game.user && storedConflict(link.id)) {
			runAction("freeCard", { id: link.id, messageId: message.id, slot: cardSlot(link) }, game.user).catch((error) => console.error(error));
		}
		Hooks.callAll(CONFLICT_HOOK);
	});
	registerCardNotes((state) => (state?.conflict?.settled ? [t("spycraft.conflict.cardSettled")] : []));
	Hooks.on("updateCombat", onCombatUpdate);
	// An infiltrator staying inside may Request with the organization's Tools (p381; M123).
	registerToolSource(insideTools);
	Hooks.on("deleteCombat", (combat) => onCombatDelete(combat).catch((error) => console.error(error)));
	// An infiltrator inside learns what the organization gains as it comes (p381; M123).
	Hooks.on("updateActor", (actor) => learnInside(actor).catch((error) => console.error(error)));
	// A chase's vehicles and runners: their Ratings read again as they change, and who can't go on (M158).
	registerFleet();
	// A round outside a combat reveals and resolves by itself, after a count the GC can stop (M160).
	registerAuto();
	Hooks.once("ready", () => {
		for (const message of game.messages) {
			if (!indexMessage(message)) continue;
			// Cards rolled while no GC was here wait for one to take them (M157): only those whose slot is still open.
			const link = cardState(message).conflict;
			if (slotOpen(storedConflict(link.id), link)) cardAction(message, "claimCard");
		}
	});
	// A manhunt's Chase dice boost only the chase's own checks (p387).
	registerDiceReserve("conflict", {
		available(state) {
			const link = state?.conflict;
			const conflict = storedConflict(link?.id);
			return conflict?.status === "active" ? (conflict.sides[link.side]?.reserve ?? 0) : 0;
		},
		label: (_state, count) => t("spycraft.conflict.reserveBoost", { count }),
		// The spend's token rides on its entry, which the refund is handed with it (check-card.js reservePayment), so only
		// what was spent comes back (M157).
		async spend(state, count, entry) {
			const answer = await conflictAction("spendReserve", { id: state.conflict.id, side: state.conflict.side, count });
			if (entry && answer?.token) entry.token = answer.token;
			return Boolean(answer?.spent);
		},
		refund: (state, count, entry) => conflictAction("refundReserve", { id: state.conflict.id, side: state.conflict.side, count, token: entry?.token ?? "" })
	});
}
