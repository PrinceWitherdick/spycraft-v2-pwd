import { currentMission, saveSeason, seasonCampaign } from "../actions/campaign.js";
import { parseDc, qualityName, signed, t, warn } from "../i18n.js";
import { CAMPAIGN_QUALITIES, GENRES, historicalMultiplier, qualitiesXp, qualityConflicts } from "../rules/campaign-qualities.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";

/** @returns {string[]} The qualities the mission ledger has in play. */
const missionQualityKeys = () => currentMission().qualities.map((entry) => entry.key);

/**
 * The GC's choice of the season's campaign qualities (p407–424): every
 * quality with its XP, GC dice and whether it's seasons only, a genre's
 * suggestions to start from, and the historical quality's year. Opened from
 * the settings menu.
 */
export class CampaignQualitiesApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-campaign-qualities`,
		classes: ["spycraft", "spycraft-campaign"],
		tag: "form",
		window: { title: "spycraft.campaign.appTitle", icon: "fa-solid fa-masks-theater", resizable: true },
		position: { width: 640, height: 720 },
		form: { handler: CampaignQualitiesApp.#onSubmit, closeOnSubmit: false },
		actions: { applyGenre: CampaignQualitiesApp.#onApplyGenre, clear: CampaignQualitiesApp.#onClear }
	};

	static PARTS = {
		main: { template: templatePath("apps/campaign-qualities.hbs"), scrollable: [".spycraft-campaign__scroll"] }
	};

	/** Unsaved ticks, kept across a re-render such as a genre being applied. @type {Set<string>|null} */
	#chosen = null;

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const season = seasonCampaign();
		const chosen = this.#chosen ?? new Set(season.qualities);
		const conflicts = qualityConflicts([...chosen, ...missionQualityKeys()]).map(([a, b]) => t("spycraft.campaign.conflict", { a: qualityName(a), b: qualityName(b) }));
		return Object.assign(context, {
			qualities: Object.entries(CAMPAIGN_QUALITIES).map(([key, quality]) => ({
				key,
				name: qualityName(key),
				text: t(`spycraft.campaign.qualities.${key}.text`),
				xp: signed(quality.xp),
				gcDice: quality.gcDice,
				seasons: Boolean(quality.seasons),
				applied: Boolean(quality.applied),
				page: quality.page,
				checked: chosen.has(key)
			})).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang)),
			genreOptions: Object.fromEntries(Object.keys(GENRES).map((key) => [key, `spycraft.campaign.genres.${key}`])),
			year: season.year ?? "",
			money: chosen.has("historical") && season.year ? t("spycraft.campaign.money", { multiplier: historicalMultiplier(season.year) }) : "",
			xp: signed(qualitiesXp(chosen)),
			conflicts
		});
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// Remember ticks as they're made, so applying a genre keeps them, and keep the foot's XP up with them.
		this.element.addEventListener("change", (event) => {
			if (!event.target.matches("input[type=checkbox][data-quality]")) return;
			this.#chosen = this.#ticked();
			const total = this.element.querySelector("[data-campaign-total]");
			if (total) total.textContent = t("spycraft.campaign.seasonXp", { xp: signed(qualitiesXp(this.#chosen)) });
		});
	}

	/** @returns {Set<string>} The qualities ticked in the form now. */
	#ticked() {
		return new Set([...this.element.querySelectorAll("input[data-quality]:checked")].map((input) => input.dataset.quality));
	}

	/** Tick a genre's suggestions as well as whatever is ticked already (p411–424). */
	static #onApplyGenre() {
		const genre = this.element.querySelector("[name=genre]")?.value;
		if (!GENRES[genre]) return;
		this.#chosen = new Set([...this.#ticked(), ...GENRES[genre]]);
		this.render();
	}

	static #onClear() {
		this.#chosen = new Set();
		this.render();
	}

	/**
	 * @this {CampaignQualitiesApp}
	 * @param {SubmitEvent} _event
	 * @param {HTMLFormElement} _form
	 * @param {FormDataExtended} formData
	 */
	static async #onSubmit(_event, _form, formData) {
		const data = foundry.utils.expandObject(formData.object);
		const qualities = Object.entries(data.qualities ?? {}).filter(([, on]) => on).map(([key]) => key);
		// The mission's qualities stay in play alongside the season's, so they can't contradict each other either.
		const conflicts = qualityConflicts([...qualities, ...missionQualityKeys()]);
		if (conflicts.length) {
			const [a, b] = conflicts[0];
			return warn("spycraft.campaign.conflict", { a: qualityName(a), b: qualityName(b) });
		}
		await saveSeason({ qualities, year: parseDc(data.year) });
		this.#chosen = null;
		ui.notifications.info(t("spycraft.campaign.saved", { count: qualities.length }));
		await this.close();
	}
}
