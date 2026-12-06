import { currentMission, seasonCampaign, setSeasonQualities } from "../actions/campaign.js";
import { byName, qualityHint, qualityName, qualityText, signed, t, warn } from "../i18n.js";
import { CAMPAIGN_QUALITIES, GENRES, genreSuggestions, qualitiesXp, qualityConflicts } from "../rules/campaign-qualities.js";
import { GENRE_PAGES } from "../rules/genre-text.js";
import { bookBlocks, withoutTables } from "../rules/book-tables.js";
import { canOpenPage } from "../importer/book-art.js";
import { bookTable, followBookText } from "../importer/book-text.js";
import { openRulebook } from "../rulebook/BookReader.js";
import { SYSTEM_ID, SYSTEM_PATH, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";

/** @returns {string[]} The qualities the mission ledger has in play. */
const missionQualityKeys = () => currentMission().qualities.map((entry) => entry.key);

/**
 * A quality's icon, white marks on nothing for a mask (game-icons.net, CC BY 3.0; drawn by scripts/icons.js).
 * @param {string} key
 * @returns {string}
 */
export const qualityIcon = (key) => `${SYSTEM_PATH}/assets/icons/qualities/${key}.svg`;

/**
 * The GC's choice of the season's campaign qualities (p407–424), in two tabs:
 * every quality as a cell with its icon, XP, GC dice, whether it's seasons only
 * and its description (the book's, from the GC's import, or ours); and each
 * genre's suggestions (p411–424) as chips that tick and untick them, with a
 * button that adds the lot. A chip for each quality ticked stands over both.
 * The ticks are the only record: the chips, the genres' pressed chips, the
 * conflicts and the XP are drawn from them as they change. Saving keeps the
 * historical quality's year, which Game Control's Campaign page sets
 * (setSeasonYear). Opened from the settings menu and the Campaign page.
 */
export class CampaignQualitiesApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-campaign-qualities`,
		classes: ["spycraft", "spycraft-campaign"],
		tag: "form",
		window: { title: "spycraft.campaign.appTitle", icon: "fa-solid fa-masks-theater", resizable: true },
		position: { width: 920, height: 760 },
		form: { handler: CampaignQualitiesApp.#onSubmit, closeOnSubmit: false },
		actions: {
			applyGenre: CampaignQualitiesApp.#onApplyGenre,
			toggleQuality: CampaignQualitiesApp.#onToggleQuality,
			clear: CampaignQualitiesApp.#onClear,
			unpick: CampaignQualitiesApp.#onUnpick,
			openPage: CampaignQualitiesApp.#onOpenPage
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/campaign-qualities.hbs"), scrollable: [".spycraft-campaign__scroll"] }
	};

	/** The window's tabs, core's (`changeTab`). Both panels are drawn and one hidden, so switching keeps every tick. */
	static TABS = {
		primary: {
			tabs: [
				{ id: "qualities", label: "spycraft.campaign.tabs.qualities" },
				{ id: "genres", label: "spycraft.campaign.tabs.genres" }
			],
			initial: "qualities"
		}
	};

	/** Unsaved ticks, kept across a re-render. @type {Set<string>|null} */
	#chosen = null;

	/** Stops redrawing on new book text, while the window is closed. @type {(() => void)|null} */
	#bookTextOff = null;

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const season = seasonCampaign();
		const chosen = this.#chosen ?? new Set(season.qualities);
		// The book's own descriptions where the GC imported their copy (module/rules/quality-text.js), our words otherwise.
		const book = (await bookTable("qualities")) ?? {};
		// Each genre's opening, every paragraph of it, the same way (module/rules/genre-text.js).
		const genreBook = (await bookTable("genres")) ?? {};
		return Object.assign(context, {
			rootId: this.id,
			fromBook: Object.keys(book).length > 0,
			// A GC with a kept rulebook (module/rulebook/) can open it at each description's page.
			canOpenBook: canOpenPage(),
			qualities: Object.entries(CAMPAIGN_QUALITIES).map(([key, quality]) => ({
				key,
				name: qualityName(key),
				// Its text, then the tables it names (Table 7.4 under Historical, p409).
				text: withoutTables(qualityText(key, book)),
				tables: bookBlocks(qualityText(key, book)).filter((block) => block.table).map((block) => block.table),
				page: quality.page,
				icon: qualityIcon(key),
				xp: signed(quality.xp),
				xpValue: quality.xp,
				gcDice: quality.gcDice,
				seasons: Boolean(quality.seasons),
				applied: Boolean(quality.applied),
				hasTags: Boolean(quality.gcDice || quality.seasons || !quality.applied),
				checked: chosen.has(key)
			})).sort(byName),
			// Each genre's suggestions, in the book's order, each chip's hint its quality's XP and description.
			genres: Object.entries(GENRES).map(([key, keys]) => ({
				key,
				name: t(`spycraft.campaign.genres.${key}`),
				text: genreBook[key] || t(`spycraft.campaign.genreText.${key}`),
				page: GENRE_PAGES[key],
				qualities: keys.map((quality) => ({
					key: quality,
					name: qualityName(quality),
					hint: qualityHint(quality, CAMPAIGN_QUALITIES[quality].xp, book),
					checked: chosen.has(quality)
				}))
			})).sort(byName),
			xp: signed(qualitiesXp(chosen))
		});
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// The descriptions and the genres' paragraphs are the book's where the GC imported it, so new text redraws them.
		this.#bookTextOff = followBookText(this);
		// Remember ticks as they're made, so a re-render keeps them, and keep what's drawn from them up with them.
		this.element.addEventListener("change", (event) => {
			if (event.target.matches("input[type=checkbox][data-quality]")) this.#ticksChanged();
		});
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#bookTextOff?.();
		this.#bookTextOff = null;
	}

	/** What follows the ticks: the record of them, the foot's XP, the chips, the genres' pressed chips and the conflicts. */
	#ticksChanged() {
		this.#chosen = this.#ticked();
		const total = this.element.querySelector("[data-campaign-total]");
		if (total) total.textContent = t("spycraft.campaign.seasonXp", { xp: signed(qualitiesXp(this.#chosen)) });
		this.#drawChosen();
	}

	/**
	 * Tick or untick qualities as their cells would be, then follow the change once.
	 * @param {string[]} keys
	 * @param {boolean} on
	 */
	#setTicks(keys, on) {
		for (const key of keys) {
			const input = this.element.querySelector(`input[data-quality="${key}"]`);
			if (input) input.checked = on;
		}
		this.#ticksChanged();
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#drawChosen();
	}

	/** @returns {Set<string>} The qualities ticked in the form now. */
	#ticked() {
		return new Set([...this.element.querySelectorAll("input[data-quality]:checked")].map((input) => input.dataset.quality));
	}

	/**
	 * The row of chips above the cells: one for each quality ticked, in the cells' order, each unticking its quality
	 * when pressed. The ticks are the only record; the chips are drawn from them.
	 */
	#drawChosen() {
		const row = this.element.querySelector("[data-campaign-chosen]");
		if (!row) return;
		const ticked = this.#ticked();
		const keys = [...ticked];
		for (const chip of this.element.querySelectorAll(".spycraft-campaign__genre-chip")) chip.setAttribute("aria-pressed", String(ticked.has(chip.dataset.quality)));
		// The mission's qualities stay in play alongside the season's, so they can't contradict each other either.
		this.element.querySelector("[data-campaign-conflicts]")?.replaceChildren(...qualityConflicts([...keys, ...missionQualityKeys()]).map(([a, b]) => {
			const line = document.createElement("p");
			line.className = "spycraft-hint--bad";
			const icon = document.createElement("i");
			icon.className = "fa-solid fa-triangle-exclamation";
			icon.inert = true;
			line.append(icon, " ", t("spycraft.campaign.conflict", { a: qualityName(a), b: qualityName(b) }));
			return line;
		}));
		row.replaceChildren(...keys.map((key) => {
			const chip = document.createElement("button");
			chip.type = "button";
			chip.className = "spycraft-pill spycraft-campaign__chip";
			chip.dataset.action = "unpick";
			chip.dataset.quality = key;
			chip.dataset.tooltip = t("spycraft.campaign.unpick");
			chip.setAttribute("aria-label", t("spycraft.campaign.unpickName", { name: qualityName(key) }));
			chip.textContent = qualityName(key);
			return chip;
		}));
		if (!keys.length) {
			const none = document.createElement("span");
			none.className = "spycraft-muted spycraft-campaign__none";
			none.textContent = t("spycraft.campaign.noneChosen");
			row.append(none);
		}
	}

	/**
	 * Untick a chip's quality, as unticking its cell would.
	 * @this {CampaignQualitiesApp}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static #onUnpick(_event, target) {
		this.#setTicks([target.dataset.quality], false);
	}

	/**
	 * Tick a genre's suggestions as well as whatever is ticked already (p411–424). Suggestions that clash with each
	 * other or with what's in play (light-hearted's cakewalk and comedy of errors, p418) are left for the GC to choose.
	 * @this {CampaignQualitiesApp}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static #onApplyGenre(_event, target) {
		const genre = target.dataset.genre;
		const keys = GENRES[genre];
		if (!keys) return;
		const { add, left } = genreSuggestions(keys, [...this.#ticked(), ...missionQualityKeys()]);
		this.#setTicks(add, true);
		if (left.length) {
			const names = new Intl.ListFormat(game.i18n.lang, { type: "conjunction" }).format(left.map(qualityName));
			ui.notifications.info(t("spycraft.campaign.genreLeft", { genre: t(`spycraft.campaign.genres.${genre}`), names }));
		}
	}

	/**
	 * Tick or untick one of a genre's qualities from its chip.
	 * @this {CampaignQualitiesApp}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static #onToggleQuality(_event, target) {
		this.#setTicks([target.dataset.quality], target.getAttribute("aria-pressed") !== "true");
	}

	/**
	 * Core's tab change, with the tab strip's state told to a screen reader as a tab list's: aria-selected, not the
	 * aria-pressed core gives a button.
	 * @override
	 */
	changeTab(tab, group, options) {
		super.changeTab(tab, group, options);
		for (const button of this.element.querySelectorAll("nav.tabs [role=tab]")) {
			button.setAttribute("aria-selected", String(button.classList.contains("active")));
			button.removeAttribute("aria-pressed");
		}
	}

	/**
	 * Open the kept rulebook at a description's page. The button sits in its cell's label, which leaves a press on a
	 * button alone, so the tick doesn't change.
	 * @this {CampaignQualitiesApp}
	 * @param {PointerEvent} event
	 * @param {HTMLElement} target
	 */
	static #onOpenPage(event, target) {
		event.preventDefault();
		openRulebook({ page: Number(target.dataset.page) });
	}

	static #onClear() {
		this.#setTicks([...this.#ticked()], false);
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
		// The mission's qualities stay in play too, so they can't contradict the season's either.
		const conflicts = qualityConflicts([...qualities, ...missionQualityKeys()]);
		if (conflicts.length) {
			const [a, b] = conflicts[0];
			return warn("spycraft.campaign.conflict", { a: qualityName(a), b: qualityName(b) });
		}
		// The year is the Campaign page's to set, so it's kept as it is.
		await setSeasonQualities(qualities);
		this.#chosen = null;
		ui.notifications.info(t("spycraft.campaign.saved", { count: qualities.length }));
		await this.close();
	}
}
