import { AGENT_LOOKS } from "../config.js";
import { t } from "../i18n.js";
import { templatePath } from "../system-id.js";

/**
 * Foundry's Limited ownership: a player who may see an actor but not observe it. The agent and NPC sheets show such a
 * player the actor's name, picture and looks alone, as core's Limited level means, never its numbers (F-023, F-024).
 * The GC always sees the whole sheet.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function seesOnlyLimited(actor) {
	return !game.user.isGM && !actor.testUserPermission(game.user, "OBSERVER");
}

/** The one part a Limited view draws, in place of the sheet's own. */
export const LIMITED_PARTS = Object.freeze({ limited: { template: templatePath("actor/limited.hbs") } });

/**
 * Take away the parts that went out of use: Foundry replaces only the parts it draws, so the sheet's parts stay after
 * a Limited view is drawn over them, and the Limited part after the whole sheet is.
 * @param {HTMLElement} content
 * @param {boolean} limited Whether the Limited view was drawn.
 */
export function dropUnusedParts(content, limited) {
	for (const part of content.querySelectorAll(":scope > [data-application-part]")) {
		if ((part.dataset.applicationPart === "limited") !== limited) part.remove();
	}
}

/**
 * What a Limited view shows: the name, the picture, and how the character looks.
 * @param {Actor} actor
 * @returns {{img: string, name: string, looks: string, hint: string}}
 */
export function limitedContext(actor) {
	const system = actor.system ?? {};
	const looks = actor.type === "agent"
		? AGENT_LOOKS.map((key) => system.details?.[key]).filter((value) => String(value ?? "").trim()).join(" · ")
		: String(system.appearance ?? "").trim();
	return { img: actor.img, name: actor.name, looks, hint: t("spycraft.sheet.limitedHint") };
}
