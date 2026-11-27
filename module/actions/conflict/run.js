import { postCard, renderCard, toneLine } from "../../chat/cards.js";
import { localizeMessage, t, warn } from "../../i18n.js";
import { advantageMessage } from "../../rules/conflict-view.js";
import { SIDES, clampLead, durationMessage, otherSide, roleOf } from "../../rules/conflicts.js";
import { askActiveGm, serialQueue } from "../../queries.js";
import { SETTINGS, setSetting } from "../../settings.js";
import { QUERY } from "./constants.js";
import { allConflicts, controlsSide, getConflict } from "./reading.js";
import { HANDLERS } from "./handlers.js";

// ---------- Running an action on the active GM ----------

/**
 * The core commands an Advantage left a side this round (p375), the computer they're on, and who runs them.
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @param {User} [user=game.user]
 * @returns {{count: number, computer: string, actor: string}}
 */
export function commandsLeft(id, side, grant, user = game.user) {
	const conflict = getConflict(id);
	if (conflict?.type !== "hacking" || conflict.status !== "active" || !SIDES.includes(side) || !controlsSide(conflict, side, user)) {
		return { count: 0, computer: "", actor: "" };
	}
	return { count: conflict.sides[side].commands?.[grant] ?? 0, computer: conflict.sides[otherSide(side)].computer ?? "", actor: conflict.sides[side].roller ?? "" };
}

/**
 * Spend one of a side's core commands, on the active GM's client. GM only.
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @param {User} user Who asked.
 * @returns {Promise<{spent: boolean}>}
 */
export const spendCommand = (id, side, grant, user) => runAction("spendCommand", { id, side, grant }, user);

/**
 * Give back a core command spent on one that didn't run, on the active GM's client (M157).
 * @param {string} id
 * @param {string} side
 * @param {"advantage"|"seize"|"probe"} grant
 * @returns {Promise<unknown>}
 */
export const refundCommand = (id, side, grant) => runAction("refundCommand", { id, side, grant }, game.user);

/**
 * Run a conflict action, here if this is the active GM's client, otherwise
 * by asking the active GM.
 * @param {string} action A key of HANDLERS.
 * @param {object} data
 * @returns {Promise<unknown>}
 */
export async function conflictAction(action, data) {
	if (game.users.activeGM === game.user) return runAction(action, data, game.user);
	const answer = await askActiveGm(QUERY, { ...data, action }, "spycraft.conflict.needsGM");
	if (answer?.warning) warn(answer.warning);
	return answer;
}

/**
 * Run a task after every task queued before it on this client. Handlers read a conflict, await,
 * then save their copy, so two at once would overwrite each other's changes.
 */
export const queued = serialQueue();

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 * @returns {Promise<unknown>}
 */
export async function runAction(action, data, user) {
	const handler = HANDLERS[action];
	// What a handler asks the GC comes from its own `ask`, never from the request (M157).
	const { asked: _sent, ...input } = data ?? {};
	if (!handler?.ask || (handler.gm && !user.isGM)) return queued(() => runQueuedAction(action, input, user));
	// A handler that asks the GC something asks before it joins the queue, so the other conflicts' actions don't wait
	// behind its dialog; its run checks again once its turn comes (M157).
	const conflict = getConflict(input.id);
	if (!conflict) return { warning: "spycraft.conflict.gone" };
	const asked = await handler.ask(conflict, input, user);
	if (asked == null) return null;
	if (asked.warning) {
		if (user === game.user) warn(asked.warning);
		return asked;
	}
	return queued(() => runQueuedAction(action, { ...input, asked }, user));
}

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 */
async function runQueuedAction(action, data, user) {
	const handler = HANDLERS[action];
	if (!handler) return null;
	if (handler.gm && !user.isGM) return { warning: "spycraft.conflict.gmOnly" };
	const conflict = handler.create ? null : getConflict(data.id);
	if (!handler.create && !conflict) return { warning: "spycraft.conflict.gone" };
	const answer = await handler.run(conflict, data, user);
	if (answer?.warning && user === game.user) warn(answer.warning);
	return answer ?? null;
}

/**
 * Save conflicts, in one write.
 * @param {...object} conflicts
 */
export async function save(...conflicts) {
	// The Room's ease is worked out afresh for each copy read (withRoomEase), never kept.
	const stored = (conflict) => {
		// The Lead stays a whole number from 0 to 10, however it was moved, here and in what the action reads after (M157).
		if (Object.hasOwn(conflict, "lead")) conflict.lead = clampLead(conflict.lead) ?? 5;
		const copy = { ...conflict };
		delete copy.roomEase;
		return copy;
	};
	await setSetting(SETTINGS.conflicts, { ...allConflicts(), ...Object.fromEntries(conflicts.map((conflict) => [conflict.id, stored(conflict)])) });
}

/**
 * Post a conflict card.
 * @param {object} conflict
 * @param {object} context title and lines ({text, tone}).
 */
export async function postConflictCard(conflict, { title, lines = [], advantages = [] }) {
	const content = await renderCard("conflict-card", {
		name: conflict.name,
		type: t(`spycraft.conflict.types.${conflict.type}`),
		title,
		lines: lines.map(({ text, tone }) => toneLine(text, tone)),
		advantages
	});
	return postCard(null, content, { mode: "public", flags: { conflictCard: { id: conflict.id } } });
}

/**
 * A side's name with its role: "Kevin (Predator)".
 * @param {object} conflict
 * @param {string} side
 * @returns {string}
 */
export function sideName(conflict, side) {
	return t("spycraft.conflict.sideName", { name: conflict.sides[side].label, role: t(`spycraft.conflict.roles.${roleOf(conflict, side)}`) });
}

/**
 * A round's length as words.
 * @param {number|null} seconds
 * @returns {string}
 */
export function durationLabel(seconds) {
	return seconds == null ? "—" : localizeMessage(durationMessage(seconds));
}

/**
 * An Advantage as the card lists it: its name, how many times, and what that comes to.
 * @param {string} type
 * @param {string} key
 * @param {number} count
 * @returns {{name: string, count: number, text: string}}
 */
export function advantageEntry(type, key, count) {
	const message = advantageMessage(type, key, count, (entry) => game.i18n.has(entry));
	return { name: t(message.name), count, text: t(message.text, message.data) };
}
