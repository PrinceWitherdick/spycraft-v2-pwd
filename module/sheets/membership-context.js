import { organizationOf, organizationOptions } from "../actions/membership.js";
import { CATEGORY_LETTERS } from "../config.js";
import { checkName, t } from "../i18n.js";
import { GOALS, TURNING_POINTS } from "../rules/organizations.js";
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
	// The agent's Profile has one field for it: an organization picked from the list, or a name typed (`system.faction`).
	const typed = organization?.name ?? (actor.type === "agent" ? actor.system.faction ?? "" : "");
	const context = { options, id: membership.id, leader: membership.leader, name: organization?.name ?? "", typed, lines: [] };
	if (!organization) return context;

	const system = organization.system;
	const line = (label, text) => text && context.lines.push({ label: t(`spycraft.organization.${label}`), text });
	line("goalsHeading", system.active.goals.map((goal) => t(`spycraft.organization.goals.${goal.key}`)).join(", "));
	// This session's goal dice, by goal: they pay only for what the goal supports (p391).
	line("goalDiceHeading", membership.goalDice.filter((entry) => entry.count > 0)
		.map((entry) => t("spycraft.organization.heldGoalDice", {
			goal: t(`spycraft.organization.goals.${entry.goal}`),
			count: entry.count,
			activity: t(`spycraft.organization.activities.${GOALS[entry.goal].activity}`)
		})).join("; "));
	line("boostLine", system.active.turningPoints.map((point) => checkName(TURNING_POINTS[point.key] ?? point.check)).filter(Boolean).join(", "));
	line("siteLine", system.active.sites.map((site) => site.name || t(`spycraft.organization.siteRequests.${site.key}`)).join(", "));
	// A Faction agent's gear stops at the Tools (p221).
	if (actor.type === "agent" && actor.system.allegiance === "faction") {
		line("toolsHeading", CATEGORY_LETTERS.map((letter) => `${categoryLabel(letter)} ${caliberNumeral(system.tools[letter])}`).join(", "));
	}
	const picks = system.memberPicks(membership.leader);
	// Held as items the organization gives and takes back (module/actions/organization.js).
	line("picksLine", [
		picks.coverIdentity ? t("spycraft.organization.coverPick", { rating: picks.coverIdentity }) : "",
		picks.legalImmunity ? t("spycraft.organization.immunityPick", { rating: picks.legalImmunity }) : ""
	].filter(Boolean).join(", "));
	return context;
}

/**
 * The Profile's Organization field, typed or picked from its list, as the agent's data: a name that matches one of the
 * world's organizations links it (`system.organization.id`); anything else unlinks it and is kept as the Faction's name
 * (`system.faction`). A name left as it was changes nothing, so an organization this user can't see stays linked. For a
 * sheet's _processFormData.
 * @param {Actor} actor
 * @param {object} data The expanded form data, changed in place.
 * @returns {object} The same data.
 */
export function organizationFormData(actor, data) {
	if (!("organizationName" in data)) return data;
	const typed = String(data.organizationName ?? "").trim();
	delete data.organizationName;
	const current = organizationOf(actor);
	if (typed === (current?.name ?? actor.system.faction ?? "")) return data;
	const key = typed.toLocaleLowerCase();
	const match = key ? organizationOptions().find((option) => option.value && option.label.toLocaleLowerCase() === key) : null;
	foundry.utils.mergeObject(data, match
		? { system: { organization: { id: match.value } } }
		: { system: { organization: { id: "", leader: false }, faction: typed } });
	return data;
}
