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
