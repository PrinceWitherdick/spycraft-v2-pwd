import { NO_CAMPAIGN, campaignEffects, cqbRange, isCampaignQuality, qualitiesXp } from "../rules/campaign-qualities.js";
import { NO_REVIEW, normalizeReview } from "../rules/events.js";
import { gearRestrictionEffects, normalizeMission } from "../rules/mission.js";
import { CAMPAIGN_HOOK, MISSION_HOOK, SETTINGS, patchSetting, safeSetting } from "../settings.js";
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

/**
 * @param {object} [stored] The campaign setting as stored.
 * @returns {{qualities: string[], year: number|null}} The season's qualities and the historical year.
 */
const seasonOf = (stored = {}) => ({
	qualities: Array.isArray(stored.qualities) ? stored.qualities.filter(isCampaignQuality) : [],
	year: Number.isFinite(stored.year) ? stored.year : null
});

/** @returns {{qualities: string[], year: number|null}} The season's qualities and the historical year. */
export const seasonCampaign = () => seasonOf(safeSetting(SETTINGS.campaign, {}));

/** @returns {import("../rules/mission.js").Ledger} The mission ledger. */
export const currentMission = () => normalizeMission(safeSetting(SETTINGS.mission, {}));

/**
 * @returns {boolean} Whether the mission is in its Intel Phase (p219, p400): from New Mission until the GC ends it or
 *   the first scene ends (setIntelPhase in module/actions/mission.js).
 */
export const inIntelPhase = () => currentMission().intelPhase;

/** @returns {string[]} Every quality in play, the season's and this mission's. */
export function activeQualityKeys() {
	const mission = currentMission().qualities.map((entry) => entry.key);
	return [...new Set([...seasonCampaign().qualities, ...mission])];
}

/** @returns {import("../rules/campaign-qualities.js").CampaignEffects} */
export function activeCampaign() {
	if (cached) return cached;
	try {
		cached = campaignEffects(activeQualityKeys(), { year: seasonCampaign().year, netWorthScale: safeSetting(SETTINGS.netWorthScale, 1) });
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
 * The campaign setting to store for a season.
 * @param {{qualities: string[], year: number|null}} campaign
 * @returns {{qualities: string[], year: number|null}}
 */
const seasonValue = ({ qualities, year }) => ({
	qualities: [...new Set(qualities)].filter(isCampaignQuality),
	year: Number.isFinite(year) ? Math.trunc(year) : null
});

/**
 * Save the season's qualities and year, after any change to them on its way (patchSetting). GM only.
 * @param {{qualities: string[], year: number|null}} campaign
 */
export async function saveSeason(campaign) {
	await patchSetting(SETTINGS.campaign, () => seasonValue(campaign));
}

/**
 * Set the historical quality's year (p409), keeping the season's qualities as stored when it's written. From Game
 * Control's Campaign page.
 * @param {number|null} year Null, or anything not a number, clears it.
 * @returns {Promise<void>}
 */
export async function setSeasonYear(year) {
	await patchSetting(SETTINGS.campaign, (stored) => seasonValue({ qualities: seasonOf(stored).qualities, year }));
}

/**
 * Set the season's qualities, keeping the historical year as stored when they're written. From the Campaign Qualities
 * window (module/apps/CampaignQualitiesApp.js).
 * @param {string[]} qualities
 * @returns {Promise<void>}
 */
export async function setSeasonQualities(qualities) {
	await patchSetting(SETTINGS.campaign, (stored) => seasonValue({ qualities, year: seasonOf(stored).year }));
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

/** @returns {{dice: number, streak: number, mission: number}} The team's review, if it's under one (p406). */
export const currentReview = () => normalizeReview(safeSetting(SETTINGS.review, NO_REVIEW));

/** @type {{restrictions: ReturnType<typeof gearRestrictionEffects>, review: ReturnType<typeof currentReview>}|null} */
let missionGear = null;

/**
 * What the mission does to the agents' picks: Table 7.8's restrictions from
 * the ledger (p439), and a review's lower Caliber (p406). Worked out once and
 * again when the ledger or the review changes.
 * @returns {{restrictions: ReturnType<typeof gearRestrictionEffects>, review: ReturnType<typeof currentReview>}}
 */
export function missionGearRules() {
	if (missionGear) return missionGear;
	try {
		missionGear = { restrictions: gearRestrictionEffects(currentMission().gearRestrictions), review: currentReview() };
	} catch {
		return { restrictions: gearRestrictionEffects([]), review: NO_REVIEW };
	}
	return missionGear;
}

/** Work the agents out again if the mission's rules on gear changed. */
function rederiveMissionGear() {
	if (!missionGear) return;
	const before = JSON.stringify(missionGear);
	missionGear = null;
	if (before === JSON.stringify(missionGearRules())) return;
	rederiveActors(actorsInPlay({ allScenes: true, type: "agent" }));
}

/** Called during init. */
export function registerCampaign() {
	Hooks.on(CAMPAIGN_HOOK, rederive);
	Hooks.on(MISSION_HOOK, rederiveMissionGear);
	Hooks.once("ready", rederiveMissionGear);
	// Actors may be prepared before the settings can be read; work them out again once they can, if that changes anything.
	Hooks.once("ready", rederive);
}
