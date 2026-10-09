import { t, warn } from "../i18n.js";
import { GOALS, goalServes, returnGoalDice, takeGoalDice, turningPointBonus } from "../rules/organizations.js";
import { diceSurcharge } from "./action-dice.js";

/**
 * Who belongs to which organization (p391, p396), and the goal dice its
 * leaders grant. An agent or NPC names its organization in
 * `system.organization.id`, and may belong to only one.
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
	&& actor.system.parentId === organization.id);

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

/**
 * @param {Actor} actor
 * @returns {{goal: string, count: number}[]} The goal dice it holds from its organization (p391).
 */
export const heldGoalDice = (actor) => (organizationOf(actor) ? actor.system.organization.goalDice ?? [] : []);

/**
 * What a check card offers goal dice for: its skill, check and whether it's
 * opposed. Attacks, saves, Initiative and Knowledge checks aren't skill
 * checks a goal names.
 * @param {object} state The check card's.
 * @param {"boost"|"threat"} use
 * @returns {{use: string, skill: string|null, check: string|null, opposed: boolean}}
 */
export function cardGoalUse(state, use) {
	const plain = !state?.attack && !state?.save && !state?.initiative && !state?.knowledge;
	return {
		use,
		skill: plain ? state?.skill ?? null : null,
		check: plain ? state?.check ?? null : null,
		// A group check's sides, a Dramatic Conflict's round, a contest (grapple, stand off), or a check marked
		// opposed in its dialog (p93, p365).
		opposed: plain && (state?.group?.role === "side" || Boolean(state?.conflict && !state.conflict.prompt)
			|| Boolean(state?.contest) || Boolean(state?.opposed))
	};
}

/**
 * The goal dice a member could spend on something, each marked with whether
 * its goal supports it (p391). The GM may spend any of them anyway.
 * @param {Actor} actor
 * @param {object} spend As for goalServes.
 * @returns {{goal: string, count: number, serves: boolean}[]}
 */
export function goalDiceFor(actor, spend) {
	return heldGoalDice(actor).filter((entry) => entry.count > 0)
		.map((entry) => ({ ...entry, serves: goalServes(entry.goal, spend) }))
		.filter((entry) => entry.serves || game.user.isGM);
}

/** The payment choice for the ordinary pool, which no goal is called. */
const POOL = "pool";

/**
 * Ask whether to pay with goal dice rather than the ordinary pool, when the
 * roller has any that could pay (p391). Goal dice spent on what their goal
 * doesn't support are the GM's override.
 * @param {Actor} actor
 * @param {object} spend As for goalServes.
 * @returns {Promise<string|null|undefined>} The goal to pay from, null for the ordinary pool, undefined if cancelled.
 */
export async function chooseGoalDice(actor, spend) {
	const entries = goalDiceFor(actor, spend);
	if (!entries.length) return null;
	const label = (entry) => t(entry.serves ? "spycraft.organization.payGoal" : "spycraft.organization.payGoalOverride", {
		goal: t(`spycraft.organization.goals.${entry.goal}`),
		count: entry.count
	});
	const choice = await foundry.applications.api.DialogV2.wait({
		window: { title: t("spycraft.organization.payTitle"), icon: "fa-solid fa-building-flag" },
		content: `<p>${t("spycraft.organization.payHint")}</p>`,
		buttons: [
			{ action: POOL, label: t("spycraft.organization.payPool"), icon: "fa-solid fa-dice", default: true },
			...entries.map((entry) => ({ action: entry.goal, label: label(entry), icon: "fa-solid fa-building-flag" }))
		],
		rejectClose: false
	});
	if (!choice) return undefined;
	return choice === POOL ? null : choice;
}

/**
 * Spend a member's goal dice, with any shaken surcharge on a benefit of its
 * own (p344, p391).
 * @param {Actor} actor
 * @param {string} goal
 * @param {number} count Dice the benefit needs.
 * @param {object} [options]
 * @param {boolean} [options.surcharge=true] False for dice that aren't the member's own benefit, such as an event.
 * @returns {Promise<number|false>} Dice spent, or false.
 */
export async function spendGoalDice(actor, goal, count, { surcharge: shaken = true } = {}) {
	const surcharge = count > 0 && shaken ? diceSurcharge(actor) : 0;
	if (surcharge === Infinity) {
		warn("spycraft.dice.shakenNoDice", { name: actor.name });
		return false;
	}
	const total = count + surcharge;
	const left = actor.isOwner ? takeGoalDice(heldGoalDice(actor), goal, total) : null;
	if (!left) {
		warn("spycraft.organization.notEnoughGoalDice", { name: actor.name, goal: t(`spycraft.organization.goals.${goal}`), count: total });
		return false;
	}
	await actor.update({ "system.organization.goalDice": left });
	return total;
}

/**
 * Hand back goal dice spent with spendGoalDice.
 * @param {Actor} actor
 * @param {string} goal
 * @param {number} count
 */
export async function refundGoalDice(actor, goal, count) {
	if (count > 0 && GOALS[goal]) await actor.update({ "system.organization.goalDice": returnGoalDice(heldGoalDice(actor), goal, count) });
}
