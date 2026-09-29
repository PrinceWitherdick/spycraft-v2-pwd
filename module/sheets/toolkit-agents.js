import { activeCampaign } from "../actions/campaign.js";
import { t } from "../i18n.js";
import { CROSSROADS_ORDER, CROSSROADS_TITLES, crossroadsBenefits } from "../rules/mission.js";
import { crossroadsAllowed } from "../rules/subplots.js";

/**
 * The GC Toolkit's Agents panel (module/sheets/GmToolkitSheet.js): each agent
 * in the world with the Crossroads Title the GC has awarded them (Table 1.16,
 * p56). A Title is earned by finishing a Crossroads Subplot, which is the GC's
 * to judge, so it's awarded here rather than on the agent's own sheet.
 */

/**
 * What a Title gives, in words: "+5% XP, +1 action die".
 * @param {string} title
 * @returns {string}
 */
function benefitsLine(title) {
	const { xp, dice } = crossroadsBenefits(title);
	return [
		xp ? t("spycraft.gmToolkit.agents.xp", { percent: Math.round(xp * 100) }) : "",
		dice ? t("spycraft.gmToolkit.agents.dice", { count: dice }) : ""
	].filter(Boolean).join(", ");
}

/**
 * One agent's row.
 * @param {Actor} actor
 * @param {{value: string, label: string}[]} options
 */
function agentRow(actor, options) {
	const system = actor.system;
	const held = system.crossroads ?? "";
	const careerLevel = system.careerLevel ?? 0;
	const completed = system.subplotsCompleted ?? 0;
	const heldIndex = CROSSROADS_ORDER.indexOf(held);
	// The Title held is checked against the one before it; a Title set by hand may not have been earned yet.
	const heldCheck = held ? crossroadsAllowed(held, { careerLevel, completed, held: CROSSROADS_ORDER[heldIndex - 1] ?? "" }) : null;
	const next = CROSSROADS_ORDER[heldIndex + 1];
	const nextRow = next ? CROSSROADS_TITLES[next] : null;
	const ready = next ? crossroadsAllowed(next, { careerLevel, completed, held }).allowed : false;
	let status = "";
	if (heldCheck && !heldCheck.allowed) {
		const row = CROSSROADS_TITLES[held];
		status = t("spycraft.gmToolkit.agents.notEarned", { level: row.level, subplots: row.subplots });
	} else if (nextRow) {
		status = t(ready ? "spycraft.gmToolkit.agents.nextReady" : "spycraft.gmToolkit.agents.next", {
			title: t(`spycraft.crossroads.${next}`), level: nextRow.level, subplots: nextRow.subplots
		});
	}
	return {
		id: actor.id,
		name: actor.name,
		img: actor.img,
		careerLevel,
		completed,
		players: game.users.filter((user) => !user.isGM && actor.testUserPermission(user, "OWNER")).map((user) => user.name).join(", "),
		title: held,
		options,
		benefits: held ? benefitsLine(held) : "",
		status,
		bad: Boolean(heldCheck && !heldCheck.allowed),
		ready
	};
}

/**
 * The panel's context: the world's agents by name, and whether the season's
 * Routine quality leaves Titles giving nothing (p410).
 * @returns {{rows: object[], routine: boolean}}
 */
export function toolkitAgentsContext() {
	const options = [
		{ value: "", label: t("spycraft.gmToolkit.agents.noTitle") },
		...CROSSROADS_ORDER.map((key) => ({ value: key, label: t(`spycraft.crossroads.${key}`) }))
	];
	const agents = (game.actors?.filter((actor) => actor.type === "agent") ?? [])
		.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
	return { rows: agents.map((actor) => agentRow(actor, options)), routine: Boolean(activeCampaign().noCrossroads) };
}
