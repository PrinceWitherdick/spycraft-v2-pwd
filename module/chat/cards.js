import { SYSTEM_ID, templatePath } from "../system-id.js";
import { applyChatMode } from "../foundry-compat.js";

/**
 * Shared pieces for the system's chat cards. The pattern follows
 * mythic-bastionland-pwd/module/chat/cards.js.
 */

/**
 * A card's state, kept in one of the system's flags on its message.
 * @param {ChatMessage|undefined} message
 * @param {string} flag
 * @returns {object|null}
 */
export const flagState = (message, flag) => message?.flags?.[SYSTEM_ID]?.[flag] ?? null;

/** The flag on a card about a whole fight, which speaks for nobody: the combat's id. It tells the tutorial's from the campaign's. */
export const OF_COMBAT_FLAG = "ofCombat";

/** The flags for a card about a whole fight. @param {Combat} combat */
export const ofCombat = (combat) => ({ [OF_COMBAT_FLAG]: combat.id });

/** By flag, the ids of the messages carrying it, so hooks that run often needn't scan the whole chat log. */
const FLAG_INDEX = new Map();

/**
 * Keep every flag's index current as a message changes.
 * @param {ChatMessage} message
 * @param {boolean} deleted
 */
function trackFlags(message, deleted) {
	for (const [flag, ids] of FLAG_INDEX) {
		if (!deleted && flagState(message, flag)) ids.add(message.id);
		else ids.delete(message.id);
	}
}

/**
 * The messages carrying one of the system's flags, oldest first. The index is
 * built on first use and kept up by the chat message hooks after that.
 * @param {string} flag
 * @returns {ChatMessage[]}
 */
export function flaggedMessages(flag) {
	if (!FLAG_INDEX.size) {
		Hooks.on("createChatMessage", (message) => trackFlags(message, false));
		Hooks.on("updateChatMessage", (message) => trackFlags(message, false));
		Hooks.on("deleteChatMessage", (message) => trackFlags(message, true));
	}
	if (!FLAG_INDEX.has(flag)) FLAG_INDEX.set(flag, new Set(game.messages.filter((message) => flagState(message, flag)).map((message) => message.id)));
	return [...FLAG_INDEX.get(flag)].map((id) => game.messages.get(id)).filter((message) => flagState(message, flag));
}

/**
 * Wait until a chat message passes a test, as it is now or after a change on any client, is deleted, or some time has
 * passed, whichever is first.
 * @param {string} id The message's id.
 * @param {(message: ChatMessage) => boolean} test
 * @param {number} ms How long to wait at most.
 * @returns {Promise<void>}
 */
export function untilMessage(id, test, ms) {
	const now = game.messages.get(id);
	if (!now || test(now)) return Promise.resolve();
	return new Promise((resolve) => {
		const done = () => {
			Hooks.off("updateChatMessage", updated);
			Hooks.off("deleteChatMessage", deleted);
			clearTimeout(timer);
			resolve();
		};
		const updated = Hooks.on("updateChatMessage", (message) => {
			if (message.id === id && test(message)) done();
		});
		const deleted = Hooks.on("deleteChatMessage", (message) => {
			if (message.id === id) done();
		});
		const timer = setTimeout(done, ms);
	});
}

/**
 * Render one of the templates in templates/chat.
 * @param {string} template Name without extension.
 * @param {object} context
 * @returns {Promise<string>}
 */
export function renderCard(template, context) {
	return foundry.applications.handlebars.renderTemplate(templatePath(`chat/${template}.hbs`), context);
}

/**
 * Post a chat card spoken by an actor.
 * @param {Actor|null} actor Null for a card from the user themself, such as the GC's dice.
 * @param {string} content     The card's HTML.
 * @param {object} [options]
 * @param {Roll[]} [options.rolls]
 * @param {string} [options.mode]  A message mode such as "blind", used instead of the user's choice.
 * @param {object} [options.flags] Stored under the system's flag scope.
 * @param {string[]} [options.whisper] Ids of the only users who see it, whatever the mode.
 * @returns {Promise<ChatMessage>}
 */
export async function postCard(actor, content, options) {
	return ChatMessage.implementation.create(cardData(actor, content, options));
}

/**
 * Post several one-line notes at once, in order.
 * @param {{actor: Actor|null, text: string, options?: object}[]} notes As for postNote.
 * @returns {Promise<ChatMessage[]>}
 */
export async function postNotes(notes) {
	if (!notes.length) return [];
	return ChatMessage.implementation.createDocuments(await notesData(notes));
}

/**
 * One-line notes' message data, as postNotes posts them, for a caller that sends them with other messages.
 * @param {{actor: Actor|null, text: string, options?: object}[]} notes As for postNote.
 * @returns {Promise<object[]>}
 */
export function notesData(notes) {
	return Promise.all(notes.map(async ({ actor, text, options }) => cardData(actor, await renderCard("dice-note", { text }), options)));
}

/**
 * A chat card's message data, as postCard posts it.
 * @param {Actor|null} actor
 * @param {string} content
 * @param {object} [options] As for postCard.
 * @returns {object}
 */
export function cardData(actor, content, { rolls = [], mode, flags, whisper } = {}) {
	const data = {
		// Without an actor, Foundry would speak for whichever Token is selected.
		speaker: actor ? ChatMessage.implementation.getSpeaker({ actor }) : { alias: game.user.name },
		content,
		rolls,
		// Every card carries a flag of the system's, so it can be told from what the table types (module/rules/tutorial-run.js).
		flags: { [SYSTEM_ID]: { card: true, ...flags } }
	};
	if (rolls.length) data.sound = CONFIG.sounds.dice;
	// The mode in either core's spelling; this client's own when none is given (M211).
	applyChatMode(data, mode);
	if (whisper) data.whisper = whisper;
	return data;
}

