import { isSeedingGM } from "../macros.js";
import { SETUP_DEFAULT, agentDefaults, cleanSetup } from "../rules/campaign-setup.js";
import { SETTINGS, patchSetting, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { registerCampaignBansSetting } from "./campaign-bans.js";

/**
 * The GC's campaign setup as the rest of the system reads it: the stored names, and what a new agent takes from them.
 * The GC sets it on Game Control's Campaign page (module/sheets/toolkit-campaign.js); the rules are
 * module/rules/campaign-setup.js.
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

/** Called during init: the setting, and the one for what the campaign leaves out (module/actions/campaign-bans.js). */
export function registerCampaignSetupSetting() {
	registerCampaignBansSetting();
	game.settings.register(SYSTEM_ID, SETTINGS.campaignSetup, { scope: "world", config: false, type: Object, default: { ...SETUP_DEFAULT } });
}

/**
 * Change one of the setup's names, as the Campaign page does. Both names are one setting, so each write waits for the
 * one before (patchSetting).
 * @param {"organization"|"campaign"} field
 * @param {string} value
 * @returns {Promise<void>}
 */
export async function setCampaignName(field, value) {
	const known = ["organization", "campaign"].includes(field);
	await patchSetting(SETTINGS.campaignSetup, (stored) => {
		if (!known) return null;
		const setup = cleanSetup(stored ?? SETUP_DEFAULT);
		const next = cleanSetup({ ...setup, [field]: value });
		return next[field] !== setup[field] ? next : null;
	});
}

/**
 * Called at ready: the active GC is shown the Campaign page once, the first time they open a world that hasn't shown it.
 * It's marked shown first, so it's never shown twice.
 * @param {() => unknown} open Opens the Campaign page.
 */
export async function offerCampaignSetup(open) {
	if (!isSeedingGM() || campaignSetup().done) return;
	await patchSetting(SETTINGS.campaignSetup, (stored) => ({ ...cleanSetup(stored ?? SETUP_DEFAULT), done: true }));
	await open();
}
