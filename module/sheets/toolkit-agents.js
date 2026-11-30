import { weaponSlots } from "../actions/attack.js";
import { activeCampaign } from "../actions/campaign.js";
import { ATTRIBUTES } from "../config.js";
import { signed, t } from "../i18n.js";
import { CROSSROADS_ORDER, CROSSROADS_TITLES, crossroadsBenefits } from "../rules/mission.js";
import { crossroadsStanding } from "../rules/subplots.js";

/**
 * The GC Toolkit's Agents panel (module/sheets/GmToolkitSheet.js): each agent
 * in the world with the Crossroads Title the GC has awarded them (Table 1.16,
 * p56). A Title is earned by finishing a Crossroads Subplot, which is the GC's
 * to judge, so it's awarded here rather than on the agent's own sheet. So are
 * the levels the GC drains by hand, and gives back (p342–343; M191).
 */

/**
 * Benefits in words: "+5% XP, +1 action dice".
 * @param {{xp: number, dice: number}} benefits
 * @returns {string}
 */
export function benefitsText({ xp, dice }) {
	return [
		xp ? t("spycraft.gmToolkit.agents.xp", { percent: Math.round(xp * 100) }) : "",
		dice ? t("spycraft.gmToolkit.agents.dice", { count: dice }) : ""
	].filter(Boolean).join(", ");
}

/**
 * An agent's attributes as they stand, conditions and all, for the row's strip
 * of scores. One a condition or injury changes is marked, as the record sheet
 * gives it a Temp Score (p501).
 * @param {Actor} actor
 */
function attributeStrip(actor) {
	return ATTRIBUTES.map((key) => {
		const attribute = actor.system.attributes[key];
		return {
			key,
			abbr: t(`spycraft.attributesAbbr.${key}`),
			label: t(`spycraft.attributes.${key}`),
			value: attribute.value,
			mod: signed(attribute.mod),
			changed: Boolean(attribute.conditions)
		};
	});
}

/**
 * What the agent carries into a fight: the weapons in their Primary and
 * Secondary Weapon boxes (p501), and the armor they wear.
 * @param {Actor} actor
 */
function kitLine(actor) {
	const { primary, secondary } = weaponSlots(actor);
	const armor = actor.items.filter((item) => (item.type === "armor") && item.system.worn).map((item) => item.name);
	return {
		primary: primary?.name ?? "",
		secondary: secondary?.name ?? "",
		armor: armor.join(", ")
	};
}

/**
 * The badge on an agent's Title button: a warning for a Title held but not
 * earned, an arrow for the next Title in reach, or none.
 * @param {{bad: boolean, ready: boolean}} state
 * @returns {{badge: string, badgeIcon: string}}
 */
function badgeOf({ bad, ready }) {
	if (bad) return { badge: "bad", badgeIcon: "fa-exclamation" };
	if (ready) return { badge: "ready", badgeIcon: "fa-arrow-up" };
	return { badge: "", badgeIcon: "" };
}

/**
 * One agent's row. Their Title is a button that opens its window
 * (module/apps/CrossroadsApp.js), badged when the next Title is in reach or
 * the one held hasn't been earned yet, with the details in its tooltip.
 * @param {Actor} actor
 */
export function agentRow(actor) {
	const system = actor.system;
	const held = system.crossroads ?? "";
	const careerLevel = system.careerLevel ?? 0;
	const completed = system.subplotsCompleted ?? 0;
	const heldIndex = CROSSROADS_ORDER.indexOf(held);
	const standing = crossroadsStanding({ careerLevel, completed, held });
	// A Title set by hand may not have been earned yet.
	const unearned = standing[heldIndex]?.status === "unearned";
	const next = standing[heldIndex + 1]?.title;
	const nextRow = next ? CROSSROADS_TITLES[next] : null;
	const ready = standing[heldIndex + 1]?.status === "ready";
	let status = "";
	if (unearned) {
		const row = CROSSROADS_TITLES[held];
		status = t("spycraft.gmToolkit.agents.notEarned", { level: row.level, subplots: row.subplots });
	} else if (nextRow) {
		status = t(ready ? "spycraft.gmToolkit.agents.nextReady" : "spycraft.gmToolkit.agents.next", {
			title: t(`spycraft.crossroads.${next}`), level: nextRow.level, subplots: nextRow.subplots
		});
	}
	// The badge has no text, so its tooltip names the Title, what it gives and what's next.
	const benefits = held ? benefitsText(crossroadsBenefits(held)) : "";
	const heading = t("spycraft.gmToolkit.agents.titleTip", {
		title: held ? t(`spycraft.crossroads.${held}`) : t("spycraft.gmToolkit.agents.noTitle")
	});
	return {
		id: actor.id,
		name: actor.name,
		img: actor.img,
		careerLevel,
		completed,
		drained: system.drained ?? 0,
		attributes: attributeStrip(actor),
		kit: kitLine(actor),
		players: game.users.filter((user) => !user.isGM && actor.testUserPermission(user, "OWNER")).map((user) => user.name).join(", "),
		held: Boolean(held),
		titleTip: [benefits ? `${heading} (${benefits}).` : `${heading}.`, status].filter(Boolean).join(" "),
		...badgeOf({ bad: unearned, ready })
	};
}

/**
 * The panel's context: the world's agents by name, and whether the season's
 * Routine quality leaves Titles giving nothing (p410).
 * @returns {{rows: object[], routine: boolean}}
 */
export function toolkitAgentsContext() {
	const agents = (game.actors?.filter((actor) => actor.type === "agent") ?? [])
		.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
	return { rows: agents.map((actor) => agentRow(actor)), routine: Boolean(activeCampaign().noCrossroads) };
}
