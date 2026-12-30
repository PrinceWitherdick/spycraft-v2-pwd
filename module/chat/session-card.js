import { activeAgents, startSession } from "../actions/action-dice.js";
import { confirm } from "../actions/check.js";
import { t } from "../i18n.js";
import { isSeedingGM } from "../macros.js";
import { onceAtATime } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, postSystemCard, renderCard } from "./cards.js";

/**
 * The session card: as the GC opens the world, a note whispered to the GCs with Game Control's Start session button
 * on it, so a night's play starts in one click. It isn't posted again while it's still the chat's last message, so
 * reloading the world never stacks two in a row.
 */

/** Marks the card, so its render hook finds it. */
const FLAG = "sessionCard";

/**
 * Ask, then refill every logged-in player's agent and the GC's pool (p63, p399). An absent player's agent keeps its
 * dice. Game Control's Start session (its Action dice page) and the card's button both come here.
 * @param {ApplicationV2} [app] The window it's asked from, if any.
 * @returns {Promise<boolean>} Whether the session started.
 */
export const confirmStartSession = (app) => starting("session", () => askStartSession(app), false);

/** Start session, one at a time. */
const starting = onceAtATime();

/** confirmStartSession, asked once at a time. */
async function askStartSession(app) {
	const agents = activeAgents();
	// With no one's dice to refill, say what's missing: nobody on, or players here who own no agent (M217).
	if (!agents.length) {
		const online = game.users.some((user) => user.active && !user.isGM);
		return confirm(t("spycraft.dice.startSession"), t(online ? "spycraft.dice.startSessionNoAgents" : "spycraft.dice.startSessionNoPlayers"), { app })
			.then(async (yes) => {
				if (yes) await startSession([]);
				return yes;
			});
	}
	const names = agents.map((actor) => actor.name).join(", ");
	const confirmed = await confirm(t("spycraft.dice.startSession"), t("spycraft.dice.startSessionConfirm", { names }), { app });
	if (confirmed) await startSession(agents);
	return confirmed;
}

/** @returns {ChatMessage|undefined} The chat's newest message. */
const lastMessage = () => game.messages.contents.reduce((last, message) => (!last || message.timestamp >= last.timestamp ? message : last), undefined);

/**
 * Whisper the session card to every GC.
 * @returns {Promise<ChatMessage>}
 */
export async function postSessionCard() {
	return postSystemCard(FLAG, await renderCard("dice-note", { text: t("spycraft.dice.sessionCard") }));
}

/**
 * From the active GC's client as the world opens: post the card, unless it's already the chat's last message.
 * @returns {Promise<ChatMessage|undefined>} The card, if one was posted.
 */
export async function offerSessionCard() {
	if (!isSeedingGM() || lastMessage()?.getFlag(SYSTEM_ID, FLAG)) return undefined;
	return postSessionCard();
}

/**
 * A GC gets the card's button.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateSessionCard(message, html) {
	if (!message.getFlag(SYSTEM_ID, FLAG) || !game.user.isGM) return;
	appendControls(html, [{ action: "start", label: t("spycraft.dice.startSession"), icon: "fa-solid fa-flag-checkered" }], "sessionAction", () => confirmStartSession());
}

/** Called during init. */
export function registerSessionCard() {
	Hooks.on("renderChatMessageHTML", activateSessionCard);
	Hooks.once("ready", () => offerSessionCard());
}
