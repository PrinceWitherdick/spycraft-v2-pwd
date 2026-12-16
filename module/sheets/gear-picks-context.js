import { inIntelPhase } from "../actions/campaign.js";
import { archetypeOf } from "../actions/archetypes.js";
import { t } from "../i18n.js";
import { UPGRADE_CATEGORIES } from "../rules/gear.js";
import { caliberNumeral } from "../rules/wealth.js";
import { categoryLabel, categoryOptions } from "./gear-labels.js";

/**
 * The mission picks by category (p220–221): each category's class picks and
 * Charisma adjustment against the picks spent and held in Reserve, the team
 * pick and the picks traded for upgrades (p214). The Modern sheet's Gear tab
 * draws it as a panel (panels/gear-picks.hbs), and the Classic sheet opens it
 * in its own window (module/apps/GearPicksApp.js), since the record sheet's
 * Mission Gear box holds only the gear itself (p502).
 * @param {Actor} actor An agent.
 */
export function gearPicksContext(actor) {
	const system = actor.system;
	const loadout = system.loadout;
	const { picks } = loadout;
	const charisma = picks.charisma;
	// An agent built from an archetype can take its signature mission gear with the picks left (module/actions/archetypes.js).
	const archetype = actor.isOwner ? archetypeOf(actor) : null;
	return {
		kit: archetype ? { hint: t("spycraft.archetypes.kitHint", { name: t(`spycraft.archetypes.${archetype.key}.name`) }) } : null,
		picks,
		categories: picks.categories.map((entry) => ({
			...entry,
			label: categoryLabel(entry.key),
			reserve: system.gear.reserve.picks[entry.key],
			bad: entry.over > 0
		})),
		trades: UPGRADE_CATEGORIES.map((key) => ({ key, label: categoryLabel(key), value: system.gear.upgradeTrades[key] })),
		totalLine: t("spycraft.loadout.total", picks.total),
		caliberLine: t("spycraft.loadout.caliberLine", {
			caliber: caliberNumeral(loadout.missionCaliber),
			team: caliberNumeral(loadout.teamCaliber)
		}),
		// Picks are made in the Intel Phase; after it, gear comes by Request check (p219–221).
		intelOver: inIntelPhase() ? "" : t("spycraft.loadout.intelOver"),
		classPicksLine: system.gearPicks ? t("spycraft.loadout.classPicks", { picks: system.gearPicks }) : t("spycraft.loadout.noClassPicks"),
		charismaLine: charisma.bonus
			? t("spycraft.loadout.charismaBonus", { count: charisma.bonus, categories: charisma.categories.map(categoryLabel).join(", "), used: charisma.used })
			: charisma.penalty ? t("spycraft.loadout.charismaPenalty", { count: charisma.penalty }) : "",
		teamPickOptions: [{ value: "", label: t("spycraft.loadout.none") }, ...categoryOptions()],
		upgrades: Object.entries(loadout.upgrades).filter(([, entry]) => entry.allowed || entry.used)
			.map(([letter, entry]) => t("spycraft.loadout.upgradesLine", { category: categoryLabel(letter), ...entry })).join(" · "),
		// At Caliber V a pick a Caliber higher gives upgrades instead, or nothing for gear that takes none (p214; F-225).
		raisedAtV: (loadout.raisedAtV ?? []).map(({ category, takes, upgrades }) => t(takes ? "spycraft.loadout.raisedUpgrades" : "spycraft.loadout.raisedNone", {
			category: category ? categoryLabel(category) : t("spycraft.swap.anyCategory"), count: upgrades
		})).join(" ")
	};
}
