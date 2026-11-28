import { campaignSetup } from "../actions/campaign-setup.js";
import { seasonCampaign } from "../actions/campaign.js";
import { qualityName, signed, t } from "../i18n.js";
import { CAMPAIGN_QUALITIES, qualitiesXp } from "../rules/campaign-qualities.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";

/** The settings the Campaign panel shows, whose change redraws it (GmToolkitSheet's updateSetting hook). */
export const CAMPAIGN_PANEL_SETTINGS = Object.freeze([SETTINGS.campaignSetup, SETTINGS.startingLevel, SETTINGS.initiativeMode, SETTINGS.campaign]
	.map((key) => `${SYSTEM_ID}.${key}`));

/**
 * The GC Toolkit's Campaign panel (module/sheets/GmToolkitSheet.js): what the Campaign Setup window holds (the agents'
 * Organization, the campaign's name, the starting level and the initiative rules) and the season's campaign qualities
 * (p407–424), each with its rule in its tooltip, and the XP they make each mission. The panel's button opens the
 * Campaign Setup window (module/apps/CampaignSetupApp.js), which opens the qualities in turn.
 * @returns {object}
 */
export function toolkitCampaignContext() {
	const setup = campaignSetup();
	const season = seasonCampaign();
	const initiative = safeSetting(SETTINGS.initiativeMode, "fluid");
	return {
		organization: setup.organization,
		campaign: setup.campaign,
		level: safeSetting(SETTINGS.startingLevel, 1),
		initiative: t(`spycraft.settings.initiativeMode.${initiative}`),
		qualities: season.qualities
			.map((key) => ({
				key,
				name: qualityName(key),
				tooltip: `${t("spycraft.campaign.xp", { xp: signed(CAMPAIGN_QUALITIES[key]?.xp ?? 0) })}. ${t(`spycraft.campaign.qualities.${key}.text`)}`
			}))
			.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang)),
		xp: season.qualities.length ? t("spycraft.campaign.seasonXp", { xp: signed(qualitiesXp(new Set(season.qualities))) }) : ""
	};
}
