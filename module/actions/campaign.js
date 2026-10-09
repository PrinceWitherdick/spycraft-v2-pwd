import { NO_CAMPAIGN, campaignEffects, cqbRange, isCampaignQuality, qualitiesXp } from "../rules/campaign-qualities.js";
import { normalizeMission } from "../rules/mission.js";
import { CAMPAIGN_HOOK, SETTINGS, safeSetting, setSetting } from "../settings.js";
import { actorsInPlay, rederiveActors } from "./scene.js";

/**
 * The campaign qualities in play (p407–410): the season's, from the campaign
 * setting, and the mission's, from the ledger, scripted or added during play.
 * Data models and rolls read `activeCampaign()`; it's worked out once and
 * again whenever either setting changes.
 */

/** @type {import("../rules/campaign-qualities.js").CampaignEffects|null} */
let cached = null;

/**
 * A character's CQB Range: the campaign's (gladiators bring it in to 20 ft., gunmen out to 60 ft., p409), or
 * their own where a feat takes it further (Marksmanship Supremacy's 60 ft., p184).
 * @param {Actor|null} actor
 * @returns {number} In feet.
 */
export const cqbRangeOf = (actor) => Math.max(cqbRange(activeCampaign()), actor?.system?.featEffects?.cqbRange ?? 0);

/** @returns {{qualities: string[], year: number|null}} The season's qualities and the historical year. */
export function seasonCampaign() {
	const stored = safeSetting(SETTINGS.campaign, {});
	return {
		qualities: Array.isArray(stored.qualities) ? stored.qualities.filter(isCampaignQuality) : [],
		year: Number.isFinite(stored.year) ? stored.year : null
	};
}

/** @returns {import("../rules/mission.js").Ledger} The mission ledger. */
export const currentMission = () => normalizeMission(safeSetting(SETTINGS.mission, {}));

/** @returns {string[]} Every quality in play, the season's and this mission's. */
export function activeQualityKeys() {
	const mission = currentMission().qualities.map((entry) => entry.key);
	return [...new Set([...seasonCampaign().qualities, ...mission])];
}

/** @returns {import("../rules/campaign-qualities.js").CampaignEffects} */
export function activeCampaign() {
	if (cached) return cached;
	try {
		cached = campaignEffects(activeQualityKeys(), { year: seasonCampaign().year });
	} catch {
		return NO_CAMPAIGN;
	}
	return cached;
}

/**
 * The XP the qualities scripted for this mission and the season add to its
 * base reward (p407, p437). Qualities added in play with GC dice add none (p400).
 * @returns {number}
 */
export function scriptedQualitiesXp() {
	const scripted = currentMission().qualities.filter((entry) => entry.scripted).map((entry) => entry.key);
	return qualitiesXp(new Set([...seasonCampaign().qualities, ...scripted]));
}

/**
 * Save the season's qualities and year. GM only.
 * @param {{qualities: string[], year: number|null}} campaign
 */
export async function saveSeason({ qualities, year }) {
	await setSetting(SETTINGS.campaign, {
		qualities: [...new Set(qualities)].filter(isCampaignQuality),
		year: Number.isFinite(year) ? Math.trunc(year) : null
	});
}

/** Work every actor out again with the qualities now in play, if they changed. */
function rederive() {
	// Nothing has read the qualities yet, so nothing was worked out with old ones.
	if (!cached) return;
	const before = JSON.stringify([cached.keys, cached.money, cached.year]);
	cached = null;
	if (before === JSON.stringify([activeCampaign().keys, activeCampaign().money, activeCampaign().year])) return;
	rederiveActors(actorsInPlay({ allScenes: true }));
}

/** Called during init. */
export function registerCampaign() {
	Hooks.on(CAMPAIGN_HOOK, rederive);
	// Actors may be prepared before the settings can be read; work them out again once they can, if that changes anything.
	Hooks.once("ready", rederive);
}
