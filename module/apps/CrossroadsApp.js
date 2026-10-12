import { activeCampaign } from "../actions/campaign.js";
import { signed, t } from "../i18n.js";
import { CROSSROADS_ORDER, CROSSROADS_TITLES } from "../rules/mission.js";
import { crossroadsStanding } from "../rules/subplots.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { benefitsText } from "../sheets/toolkit-agents.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * The GC's award of an agent's Crossroads Title (Table 1.16, p55–56), opened
 * from the agent's card in the GC Toolkit (module/sheets/toolkit-agents.js).
 * Each Title is listed with what it needs (a Career Level, completed Subplots
 * and every lower Title), how far its Subplot's Threat Level rises, and what
 * it gives. Finishing the Subplot is the GC's to judge, so any Title may be
 * chosen; one the agent hasn't qualified for is flagged, here and on the card.
 * One window per agent.
 */
export class CrossroadsApp extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-crossroads"],
		tag: "form",
		window: { title: "spycraft.gmToolkit.titles.appTitle", icon: "fa-solid fa-medal" },
		position: { width: 560, height: "auto" },
		form: { handler: CrossroadsApp.#onSubmit, closeOnSubmit: true }
	};

	static PARTS = {
		main: { template: templatePath("apps/crossroads.hbs") }
	};

	/**
	 * Open an agent's window, or bring it forward if it's open.
	 * @param {Actor} actor
	 */
	static open(actor) {
		const id = `${SYSTEM_ID}-crossroads-${actor.id}`;
		const app = foundry.applications.instances.get(id) ?? new this({ id, actor });
		return app.render({ force: true });
	}

	/** @type {Actor} */
	get actor() {
		return this.options.actor;
	}

	/** @override */
	get title() {
		return `${t("spycraft.gmToolkit.titles.appTitle")}: ${this.actor.name}`;
	}

	/**
	 * Listed among the agent's apps, so the window redraws as the agent's level and
	 * Subplots change, and closes if the agent is deleted.
	 * @override
	 */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		this.actor.apps[this.id] = this;
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		delete this.actor.apps[this.id];
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const system = this.actor.system;
		const held = system.crossroads ?? "";
		// A Title picked but not yet saved stays picked when the agent's changes redraw the window.
		const picked = this.element?.querySelector("input[name=title]:checked")?.value ?? held;
		const careerLevel = system.careerLevel ?? 0;
		const completed = system.subplotsCompleted ?? 0;
		const titles = crossroadsStanding({ careerLevel, completed, held }).map((standing, index) => {
			const key = standing.title;
			const row = CROSSROADS_TITLES[key];
			const status = standing.status;
			return {
				key,
				name: t(`spycraft.crossroads.${key}`),
				level: row.level,
				levelMet: standing.level,
				subplots: row.subplots,
				subplotsMet: standing.completed,
				lowerName: index ? t(`spycraft.crossroads.${CROSSROADS_ORDER[index - 1]}`) : "",
				lowerMet: standing.order,
				threat: signed(row.threat),
				// The Title's own column of Table 1.16; the agent has the best of each column among their Titles.
				benefit: benefitsText(row),
				status,
				statusLabel: t(`spycraft.gmToolkit.titles.status.${status}`),
				checked: key === picked
			};
		});
		return Object.assign(context, {
			actor: this.actor,
			careerLevel,
			completed,
			none: !picked,
			titles,
			routine: Boolean(activeCampaign().noCrossroads)
		});
	}

	/**
	 * Write the chosen Title to the agent.
	 * @this {CrossroadsApp}
	 * @param {SubmitEvent} _event
	 * @param {HTMLFormElement} _form
	 * @param {FormDataExtended} formData
	 */
	static async #onSubmit(_event, _form, formData) {
		const title = formData.object.title ?? "";
		if (title === (this.actor.system.crossroads ?? "")) return;
		await this.actor.update({ "system.crossroads": title });
	}
}
