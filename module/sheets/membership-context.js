import { organizationOf, organizationOptions } from "../actions/membership.js";
import { CATEGORY_LETTERS } from "../config.js";
import { checkName, t } from "../i18n.js";
import { TURNING_POINTS } from "../rules/organizations.js";
import { caliberNumeral } from "../rules/wealth.js";
import { categoryLabel } from "./gear-labels.js";

/**
 * What an agent's or NPC's organization gives it (p391–396), for the
 * membership panel both sheets share: the choice of organization, the leader
 * box, and a line each for the goals, turning points, Sites, Tools and bonus
 * picks that apply.
 * @param {Actor} actor
 * @returns {object}
 */
export function membershipContext(actor) {
	const membership = actor.system.organization;
	const organization = organizationOf(actor);
	const options = organizationOptions();
	// Keep the current choice even when this user can't see it, or saving the form would clear it.
	if (organization && !options.some((option) => option.value === organization.id)) {
		options.push({ value: organization.id, label: organization.name });
	}
	const context = { options, id: membership.id, leader: membership.leader, name: organization?.name ?? "", lines: [] };
	if (!organization) return context;

	const system = organization.system;
	const line = (label, text) => text && context.lines.push({ label: t(`spycraft.organization.${label}`), text });
	line("goalsHeading", system.active.goals.map((goal) => t(`spycraft.organization.goals.${goal.key}`)).join(", "));
	line("boostLine", system.active.turningPoints.map((point) => checkName(TURNING_POINTS[point.key] ?? point.check)).filter(Boolean).join(", "));
	line("siteLine", system.active.sites.map((site) => site.name || t(`spycraft.organization.siteRequests.${site.key}`)).join(", "));
	// A Faction agent's gear stops at the Tools (p221).
	if (actor.type === "agent" && actor.system.allegiance === "faction") {
		line("toolsHeading", CATEGORY_LETTERS.map((letter) => `${categoryLabel(letter)} ${caliberNumeral(system.tools[letter])}`).join(", "));
	}
	const picks = system.memberPicks(membership.leader);
	line("picksLine", [
		picks.coverIdentity ? t("spycraft.organization.coverPick", { rating: picks.coverIdentity }) : "",
		picks.legalImmunity ? t("spycraft.organization.immunityPick", { rating: picks.legalImmunity }) : ""
	].filter(Boolean).join(", "));
	return context;
}
