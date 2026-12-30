/**
 * One card a hit, not two (M217): once a damage card's hit has landed and nothing more can be done from it, it folds under
 * the report that says what the hit did (module/chat/folded-cards.js). The report's button opens it out again. An Undo
 * puts it back in the log with its Apply button, as does deleting the report.
 */

import { UNDO_FLAG } from "../actions/hit-undo.js";
import { t } from "../i18n.js";
import { appendControls, flagState, flaggedMessages } from "./cards.js";
import { damageCardState, hitSettled, moreOffered } from "./damage-card.js";
import { cardOpened, setFolded, toggleFolded, unfoldCard } from "./folded-cards.js";

/**
 * Whether a damage card is done with for this user: its hit has landed, and it holds no button of theirs, such as Dead to
 * Rights' or Head Butt's, which come after the hit.
 * @param {ChatMessage} card
 * @returns {boolean}
 */
const doneWith = (card) => hitSettled(card) && !moreOffered(card);

/**
 * The damage card a report tells of, once it's settled: null for a report of several cards' hits, or one undone.
 * @param {ChatMessage} report
 * @returns {ChatMessage|null}
 */
function cardOf(report) {
	const state = flagState(report, UNDO_FLAG);
	if (!state || state.undone) return null;
	const sources = new Set(state.entries.map((entry) => String(entry.source ?? "")));
	const card = sources.size === 1 ? game.messages.get([...sources][0]) : null;
	return card && doneWith(card) ? card : null;
}

/**
 * The report a settled damage card folds under.
 * @param {ChatMessage} card
 * @returns {ChatMessage|undefined}
 */
const reportOf = (card) => flaggedMessages(UNDO_FLAG).find((report) => cardOf(report) === card);

/**
 * Fold a damage card as it's drawn, or give a report the button that opens its card out.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function drawFolds(message, html) {
	if (damageCardState(message)) {
		if (doneWith(message) && reportOf(message)?.isContentVisible) setFolded(html, message.id);
		return;
	}
	const card = cardOf(message);
	if (!card || !message.isContentVisible) return;
	appendControls(html, [{ action: "show", icon: "fa-solid fa-eye", label: t("spycraft.damage.showCard") }], "hitCard", async (button) => {
		toggleFolded(card.id);
		button.setAttribute("aria-pressed", String(cardOpened(card.id)));
	});
	html.querySelector("[data-hit-card]")?.setAttribute("aria-pressed", String(cardOpened(card.id)));
}

/** Called during init, after the damage card and the Undo have registered. */
export function registerHitFolds() {
	Hooks.on("renderChatMessageHTML", drawFolds);
	// The report is posted before its card has recorded the hit, so it's drawn again once it has.
	Hooks.on("updateChatMessage", (message) => {
		if (!damageCardState(message)) return;
		const report = reportOf(message);
		if (report) ui.chat?.updateMessage?.(report);
	});
	Hooks.on("deleteChatMessage", (message) => {
		for (const entry of flagState(message, UNDO_FLAG)?.entries ?? []) if (entry.source) unfoldCard(String(entry.source));
	});
}
