import { warn } from "./i18n.js";

/**
 * Ask the active GM to run one of the system's queries for this user.
 * @param {string} query A key of CONFIG.queries.
 * @param {object} data
 * @param {string} [warning="spycraft.check.needsGM"] Shown when no GM is logged in.
 * @returns {Promise<unknown>} The GM's answer, or null when there's no GM to ask.
 */
export async function askActiveGm(query, data, warning = "spycraft.check.needsGM") {
	const gm = game.users.activeGM;
	if (!gm) {
		warn(warning);
		return null;
	}
	return gm.query(query, data);
}

/**
 * Run a query's handler here when this user may, or ask the active GM to run it.
 * @param {string} query A key of CONFIG.queries.
 * @param {(data: object, context: {user: User}) => unknown} handler The query's handler.
 * @param {object} data
 * @param {object} [options]
 * @param {boolean} [options.local=game.user.isGM] Whether this user can run it directly.
 * @param {string} [options.warning] Shown when no GM is logged in.
 * @returns {Promise<unknown>} The handler's answer, or null when there's no GM to ask.
 */
export async function askOrRun(query, handler, data, { local = game.user.isGM, warning } = {}) {
	if (local) return handler(data, { user: game.user });
	return askActiveGm(query, data, warning);
}

/**
 * The user who answers for a character: a logged-in player who owns it
 * (their own character first), or the active GM.
 * @param {Actor} actor
 * @returns {User|null}
 */
export function answererFor(actor) {
	const players = game.users.filter((user) => user.active && !user.isGM && actor.testUserPermission(user, "OWNER"));
	return players.find((user) => user.character === actor) ?? players[0] ?? game.users.activeGM ?? null;
}

/** How long to wait for a player's answer to a question put to them, in ms. */
export const ANSWER_TIMEOUT = 5 * 60_000;

/**
 * Ask whoever answers for a character (answererFor) to run one of the system's queries: here when that's this user,
 * and otherwise on their client, with a notice while the asker waits.
 * @param {Actor} actor
 * @param {string} query A key of CONFIG.queries.
 * @param {(data: object) => unknown} handler The query's handler, run here when this user answers.
 * @param {object} data
 * @param {object} [options]
 * @param {number} [options.timeout]  How long to wait for another user's answer, in ms.
 * @param {string} [options.waiting]  Shown while another user is asked; nothing when empty.
 * @param {string} [options.away]     Warned when no one can answer; nothing when empty.
 * @param {unknown} [options.fallback=null] The answer when no one can answer, or the asking fails or times out.
 * @returns {Promise<unknown>}
 */
export async function askAnswerer(actor, query, handler, data, { timeout, waiting = "", away = "", fallback = null } = {}) {
	const user = answererFor(actor);
	if (!user) {
		if (away) ui.notifications.warn(away);
		return fallback;
	}
	try {
		if (user === game.user) return await handler(data);
		if (waiting) ui.notifications.info(waiting);
		return await user.query(query, data, { timeout });
	} catch (error) {
		console.warn(error);
		return fallback;
	}
}

/**
 * A queue that runs each task after every task queued on it before, failed or not. For changes that read a stored
 * value, await, then save their copy, so two at once would overwrite each other's.
 * @returns {(task: () => Promise<unknown>) => Promise<unknown>} Queues a task; resolves or rejects as it does.
 */
export function serialQueue() {
	let last = Promise.resolve();
	return (task) => {
		const run = last.then(task);
		last = run.catch(() => {});
		return run;
	};
}
