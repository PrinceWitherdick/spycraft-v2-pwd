/**
 * Chat cards folded out of the log under another card that says what they came to: a group attack's member cards under
 * the group card (M154, module/actions/crowd.js), and a damage card under the report of its hit (M217). A folded card is
 * still there, with its buttons, and a button on the card over it opens it out again on this client.
 */

/** On this client, the folded cards the user opened out, by message id. */
const OPENED = new Set();

/**
 * Whether this user opened a folded card out.
 * @param {string} id
 * @returns {boolean}
 */
export const cardOpened = (id) => OPENED.has(id);

/**
 * Every place the chat log draws a card.
 * @param {string} id
 * @returns {NodeListOf<HTMLElement>}
 */
export const drawnCards = (id) => document.querySelectorAll(`.chat-message[data-message-id="${CSS.escape(id)}"]`);

/**
 * Mark a drawn card as one that folds under another, folded unless this user opened it.
 * @param {HTMLElement} element
 * @param {string} id The folded card's message id.
 */
export function setFolded(element, id) {
	element.classList.add("spycraft-group-member");
	element.classList.toggle("spycraft-group-member--folded", !OPENED.has(id));
}

/**
 * Give a card back its own place in the log.
 * @param {string} id
 */
export function unfoldCard(id) {
	OPENED.delete(id);
	for (const element of drawnCards(id)) element.classList.remove("spycraft-group-member", "spycraft-group-member--folded");
}

/**
 * Show or hide a folded card wherever the chat log draws it.
 * @param {string} id
 */
export function toggleFolded(id) {
	if (OPENED.has(id)) OPENED.delete(id);
	else OPENED.add(id);
	for (const element of drawnCards(id)) setFolded(element, id);
}
