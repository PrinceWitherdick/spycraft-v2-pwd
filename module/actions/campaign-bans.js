import { FEAT_TREES } from "../config.js";
import { BANS_DEFAULT, cleanBans, parseBanNames, withBan } from "../rules/campaign-bans.js";
import { CAMPAIGN_HOOK, SETTINGS, patchSetting, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { actorsInPlay, rederiveActors } from "./scene.js";

/**
 * The classes and feats the GC leaves out of the campaign (p43, p67, p210), as the rest of the system reads them. The
 * GC sets them on Game Control's Campaign page (module/sheets/toolkit-campaign.js); the rules are
 * module/rules/campaign-bans.js.
 */

/** @returns {{classes: string[], trees: string[], feats: string[]}} What the world leaves out, as stored. */
export const campaignBans = () => cleanBans(safeSetting(SETTINGS.campaignBans, BANS_DEFAULT), FEAT_TREES);

/**
 * Called during init: the setting. A change works every agent and NPC out again, for their warnings, and tells the
 * windows that follow the campaign (the feat tree, an open builder) as a campaign quality's does.
 */
export function registerCampaignBansSetting() {
	game.settings.register(SYSTEM_ID, SETTINGS.campaignBans, {
		scope: "world",
		config: false,
		type: Object,
		default: { classes: [], trees: [], feats: [] },
		onChange: () => {
			rederiveActors(actorsInPlay({ allScenes: true }));
			Hooks.callAll(CAMPAIGN_HOOK);
		}
	});
}

/**
 * Leave a class or a feat tree out, or let it back in, as the Campaign page's ticks do. Each write waits for the one
 * before (patchSetting).
 * @param {"classes"|"trees"} kind
 * @param {string} key The class's name or the tree's key.
 * @param {boolean} on
 * @returns {Promise<void>}
 */
export async function setCampaignBan(kind, key, on) {
	if (!["classes", "trees"].includes(kind)) return;
	await patchSetting(SETTINGS.campaignBans, (stored) => {
		const bans = cleanBans(stored ?? BANS_DEFAULT, FEAT_TREES);
		const next = cleanBans(withBan(bans, kind, key, on), FEAT_TREES);
		return JSON.stringify(next) === JSON.stringify(bans) ? null : next;
	});
}

/**
 * Set the feats left out by name, from the Campaign page's field: names apart by commas.
 * @param {string} text
 * @returns {Promise<void>}
 */
export async function setBannedFeats(text) {
	await patchSetting(SETTINGS.campaignBans, (stored) => {
		const bans = cleanBans(stored ?? BANS_DEFAULT, FEAT_TREES);
		const next = { ...bans, feats: parseBanNames(text) };
		return JSON.stringify(next) === JSON.stringify(bans) ? null : next;
	});
}