/**
 * Whisper recipients for something only the GCs and a character's players see: every GC, and each user who owns one of
 * the characters.
 * @param {...Actor} actors
 * @returns {string[]} The users' ids.
 */
export const ownersAndGms = (...actors) => game.users
	.filter((user) => user.isGM || actors.some((actor) => actor?.testUserPermission(user, "OWNER")))
	.map((user) => user.id);

/**
 * Who sees a whispered card: the GCs, this user unless `self` is false, and an actor's owners.
 * @param {object} [options]
 * @param {boolean} [options.self=true] Whether this user sees it.
 * @param {Actor|null} [options.owners] An actor whose owners see it.
 * @returns {string[]} User ids.
 */
export function whisperTo({ self = true, owners = null } = {}) {
	const ids = ownersAndGms(owners);
	return [...new Set(self ? [game.user.id, ...ids] : ids)];
}

/**
 * Whisper a card of the system's own to every GC.
 * @param {string} flag The system flag that marks it, for its render hook.
 * @param {string} content Its HTML.
 * @returns {Promise<ChatMessage>}
 */
export const postSystemCard = (flag, content) => ChatMessage.implementation.create({
	speaker: { alias: game.system.title },
	content,
	whisper: whisperTo({ self: false }),
	flags: { [SYSTEM_ID]: { [flag]: true } }
});

/**
 * Post a one-line note, such as who rolled what, as a chat card.
 * @param {Actor|null} actor
 * @param {string} text
 * @param {object} [options] As for postCard.
 * @returns {Promise<ChatMessage>}
 */
export async function postNote(actor, text, options) {
	return postCard(actor, await renderCard("dice-note", { text }), options);
}

/**
 * A line for a card's outcome list, marked good or bad.
 * @param {string} text
 * @param {"good"|"bad"|null} [tone]
 * @returns {{text: string, good: boolean, bad: boolean}}
 */
export const toneLine = (text, tone = null) => ({ text, good: tone === "good", bad: tone === "bad" });

/**
 * Handle clicks on a card's buttons, holding each button disabled until its
 * handler finishes so a double click doesn't act twice.
 * @param {HTMLElement} element
 * @param {string} selector
 * @param {(button: HTMLElement, event: MouseEvent) => Promise<unknown>} handler
 */
export function onCardClick(element, selector, handler) {
	element.addEventListener("click", async (event) => {
		const button = event.target.closest(selector);
		if (!button || button.disabled) return;
		event.preventDefault();
		button.disabled = true;
		try {
			await handler(button, event);
		} finally {
			button.disabled = false;
		}
	});
}

/**
 * Add a bar of buttons to a rendered card, each carrying `data-<dataKey>`
 * set to its action plus any `data` of its own.
 * @param {HTMLElement} html
 * @param {{action: string, label: string, icon: string, data?: Record<string, string>}[]} controls
 * @param {string} dataKey  A dataset key, e.g. "checkAction" for `data-check-action`.
 * @param {(button: HTMLElement) => Promise<unknown>} handler
 */
export function appendControls(html, controls, dataKey, handler) {
	const bar = document.createElement("div");
	bar.className = "spycraft-card-controls";
	for (const { action, label, icon, data = {} } of controls) {
		const button = document.createElement("button");
		button.type = "button";
		Object.assign(button.dataset, data, { [dataKey]: action });
		button.innerHTML = `<i class="${icon}" inert></i> `;
		button.append(label);
		bar.append(button);
	}
	(html.querySelector(".message-content") ?? html).append(bar);
	onCardClick(bar, "button", handler);
}

/**
 * A record of the outcome each card was last kept in step with, for a pass that keeps something in step with cards
 * (an attack card's dodge, team mark or hit): one updated with the same outcome needs nothing done. Cards are forgotten
 * as they're deleted, and every card once a combat ends, since what they give lasts only in a started combat.
 * A pass that fails calls its forget, so the card's next update tries it again.
 * @returns {((message: ChatMessage, outcome: unknown) => boolean) & {forget: (message: ChatMessage) => void}} Whether
 *   the card's outcome is new, which records it.
 */
export function outcomeTracker() {
	const seen = new Map();
	let hooked = false;
	const changed = (message, outcome) => {
		if (!hooked) {
			hooked = true;
			Hooks.on("deleteChatMessage", (deleted) => seen.delete(deleted.id));
			Hooks.on("deleteCombat", () => seen.clear());
		}
		if (seen.has(message.id) && seen.get(message.id) === outcome) return false;
		seen.set(message.id, outcome);
		return true;
	};
	changed.forget = (message) => seen.delete(message.id);
	return changed;
}

/** @returns {object|null} Dice So Nice's API, when the module is on. */
export const diceSoNice = () => (game.modules.get("dice-so-nice")?.active ? game.dice3d ?? null : null);

/**
 * Show a roll with Dice So Nice, if it's installed, to whoever can see the message.
 * @param {Roll} roll
 * @param {ChatMessage} [message]
 */
export async function showDice(roll, message) {
	const dice3d = diceSoNice();
	if (!dice3d) return;
	await dice3d.showForRoll(roll, game.user, true, message?.whisper?.length ? message.whisper : null, message?.blind ?? false);
}
