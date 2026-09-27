import { AGENT_DETAILS, ATTRIBUTES, FEAT_TREES, FOCUS_OPTIONS, ORIGIN_TYPES, PROFICIENCIES, SAVES, SKILLS } from "../config.js";
import { signed, t, warn } from "../i18n.js";
import { tierRules } from "../rules/classes.js";
import { pointBuyCost } from "../rules/core-tables.js";
import {
	CREATION_STEPS,
	HEIGHT_DICE,
	HEIGHT_WEIGHT,
	RANDOM_AGE,
	STARTING_LEVELS,
	WEIGHT_DICE,
	ageCategory,
	ageYears,
	applyDraftChanges,
	contactMerges,
	creationSteps,
	draftChanges,
	heightAndWeight,
	mergedContact,
	originFeatTree,
	sizeForAge
} from "../rules/creation.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { isOpenGrant } from "../rules/grants.js";
import { standingKey } from "../rules/mission.js";
import { checkPrerequisites, parsePrerequisites } from "../rules/prerequisites.js";
import { SUBPLOT_KINDS } from "../rules/subplots.js";
import { caliberNumeral } from "../rules/wealth.js";
import { featStatus, featTreeLabel } from "../sheets/feat-labels.js";
import { describeGrant, grantChoiceOptions } from "../sheets/grant-labels.js";
import { SYSTEM_ID, packId, templatePath } from "../system-id.js";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * The actor flag that keeps an unfinished build between sessions, as JSON:
 * only what the build changed (AgentBuilder#serialize), so it stays small
 * and what's done on the sheet in the meantime isn't undone.
 */
export const DRAFT_FLAG = "draft";

/** The shape of the draft kept; one in another shape is started again. */
const DRAFT_VERSION = 2;

/** Each step's icon in the rail. */
const STEP_ICONS = Object.freeze({
	concept: "fa-lightbulb",
	attributes: "fa-dumbbell",
	origin: "fa-fingerprint",
	class: "fa-user-tie",
	skills: "fa-list-check",
	feats: "fa-star",
	interests: "fa-heart",
	subplots: "fa-masks-theater",
	derived: "fa-calculator",
	description: "fa-id-card",
	gear: "fa-toolbox"
});

/** A step's status as the rail shows it. */
const STATUS_ICONS = Object.freeze({ done: "fa-circle-check", confirm: "fa-circle-question", blocked: "fa-circle-xmark" });

/**
 * @param {Actor} actor
 * @returns {string} The id of an agent's builder window.
 */
export const windowId = (actor) => `${SYSTEM_ID}-builder-${actor.id}`;

/** The compendium each kind of choice comes from, and the index fields the window reads. */
const CATALOG_PACKS = Object.freeze({
	class: { pack: "classes", fields: ["system.tier", "system.vitalityDie", "system.skillPoints", "system.proficiencies"] },
	talent: { pack: "talents", fields: [] },
	specialty: { pack: "specialties", fields: [] },
	feat: { pack: "feats", fields: ["system.tree", "system.prerequisites"] }
});

/** Each compendium's entries, read once; a change to a compendium reads it again. */
const packCache = new Map();

/**
 * A compendium's entries of an item type, sorted by name.
 * @param {string} type One of CATALOG_PACKS.
 * @returns {Promise<{uuid: string, name: string, img: string, system: object}[]>}
 */
function packEntries(type) {
	if (!packCache.has(type)) {
		packCache.set(type, (async () => {
			const pack = game.packs.get(packId(CATALOG_PACKS[type].pack));
			if (!pack) return [];
			const index = await pack.getIndex({ fields: ["img", ...CATALOG_PACKS[type].fields] });
			return [...index].filter((entry) => !entry.type || entry.type === type)
				.map((entry) => ({ uuid: entry.uuid ?? pack.getUuid(entry._id), name: entry.name, img: entry.img, system: entry.system ?? {} }))
				.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
		})());
	}
	return packCache.get(type);
}

/**
 * A new random id for an item in the draft, so Finish can keep it.
 * @returns {string}
 */
const newId = () => foundry.utils.randomID();

/**
 * @param {string} key An attribute.
 * @param {number} value
 * @returns {string} e.g. "Str −1".
 */
const modifierLabel = (key, value) => `${t(`spycraft.attributesAbbr.${key}`)} ${signed(value)}`;

/**
 * Chapter 1's steps (p13–63) as a guided window for one agent. The draft
 * is the agent's source data, with items carrying ids of their own; it's
 * previewed as a temporary Actor, so every number and warning is the one
 * the sheet would show. What the build changes is kept in a flag on the
 * agent, and Finish writes only that, so anything changed on the sheet
 * meanwhile stays.
 */
export class AgentBuilder extends HandlebarsApplicationMixin(ApplicationV2) {
	/**
	 * @param {Actor} actor
	 * @param {object} [options]
	 */
	constructor(actor, options = {}) {
		super({ ...options, id: windowId(actor) });
		this.actor = actor;
		/** Read from the agent before the first render (#loadDraft), since a kept draft's items may need fetching. */
		this.draft = null;
	}

	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-builder"],
		tag: "section",
		window: { icon: "fa-solid fa-user-plus", resizable: true },
		position: { width: 920, height: 760 },
		actions: {
			goStep: AgentBuilder.#onGoStep,
			next: AgentBuilder.#onNext,
			back: AgentBuilder.#onBack,
			chooseClass: AgentBuilder.#onChooseClass,
			addFeat: AgentBuilder.#onAddFeat,
			removeItem: AgentBuilder.#onRemoveItem,
			viewItem: AgentBuilder.#onViewItem,
			addContact: AgentBuilder.#onAddContact,
			addSubplot: AgentBuilder.#onAddSubplot,
			addForte: AgentBuilder.#onAddForte,
			removeForte: AgentBuilder.#onRemoveForte,
			rollAge: AgentBuilder.#onRollAge,
			rollHeight: AgentBuilder.#onRollHeight,
			finish: AgentBuilder.#onFinish
		}
	};

	static PARTS = {
		rail: { template: templatePath("apps/builder/rail.hbs"), scrollable: [""] },
		step: { template: templatePath("apps/builder/step.hbs"), scrollable: [""] },
		footer: { template: templatePath("apps/builder/footer.hbs") }
	};

	/** Each step's template, registered as a partial named `spycraft-builder-<step>`. */
	static STEP_TEMPLATES = Object.freeze(Object.fromEntries(CREATION_STEPS.map((step) => [
		`spycraft-builder-${step}`, templatePath(`apps/builder/${step}.hbs`)
	])));

	/** The temporary Actor the draft is previewed as; rebuilt after each change. */
	#preview = null;

	/** What the window offers from the compendiums and the world, loaded on first render. */
	#catalog = null;

	/** Descriptions already enriched, by item id; an item replaced in the draft has a new id. */
	#enriched = new Map();

	/** The feat list's filter, kept across renders. */
	#featFilter = { search: "", tree: "", available: false };

	/** Whether the draft has changes not yet saved to the flag. */
	#dirty = false;

	/** Set once Finish starts writing the build, so nothing saves the draft again. */
	#finished = false;

	/** Reading the draft and the catalog, which the first render waits for. */
	#loading = null;

	/** The save of the draft under way, which Finish waits for. */
	#saving = null;

	/** Save the draft a moment after the last change. */
	#saveSoon = foundry.utils.debounce(() => this.#saveDraft(), 2000);

	/** The ids of the agent's items when the draft was read: one missing from the draft was removed by the build. */
	#base = new Set();

	/**
	 * The agent as the draft was read from it, and each item fetched for the
	 * build as it came, by id. The draft's changes are its differences from these.
	 * @type {{name: string, system: object, items: Map<string, object>}}
	 */
	#snapshot = { name: "", system: {}, items: new Map() };

	/** Where each item the build fetched came from, by id, so a kept draft can fetch it again. */
	#sources = new Map();

	/**
	 * Open the builder for an agent, or bring it forward.
	 * @param {Actor} actor
	 */
	static open(actor) {
		const existing = foundry.applications.instances.get(windowId(actor));
		return (existing ?? new this(actor)).render({ force: true });
	}

	/**
	 * Whether an agent has an unfinished build kept, without reading it.
	 * @param {Actor} actor
	 * @returns {boolean}
	 */
	static hasDraft(actor) {
		return Boolean(actor.getFlag(SYSTEM_ID, DRAFT_FLAG));
	}

	/**
	 * The unfinished build kept on an agent, as #serialize wrote it.
	 * @param {Actor} actor
	 * @returns {object|null}
	 */
	static savedDraft(actor) {
		const text = actor.getFlag(SYSTEM_ID, DRAFT_FLAG);
		if (!text) return null;
		try {
			return JSON.parse(text);
		} catch {
			return null;
		}
	}

	/**
	 * A new agent with nothing chosen yet: no Career Levels, no Talent,
	 * Specialty or class. The sheet offers the builder to these.
	 * @param {Actor} actor
	 * @returns {boolean}
	 */
	static isBlank(actor) {
		return actor.type === "agent" && !actor.system._source.advancement.length
			&& !actor.items.some((item) => item.type === "class" || ORIGIN_TYPES.includes(item.type));
	}

	/**
	 * The draft: the agent as it is now, with a kept draft's changes on top.
	 * Items the build removed stay removed, and anything added to the agent
	 * since joins the draft.
	 */
	async #loadDraft() {
		const saved = AgentBuilder.savedDraft(this.actor);
		const kept = saved?.version === DRAFT_VERSION ? saved : null;
		// A draft in an older shape is started again, and replaced when the window closes.
		this.#dirty = Boolean(saved) && !kept;
		const source = this.actor.toObject();
		// The agent's items when the draft was kept, and what the build did with each.
		const earlier = new Set(kept?.base ?? []);
		const entries = new Map((kept?.items ?? []).map((entry) => [entry._id, entry]));
		this.#base = new Set(source.items.map((item) => item._id));
		this.#snapshot = { name: source.name, system: foundry.utils.deepClone(source.system), items: new Map() };
		this.#sources = new Map();
		const items = [];
		for (const item of source.items) {
			const entry = entries.get(item._id);
			if (earlier.has(item._id) && !entry) continue;
			this.#snapshot.items.set(item._id, foundry.utils.deepClone(item));
			items.push(earlier.has(item._id) ? applyDraftChanges(item, entry.changes) : item);
		}
		for (const entry of kept?.items ?? []) {
			// Items on the agent are done above, and one deleted on the sheet since stays deleted.
			if (this.#base.has(entry._id) || earlier.has(entry._id)) continue;
			if (entry.uuid) {
				const data = await this.#sourceItem(entry.uuid, entry._id);
				if (data) items.push(applyDraftChanges(data, entry.changes));
			} else if (entry.data) items.push(entry.data);
		}
		this.draft = {
			name: kept?.name ?? source.name,
			startingLevel: kept?.startingLevel ?? 1,
			step: kept?.step ?? CREATION_STEPS[0],
			system: applyDraftChanges(source.system, kept?.system),
			items
		};
	}

	/**
	 * What the flag keeps of the draft: the changes to the agent's own data
	 * and items, each item fetched for the build as where it's from and its
	 * changes since, and only the items made in the window whole.
	 * @returns {object}
	 */
	#serialize() {
		const { name, startingLevel, step, system, items } = this.draft;
		const saved = {
			version: DRAFT_VERSION,
			startingLevel,
			step,
			base: [...this.#base],
			system: draftChanges(this.#snapshot.system, system),
			items: items.map((item) => {
				const id = item._id;
				const changes = () => draftChanges(this.#snapshot.items.get(id), item);
				if (this.#base.has(id)) return { _id: id, changes: changes() };
				if (this.#sources.has(id)) return { _id: id, uuid: this.#sources.get(id), changes: changes() };
				return { _id: id, data: item };
			})
		};
		if (name !== this.#snapshot.name) saved.name = name;
		return saved;
	}

	/** @override */
	get title() {
		return t("spycraft.builder.title", { name: this.actor.name });
	}

	/** @returns {string} The step showing. */
	get step() {
		return CREATION_STEPS.includes(this.draft?.step) ? this.draft.step : CREATION_STEPS[0];
	}

	/**
	 * The draft as a temporary Actor, so its derived values are the sheet's own.
	 * @returns {Actor}
	 */
	get preview() {
		this.#preview ??= new Actor.implementation({
			name: this.draft.name || t("spycraft.builder.unnamed"),
			type: "agent",
			img: this.actor.img,
			system: this.draft.system,
			items: this.draft.items
		});
		return this.#preview;
	}

	/**
	 * The draft's items of a type, in the order added.
	 * @param {string} type
	 * @returns {object[]}
	 */
	#draftItems(type) {
		return this.draft.items.filter((item) => item.type === type);
	}

	/**
	 * Where the build stands, step by step (p14).
	 * @returns {ReturnType<typeof creationSteps>}
	 */
	creationStatus() {
		return creationSteps({
			agent: this.preview.system,
			name: this.draft.name,
			talent: this.#draftItems("talent").length > 0,
			specialty: this.#draftItems("specialty").length > 0,
			startingLevel: this.draft.startingLevel
		});
	}

	/**
	 * Change the draft, rebuild the preview, save soon and redraw. A change
	 * the data models refuse is undone.
	 * @param {(draft: object) => void} change
	 */
	async #change(change) {
		const before = foundry.utils.deepClone(this.draft);
		change(this.draft);
		this.#preview = null;
		try {
			void this.preview;
		} catch (error) {
			console.error(error);
			this.draft = before;
			this.#preview = null;
			warn("spycraft.builder.invalid");
		}
		this.#dirty = true;
		this.#saveSoon();
		await this.render();
	}

	/** Keep the draft on the agent for next time. */
	async #saveDraft() {
		if (!this.#dirty || this.#finished || !this.draft || !this.actor.isOwner || !game.actors.has(this.actor.id)) return;
		this.#dirty = false;
		const saving = this.actor.setFlag(SYSTEM_ID, DRAFT_FLAG, JSON.stringify(this.#serialize()));
		this.#saving = saving;
		try {
			await saving;
		} finally {
			if (this.#saving === saving) this.#saving = null;
		}
	}

	/** Load what the window offers: the classes, Talents, Specialties and feats in the compendiums and the world. */
	async #loadCatalog() {
		const types = Object.keys(CATALOG_PACKS);
		const packs = await Promise.all(types.map(packEntries));
		const catalog = Object.fromEntries(types.map((type, index) => {
			// Homebrew the GM has made in the world comes after the book's.
			const world = game.items.filter((item) => item.type === type && item.visible)
				.map((item) => ({ uuid: item.uuid, name: item.name, img: item.img, system: item.system }));
			return [type, [...packs[index], ...world]];
		}));
		// A feat's prerequisites are read once, not on every render of the feats step.
		catalog.feat = catalog.feat.map((entry) => ({ ...entry, requirements: parsePrerequisites(entry.system.prerequisites ?? "") }));
		catalog.featsByName = new Map(catalog.feat.map((entry) => [entry.name.toLowerCase(), entry]));
		this.#catalog = catalog;
	}

	/**
	 * A description as HTML, enriched once while the text stays the same.
	 * @param {string} key The item's id, and which of its texts.
	 * @param {string} [text]
	 * @returns {Promise<string>}
	 */
	async #enrich(key, text) {
		if (!text) return "";
		const cached = this.#enriched.get(key);
		if (cached?.text === text) return cached.html;
		const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(text);
		this.#enriched.set(key, { text, html });
		return html;
	}

	/**
	 * An item's source data for the draft, from a compendium or world item,
	 * with an id of its own. It's remembered as it came, so the kept draft
	 * needs only where it's from and what the build changed.
	 * @param {string} uuid
	 * @param {string} [id] The id it had in a kept draft.
	 * @returns {Promise<object|null>}
	 */
	async #sourceItem(uuid, id = newId()) {
		const document = await fromUuid(uuid);
		if (!(document instanceof Item)) return null;
		const data = document.pack ? game.items.fromCompendium(document, { keepId: false }) : document.toObject();
		delete data.folder;
		delete data.ownership;
		data._id = id;
		this.#snapshot.items.set(id, foundry.utils.deepClone(data));
		this.#sources.set(id, uuid);
		return data;
	}

	/** @override */
	_onFirstRender(context, options) {
		super._onFirstRender(context, options);
		// One listener for every input: the element outlives each render.
		this.element.addEventListener("change", (event) => this.#onInputChange(event));
		this.element.addEventListener("input", (event) => this.#onFilterInput(event));
	}

	/** @override */
	async _onClose(options) {
		await super._onClose(options);
		await this.#saveDraft();
	}

	/** @override */
	async _prepareContext(options) {
		// The draft and what the window offers are read once, before anything is drawn.
		this.#loading ??= Promise.all([this.#loadDraft(), this.#loadCatalog()]);
		await this.#loading;
		const context = await super._prepareContext(options);
		const status = this.creationStatus();
		const step = this.step;
		const index = CREATION_STEPS.indexOf(step);
		const system = this.preview.system;
		const [talent] = this.#draftItems("talent");
		const [specialty] = this.#draftItems("specialty");
		const [cls] = this.#draftItems("class");
		return Object.assign(context, {
			step,
			partial: `spycraft-builder-${step}`,
			stepTitle: t(`spycraft.builder.steps.${step}.title`),
			stepHint: t(`spycraft.builder.steps.${step}.hint`),
			issues: status.steps[step].issues.map((issue) => ({
				text: t(issue.key, issue.data),
				blocking: issue.blocking,
				icon: STATUS_ICONS[issue.blocking ? "blocked" : "confirm"]
			})),
			rail: CREATION_STEPS.map((key, number) => ({
				key,
				number,
				label: t(`spycraft.builder.steps.${key}.title`),
				icon: STEP_ICONS[key],
				status: status.steps[key].status,
				statusIcon: STATUS_ICONS[status.steps[key].status],
				statusLabel: t(`spycraft.builder.status.${status.steps[key].status}`),
				current: key === step
			})),
			summary: [
				{ label: t("spycraft.agent.careerLevel"), value: system.careerLevel },
				{ label: t("spycraft.agent.talent"), value: talent?.name ?? "—" },
				{ label: t("spycraft.agent.specialty"), value: specialty?.name ?? "—" },
				{ label: t("spycraft.agent.class"), value: cls?.name ?? "—" },
				{ label: t("spycraft.agent.vitality"), value: system.vitality.max },
				{ label: t("spycraft.agent.defense"), value: system.defense.total }
			],
			first: index === 0,
			last: index === CREATION_STEPS.length - 1,
			blocking: status.blocking,
			blockingLine: status.blocking ? t("spycraft.builder.blockingLine", { count: status.blocking }) : t("spycraft.builder.ready"),
			canFinish: !status.blocking || game.user.isGM,
			isGM: game.user.isGM,
			...await this.#stepContext(step)
		});
	}

	/**
	 * What the step showing needs.
	 * @param {string} step
	 * @returns {Promise<object>}
	 */
	async #stepContext(step) {
		switch (step) {
			case "concept": return this.#conceptContext();
			case "attributes": return this.#attributesContext();
			case "origin": return this.#originContext();
			case "class": return this.#classContext();
			case "skills": return this.#skillsContext();
			case "feats": return this.#featsContext();
			case "interests": return this.#interestsContext();
			case "subplots": return this.#subplotsContext();
			case "derived": return this.#derivedContext();
			case "description": return this.#descriptionContext();
			default: return this.#gearContext();
		}
	}

	/** Step 0: who the agent is, whom they work for, and the level the game starts at (p14, p29). */
	#conceptContext() {
		const system = this.draft.system;
		return {
			name: this.draft.name,
			codeName: system.details.codeName,
			campaign: system.details.campaign,
			allegiance: system.allegiance,
			allegianceOptions: { faction: "spycraft.allegiance.faction", freelance: "spycraft.allegiance.freelance" },
			isFaction: system.allegiance === "faction",
			faction: system.faction,
			startingLevel: this.draft.startingLevel,
			levelOptions: STARTING_LEVELS.map((level) => ({ value: level, label: t(`spycraft.builder.startingLevels.${level}`) }))
		};
	}

	/** Step 1: the point buy (Table 1.1, p17), with the Talent's and age's changes beside each score. */
	#attributesContext() {
		const system = this.preview.system;
		return {
			pointBuyLine: t("spycraft.agent.pointBuy", system.pointBuy),
			pointsOver: system.pointBuy.remaining < 0,
			attributes: ATTRIBUTES.map((key) => {
				const attribute = system.attributes[key];
				const base = this.draft.system.attributes[key].base;
				return {
					key,
					label: t(`spycraft.attributes.${key}`),
					base,
					cost: pointBuyCost(base) ?? "—",
					talent: attribute.talent ? signed(attribute.talent) : "",
					aging: attribute.aging ? signed(attribute.aging) : "",
					score: attribute.permanent,
					mod: signed(attribute.permanentMod)
				};
			})
		};
	}

	/** Step 2: one Talent and one Specialty (p19–28), with the choices their grants leave open. */
	async #originContext() {
		const level = this.preview.system.careerLevel;
		const halves = await Promise.all(ORIGIN_TYPES.map(async (type) => {
			const [item] = this.#draftItems(type);
			const source = item?._stats?.compendiumSource ?? "";
			const options = this.#catalog[type].map((entry) => ({ value: entry.uuid, label: entry.name }));
			// An origin from elsewhere (dropped on the sheet before) stays offered.
			if (item && !options.some((option) => option.value === source)) options.unshift({ value: "", label: item.name });
			return {
				type,
				label: t(`spycraft.agent.${type}`),
				options,
				selected: item ? source : "",
				item: item && {
					id: item._id,
					name: item.name,
					description: await this.#enrich(item._id, item.system.description),
					source: item.system.source,
					grants: item.system.grants.map((grant, index) => {
						const open = isOpenGrant(grant);
						return {
							index,
							summary: describeGrant(grant, Math.max(1, level)),
							open,
							choice: grant.choice,
							choiceOptions: open ? grantChoiceOptions(grant.type) : []
						};
					})
				}
			};
		}));
		return { halves };
	}

	/** Step 3: the base class for Career Level 1 (p28–54), or none at Level 0. */
	async #classContext() {
		const [chosen] = this.#draftItems("class");
		const source = chosen?._stats?.compendiumSource;
		const classes = this.#catalog.class.filter((entry) => tierRules(entry.system.tier).canBeFirst).map((entry) => ({
			...entry,
			line: t("spycraft.builder.classLine", {
				die: entry.system.vitalityDie ?? "—",
				points: entry.system.skillPoints ?? "—",
				proficiencies: entry.system.proficiencies ?? "—"
			}),
			chosen: Boolean(chosen) && (entry.uuid === source || entry.name === chosen.name)
		}));
		return {
			levelZero: this.draft.startingLevel < 1,
			classes,
			chosen: chosen && await this.#chosenClassContext(chosen._id)
		};
	}

	/**
	 * The chosen class at Career Level 1: its first row, class skills and core ability.
	 * @param {string} id
	 */
	async #chosenClassContext(id) {
		const item = this.preview.items.get(id);
		if (!item) return null;
		const system = item.system;
		const row = system.rows[0] ?? {};
		const core = system.ability(system.coreAbility);
		return {
			id,
			name: item.name,
			img: item.img,
			tier: t(`spycraft.tiers.${system.tier}`),
			vitality: t("spycraft.builder.classVitality", { die: system.vitalityDie }),
			skillPoints: t("spycraft.builder.classSkillPoints", { points: system.skillPoints }),
			proficiencies: t("spycraft.builder.classProficiencies", { count: system.proficiencies }),
			row: [
				[t("spycraft.agent.bab"), signed(row.bab ?? 0)],
				...Object.keys(SAVES).map((save) => [t(`spycraft.saves.${save}`), signed(row[save] ?? 0)]),
				[t("spycraft.agent.defense"), signed(row.defense ?? 0)],
				[t("spycraft.agent.initiative"), signed(row.initiative ?? 0)],
				[t("spycraft.agent.wealth"), row.wealth ?? 0],
				[t("spycraft.builder.gearPicks"), row.gear || "—"]
			].map(([label, value]) => ({ label, value })),
			abilities: row.abilities || "—",
			classSkills: [...system.classSkills].map((key) => t(`spycraft.skills.${key}`)).sort().join(", "),
			coreAbility: system.coreAbility,
			coreDescription: await this.#enrich(`${id}.core`, core?.description)
		};
	}

	/** Step 4: ranks, focuses and fortes, weapon proficiencies and contacts (p14, p20, p30, p99–100). */
	#skillsContext() {
		const system = this.preview.system;
		const draft = this.draft.system;
		const hasLevel = system.careerLevel >= 1;
		const contacts = this.#draftItems("contact").map((item) => ({
			id: item._id,
			name: item.name,
			...contactMerges(item.system),
			grade: t(`spycraft.agent.contactGrades.${this.preview.items.get(item._id)?.system.grade ?? "acquaintance"}`)
		}));
		return {
			hasLevel,
			skillPointsLine: t("spycraft.agent.skillPoints", system.skillPoints),
			skillPointsOver: system.skillPoints.remaining < 0,
			maxRanks: system.maxRanks,
			skills: Object.entries(SKILLS).map(([key, config]) => {
				const skill = system.skills[key];
				return {
					key,
					label: t(`spycraft.skills.${key}`),
					focus: config.focus,
					classSkill: skill.classSkill,
					cost: skill.cost,
					bought: draft.skills[key].bought[0] ?? 0,
					max: skill.maxRanks,
					bonus: skill.bonuses.map(({ total }) => signed(total)).join("/"),
					overMax: skill.overMax
				};
			}),
			focusPoolLine: t("spycraft.agent.focusPool", system.focusPool),
			focusGroups: Object.entries(FOCUS_OPTIONS).map(([key, options]) => {
				const skill = system.skills[key];
				const known = new Set(draft.skills[key].focuses);
				const fortes = draft.skills[key].fortes.map((forte, index) => ({ ...forte, index }));
				return {
					key,
					label: t(`spycraft.skills.${key}`),
					count: t("spycraft.builder.focusCount", { used: skill.focusesUsed, earned: skill.focusesEarned }),
					fortesLine: this.#fortesLine(skill),
					typed: options.length === 0,
					typedValue: [...known].join(","),
					rows: [...new Set([...options, ...known])].map((name) => ({
						name,
						known: known.has(name),
						fortes: fortes.filter((forte) => forte.focus === name)
					}))
				};
			}),
			proficiencyLine: t("spycraft.builder.proficiencyLine", system.allowances.proficiencies),
			proficiencies: PROFICIENCIES.map((key) => ({
				key,
				label: t(`spycraft.proficiencies.${key}`),
				taken: draft.proficiencies.includes(key),
				forte: draft.proficiencyFortes.includes(key)
			})),
			contactLine: t("spycraft.builder.contactLine", {
				spent: system.contactAllowance.spent,
				allowed: system.contactAllowance.allowed,
				held: system.originContacts.held,
				granted: system.originContacts.granted
			}),
			contacts
		};
	}

	/**
	 * The fortes a focus skill's origin gives, and which part of it they go in.
	 * @param {object} skill The preview's derived skill.
	 * @returns {string}
	 */
	#fortesLine({ fortesGranted: count, fortesOpen: open, forteLimits: limits = [] }) {
		if (!count) return "";
		if (limits.length) return t("spycraft.builder.fortesLimited", { count, open, limit: limits.join("; ") });
		return t("spycraft.builder.fortesGranted", { count, open });
	}

	/** Step 5: feats (p172–211): Level 1's, the Specialty's and any class bonus feats, with their prerequisites. */
	#featsContext() {
		const system = this.preview.system;
		const facts = system.prerequisiteFacts;
		const owned = this.#draftItems("feat");
		const ownedNames = new Set(owned.map((feat) => feat.name.toLowerCase()));
		const filter = this.#featFilter;
		const catalog = this.#catalog.feat.map((entry) => {
			const tree = entry.system.tree ?? "";
			const prerequisites = entry.system.prerequisites ?? "";
			const check = checkPrerequisites(entry.requirements, facts);
			const taken = ownedNames.has(entry.name.toLowerCase());
			return {
				uuid: entry.uuid,
				name: entry.name,
				tree,
				treeLabel: featTreeLabel(tree),
				prerequisites: prerequisites || "—",
				met: check.met,
				unmet: check.met ? "" : t("spycraft.agent.requirementsUnmet", { list: check.unmet.join(", ") }),
				taken,
				hidden: !this.#featShown({ name: entry.name, tree, met: check.met, taken }, filter)
			};
		});
		return {
			featLine: t("spycraft.agent.taken", system.allowances.feats),
			// Temporary feats may be held on top of the choices, as the rules' own warning allows.
			featsOver: system.allowances.feats.taken > system.allowances.feats.allowed + system.allowances.feats.temporary,
			classFeatsLine: system.allowances.feats.classes ? t("spycraft.builder.classFeats", { count: system.allowances.feats.classes }) : "",
			originFeats: system.origin.feats.map((text) => {
				const tree = originFeatTree(text);
				const entry = tree ? null : this.#catalog.featsByName.get(text.toLowerCase());
				return {
					text,
					tree: tree && featTreeLabel(tree),
					filled: tree ? owned.some((feat) => feat.system.choiceTree === tree) : ownedNames.has(text.toLowerCase()),
					uuid: entry?.uuid ?? ""
				};
			}),
			owned: owned.map((feat) => ({
				id: feat._id,
				name: feat.name,
				treeLabel: featTreeLabel(feat.system.tree),
				choiceLabel: feat.system.choiceTree ? t("spycraft.builder.featFor", { tree: featTreeLabel(feat.system.choiceTree) }) : "",
				...featStatus(system.featChecks[feat._id])
			})),
			filter,
			treeOptions: [{ value: "", label: t("spycraft.builder.allTrees") }, ...FEAT_TREES.map((tree) => ({ value: tree, label: featTreeLabel(tree) }))],
			catalog
		};
	}

	/**
	 * Whether the feat list shows a feat under its filter.
	 * @param {{name: string, tree: string, met: boolean, taken: boolean}} feat
	 * @param {{search: string, tree: string, available: boolean}} filter
	 * @returns {boolean}
	 */
	#featShown(feat, filter) {
		if (filter.tree && feat.tree !== filter.tree) return false;
		if (filter.available && (!feat.met || feat.taken)) return false;
		return !filter.search || feat.name.toLowerCase().includes(filter.search.toLowerCase());
	}

	/** Step 6: Interests (p55), which the GC agrees to. */
	#interestsContext() {
		const system = this.preview.system;
		return {
			interests: this.draft.system.interests.join(","),
			interestLine: t("spycraft.agent.taken", system.allowances.interests)
		};
	}

	/** Step 7: Subplots (p55–61), which are optional and the GC may turn down. */
	#subplotsContext() {
		const system = this.preview.system;
		return {
			subplotLine: t("spycraft.builder.subplotLine", { open: system.subplotsOpen, allowed: system.allowances.subplots }),
			kindOptions: Object.keys(SUBPLOT_KINDS).map((kind) => ({ value: kind, label: t(`spycraft.subplot.kinds.${kind}`) })),
			subplots: this.#draftItems("subplot").map((item) => ({
				id: item._id,
				name: item.name,
				kind: item.system.kind ?? "custom",
				details: item.system.details ?? ""
			}))
		};
	}

	/** Step 8: the derived values (p61–62), worked out as the sheet does. */
	#derivedContext() {
		const system = this.preview.system;
		const standing = standingKey(system.allegiance);
		const row = (label, value) => ({ label: t(label), value });
		return {
			derived: [
				row("spycraft.agent.vitality", system.vitality.max),
				row("spycraft.agent.wounds", system.wounds.max),
				row("spycraft.agent.defense", system.defense.total),
				row("spycraft.agent.initiative", signed(system.initiative.total)),
				...Object.keys(SAVES).map((save) => row(`spycraft.saves.${save}`, signed(system.saves[save].total))),
				row("spycraft.agent.bab", signed(system.bab)),
				row("spycraft.agent.melee", signed(system.attack.melee)),
				row("spycraft.agent.ranged", signed(system.attack.ranged)),
				row("spycraft.agent.knowledge", signed(system.knowledge)),
				row("spycraft.agent.request", signed(system.request)),
				row("spycraft.agent.gearCheck", signed(system.gearCheck)),
				row("spycraft.agent.actionDice", `${system.actionDice.count}d${system.actionDice.die}`),
				row("spycraft.agent.speed", t("spycraft.agent.feet", { value: system.speed })),
				row("spycraft.agent.wealth", system.wealth.total),
				row(`spycraft.agent.${standing}`, system[standing].toLocaleString(game.i18n.lang))
			]
		};
	}

	/** Step 9: the description, with Table 1.17's age category and Table 1.18's rolls (p62–63). */
	#descriptionContext() {
		const details = this.draft.system.details;
		const category = ageCategory(ageYears(details.age));
		const modifiers = Object.entries(category?.modifiers ?? {}).map(([key, value]) => modifierLabel(key, value)).join(", ");
		return {
			details: AGENT_DETAILS.filter((key) => !["codeName", "campaign"].includes(key)).map((key) => ({
				key,
				label: t(`spycraft.agent.details.${key}`),
				value: details[key],
				age: key === "age",
				height: key === "height"
			})),
			ageLine: category
				? t("spycraft.builder.ageLine", { category: t(`spycraft.builder.ageCategories.${category.key}`), modifiers: modifiers || t("spycraft.builder.noModifiers") })
				: "",
			ages: Object.entries(RANDOM_AGE).map(([key, formula]) => ({ key, formula, label: t(`spycraft.builder.randomAge.${key}`, { formula }) })),
			heightRolls: Object.keys(HEIGHT_WEIGHT).map((gender) => ({ gender, label: t(`spycraft.builder.rollHeight.${gender}`) })),
			size: this.draft.system.size,
			sizeOptions: SIZE_ORDER.map((size) => ({ value: size, label: t(`spycraft.sizes.${size}`) }))
		};
	}

	/** Step 10: gear (Chapter 4) is chosen on the sheet once the agent is finished. */
	#gearContext() {
		const system = this.preview.system;
		return {
			wealthLine: t("spycraft.agent.wealthSummary", system.wealth),
			gearPicks: system.gearPicks || "—",
			cash: system.wealth.cash.toLocaleString(game.i18n.lang),
			vehicle: caliberNumeral(system.wealth.vehicle)
		};
	}

	/**
	 * Save an input's value to the draft. An input's `name` is its path in
	 * the draft; `items.<id>.<path>` reaches into one of the draft's items.
	 * @param {Event} event
	 */
	async #onInputChange(event) {
		const input = event.target;
		if (input.dataset.origin) return this.#chooseOrigin(input.dataset.origin, input.value);
		if (input.dataset.toggleSet) return this.#toggleSet(input);
		if (input.dataset.contactMerge) return this.#mergeContact(input);
		const path = input.name;
		if (!path) return;
		let value = input.value;
		if (input.type === "checkbox") value = input.checked;
		else if (input.type === "number" || input.dataset.dtype === "Number") {
			value = Number(input.value) || 0;
			if (input.hasAttribute("min")) value = Math.max(Number(input.min), value);
			if (input.hasAttribute("max")) value = Math.min(Number(input.max), value);
		} else if (input.tagName === "STRING-TAGS") value = [...(input.value ?? [])];
		await this.#change((draft) => {
			const [head, id, ...rest] = path.split(".");
			if (head === "items") {
				const item = draft.items.find((entry) => entry._id === id);
				if (item) foundry.utils.setProperty(item, rest.join("."), value);
			} else foundry.utils.setProperty(draft, path, value);
			if (path === "startingLevel") this.#applyStartingLevel(draft);
			if (path === "system.details.age") draft.system.size = sizeForAge(ageYears(draft.system.details.age), draft.system.size);
		});
	}

	/**
	 * A Level 0 agent has only an origin (p29), so its class and levels go,
	 * with the ranks bought with the class's skill points.
	 * @param {object} draft
	 */
	#applyStartingLevel(draft) {
		if (draft.startingLevel >= 1) return;
		draft.items = draft.items.filter((item) => item.type !== "class");
		draft.system.advancement = [];
		for (const skill of Object.values(draft.system.skills)) skill.bought = [];
	}

	/**
	 * The feat list's search, tree and "only available" filter: rows are shown
	 * or hidden in place, so typing keeps its focus.
	 * @param {Event} event
	 */
	#onFilterInput(event) {
		const input = event.target;
		const key = input.dataset?.featFilter;
		if (!key) return;
		this.#featFilter[key] = input.type === "checkbox" ? input.checked : input.value;
		for (const row of this.element.querySelectorAll("[data-feat-row]")) {
			const { name, tree, met, taken } = row.dataset;
			row.hidden = !this.#featShown({ name, tree, met: met === "true", taken: taken === "true" }, this.#featFilter);
		}
	}

	/**
	 * Add or remove one entry of a list, such as a focus or a proficiency.
	 * @param {HTMLInputElement} input
	 */
	async #toggleSet(input) {
		const path = input.dataset.toggleSet;
		await this.#change((draft) => {
			const entries = new Set(foundry.utils.getProperty(draft, path) ?? []);
			if (input.checked) entries.add(input.value);
			else entries.delete(input.value);
			foundry.utils.setProperty(draft, path, [...entries]);
			// A proficiency's forte is +1 with it held, so it goes with the proficiency.
			if (path === "system.proficiencies" && !input.checked) {
				draft.system.proficiencyFortes = draft.system.proficiencyFortes.filter((key) => key !== input.value);
			}
		});
	}

	/**
	 * Change how many origin or Networking contacts one contact merges (p20).
	 * @param {HTMLInputElement} input
	 */
	async #mergeContact(input) {
		const id = input.closest("[data-item-id]")?.dataset.itemId;
		await this.#change((draft) => {
			const item = draft.items.find((entry) => entry._id === id);
			if (!item) return;
			const parts = { ...contactMerges(item.system), [input.dataset.contactMerge]: Math.max(0, Number(input.value) || 0) };
			const merged = mergedContact(parts);
			if (merged) Object.assign(item.system, merged);
		});
	}

	/**
	 * Take a Talent or Specialty, replacing the one held (p19).
	 * @param {"talent"|"specialty"} type
	 * @param {string} uuid Blank to keep the one held.
	 */
	async #chooseOrigin(type, uuid) {
		if (!uuid) return;
		const data = await this.#sourceItem(uuid);
		if (data?.type !== type) return;
		await this.#change((draft) => {
			draft.items = [...draft.items.filter((item) => item.type !== type), data];
		});
	}

	static async #onGoStep(_event, target) {
		await this.#goTo(target.dataset.step);
	}

	static async #onNext() {
		await this.#goTo(CREATION_STEPS[CREATION_STEPS.indexOf(this.step) + 1]);
	}

	static async #onBack() {
		await this.#goTo(CREATION_STEPS[CREATION_STEPS.indexOf(this.step) - 1]);
	}

	/**
	 * Show a step. Any step opens at any time, since players may skip around (p14).
	 * @param {string} step
	 */
	async #goTo(step) {
		if (!CREATION_STEPS.includes(step)) return;
		this.draft.step = step;
		// Kept with the next change, or on close, so moving between steps alone doesn't write to the agent.
		this.#dirty = true;
		await this.render({ parts: ["rail", "step", "footer"] });
		this.element.querySelector("[data-application-part=step]")?.scrollTo({ top: 0 });
	}

	/** Take a base class at Career Level 1 (p28), replacing any other. */
	static async #onChooseClass(_event, target) {
		const data = await this.#sourceItem(target.dataset.uuid);
		// Career Level 1 is in a base class (p28).
		if (data?.type !== "class" || !tierRules(data.system.tier).canBeFirst) return;
		await this.#change((draft) => {
			draft.items = [...draft.items.filter((item) => item.type !== "class"), data];
			// Career Level 1 takes the vitality die's maximum, so nothing is rolled (p61).
			draft.system.advancement = [{ class: data._id, vitality: 0, attribute: "" }];
			if (draft.startingLevel < 1) draft.startingLevel = 1;
			// Ranks bought for a level carry over; the new class prices them.
		});
	}

	/**
	 * Take a feat. One that fits a Specialty's "any … feat" not yet filled
	 * fills it (p22–28); a feat the Specialty names needs nothing more, since
	 * its prerequisites are waived on their own.
	 */
	static async #onAddFeat(_event, target) {
		const data = await this.#sourceItem(target.dataset.uuid);
		if (data?.type !== "feat") return;
		const filled = new Set(this.#draftItems("feat").map((feat) => feat.system.choiceTree).filter(Boolean));
		const open = this.preview.system.origin.feats.map(originFeatTree).filter((tree) => tree && !filled.has(tree));
		if (open.includes(data.system.tree)) data.system.choiceTree = data.system.tree;
		await this.#change((draft) => {
			draft.items.push(data);
		});
	}

	static async #onRemoveItem(_event, target) {
		const id = target.closest("[data-item-id]")?.dataset.itemId;
		await this.#change((draft) => {
			const item = draft.items.find((entry) => entry._id === id);
			draft.items = draft.items.filter((entry) => entry._id !== id);
			if (item?.type === "class") draft.system.advancement = draft.system.advancement.filter((entry) => entry.class !== id);
		});
	}

	/** Show a compendium or world item's own sheet, to read it. */
	static async #onViewItem(_event, target) {
		const document = await fromUuid(target.dataset.uuid);
		document?.sheet.render(true);
	}

	/**
	 * Make a contact (p20, p146): from the origin while it has contacts left,
	 * otherwise Networking's.
	 */
	static async #onAddContact() {
		const { granted, held } = this.preview.system.originContacts;
		const count = this.#draftItems("contact").length + 1;
		await this.#change((draft) => {
			draft.items.push({
				_id: newId(),
				type: "contact",
				name: t("spycraft.agent.contactNumber", { number: count }),
				system: held < granted ? mergedContact({ origin: 1 }) : mergedContact({ networking: 1 })
			});
		});
	}

	static async #onAddSubplot() {
		await this.#change((draft) => {
			draft.items.push({ _id: newId(), type: "subplot", name: t("spycraft.agent.subplot"), system: { kind: "custom" } });
		});
	}

	/** Add a forte to a focus the agent knows (p100). */
	static async #onAddForte(_event, target) {
		const { skill, focus } = target.dataset;
		await this.#change((draft) => {
			draft.system.skills[skill].fortes.push({ focus, detail: "" });
		});
	}

	static async #onRemoveForte(_event, target) {
		const { skill, index } = target.dataset;
		await this.#change((draft) => {
			draft.system.skills[skill].fortes.splice(Number(index), 1);
		});
	}

	/** Roll a random starting age (p62). */
	static async #onRollAge(_event, target) {
		const roll = await new Roll(target.dataset.formula).evaluate();
		await this.#change((draft) => {
			draft.system.details.age = String(roll.total);
			draft.system.size = sizeForAge(roll.total, draft.system.size);
		});
	}

	/** Roll a height and weight on Table 1.18 (p63). */
	static async #onRollHeight(_event, target) {
		const height = await new Roll(HEIGHT_DICE).evaluate();
		const weight = await new Roll(WEIGHT_DICE).evaluate();
		const result = heightAndWeight(target.dataset.gender, height.total, weight.total);
		if (!result) return;
		await this.#change((draft) => {
			draft.system.details.height = t("spycraft.builder.heightValue", { feet: Math.floor(result.inches / 12), inches: result.inches % 12 });
			draft.system.details.weight = t("spycraft.agent.pounds", { weight: result.pounds });
		});
	}

	/**
	 * Finish the build (p14): every step's requirements met, or the GM
	 * overriding them, and the points left unspent confirmed.
	 */
	static async #onFinish() {
		const status = this.creationStatus();
		if (status.blocking) {
			if (!game.user.isGM) return warn("spycraft.builder.blocked", { count: status.blocking });
			const override = await DialogV2.confirm({
				window: { title: t("spycraft.builder.finish") },
				content: `<p>${t("spycraft.builder.overrideConfirm", { count: status.blocking })}</p>`
			});
			if (!override) return;
		}
		if (status.confirm.length) {
			const list = status.confirm.map((issue) => `<li>${t(issue.key, issue.data)}</li>`).join("");
			const confirmed = await DialogV2.confirm({
				window: { title: t("spycraft.builder.finish") },
				content: `<p>${t("spycraft.builder.confirmIntro")}</p><ul>${list}</ul>`
			});
			if (!confirmed) return;
		}
		// Nothing saves the draft from here on, and a save already under way lands first.
		this.#finished = true;
		await this.#saving;
		try {
			await this.#writeBuild();
		} catch (error) {
			this.#finished = false;
			this.#dirty = true;
			throw error;
		}
		await this.close();
		this.actor.sheet.render(true);
	}

	/**
	 * Write what the build changed to the agent, keeping whatever was changed
	 * on the sheet meanwhile. The agent's own data goes first, so the Career
	 * Levels no longer name a class about to be removed and
	 * ClassModel#_onDelete leaves them be. Then the items the build removed,
	 * changed and made (the new ones with the draft ids the Career Levels
	 * name), and last the kept draft.
	 */
	async #writeBuild() {
		const actor = this.actor;
		const { items } = this.draft;
		const saved = this.#serialize();
		const changes = {};
		if ("name" in saved) changes.name = saved.name;
		if (saved.system.length) changes.system = applyDraftChanges({}, saved.system);
		if (Object.keys(changes).length) await actor.update(changes);
		const ids = new Set(items.map((item) => item._id));
		const gone = [...this.#base].filter((id) => !ids.has(id) && actor.items.has(id));
		if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone);
		// An item deleted on the sheet meanwhile stays deleted.
		const changed = saved.items.filter((entry) => this.#base.has(entry._id) && entry.changes.length && actor.items.has(entry._id))
			.map((entry) => ({ ...applyDraftChanges({}, entry.changes), _id: entry._id }));
		if (changed.length) await actor.updateEmbeddedDocuments("Item", changed);
		const added = items.filter((item) => !this.#base.has(item._id) && !actor.items.has(item._id));
		if (added.length) await actor.createEmbeddedDocuments("Item", added, { keepId: true });
		await actor.unsetFlag(SYSTEM_ID, DRAFT_FLAG);
	}
}

/** Called during init: the step partials, closing an agent's builder when the agent goes, and forgetting changed compendiums. */
export async function registerAgentBuilder() {
	Hooks.on("deleteActor", (actor) => {
		foundry.applications.instances.get(windowId(actor))?.close();
	});
	for (const hook of ["createItem", "updateItem", "deleteItem"]) {
		Hooks.on(hook, (item) => {
			if (!item.pack) return;
			for (const [type, { pack }] of Object.entries(CATALOG_PACKS)) if (item.pack === packId(pack)) packCache.delete(type);
		});
	}
	await foundry.applications.handlebars.loadTemplates(AgentBuilder.STEP_TEMPLATES);
}
