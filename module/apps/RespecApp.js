import { SKILLS } from "../config.js";
import { t, warn } from "../i18n.js";
import { levelSpending, setRanksAt, spendSkillPoints } from "../rules/skills.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { spycraftDialog } from "../dialogs.js";
import { adoptOnRender } from "./window-owner.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * @param {Actor} actor
 * @returns {string} The id of the actor's respec window.
 */
const windowId = (actor) => `${SYSTEM_ID}-respec-${actor.uuid.replaceAll(".", "-")}`;

/**
 * A walk through an agent's Career Levels that buys each one's skill ranks
 * again (p66, p89), one level at a time: the ranks held before the level, what
 * it buys at its own class's prices, and the rank limit it had. Nothing is
 * saved until Save, so a respec can be abandoned part-way. The sheet's skills
 * show only the totals, as the record sheet does (p501); this is where the
 * ranks each level bought are changed.
 */
export class RespecApp extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-respec"],
		position: { width: 620, height: 720 },
		window: { icon: "fa-solid fa-list-ol", resizable: true },
		actions: {
			goToLevel: RespecApp.#onGoToLevel,
			previousLevel: RespecApp.#onPreviousLevel,
			nextLevel: RespecApp.#onNextLevel,
			clearLevel: RespecApp.#onClearLevel,
			startOver: RespecApp.#onStartOver,
			save: RespecApp.#onSave,
			cancel: RespecApp.#onCancel
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/respec.hbs"), scrollable: [".spycraft-respec__skills"] }
	};

	/**
	 * Open an agent's respec, or bring it forward, at a Career Level.
	 * @param {Actor} actor
	 * @param {object} [options]
	 * @param {number} [options.level=0] The level's index (Level 1 is 0).
	 * @returns {RespecApp|null} Null before Career Level 1, or for someone who can't change the agent.
	 */
	static openFor(actor, { level = 0 } = {}) {
		if (!actor?.isOwner) return null;
		if (!actor.system.levels.length) {
			warn("spycraft.agent.noSkillLevel");
			return null;
		}
		const open = foundry.applications.instances.get(windowId(actor));
		if (open) {
			open.bringToFront();
			return open;
		}
		const app = adoptOnRender(new this(actor, { level }));
		app.render({ force: true });
		return app;
	}

	/**
	 * @param {Actor} actor
	 * @param {object} options
	 * @param {number} [options.level=0]
	 */
	constructor(actor, { level = 0, ...options } = {}) {
		super({ id: windowId(actor), ...options });
		this.actor = actor;
		this.#startFrom(level);
	}

	/** @type {Actor} */
	actor;

	/** The ranks each skill buys at each level, as they'll be saved. */
	#bought = {};

	/** The levels as the respec spends them, from the agent when it opened. */
	#levels = [];

	/** The level being shown, by index. */
	#index = 0;

	/**
	 * What the agent's feats and abilities do to the points no level owns: Training's, those for one skill (Field of
	 * Expertise, p86), and Well-Rounded's cheap first ranks (p203).
	 */
	#pooled = { bonus: 0, earmarked: [], cheapRanks: 0 };

	/** @override */
	get title() {
		return t("spycraft.respec.title", { name: this.actor.name });
	}

	/**
	 * Read the agent's levels and ranks afresh, and show a level.
	 * @param {number} level
	 */
	#startFrom(level) {
		const system = this.actor.system;
		this.#levels = system.levels.map((row) => ({
			budget: row.skillPoints, classSkills: row.classSkills, maxBonus: row.maxBonus,
			careerLevel: row.careerLevel, className: row.className
		}));
		this.#bought = Object.fromEntries(Object.keys(SKILLS).map((key) => [key, [...(system._source.skills[key]?.bought ?? [])]]));
		const points = system.skillPoints ?? {};
		this.#pooled = {
			bonus: points.bonus?.total ?? 0,
			earmarked: (points.earmarked ?? []).map(({ skill, total }) => ({ skill, points: total })),
			cheapRanks: points.cheapRanks ?? 0
		};
		this.#index = Math.clamp(Math.trunc(level) || 0, 0, this.#levels.length - 1);
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const index = this.#index;
		const level = this.#levels[index];
		const spending = levelSpending({ levels: this.#levels, bought: this.#bought, index, cheapRanks: this.#pooled.cheapRanks });
		const plan = spendSkillPoints({ levels: this.#levels, bought: this.#bought, ...this.#pooled });
		const overMax = new Set(plan.overMax);
		const levelLabel = (row) => t("spycraft.agent.spendLevelOption", { level: row.careerLevel, name: row.className ?? t("spycraft.agent.missingClass") });
		return Object.assign(context, {
			levelLabel: levelLabel(level),
			stepLine: t("spycraft.respec.step", { step: index + 1, count: this.#levels.length }),
			pointsLine: t("spycraft.agent.levelSkillPoints", { spent: spending.spent, budget: spending.budget }),
			remaining: spending.remaining,
			over: spending.remaining < 0,
			first: index === 0,
			last: index === this.#levels.length - 1,
			// A strip of the levels, to jump straight to one; each says whether it overspends.
			levels: this.#levels.map((row, other) => ({
				index: other,
				label: row.careerLevel,
				tooltip: levelLabel(row),
				current: other === index,
				bad: plan.levels[other].remaining < 0
			})),
			skills: Object.keys(SKILLS).map((key) => {
				const skill = spending.skills[key];
				return {
					key,
					label: t(`spycraft.skills.${key}`),
					...skill,
					// Past the limit here, or at a later level because of ranks bought here.
					bad: skill.over || overMax.has(key)
				};
			}),
			problems: [
				...plan.overspent.map((careerLevel) => t("spycraft.respec.overspent", { level: careerLevel })),
				...plan.overMax.map((key) => t("spycraft.respec.overMax", { skill: t(`spycraft.skills.${key}`) }))
			]
		});
	}

	/** @override */
	_onRender(context, options) {
		super._onRender(context, options);
		for (const input of this.element.querySelectorAll("input[data-ranks]")) {
			input.addEventListener("change", () => {
				const key = input.dataset.ranks;
				if (!(key in this.#bought)) return;
				this.#bought[key] = setRanksAt(this.#bought[key], this.#index, Number(input.value));
				this.render();
			});
		}
	}

	/**
	 * Show another level.
	 * @param {number} index
	 */
	#show(index) {
		this.#index = Math.clamp(index, 0, this.#levels.length - 1);
		this.render();
	}

	static #onGoToLevel(_event, target) {
		this.#show(Number(target.dataset.index));
	}

	static #onPreviousLevel() {
		this.#show(this.#index - 1);
	}

	static #onNextLevel() {
		this.#show(this.#index + 1);
	}

	/** Buy nothing at this level, to spend its points afresh. */
	static #onClearLevel() {
		for (const key of Object.keys(this.#bought)) this.#bought[key] = setRanksAt(this.#bought[key], this.#index, 0);
		this.render();
	}

	/** Throw away the changes, going back to what the agent has. */
	static #onStartOver() {
		this.#startFrom(this.#index);
		this.render();
	}

	/**
	 * Save every level's ranks. A plan that still overspends or breaks a limit
	 * is saved only after asking, since the sheet will warn about it.
	 */
	static async #onSave() {
		const actor = this.actor;
		// Levels gained or lost while this was open would shift every level's ranks.
		if (actor.system.levels.length !== this.#levels.length) {
			warn("spycraft.respec.levelsChanged");
			this.#startFrom(this.#index);
			return this.render();
		}
		const plan = spendSkillPoints({ levels: this.#levels, bought: this.#bought, ...this.#pooled });
		if (plan.overspent.length || plan.overMax.length) {
			const confirmed = await spycraftDialog.confirm({
				window: { title: t("spycraft.respec.saveAnyway") },
				content: `<p>${t("spycraft.respec.saveAnywayText")}</p>`
			}, this);
			if (!confirmed) return;
		}
		await actor.update(Object.fromEntries(Object.entries(this.#bought).map(([key, perLevel]) => [`system.skills.${key}.bought`, perLevel])));
		await this.close();
	}

	static #onCancel() {
		this.close();
	}
}
