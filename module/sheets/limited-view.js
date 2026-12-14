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
const LIMITED_PARTS = Object.freeze({ limited: { template: templatePath("actor/limited.hbs") } });

/**
 * Take away the parts that went out of use when one part stands alone in the sheet's place (a Limited view, a new
 * agent's first page): Foundry replaces only the parts it draws, so the sheet's parts stay after the lone part is drawn
 * over them, and the lone part after the whole sheet is.
 * @param {HTMLElement} content
 * @param {string} lone The lone part's name.
 * @param {boolean} drawn Whether the lone part was drawn.
 */
export function dropUnusedParts(content, lone, drawn) {
	for (const part of content.querySelectorAll(":scope > [data-application-part]")) {
		if ((part.dataset.applicationPart === lone) !== drawn) part.remove();
	}
}

/**
 * An actor sheet that shows a player with Limited ownership the Limited view alone (F-023, F-024). Its context then
 * holds `limited` (limitedContext), and a subclass's _prepareContext returns as soon as it sees it.
 * @param {typeof foundry.applications.api.DocumentSheetV2} Base
 * @returns {typeof foundry.applications.api.DocumentSheetV2}
 */
export function LimitedViewMixin(Base) {
	return class LimitedViewSheet extends Base {
		/** Whether the last drawing was a Limited view. */
		#limited = false;

		/** @returns {boolean} Whether the sheet is drawn as a Limited view. */
		get limitedView() {
			return this.#limited;
		}

		/** @override */
		_configureRenderParts(options) {
			this.#limited = seesOnlyLimited(this.actor);
			return this.#limited ? { ...LIMITED_PARTS } : super._configureRenderParts(options);
		}

		/** @override */
		_replaceHTML(result, content, options) {
			super._replaceHTML(result, content, options);
			dropUnusedParts(content, "limited", this.#limited);
		}

		/** @override */
		async _prepareContext(options) {
			const context = await super._prepareContext(options);
			return this.#limited ? Object.assign(context, { actor: this.actor, limited: limitedContext(this.actor) }) : context;
		}
	};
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
