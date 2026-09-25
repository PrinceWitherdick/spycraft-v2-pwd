import { t } from "../i18n.js";
import { turningPointBonus } from "../rules/organizations.js";

/**
 * Who belongs to which organization (p391, p396). An agent or NPC names its
 * organization in `system.organization.id`, and may belong to only one.
 */

/**
 * @param {string} id
 * @returns {Actor|null} The world's organization with this id.
 */
export function organizationById(id) {
	const actor = id ? game.actors?.get(id) : null;
	return actor?.type === "organization" ? actor : null;
}

/**
 * @param {Actor} actor An agent or NPC.
 * @returns {Actor|null} The organization it belongs to.
 */
export const organizationOf = (actor) => organizationById(actor?.system?.organization?.id);

/**
 * @param {Actor} organization
 * @returns {Actor[]} The agents and NPCs that belong to it.
 */
export const membersOf = (organization) => game.actors.filter((actor) => actor.system?.organization?.id === organization.id);

/**
 * @param {Actor} organization
 * @returns {Actor[]} The organizations that answer to it (p396).
 */
export const subsidiariesOf = (organization) => game.actors.filter((actor) => actor.type === "organization"
	&& actor.system.parent === organization.id);

/**
 * The organizations this user can see, as choices for a select.
 * @param {object} [options]
 * @param {string} [options.except] An organization to leave out, such as the one asking.
 * @param {string} [options.none] The label for choosing none.
 * @returns {{value: string, label: string}[]}
 */
export function organizationOptions({ except = "", none = "spycraft.organization.none" } = {}) {
	const found = game.actors.filter((actor) => actor.type === "organization" && actor.visible && actor.id !== except)
		.sort((a, b) => a.name.localeCompare(b.name));
	return [{ value: "", label: t(none) }, ...found.map((actor) => ({ value: actor.id, label: actor.name }))];
}

/**
 * The bonus each action die gets when a member boosts a check one of their
 * organization's turning points supports (p392).
 * @param {Actor} actor
 * @param {{skill?: string, check?: string|null}} state The check card's.
 * @returns {number}
 */
export function boostBonus(actor, state) {
	const organization = organizationOf(actor);
	if (!organization || !state?.skill) return 0;
	return turningPointBonus(organization.system.active.turningPoints, state.skill, state.check ?? null);
}
