import { postCard, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { EXPANSION_INVESTMENTS, GOALS, expansionCheck, spinOff } from "../rules/organizations.js";
import { adjustAgentDice, adjustGcDice } from "./action-dice.js";
import { formDialog, rollSkillCheck } from "./check.js";
import { membersOf } from "./membership.js";
import { rederiveActors } from "./scene.js";

/**
 * Organizations in play (p391–397): the goal dice the leaders hand out each
 * session, founding and expanding one with Economy checks, spinning off
 * subsidiaries, and keeping members in step. Who belongs where is in
 * module/actions/membership.js.
 */

/** The organization windows' icon. */
const ICON = "fa-solid fa-building-flag";

/**
 * Keep the members in step with their organization. Only a Faction agent's
 * gear limits are worked out from it (the Tools); the membership panel reads
 * the rest as it draws, so open sheets just redraw.
 * @param {Actor} organization
 * @param {object} [change] The update, if any; a deleted organization takes everything with it.
 */
function refreshMembers(organization, change) {
	const members = membersOf(organization);
	if (change && !foundry.utils.hasProperty(change, "system.tools")) {
		for (const actor of members) actor.render();
		return;
	}
	rederiveActors(members);
}

/**
 * Once a session the leaders grant one member 2 action dice per goal, to
 * prompt the goals' events or boost their checks (p391). An NPC's dice go to
 * the GC's pool. GM only.
 * @param {Actor} organization
 * @returns {Promise<ChatMessage|null>}
 */
export async function grantGoalDice(organization) {
	if (!game.user.isGM) return null;
	const system = organization.system;
	if (system.goalDiceGranted) return warn("spycraft.organization.goalDiceUsed", { name: organization.name });
	if (!system.goalDice) return warn("spycraft.organization.noGoals", { name: organization.name });
	const members = membersOf(organization);
	const form = await formDialog("org-goal-dice", {
		count: system.goalDice,
		memberOptions: [
			...members.filter((actor) => actor.type === "agent").map((actor) => ({ value: actor.id, label: actor.name })),
			{ value: "", label: t("spycraft.organization.gcPool") }
		]
	}, t("spycraft.organization.goalDiceTitle", { name: organization.name }), {
		label: t("spycraft.organization.grant"), icon: ICON, okIcon: "fa-solid fa-dice"
	});
	if (!form) return null;

	const member = form.member ? game.actors.get(form.member) : null;
	if (member) await adjustAgentDice(member, system.goalDice);
	else await adjustGcDice(system.goalDice);
	await organization.update({ "system.goalDiceGranted": true });
	const content = await renderCard("organization-card", {
		title: t("spycraft.organization.goalDiceGranted", {
			name: organization.name,
			member: member?.name ?? t("spycraft.organization.gcPool"),
			count: system.goalDice
		}),
		lines: system.active.goals.map((goal) => t("spycraft.organization.goalLine", {
			goal: t(`spycraft.organization.goals.${goal.key}`),
			activity: t(`spycraft.organization.activities.${GOALS[goal.key].activity}`)
		})),
		hint: t("spycraft.organization.goalDiceHint")
	});
	return postCard(member, content, { mode: member ? "public" : "gm" });
}

/**
 * Found or expand an organization with a Science (Economy) check (Table
 * 2.39, p152). The roll goes to chat; the GC raises a Rating on success.
 * @param {Actor} organization
 * @returns {Promise<ChatMessage|null>}
 */
export async function expandOrganization(organization) {
	const agents = game.actors.filter((actor) => actor.type === "agent" && actor.isOwner);
	if (!agents.length) return warn("spycraft.organization.noAgent");
	const members = new Set(membersOf(organization).map((actor) => actor.id));
	const ratings = organization.system.ratings;
	const form = await formDialog("org-expansion", {
		agentOptions: agents.sort((a, b) => members.has(b.id) - members.has(a.id)).map((actor) => ({ value: actor.id, label: actor.name })),
		investmentOptions: Object.keys(EXPANSION_INVESTMENTS).map((amount) => {
			const check = expansionCheck({ ratings, investment: Number(amount) });
			return {
				value: amount,
				label: t("spycraft.organization.investment", { cost: check.cost.toLocaleString(game.i18n.lang), modifier: check.modifier })
			};
		}),
		value: organization.system.marketValue.toLocaleString(game.i18n.lang)
	}, t("spycraft.organization.expandTitle", { name: organization.name }), { label: t("spycraft.organization.expand"), icon: ICON });
	if (!form) return null;

	const actor = game.actors.get(form.agent);
	if (!actor) return null;
	const check = expansionCheck({ ratings: form.founding ? null : ratings, investment: Number(form.investment) || 0 });
	return rollSkillCheck(actor, "science", {
		check: "economy",
		dc: check.dc,
		organization: { modifier: check.modifier, error: check.error }
	});
}

/**
 * Spin off a subsidiary (p152): every Rating of the parent drops by 2, and a
 * new organization starts at 1 in each, answering to it. GM only.
 * @param {Actor} organization
 * @returns {Promise<Actor|null>} The subsidiary.
 */
export async function spinOffSubsidiary(organization) {
	if (!game.user.isGM) return null;
	const result = spinOff(organization.system.ratings);
	if (!result) return warn("spycraft.organization.cantSpinOff");
	const name = t("spycraft.organization.subsidiaryName", { name: organization.name });
	const confirmed = await foundry.applications.api.DialogV2.confirm({
		window: { title: t("spycraft.organization.spinOff"), icon: ICON },
		content: `<p>${t("spycraft.organization.spinOffConfirm", { name: organization.name })}</p>`,
		rejectClose: false
	});
	if (!confirmed) return null;
	await organization.update({ "system.ratings": result.parent });
	const subsidiary = await Actor.implementation.create({
		name,
		type: "organization",
		img: organization.img,
		folder: organization.folder?.id ?? null,
		system: { ratings: result.child, parent: organization.id }
	});
	subsidiary?.sheet.render(true);
	return subsidiary;
}

/**
 * Keep members in step with their organization: once the world's actors
 * are all loaded, and whenever an organization changes or goes.
 */
export function registerOrganizations() {
	Hooks.once("ready", () => {
		// Only a Faction agent works anything out from its organization: the Tools.
		for (const actor of game.actors.filter((entry) => entry.type === "agent" && entry.system.allegiance === "faction" && entry.system.organization.id)) {
			actor.reset();
		}
	});
	Hooks.on("updateActor", (actor, change) => {
		if (actor.type === "organization") refreshMembers(actor, change);
		// A character joining or leaving changes the member lists; this redraws only open sheets.
		else if (foundry.utils.hasProperty(change, "system.organization")) {
			for (const organization of game.actors.filter((entry) => entry.type === "organization")) organization.render();
		}
	});
	Hooks.on("deleteActor", (actor) => {
		if (actor.type === "organization") refreshMembers(actor);
	});
}
