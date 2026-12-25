/**
 * The GC's campaign setup (Game Control's Campaign page, module/sheets/toolkit-campaign.js): the agents' Organization
 * and the campaign's name, shown once when a GC first opens the world, and the names a new agent is given from them (blank fields only).
 *
 * The ready-made names are real intelligence services and plainly generic ones written here. Services a player might
 * find controversial in real life (Mossad, the KGB, GRU and SVR) are left out on purpose. None is from the
 * Spycraft setting, whose organizations are Product Identity (docs/LEGAL.md). They're proper names, so they're data,
 * not localized; each group's caption is a key under `spycraft.campaignSetup.presets`.
 */

/** Names to pick from, by group, in the order the window draws them. */
export const ORGANIZATION_PRESETS = Object.freeze([
	{
		group: "real",
		names: [
			"MI6 (Secret Intelligence Service)", "MI5 (Security Service)", "CIA", "NSA", "FBI", "DGSE", "BND", "CSIS", "ASIS",
			"Interpol"
		]
	},
	{
		group: "generic",
		names: ["The Agency", "The Bureau", "The Service", "The Directorate", "Special Projects Division", "Office of Strategic Affairs", "The Network"]
	}
]);

/** @returns {string[]} Every ready-made Organization name, for a name field's suggestions. */
export const organizationPresetNames = () => ORGANIZATION_PRESETS.flatMap((group) => group.names);

/** The longest a name may be. */
export const NAME_MAX = 120;

/** The setup a world starts with, before the GC has been shown the Campaign page. */
export const SETUP_DEFAULT = Object.freeze({ done: false, organization: "", campaign: "" });

/**
 * A name typed in a field: trimmed, one line, its spaces single, and no longer than it may be.
 * @param {unknown} text
 * @param {number} [max=NAME_MAX]
 * @returns {string}
 */
export const cleanName = (text, max = NAME_MAX) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * The setup as it's stored: the two names cleaned, and whether the GC has been shown the Campaign page.
 * @param {object} [input]
 * @returns {{done: boolean, organization: string, campaign: string}}
 */
export function cleanSetup(input = {}) {
	return {
		done: Boolean(input?.done),
		organization: cleanName(input?.organization),
		campaign: cleanName(input?.campaign)
	};
}

/**
 * What a new agent takes from the setup: each name only where the agent's own is blank, and the Organization only
 * for a Faction agent (a Freelancer answers to no one; p14).
 * @param {{organization?: string, campaign?: string}} setup
 * @param {{allegiance?: string, faction?: string, campaign?: string}} agent The new agent's own values.
 * @returns {{faction?: string, campaign?: string}} The fields to set; empty when there's nothing to fill.
 */
export function agentDefaults(setup, agent = {}) {
	const clean = cleanSetup(setup);
	const fill = {};
	if (clean.organization && (agent.allegiance ?? "faction") === "faction" && !String(agent.faction ?? "").trim()) fill.faction = clean.organization;
	if (clean.campaign && !String(agent.campaign ?? "").trim()) fill.campaign = clean.campaign;
	return fill;
}
