import { campaignBans } from "../actions/campaign-bans.js";
import { campaignSetup } from "../actions/campaign-setup.js";
import { seasonCampaign } from "../actions/campaign.js";
import { byName, qualityHint, qualityName, signed, t } from "../i18n.js";
import { CAMPAIGN_QUALITIES, historicalMultiplier, qualitiesXp } from "../rules/campaign-qualities.js";
import { FEAT_TREES } from "../config.js";
import { BAN_NAME_MAX, BOOK_CLASSES, classBanned } from "../rules/campaign-bans.js";
import { NAME_MAX, ORGANIZATION_PRESETS } from "../rules/campaign-setup.js";
import { SETTINGS } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { featTreeLabel } from "./feat-labels.js";
import { settingRowFor } from "./settings-tab.js";

/** The settings the Campaign page shows, whose change redraws it (GmToolkitSheet's updateSetting hook). */
export const CAMPAIGN_PANEL_SETTINGS = Object.freeze([SETTINGS.campaignSetup, SETTINGS.campaignBans, SETTINGS.startingLevel, SETTINGS.initiativeMode, SETTINGS.campaign]
	.map((key) => `${SYSTEM_ID}.${key}`));

/**
 * Game Control's Campaign page (module/sheets/GmToolkitSheet.js), where the GC sets up the campaign: the agents'
 * Organization (a ready-made name picked from its list, or their own typed), the campaign's name, the starting level
 * and the initiative rules, each written as it's changed, and the season's campaign qualities (p407–424), each with its
 * rule in its tooltip, and the XP they make each mission, and with the historical quality in play its year, written as
 * it's changed (setSeasonYear). The qualities are chosen in their own window
 * (module/apps/CampaignQualitiesApp.js). New agents take the two names where theirs are blank (agentSetupUpdate).
 * A tooltip's rule is the book's own where the GC imported their copy (module/rules/quality-text.js), ours otherwise.
 * Last, what the GC leaves out of the campaign (p43, p67, p210; module/rules/campaign-bans.js): a tick for each class,
 * the book's and the world's own, and for each feat tree, and a field of single feats by name, each written as it's
 * changed (GmToolkitSheet's _onChangeForm).
 * @param {Record<string, string>} [book={}] The imported descriptions by key (bookTable("qualities")).
 * @returns {object}
 */
export function toolkitCampaignContext(book = {}) {
	const setup = campaignSetup();
	const season = seasonCampaign();
	return {
		organization: setup.organization,
		campaign: setup.campaign,
		nameMax: NAME_MAX,
		presets: ORGANIZATION_PRESETS.map((group) => ({
			caption: t(`spycraft.campaignSetup.presets.${group.group}`),
			names: group.names
		})),
		// The two settings' controls as the Settings page draws them, their bounds and choices read off their registrations.
		level: settingRowFor(SETTINGS.startingLevel),
		initiative: settingRowFor(SETTINGS.initiativeMode),
		qualities: season.qualities
			.map((key) => ({
				key,
				name: qualityName(key),
				tooltip: qualityHint(key, CAMPAIGN_QUALITIES[key]?.xp ?? 0, book)
			}))
			.sort(byName),
		xp: season.qualities.length ? t("spycraft.campaign.seasonXp", { xp: signed(qualitiesXp(new Set(season.qualities))) }) : "",
		bans: bansContext(),
		// The historical quality's year and what it does to money (Table 7.4, p409), only while the quality is in play.
		historical: season.qualities.includes("historical"),
		year: season.year ?? "",
		money: season.year ? t("spycraft.campaign.money", { multiplier: historicalMultiplier(season.year) }) : ""
	};
}

/**
 * What the campaign leaves out, as the Campaign page's ticks and field: the base classes, the expert classes (with
 * the world's own classes by their tier), the feat trees, and the feats left out by name.
 * @returns {{groups: {id: string, kind: "classes"|"trees", title: string, entries: {key: string, name: string, banned: boolean}[]}[],
 *   feats: string, nameMax: number}}
 */
function bansContext() {
	const bans = campaignBans();
	// The world's own classes, after the book's of their tier.
	const world = (globalThis.game?.items ?? []).filter((item) => item.type === "class");
	const classes = (tier) => [...new Set([...BOOK_CLASSES[tier], ...world.filter((item) => (item.system.tier ?? "base") === tier).map((item) => item.name)])]
		.map((name) => ({ key: name, name, banned: classBanned(bans, name) }));
	return {
		groups: [
			{ id: "base", kind: "classes", title: t("spycraft.bans.baseClasses"), entries: classes("base") },
			{ id: "expert", kind: "classes", title: t("spycraft.bans.expertClasses"), entries: classes("expert") },
			{ id: "trees", kind: "trees", title: t("spycraft.bans.featTrees"), entries: FEAT_TREES.map((tree) => ({ key: tree, name: featTreeLabel(tree), banned: bans.trees.includes(tree) })) }
		],
		feats: bans.feats.join(", "),
		nameMax: BAN_NAME_MAX * 20
	};
}
