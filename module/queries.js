import { askerData, withAsker } from "./foundry-compat.js";
import { t, warn } from "./i18n.js";
import { SYSTEM_ID } from "./system-id.js";

/**
 * Send one of the system's queries to another user's client, with the sender's id in its data (askerData): v14 names
 * the asker in a handler's context, v13 doesn't, so registerQueryAskers reads the id instead. Every system query is
 * sent through this, so none can leave the id out; ESLint rejects a bare \`.query(\` elsewhere.
 * @param {User} user Whose client runs the query.
 * @param {string} query A key of CONFIG.queries.
 * @param {object} data
 * @param {{timeout?: number}} [options]
 * @returns {Promise<unknown>} The handler's answer.
 */
export function queryUser(user, query, data, options) {
	return user.query(query, askerData(data), options);
}

/** How long to wait for a player's answer to a question put to them, or for the active GM's client, in ms. */
export const ANSWER_TIMEOUT = 5 * 60_000;

/** How long the GC's client may take before whoever asked is told they're waiting on it, in ms (M217). */
const SLOW_ANSWER = 4000;

/**
 * Ask the active GM to run one of the system's queries for this user. An answer that fails, or doesn't come in time,
 * is null with a warning (M149), so nothing waits on a GM's client that has hung or gone. One that's slow, since the GC
 * may be asked something first, says so.
 * @param {string} query A key of CONFIG.queries.
 * @param {object} data
 * @param {string} [warning="spycraft.check.needsGM"] Shown when no GM is logged in.
 * @param {object} [options]
 * @param {number} [options.timeout=ANSWER_TIMEOUT] In ms.
 * @returns {Promise<unknown>} The GM's answer, or null when there's no GM to ask or no answer.
 */
export async function askActiveGm(query, data, warning = "spycraft.check.needsGM", { timeout = ANSWER_TIMEOUT } = {}) {
	const gm = game.users.activeGM;
	if (!gm) {
		warn(warning);
		return null;
	}
	const slow = setTimeout(() => ui.notifications.info(t("spycraft.check.gmSlow")), SLOW_ANSWER);
	try {
		return await queryUser(gm, query, data, { timeout });
	} catch (error) {
		console.warn(error);
		warn("spycraft.check.gmNoAnswer");
		return null;
	} finally {
		clearTimeout(slow);
	}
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
 * @param {number} [options.within=timeout] How long the question itself may stay open on another client, in ms, when
 *   answering it goes on to something longer there, such as a save. The handler reads it with answerBy.
 * @param {unknown} [options.fallback=null] The answer when no one can answer, or the asking fails or times out.
 * @returns {Promise<unknown>}
 */
export async function askAnswerer(actor, query, handler, data, { timeout, within = timeout, waiting = "", away = "", fallback = null } = {}) {
	const user = answererFor(actor);
	if (!user) {
		if (away) ui.notifications.warn(away);
		return fallback;
	}
	try {
		if (user === game.user) return await handler(data);
		if (waiting) ui.notifications.info(waiting);
		return await queryUser(user, query, { ...data, answerWithin: within ?? null }, { timeout });
	} catch (error) {
		console.warn(error);
		return fallback;
	}
}

/** How long before the asker gives up a question closes, in ms: enough for the answer to reach them. */
const ANSWER_MARGIN = 3000;

/**
 * When a question another client asked must be answered by, on this client's clock: for a dialog's `closeAt`
 * (module/dialogs.js). Read as the handler starts. Null when it's asked here, where nothing stops waiting.
 * @param {object} data The query's data, as askAnswerer sent it.
 * @returns {number|null}
 */
export function answerBy(data) {
	const within = Number(data?.answerWithin);
	return within > 0 ? Date.now() + Math.max(within - ANSWER_MARGIN, within / 2) : null;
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

/**
 * A serialQueue for each key: each task runs after every task queued for its key before, failed or not. A key's queue
 * goes once nothing waits in it, so keys made and dropped all session (token actors' UUIDs) leave none behind.
 * @returns {(key: string, task: () => Promise<unknown>) => Promise<unknown>} Queues a task; resolves or rejects as it does.
 */
export function keyedQueue() {
	const queues = new Map();
	return async (key, task) => {
		let entry = queues.get(key);
		if (!entry) queues.set(key, (entry = { queue: serialQueue(), pending: 0 }));
		entry.pending += 1;
		try {
			return await entry.queue(task);
		} finally {
			entry.pending -= 1;
			if (!entry.pending && queues.get(key) === entry) queues.delete(key);
		}
	};
}

/**
 * A guard that runs one task per key at a time on this client: a second click while the first is still saving is
 * turned away rather than doing the thing twice.
 * @returns {{(key: string, task: () => Promise<T>, skipped?: S): Promise<T|S>, busy: (key: string) => boolean}}
 *   Runs the task unless one for the key is running, when it resolves to `skipped`; `busy` says whether one is.
 * @template T, S
 */
export function onceAtATime() {
	const running = new Set();
	const run = async (key, task, skipped = undefined) => {
		if (running.has(key)) return skipped;
		running.add(key);
		try {
			return await task();
		} finally {
			running.delete(key);
		}
	};
	run.busy = (key) => running.has(key);
	return run;
}

/**
 * Whether a user may ask the GC's client to place something on a scene for them (M149): a GC, or a player with a token
 * of their own there.
 * @param {User|null|undefined} user
 * @param {Scene|null|undefined} scene
 * @returns {boolean}
 */
export function mayPlaceOn(user, scene) {
	if (!user || !scene) return false;
	return user.isGM || scene.tokens.some((token) => Boolean(token.actor?.testUserPermission(user, "OWNER")));
}

/** Whether this session has been told there's no GC (noteNoGm). */
let toldNoGm = false;

/**
 * Tell a player, once a session, that no GC is logged in (M149): a fight's bookkeeping runs on the active GC's client,
 * so hits, moves and contests wait for one. Nothing is caught up later.
 */
export function noteNoGm() {
	if (toldNoGm || game.user.isGM || game.users.activeGM) return;
	toldNoGm = true;
	warn("spycraft.combat.noGm");
}

/**
 * Tell every one of the system's query handlers who asked, on both cores (M211): v14 names the asker in a handler's
 * context, v13 doesn't, so each handler is wrapped with withAsker, which reads the id senders add (askerData) and
 * never takes it for a GM's. Called at ready, after every handler is registered in init. A system query registered
 * later is wrapped as it's set, with a warning, since none is expected.
 */
export function registerQueryAskers() {
	const wraps = (key, handler) => typeof key === "string" && key.startsWith(`${SYSTEM_ID}.`) && typeof handler === "function" && !handler.withAsker;
	const queries = CONFIG.queries;
	for (const [key, handler] of Object.entries(queries)) if (wraps(key, handler)) queries[key] = withAsker(handler);
	CONFIG.queries = new Proxy(queries, {
		set(target, key, handler) {
			if (wraps(key, handler)) console.warn(`Spycraft | the query ${key} was registered after ready; it's told who asked all the same.`);
			target[key] = wraps(key, handler) ? withAsker(handler) : handler;
			return true;
		}
	});
}
