import { activeCampaign, inIntelPhase } from "../actions/campaign.js";
import { NATURES } from "../data-models/campaign-fields.js";
import { checkTitle, t } from "../i18n.js";
import { cakewalkLimit } from "../rules/campaign-qualities.js";
import { CHECKS } from "../rules/checks-table.js";

/** Every typed check, sorted by name, for cakewalk's picks; built once per language, as it never changes. */
let checkOptions = { lang: null, options: [] };

/** @returns {{value: string, label: string}[]} */
function cakewalkOptions() {
	if (checkOptions.lang !== game.i18n.lang) {
		checkOptions = {
			lang: game.i18n.lang,
			options: CHECKS.map((row) => ({ value: `${row.skill}.${row.key}`, label: checkTitle(row.skill, row.key) }))
				.sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang))
		};
	}
	return checkOptions.options;
}

/**
 * What an actor's sheet shows of the campaign qualities that ask something
 * of it (p408–410): black and white's nature, modular's traded feats,
 * cakewalk's picks and feat purchase. Each part is null when its quality
 * isn't in play.
 * @param {Actor} actor
 */
export function campaignRecordContext(actor) {
	const campaign = activeCampaign();
	const system = actor.system;
	const agent = actor.type === "agent";
	const context = {
		nature: campaign.natureBonus ? {
			options: Object.fromEntries([["", "spycraft.campaign.natures.none"], ...NATURES.map((key) => [key, `spycraft.campaign.natures.${key}`])]),
			selected: system.nature ?? ""
		} : null,
		modular: agent && campaign.modularFeatCost ? { value: system.modularFeats, hint: t("spycraft.campaign.modularHint", { cost: campaign.modularFeatCost }) } : null,
		cakewalk: agent && campaign.cakewalkPicks ? {
			limit: cakewalkLimit(campaign, system.attributes.int.mod),
			selected: [...(system.cakewalkChecks ?? [])],
			options: cakewalkOptions(),
			// Picked in the Intel Phase (p408): a player can't change them after it; the GC still can.
			locked: !inIntelPhase() && !game.user.isGM
		} : null,
		featPurchase: agent && campaign.featPurchase ? { bought: system.purchasedFeats } : null
	};
	context.any = Object.values(context).some(Boolean);
	return context;
}
