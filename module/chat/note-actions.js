import { askOrRun } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState } from "./cards.js";

/**
 * A chat note with one button that's spent once it's used: Overrun's final attack on a drop note (p46), Striking
 * Stance's on an approach note (p181). The note's flag holds the state, with `used`; the button shows for the owners
 * of the character the state names while it's unused, and the active GM marks it used once the button's work is done.
 */

/**
 * Set one kind of note up, during init.
 * @param {object} kind
 * @param {string} kind.flag The flag the note's state is under.
 * @param {string} kind.query The query that marks it used, on the active GM's client.
 * @param {(state: object) => string} kind.owner The UUID of the character whose owners use the button.
 * @param {{action: string, icon: string, label: (state: object) => string}} kind.button
 * @param {(message: ChatMessage, state: object) => Promise<unknown>} kind.run The button's work: something truthy once
 *   it's done, which spends the note.
 * @param {(state: object) => boolean} [kind.offered] Whether the note offers its button at all.
 * @param {(state: object) => Promise<void>} [kind.spend] What else spending it does, on the active GM's client.
 * @returns {(data: {messageId: string}, context: {user: User}) => Promise<boolean>} The query's handler.
 */
export function registerNoteAction({ flag, query, owner, button, run, offered = () => true, spend = async () => {} }) {
	const markUsed = async ({ messageId }, { user }) => {
		const message = game.messages.get(messageId);
		const state = flagState(message, flag);
		const actor = state ? fromUuidSync(owner(state)) : null;
		if (!state || state.used || !offered(state) || !actor?.testUserPermission(user, "OWNER")) return false;
		await message.setFlag(SYSTEM_ID, flag, { ...state, used: true });
		await spend(state);
		return true;
	};
	CONFIG.queries[query] = markUsed;
	Hooks.on("renderChatMessageHTML", (message, html) => {
		const state = flagState(message, flag);
		if (!state || state.used || !offered(state) || !fromUuidSync(owner(state))?.isOwner) return;
		appendControls(html, [{ action: button.action, icon: button.icon, label: button.label(state) }], "noteAction", async () => {
			const done = await run(message, flagState(message, flag));
			if (done) await askOrRun(query, markUsed, { messageId: message.id }, { warning: "" });
			return done;
		});
	});
	return markUsed;
}
