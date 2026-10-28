import { postCard, renderCard, toneLine } from "../../chat/cards.js";
import { localizeMessage, t, warn } from "../../i18n.js";
import { advantageMessage } from "../../rules/conflict-view.js";
import { SIDES, durationMessage, otherSide, roleOf } from "../../rules/conflicts.js";
import { askActiveGm } from "../../queries.js";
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

/** The last action queued on this client: each one waits for the one before. */
let actionQueue = Promise.resolve();

/**
 * Run a task after every task queued before it. Handlers read a conflict, await,
 * then save their copy, so two at once would overwrite each other's changes.
 * @param {() => Promise<unknown>} task
 * @returns {Promise<unknown>}
 */
export function queued(task) {
	const run = actionQueue.then(task);
	actionQueue = run.catch(() => {});
	return run;
}

/**
 * @param {string} action
 * @param {object} data
 * @param {User} user Who asked.
 */
export const runAction = (action, data, user) => queued(() => runQueuedAction(action, data, user));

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
