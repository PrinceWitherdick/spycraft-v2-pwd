import { isSeedingGM } from "../macros.js";
import { SETUP_DEFAULT, agentDefaults, cleanSetup } from "../rules/campaign-setup.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * The GC's campaign setup as the rest of the system reads it: the stored names, and what a new agent takes from them.
 * The window is module/apps/CampaignSetupApp.js; the rules module/rules/campaign-setup.js.
 */

/** @returns {{done: boolean, organization: string, campaign: string}} The world's setup as stored. */
export const campaignSetup = () => cleanSetup(safeSetting(SETTINGS.campaignSetup, SETUP_DEFAULT));

/**
 * The names a new agent takes from the setup, as an update to its system data: blank fields only.
 * @param {{allegiance?: string, faction?: string, details?: {campaign?: string}}} system The new agent's system data.
 * @returns {object} Paths to values, empty when there's nothing to fill.
 */
export function agentSetupUpdate(system = {}) {
	const fill = agentDefaults(campaignSetup(), { allegiance: system.allegiance, faction: system.faction, campaign: system.details?.campaign });
	return {
		...(fill.faction ? { "system.faction": fill.faction } : {}),
		...(fill.campaign ? { "system.details.campaign": fill.campaign } : {})
	};
}

/** Called during init: the setting. */
export function registerCampaignSetupSetting() {
	game.settings.register(SYSTEM_ID, SETTINGS.campaignSetup, { scope: "world", config: false, type: Object, default: { ...SETUP_DEFAULT } });
}

/**
 * Called at ready: the active GC is asked once, the first time they open a world that hasn't seen the window.
 * @param {() => unknown} open Opens the window.
 */
export function offerCampaignSetup(open) {
	if (!isSeedingGM() || campaignSetup().done) return;
	open();
}
