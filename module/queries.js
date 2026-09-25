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
