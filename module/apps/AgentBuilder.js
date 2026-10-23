import {
	AGENT_LOOKS, ATTRIBUTES, CATEGORY_LETTERS, FEAT_TREES, FOCUS_OPTIONS, ORIGIN_TYPES, PROFICIENCIES, SAVES, SKILLS
} from "../config.js";
import { ARCHETYPE_FLAG, archetypeCards, fillCreation, fillLevel } from "../actions/archetypes.js";
import { archetypeByKey } from "../archetypes/index.js";
import { approveBuild, isPending, returnBuild, reviewOf, sendForReview, withdrawReview } from "../actions/build-review.js";
import { activeCampaign } from "../actions/campaign.js";
import { rollVitality } from "../actions/campaign-play.js";
import { askText } from "../actions/check.js";
import { signed, t, warn } from "../i18n.js";
import { ARCHETYPE_LEVELS } from "../rules/archetypes.js";
import { levelsLeft } from "../rules/campaign-qualities.js";
import { abilityKey, abilityTitles, canGainLevel, tierRules } from "../rules/classes.js";
import { POINT_BUY_COST, pointBuyCost } from "../rules/core-tables.js";
import {
	CREATION_STEPS,
	HEIGHT_DICE,
	HEIGHT_WEIGHT,
	LEVEL_STEPS,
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
	levelSteps,
	levelUpRefusal,
	mergedContact,
	originFeatTree,
	sizeForAge,
	startingXp
} from "../rules/creation.js";
import { PERSONAL_SOURCES, PICKED_TYPES, possessionRoom } from "../rules/gear.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { grantsToChoose, isOpenGrant } from "../rules/grants.js";
import { standingKey } from "../rules/mission.js";
import { checkPrerequisites, parsePrerequisites } from "../rules/prerequisites.js";
import { SUBPLOT_KINDS } from "../rules/subplots.js";
import { WEALTH_STATS, caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { sheetDialogClasses } from "../sheets/actor-sheets.js";
import { featStatus, featTreeLabel } from "../sheets/feat-labels.js";
import { describeGrant, grantChoiceOptions } from "../sheets/grant-labels.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { packEntries, pickCatalog } from "./pack-entries.js";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * The actor flag that keeps an unfinished build between sessions, as JSON:
 * only what the build changed (AgentBuilder#serialize), so it stays small
 * and what's done on the sheet in the meantime isn't undone.
 */
export const DRAFT_FLAG = "draft";

/** The flag that keeps a level being gained, in the same shape. */
export const LEVEL_DRAFT_FLAG = "levelDraft";

/** The shape of the draft kept; one in another shape is started again. */
const DRAFT_VERSION = 2;

/**
 * The window's modes: building a new agent (Chapter 1's steps) or gaining one
 * Career Level (p15, p29).
 */
export const BUILDER_MODES = Object.freeze(["create", "level"]);

/** Called with the agent once "Apply levels" is done, whether it reached the starting level or stopped at a level to fix. */
export const LEVELS_APPLIED_HOOK = `${SYSTEM_ID}.levelsApplied`;

/** The steps whose level mode partial differs from creation's. */
const LEVEL_PARTIALS = Object.freeze({ class: "level-class", attributes: "level-attributes" });

/** Partials the steps share. */
const SHARED_PARTIALS = Object.freeze(["class-card", "class-row"]);

/** The scores the point buy prices (Table 1.1, p17). */
const POINT_BUY_SCORES = Object.keys(POINT_BUY_COST).map(Number);
const POINT_BUY_MIN = Math.min(...POINT_BUY_SCORES);
const POINT_BUY_MAX = Math.max(...POINT_BUY_SCORES);

/**
 * The Career Level the GC starts new agents at (p29); the builder makes 0 or
 * 1, and level mode the rest.
 * @returns {number}
 */
export const startingLevelSetting = () => safeSetting(SETTINGS.startingLevel, 1);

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
	gear: "fa-toolbox",
	review: "fa-clipboard-check"
});

/** A step's status as the rail shows it. */
const STATUS_ICONS = Object.freeze({ done: "fa-circle-check", confirm: "fa-circle-question", blocked: "fa-circle-xmark" });

/**
 * @param {Actor} actor
 * @param {string} [mode="create"] One of BUILDER_MODES.
 * @returns {string} The id of an agent's builder or level-up window.
 */
export const windowId = (actor, mode = "create") => `${SYSTEM_ID}-${mode === "level" ? "level" : "builder"}-${actor.id}`;

/**
 * @param {User} user
 * @returns {string} The id of the builder for a user's agent not created yet: one at a time.
 */
export const newWindowId = (user) => `${SYSTEM_ID}-builder-new-${user.id}`;

/** The compendium each kind of choice comes from, and the index fields the window reads. */
const CATALOG_PACKS = Object.freeze({
	class: { pack: "classes", fields: ["system.tier", "system.vitalityDie", "system.skillPoints", "system.proficiencies", "system.prerequisites",
		"system.description", "system.classSkills", "system.coreAbility", "system.abilities"] },
	talent: { pack: "talents", fields: ["system.description"] },
	specialty: { pack: "specialties", fields: ["system.description"] },
	feat: { pack: "feats", fields: ["system.tree", "system.prerequisites"] }
});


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

/** An input's path to a skill's ranks bought at one Career Level. */
const RANKS_PATH = /^system\.skills\.(\w+)\.bought\.(\d+)$/;

/**
 * Record a skill's ranks bought at one Career Level, with 0 at the levels
 * before it rather than holes.
 * @param {{bought: (number|null)[]}} skill The draft's skill.
 * @param {number} levelIndex
 * @param {number} ranks
 */
function setRanks(skill, levelIndex, ranks) {
	const bought = Array.from({ length: Math.max(skill.bought.length, levelIndex + 1) }, (_, index) => skill.bought[index] ?? 0);
	bought[levelIndex] = ranks;
	skill.bought = bought;
}

/**
 * Chapter 1's steps (p13–63) as a guided window for one agent. The draft
 * is the agent's source data, with items carrying ids of their own; it's
 * previewed as a temporary Actor, so every number and warning is the one
 * the sheet would show. What the build changes is kept in a flag on the
 * agent, and Finish writes only that, so anything changed on the sheet
 * meanwhile stays.
 *
 * In level mode the same window gains the agent one Career Level (p15, p29):
 * the draft is the agent with a new level at the end, and only the steps
 * that level brings something to are shown.
 *
 * An agent not created yet (`openNew`) has its draft kept on the user
 * instead, and a temporary Actor stands in for it
 * until Finish creates it. A player's Finish sends the build to the GM
 * (module/actions/build-review.js), who approves it in this same window or
 * sends it back with a note.
 */
export class AgentBuilder extends HandlebarsApplicationMixin(ApplicationV2) {
	/**
	 * @param {Actor|null} actor Null for an agent not created yet.
	 * @param {object} [options]
	 * @param {string} [options.mode="create"] One of BUILDER_MODES.
	 * @param {User} [options.user] Whose agent not created yet it is: the current user's by default.
	 */
	constructor(actor, { mode = "create", user, ...options } = {}) {
		const owner = actor ? null : (user ?? game.user);
		super({ ...options, id: owner ? newWindowId(owner) : windowId(actor, mode) });
		/** The user whose agent not created yet this is, whose flags keep the draft; null for an agent that exists. */
		this.user = owner;
		// Stands in for the agent until Finish creates it.
		this.actor = actor ?? new Actor.implementation({ name: t("spycraft.builder.unnamed"), type: "agent" });
		/** @type {"create"|"level"} */
		this.mode = mode === "level" && actor ? "level" : "create";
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
			chooseArchetype: AgentBuilder.#onChooseArchetype,
			finishLevels: AgentBuilder.#onFinishLevels,
			chooseOrigin: AgentBuilder.#onChooseOrigin,
			chooseClass: AgentBuilder.#onChooseClass,
			chooseLevelClass: AgentBuilder.#onChooseLevelClass,
			rollLevelVitality: AgentBuilder.#onRollLevelVitality,
			adjustAttribute: AgentBuilder.#onAdjustAttribute,
			adjustSkill: AgentBuilder.#onAdjustSkill,
			addFeat: AgentBuilder.#onAddFeat,
			addGear: AgentBuilder.#onAddGear,
			removeItem: AgentBuilder.#onRemoveItem,
			viewItem: AgentBuilder.#onViewItem,
			addContact: AgentBuilder.#onAddContact,
			addSubplot: AgentBuilder.#onAddSubplot,
			addEntry: AgentBuilder.#onAddEntry,
			removeEntry: AgentBuilder.#onRemoveEntry,
			addForte: AgentBuilder.#onAddForte,
			removeForte: AgentBuilder.#onRemoveForte,
			rollAge: AgentBuilder.#onRollAge,
			rollHeight: AgentBuilder.#onRollHeight,
			finish: AgentBuilder.#onFinish,
			withdraw: AgentBuilder.#onWithdraw,
			sendBack: AgentBuilder.#onSendBack
		}
	};

	static PARTS = {
		rail: { template: templatePath("apps/builder/rail.hbs"), scrollable: [""] },
		step: { template: templatePath("apps/builder/step.hbs"), scrollable: [""] },
		footer: { template: templatePath("apps/builder/footer.hbs") }
	};

	/** Each step's template, registered as a partial named `spycraft-builder-<name>`: both modes' steps, level mode's own (LEVEL_PARTIALS) and the shared ones. */
	static STEP_TEMPLATES = Object.freeze(Object.fromEntries([...new Set([...CREATION_STEPS, ...LEVEL_STEPS, ...Object.values(LEVEL_PARTIALS), ...SHARED_PARTIALS])]
		.map((step) => [`spycraft-builder-${step}`, templatePath(`apps/builder/${step}.hbs`)])));

	/** The temporary Actor the draft is previewed as; rebuilt after each change. */
	#preview = null;

	/** What the window offers from the compendiums and the world, loaded on first render. */
	#catalog = null;

	/** Descriptions already enriched, by item id; an item replaced in the draft has a new id. */
	#enriched = new Map();

	/** The feat list's filter, kept across renders. */
	#featFilter = { search: "", tree: "", available: false };

	/** What the gear step offers, loaded the first time it shows. */
	#gear = null;

	/** The gear list's filter, kept across renders: at first only what still fits. */
	#gearFilter = { search: "", category: "", fits: true };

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
	 * Level mode: the agent before the new level, as levelSteps reads it, and
	 * the facts an expert class's prerequisites are checked against (p67).
	 * @type {{careerLevel: number, warnings: object[], allowances: object, wealth: object, facts: object, rows: object[]}|null}
	 */
	#before = null;

	/** Whether each `<details data-keep-open>` was left open, by its key, so a redraw keeps it that way. */
	#openDetails = new Map();

	/** The status last worked out, and the preview it was for. */
	#statusCache = { preview: null, status: null };

	/** What the archetype last filled in couldn't make as planned, as localization keys and data. */
	#archetypeNotes = [];

	/** Level mode: a new level the agent's archetype plans, to fill once the draft and catalog are read. */
	#pendingFill = false;

	/**
	 * Open the builder for an agent, or bring it forward.
	 * @param {Actor} actor
	 * @param {object} [options]
	 * @param {string} [options.mode="create"] One of BUILDER_MODES.
	 */
	static open(actor, { mode = "create" } = {}) {
		const existing = foundry.applications.instances.get(windowId(actor, mode));
		return (existing ?? new this(actor, { mode })).render({ force: true });
	}

	/**
	 * Open the builder for a user's agent not created yet, or bring it
	 * forward. The GM opens a player's this way to review it.
	 * @param {User} [user] The current user by default.
	 */
	static openNew(user = game.user) {
		const existing = foundry.applications.instances.get(newWindowId(user));
		return (existing ?? new this(null, { user })).render({ force: true });
	}

	/**
	 * Open the build kept on an agent or, for an agent not created yet, a user.
	 * @param {Actor|User} holder
	 */
	static openFor(holder) {
		return holder.documentName === "User" ? this.openNew(holder) : this.open(holder);
	}

	/**
	 * The open window for the build kept on an agent or user, if there is one.
	 * @param {Actor|User} holder
	 * @returns {AgentBuilder|undefined}
	 */
	static windowFor(holder) {
		return foundry.applications.instances.get(holder.documentName === "User" ? newWindowId(holder) : windowId(holder));
	}

	/**
	 * What a builder is saved under to reopen after a reload (module/sheets/restore-open-sheets.js).
	 * @param {AgentBuilder} builder
	 * @returns {string} `new:<user id>` for an agent not created yet, else `<mode>:<actor id>`.
	 */
	static restoreKey(builder) {
		return builder.user ? `new:${builder.user.id}` : `${builder.mode}:${builder.actor.id}`;
	}

	/**
	 * The builder to reopen after a reload, or null when it should stay shut: its
	 * agent or user is gone, or this user may no longer open it. The draft it was
	 * on, step and all, is read back from where it's kept.
	 * @param {string} key From restoreKey.
	 * @returns {AgentBuilder|null}
	 */
	static reopen(key) {
		const [kind, id] = key.split(":");
		if (kind === "new") {
			const user = game.users.get(id);
			if (!user || (user !== game.user && !game.user.isGM)) return null;
			// The GM reopens a player's build only while there's still one to review.
			if (user !== game.user && !user.getFlag(SYSTEM_ID, DRAFT_FLAG)) return null;
			return this.windowFor(user) ?? new this(null, { user });
		}
		const actor = game.actors.get(id);
		if (!actor?.isOwner || !BUILDER_MODES.includes(kind)) return null;
		return foundry.applications.instances.get(windowId(actor, kind)) ?? new this(actor, { mode: kind });
	}

	/**
	 * @param {string} mode
	 * @returns {string} The flag a mode's draft is kept in.
	 */
	static draftFlag(mode) {
		return mode === "level" ? LEVEL_DRAFT_FLAG : DRAFT_FLAG;
	}

	/**
	 * Whether an agent (or, for one not created yet, a user) has an unfinished
	 * build or level kept, without reading it.
	 * @param {Actor|User} holder
	 * @param {string} [mode="create"]
	 * @returns {boolean}
	 */
	static hasDraft(holder, mode = "create") {
		return Boolean(holder.getFlag(SYSTEM_ID, this.draftFlag(mode)));
	}

	/**
	 * The unfinished build (or level) kept on an agent or user, as #serialize wrote it.
	 * @param {Actor|User} holder
	 * @param {string} [mode="create"]
	 * @returns {object|null}
	 */
	static savedDraft(holder, mode = "create") {
		const text = holder.getFlag(SYSTEM_ID, this.draftFlag(mode));
		if (!text) return null;
		try {
			return JSON.parse(text);
		} catch {
			return null;
		}
	}

	/**
	 * Whether the sheet offers level mode: to a built agent, not one still in
	 * the builder, below Career Level 20.
	 * @param {Actor} actor
	 * @returns {boolean}
	 */
	static offersLevelUp(actor) {
		if (actor.type !== "agent" || this.isBlank(actor) || this.hasDraft(actor)) return false;
		return this.hasDraft(actor, "level") || this.levelRefusal(actor) !== "maxLevel";
	}

	/**
	 * Why an agent may not gain a Career Level now (p29, p409), or null.
	 * @param {Actor} actor
	 * @returns {string|null} One of LEVEL_REFUSALS.
	 */
	static levelRefusal(actor) {
		const { careerLevel, xp, nextLevel, missionLevel } = actor.system;
		return levelUpRefusal({ careerLevel, xp, nextXp: nextLevel.xp, levelsLeft: levelsLeft(activeCampaign(), careerLevel, missionLevel ?? null) });
	}

	/**
	 * Whether an agent still has levels to gain before the first mission, in a
	 * game the GC starts above Level 1 (p29). They come one at a time.
	 * @param {Actor} actor
	 * @returns {boolean}
	 */
	static belowStartingLevel(actor) {
		const { careerLevel, missionLevel } = actor.system;
		return careerLevel >= 1 && careerLevel < startingLevelSetting() && missionLevel == null && !this.levelRefusal(actor);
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
		const saved = AgentBuilder.savedDraft(this.holder, this.mode);
		const source = this.actor.toObject();
		// An agent not created yet starts with no name, so the Concept step asks for one.
		if (this.user) source.name = "";
		// A level kept for a Career Level the agent has since gained (or lost) on the sheet is started again.
		const level = source.system.advancement.length + 1;
		const current = saved?.version === DRAFT_VERSION && (this.mode === "create" || saved.level === level);
		const kept = current ? saved : null;
		// A draft in an older shape is started again, and replaced when the window closes.
		this.#dirty = Boolean(saved) && !kept;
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
			// The builder makes Level 0 or 1 (p29); a game the GC starts higher goes on in level mode.
			startingLevel: kept?.startingLevel ?? Math.min(1, startingLevelSetting()),
			step: kept?.step ?? (this.mode === "level" ? LEVEL_STEPS[0] : CREATION_STEPS[0]),
			system: applyDraftChanges(source.system, kept?.system),
			items,
			// The archetype the build follows (module/actions/archetypes.js): the draft's, or the one the agent was built from.
			archetype: kept?.archetype ?? (this.user ? "" : this.actor.getFlag(SYSTEM_ID, ARCHETYPE_FLAG) ?? "")
		};
		if (this.mode === "level") this.#startLevel(level, Boolean(kept));
	}

	/**
	 * Level mode: remember the agent as it stands before the level, and add the
	 * level itself to a new draft, in the class of the last level when it has
	 * room (p29). Its vitality die is rolled in the window.
	 * @param {number} level The Career Level being gained.
	 * @param {boolean} kept Whether the draft already holds it.
	 */
	#startLevel(level, kept) {
		const system = this.actor.system;
		this.#before = {
			careerLevel: system.careerLevel,
			warnings: [...system.warnings],
			allowances: foundry.utils.deepClone(system.allowances),
			wealth: { ...system.wealth },
			facts: foundry.utils.deepClone(system.prerequisiteFacts),
			rows: this.#reviewRows(system)
		};
		this.draft.level = level;
		if (kept) return;
		const advancement = this.draft.system.advancement;
		const last = this.draft.items.find((item) => item._id === advancement.at(-1)?.class);
		const room = last && canGainLevel(advancement, last._id, last.system.tier).allowed;
		// Kept with the first change, so a level only looked at leaves nothing behind.
		advancement.push({ class: room ? last._id : "", vitality: 0, attribute: "" });
		// An archetype's plan fills the level in, once the catalog is read too (_prepareContext).
		this.#pendingFill = Boolean(archetypeByKey(this.draft.archetype)) && level <= ARCHETYPE_LEVELS;
	}

	/**
	 * What an archetype's fill needs from the window (module/actions/archetypes.js): the draft, its derived
	 * values worked out again, items fetched as the window fetches them, and the window's checks.
	 * @returns {import("../actions/archetypes.js").FillContext}
	 */
	#fillContext() {
		return {
			draft: this.draft,
			derive: () => {
				this.#preview = null;
				return this.preview.system;
			},
			sourceItem: (uuid) => this.#sourceItem(uuid),
			catalog: this.#catalog,
			gear: () => this.#gearCatalog(),
			canTake: (cls) => this.#classEntry(cls),
			rollVitality: (item) => rollVitality(this.actor, item, this.draft.system.advancement.length),
			campaign: activeCampaign(),
			newId
		};
	}

	/**
	 * Fill the draft from an archetype, undoing it all if the data models refuse
	 * what it made.
	 * @param {(archetype: object, context: object) => Promise<object[]>} fill fillCreation or fillLevel.
	 * @returns {Promise<boolean>} Whether it was filled.
	 */
	async #fillFromArchetype(fill) {
		const archetype = archetypeByKey(this.draft.archetype);
		if (!archetype) return false;
		const before = foundry.utils.deepClone(this.draft);
		try {
			this.#archetypeNotes = await fill(archetype, this.#fillContext());
			void this.preview;
		} catch (error) {
			console.error(error);
			this.draft = before;
			this.#archetypeNotes = [];
			warn("spycraft.builder.invalid");
			return false;
		} finally {
			this.#preview = null;
		}
		this.#dirty = true;
		this.#saveSoon();
		return true;
	}

	/**
	 * What the flag keeps of the draft: the changes to the agent's own data
	 * and items, each item fetched for the build as where it's from and its
	 * changes since, and only the items made in the window whole.
	 * @returns {object}
	 */
	#serialize() {
		const { name, startingLevel, level, step, system, items, archetype } = this.draft;
		const saved = {
			version: DRAFT_VERSION,
			...(this.mode === "level" ? { level } : { startingLevel }),
			...(archetype ? { archetype } : {}),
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
		if (this.mode === "level") return t("spycraft.builder.levelTitle", { name: this.actor.name, level: this.actor.system.careerLevel + 1 });
		if (!this.user) return t("spycraft.builder.title", { name: this.actor.name });
		const name = this.draft?.name || t("spycraft.builder.unnamed");
		// The GM looking at a player's agent not created yet.
		if (this.user !== game.user) return t("spycraft.builder.review.title", { name, user: this.user.name });
		return t("spycraft.builder.title", { name });
	}

	/** @returns {Actor|User} What the draft is kept on: the agent, or for one not created yet, the user. */
	get holder() {
		return this.user ?? this.actor;
	}

	/** @returns {object|null} The build's review by the GM (module/actions/build-review.js); level mode has none. */
	get review() {
		return this.mode === "create" ? reviewOf(this.holder) : null;
	}

	/** @returns {boolean} Whether the player's build is waiting for the GM, so it can't be changed until withdrawn. */
	get locked() {
		return this.mode === "create" && !game.user.isGM && isPending(this.holder);
	}

	/** @returns {boolean} Whether the GM is looking at a build a player has sent for approval. */
	get reviewing() {
		return this.mode === "create" && game.user.isGM && isPending(this.holder);
	}

	/** @returns {boolean} Whether this user may keep the draft where it's kept. */
	get #canSave() {
		if (this.locked) return false;
		if (this.user) return game.users.has(this.user.id) && (game.user.isGM || this.user === game.user);
		return this.actor.isOwner && game.actors.has(this.actor.id);
	}

	/** @returns {string[]} The steps shown: Chapter 1's, or those the new level brings something to. */
	get steps() {
		if (this.mode === "create") return CREATION_STEPS;
		return this.draft ? this.status().order : LEVEL_STEPS;
	}

	/** @returns {string} The step showing. */
	get step() {
		const steps = this.steps;
		return steps.includes(this.draft?.step) ? this.draft.step : steps[0];
	}

	/**
	 * Where the build or level stands, step by step, worked out once per preview.
	 * @returns {ReturnType<typeof creationSteps>|ReturnType<typeof levelSteps>}
	 */
	status() {
		const preview = this.preview;
		if (this.#statusCache.preview !== preview) {
			this.#statusCache = { preview, status: this.mode === "level" ? this.levelStatus() : this.creationStatus() };
		}
		return this.#statusCache.status;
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
			startingLevel: this.draft.startingLevel,
			// Shoe string gives every new agent a Debt Subplot (p410).
			debt: activeCampaign().debtSubplot ? this.#draftItems("subplot").some((item) => item.system?.kind === "debt") : null
		});
	}

	/**
	 * Where the level being gained stands, step by step (p15).
	 * @returns {ReturnType<typeof levelSteps>}
	 */
	levelStatus() {
		const id = this.draft.system.advancement.at(-1)?.class;
		const item = this.draft.items.find((entry) => entry._id === id && entry.type === "class");
		const entry = item ? { name: item.name, ...this.#classEntry(item) } : { allowed: true };
		return levelSteps({ agent: this.preview.system, before: this.#before, entry });
	}

	/**
	 * Whether a class may take the level being gained (p29, p67): not past its
	 * last level nor Career Level 20, and to enter it, the tier's first Career
	 * Level (a base class first) and the prerequisites, met by the agent before
	 * the level, since the class's own benefits can't qualify for it.
	 * @param {{_id?: string, name: string, system: object, requirements?: object[]}} cls A class item's data, or a catalog entry.
	 * @returns {{allowed: boolean, unmet: string[]}}
	 */
	#classEntry(cls) {
		const before = this.draft.system.advancement.slice(0, -1);
		const level = before.length + 1;
		const { tier } = cls.system;
		const rules = tierRules(tier);
		const unmet = [];
		const gain = canGainLevel(before, cls._id, tier);
		if (!gain.allowed) unmet.push(t(`spycraft.builder.entry.${gain.reason}`, { max: gain.max }));
		if (!cls._id || !before.some((entry) => entry.class === cls._id)) {
			if (level === 1 && !rules.canBeFirst) unmet.push(t("spycraft.builder.entry.notFirst"));
			else if (level < rules.minCareerLevel) unmet.push(t("spycraft.builder.entry.tooEarly", { level: rules.minCareerLevel }));
			const requirements = cls.requirements ?? parsePrerequisites(cls.system.prerequisites ?? "");
			if (rules.hasPrerequisites && requirements.length) unmet.push(...checkPrerequisites(requirements, this.#before.facts).unmet);
		}
		return { allowed: !unmet.length, unmet };
	}

	/**
	 * Change the draft, rebuild the preview, save soon and redraw. A change
	 * the data models refuse is undone.
	 * @param {(draft: object) => void} change
	 */
	async #change(change) {
		// A build waiting for the GM stays as it was sent.
		if (this.locked) return warn("spycraft.builder.review.locked");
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

	/** Keep the draft on the agent (or the user) for next time. */
	async #saveDraft() {
		if (!this.#dirty || this.#finished || !this.draft || !this.#canSave) return;
		this.#dirty = false;
		const saving = this.holder.setFlag(SYSTEM_ID, AgentBuilder.draftFlag(this.mode), JSON.stringify(this.#serialize()));
		this.#saving = saving;
		try {
			await saving;
		} finally {
			if (this.#saving === saving) this.#saving = null;
		}
	}

	/**
	 * Read the draft again after another user changed it or its review: the
	 * GM sending a build back, say, or the player withdrawing it. Changes not
	 * yet saved in this window are kept instead.
	 */
	async reload() {
		if (!this.#loading || this.#dirty || this.#finished) return this.render();
		await this.#loading;
		this.#loading = this.#loadDraft();
		this.#preview = null;
		return this.render();
	}

	/** Read the gear step's offer again after gear in a compendium or the world changed. */
	gearChanged() {
		this.#gear = null;
		if (this.rendered && this.step === "gear") this.render();
	}

	/** Load what the window offers: the classes, Talents, Specialties and feats in the compendiums and the world. */
	async #loadCatalog() {
		const types = Object.keys(CATALOG_PACKS);
		const packs = await Promise.all(types.map((type) => packEntries(CATALOG_PACKS[type].pack, CATALOG_PACKS[type].fields, [type])));
		const catalog = Object.fromEntries(types.map((type, index) => {
			// Homebrew the GM has made in the world comes after the book's.
			const world = game.items.filter((item) => item.type === type && item.visible)
				.map((item) => ({ uuid: item.uuid, name: item.name, img: item.img, system: item.system }));
			return [type, [...packs[index], ...world]];
		}));
		// A feat's or expert class's prerequisites are read once, not on every render.
		for (const type of ["feat", "class"]) {
			catalog[type] = catalog[type].map((entry) => ({ ...entry, requirements: parsePrerequisites(entry.system.prerequisites ?? "") }));
		}
		catalog.featsByName = new Map(catalog.feat.map((entry) => [entry.name.toLowerCase(), entry]));
		this.#catalog = catalog;
	}

	/**
	 * What a pick buys, from the gear compendiums and then the world, read the
	 * first time the gear step shows and again after that gear changes
	 * (gearChanged). Vehicle weapons cost upgrades (p301).
	 * @returns {Promise<{uuid: string, name: string, type: string, vehicle: boolean, caliber: number, caliberLabel: string,
	 *   category: string, categoryLabel: string}[]>}
	 */
	#gearCatalog() {
		this.#gear ??= pickCatalog({ world: true }).then((catalog) => catalog
			.map((entry) => ({
				...entry,
				caliberLabel: caliberNumeral(entry.caliber),
				categoryLabel: entry.category ? t(`spycraft.gearCategories.${entry.category}`) : t("spycraft.builder.anyCategory")
			}))
			.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang)));
		return this.#gear;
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
	async _onRender(context, options) {
		await super._onRender(context, options);
		for (const details of this.element.querySelectorAll("details[data-keep-open]")) {
			details.open = this.#openDetails.get(details.dataset.keepOpen) ?? false;
			details.addEventListener("toggle", () => this.#openDetails.set(details.dataset.keepOpen, details.open));
		}
	}

	/** @override */
	async _onClose(options) {
		await super._onClose(options);
		await this.#saveDraft();
	}

	/**
	 * Read the draft and what the window offers, once, and fill a new level
	 * from the archetype's plan. The first render waits for this; "Apply
	 * levels" does it for each level after without drawing anything.
	 */
	async #prepare() {
		this.#loading ??= Promise.all([this.#loadDraft(), this.#loadCatalog()]);
		await this.#loading;
		if (this.#pendingFill) {
			this.#pendingFill = false;
			await this.#fillFromArchetype(fillLevel);
		}
	}

	/** @override */
	async _prepareContext(options) {
		// The draft and what the window offers are read once, before anything is drawn.
		await this.#prepare();
		const context = await super._prepareContext(options);
		const status = this.status();
		const steps = this.steps;
		const step = this.step;
		const index = steps.indexOf(step);
		const system = this.preview.system;
		const [talent] = this.#draftItems("talent");
		const [specialty] = this.#draftItems("specialty");
		const levelMode = this.mode === "level";
		// Level mode's steps have their own titles and hints, and some their own partials.
		const stepKey = levelMode ? "levelSteps" : "steps";
		return Object.assign(context, {
			step,
			levelMode,
			partial: `spycraft-builder-${levelMode ? (LEVEL_PARTIALS[step] ?? step) : step}`,
			stepTitle: t(`spycraft.builder.${stepKey}.${step}.title`),
			stepHint: t(`spycraft.builder.${stepKey}.${step}.hint`),
			issues: status.steps[step].issues.map((issue) => ({
				text: t(issue.key, issue.data),
				blocking: issue.blocking,
				icon: STATUS_ICONS[issue.blocking ? "blocked" : "confirm"]
			})),
			stepsLabel: t(levelMode ? "spycraft.builder.levelStepsLabel" : "spycraft.builder.stepsLabel"),
			rail: steps.map((key, number) => ({
				key,
				// Chapter 1 numbers its steps from 0 (p14); a level's are counted from 1.
				number: levelMode ? number + 1 : number,
				label: t(`spycraft.builder.${stepKey}.${key}.title`),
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
				{ label: t(levelMode ? "spycraft.agent.classLevels" : "spycraft.agent.class"), value: this.#classLine() },
				{ label: t("spycraft.agent.vitality"), value: system.vitality.max },
				{ label: t("spycraft.agent.defense"), value: system.defense.total }
			],
			first: index === 0,
			last: index === steps.length - 1,
			blocking: status.blocking,
			// A build waiting for the GM says so in place of what it lacks.
			blockingLine: this.locked ? t("spycraft.builder.review.waiting")
				: status.blocking ? t(levelMode ? "spycraft.builder.levelBlockingLine" : "spycraft.builder.blockingLine", { count: status.blocking })
					: t("spycraft.builder.ready"),
			canFinish: !status.blocking || game.user.isGM,
			isGM: game.user.isGM,
			archetype: this.#archetypeContext(),
			finishLevels: this.#finishLevelsContext(),
			...this.#approvalContext(),
			...await this.#stepContext(step)
		});
	}

	/**
	 * The footer's Finish, and where the GM's review of a player's build stands
	 * (module/actions/build-review.js). A player's Finish sends the build; the
	 * GM's approves it.
	 */
	#approvalContext() {
		const review = this.review;
		const { locked, reviewing } = this;
		const sends = this.mode === "create" && !game.user.isGM;
		const finish = reviewing ? { label: t("spycraft.builder.review.approve"), icon: "fa-stamp" }
			: sends ? { label: t("spycraft.builder.review.send"), icon: "fa-paper-plane" }
				: { label: t("spycraft.builder.finish"), icon: "fa-flag-checkered" };
		let banner = null;
		if (review?.state === "pending") {
			banner = {
				icon: "fa-hourglass-half",
				text: reviewing ? t("spycraft.builder.review.pendingLine", { user: game.users.get(review.user)?.name ?? "—" }) : t("spycraft.builder.review.waitingLine")
			};
		} else if (review?.state === "returned") banner = { icon: "fa-reply", text: t("spycraft.builder.review.returnedLine"), note: review.note };
		return {
			locked,
			reviewing,
			banner,
			finishLabel: finish.label,
			finishIcon: finish.icon
		};
	}

	/** The archetype the draft follows, and what it couldn't make as planned, for the banner over each step. */
	#archetypeContext() {
		const archetype = archetypeByKey(this.draft.archetype);
		if (!archetype) return null;
		const name = t(`spycraft.archetypes.${archetype.key}.name`);
		return {
			icon: archetype.icon,
			line: t(this.mode === "level" ? "spycraft.archetypes.followingLevel" : "spycraft.archetypes.following", { name }),
			notes: this.#archetypeNotes.map((entry) => t(entry.key, entry.data))
		};
	}

	/**
	 * Level mode's "Apply remaining levels": shown while the archetype plans
	 * more levels before the one the game starts at (p29). Each is gained in
	 * turn and checked as any level is; the first that blocks stops it.
	 * @returns {{label: string, hint: string}|null}
	 */
	#finishLevelsContext() {
		if (this.mode !== "level" || !archetypeByKey(this.draft.archetype)) return null;
		const target = Math.min(startingLevelSetting(), ARCHETYPE_LEVELS);
		if (this.actor.system.missionLevel != null || (this.draft.level ?? 0) >= target) return null;
		return {
			label: t("spycraft.archetypes.finishLevels", { level: target }),
			hint: t("spycraft.archetypes.finishLevelsHint", { level: target })
		};
	}

	/**
	 * What the step showing needs.
	 * @param {string} step
	 * @returns {Promise<object>}
	 */
	async #stepContext(step) {
		if (this.mode === "level") {
			switch (step) {
				case "class": return this.#levelClassContext();
				case "attributes": return this.#levelAttributesContext();
				case "review": return this.#reviewContext();
			}
		}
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

	/** @returns {string} The classes with levels, as the rail's summary shows them ("Soldier 2 / Scout 1" in level mode). */
	#classLine() {
		const classes = this.preview.system.classes.filter((cls) => cls.level > 0);
		return classes.map((cls) => (this.mode === "level" ? `${cls.name} ${cls.level}` : cls.name)).join(" / ") || "—";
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
			levelOptions: STARTING_LEVELS.map((level) => ({ value: level, label: t(`spycraft.builder.startingLevels.${level}`) })),
			// The level a game starts at is the GC's (p29).
			levelLocked: !game.user.isGM,
			startingLevelLine: startingLevelSetting() > 1 ? t("spycraft.builder.startingAbove", { level: startingLevelSetting() }) : "",
			archetypes: archetypeCards(this.draft.archetype),
			archetypeLevels: ARCHETYPE_LEVELS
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
					min: POINT_BUY_MIN,
					max: POINT_BUY_MAX,
					atMin: base <= POINT_BUY_MIN,
					atMax: base >= POINT_BUY_MAX,
					cost: pointBuyCost(base) ?? "—",
					talent: attribute.talent ? signed(attribute.talent) : "",
					aging: attribute.aging ? signed(attribute.aging) : "",
					score: attribute.permanent,
					mod: signed(attribute.permanentMod)
				};
			})
		};
	}

	/**
	 * Step 2: one Talent and one Specialty (p19–28), every one a row with what
	 * it gives, and the held one with the choices its grants leave open.
	 */
	async #originContext() {
		const level = this.preview.system.careerLevel;
		const halves = await Promise.all(ORIGIN_TYPES.map(async (type) => {
			const [item] = this.#draftItems(type);
			const source = item?._stats?.compendiumSource ?? "";
			const held = item && {
				id: item._id,
				name: item.name,
				chosen: true,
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
			};
			const rows = await Promise.all(this.#catalog[type].map(async (entry) => {
				if (held && (entry.uuid === source || (!source && entry.name === item.name))) return { ...held, uuid: entry.uuid };
				return { uuid: entry.uuid, name: entry.name, description: await this.#enrich(entry.uuid, entry.system.description) };
			}));
			// An origin from elsewhere (dropped on the sheet before) stays shown.
			if (held && !rows.some((row) => row.chosen)) rows.unshift(held);
			return { type, label: t(`spycraft.agent.${type}`), rows };
		}));
		return { halves };
	}

	/** Step 3: the base class for Career Level 1 (p28–54), or none at Level 0. */
	async #classContext() {
		const [chosen] = this.#draftItems("class");
		const source = chosen?._stats?.compendiumSource;
		const classes = await Promise.all(this.#catalog.class.filter((entry) => tierRules(entry.system.tier).canBeFirst).map(async (entry) => ({
			...entry,
			line: t("spycraft.builder.classLine", {
				die: entry.system.vitalityDie ?? "—",
				points: entry.system.skillPoints ?? "—",
				proficiencies: entry.system.proficiencies ?? "—"
			}),
			about: await this.#classAbout(entry, entry.uuid),
			chosen: Boolean(chosen) && (entry.uuid === source || entry.name === chosen.name)
		})));
		return {
			levelZero: this.draft.startingLevel < 1,
			classes,
			chosen: chosen && await this.#chosenClassContext(chosen._id)
		};
	}

	/**
	 * What a class card's fold tells about the class before it's chosen: its
	 * description, class skills, core ability (p28) and an expert class's
	 * prerequisites (p66).
	 * @param {{system: object}} cls A class item's data, or a catalog entry.
	 * @param {string} key What the class is known by, for the fold and its enriched texts.
	 */
	async #classAbout(cls, key) {
		const system = cls.system;
		const core = system.coreAbility ? (system.abilities ?? []).find((ability) => abilityKey(ability.name) === abilityKey(system.coreAbility)) : null;
		return {
			key: `class.${key}`,
			description: await this.#enrich(`${key}.about`, system.description),
			classSkills: [...(system.classSkills ?? [])].map((skill) => t(`spycraft.skills.${skill}`)).sort().join(", "),
			coreAbility: system.coreAbility ?? "",
			coreDescription: await this.#enrich(`${key}.aboutCore`, core?.description),
			prerequisites: system.prerequisites ?? ""
		};
	}

	/**
	 * The chosen class at a class level: that row of its table, class skills and
	 * core ability.
	 * @param {string} id
	 * @param {number} [classLevel=1]
	 */
	async #chosenClassContext(id, classLevel = 1) {
		const item = this.preview.items.get(id);
		if (!item) return null;
		const system = item.system;
		const row = system.rows[classLevel - 1] ?? {};
		const core = system.ability(system.coreAbility);
		return {
			rowCaption: t("spycraft.builder.classLevelRow", { level: classLevel }),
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
			abilities: abilityTitles(row.abilities) || "—",
			classSkills: [...system.classSkills].map((key) => t(`spycraft.skills.${key}`)).sort().join(", "),
			coreAbility: system.coreAbility,
			core: Boolean(system.coreAbility),
			coreDescription: await this.#enrich(`${id}.core`, core?.description)
		};
	}

	/**
	 * Level mode's class: the classes the level may go to (p29, p66–67), the
	 * one chosen at its new class level, and its vitality die, rolled at every
	 * level but the first (p61, p66).
	 */
	async #levelClassContext() {
		const advancement = this.draft.system.advancement;
		const index = advancement.length - 1;
		const level = index + 1;
		const entry = advancement[index];
		const held = this.#draftItems("class");
		const heldSources = new Set(held.flatMap((item) => [item._stats?.compendiumSource, item.name]).filter(Boolean));
		const before = advancement.slice(0, -1);
		const card = async (cls, action) => {
			const { allowed, unmet } = this.#classEntry(cls);
			const classLevel = before.filter((other) => cls._id && other.class === cls._id).length + 1;
			return {
				...action,
				name: cls.name,
				img: cls.img,
				tier: t(`spycraft.tiers.${cls.system.tier}`),
				line: t("spycraft.builder.levelClassLine", {
					level: classLevel,
					die: cls.system.vitalityDie ?? "—",
					points: cls.system.skillPoints ?? "—"
				}),
				allowed,
				unmet: unmet.join("; "),
				about: await this.#classAbout(cls, cls._id ?? cls.uuid),
				chosen: Boolean(cls._id) && entry.class === cls._id
			};
		};
		// The classes the agent has, then those it may enter at this Career Level: a base class, an expert
		// class from Level 5 (p67). One the agent has isn't offered again.
		const heldCards = await Promise.all(held.map((item) => card(item, { classId: item._id })));
		const newCards = await Promise.all(this.#catalog.class
			.filter((entry) => !heldSources.has(entry.uuid) && !heldSources.has(entry.name))
			.filter((entry) => level >= tierRules(entry.system.tier).minCareerLevel && (level > 1 || tierRules(entry.system.tier).canBeFirst))
			.map((entry) => card(entry, { uuid: entry.uuid })));
		const row = this.preview.system.levels[index];
		const chosen = row && !row.missing ? await this.#chosenClassContext(row.classId, row.classLevel) : null;
		const fragile = activeCampaign().fragile;
		return {
			level,
			heldCards,
			newCards,
			chosen: chosen && {
				...chosen,
				// A class's core ability comes only with the agent's first base and first expert class (p28).
				core: row.classLevel === 1 && this.preview.system.classes.find((cls) => cls.id === row.classId)?.core,
				vitality: {
					index,
					first: row.first,
					fixed: !row.first && fragile,
					die: row.die,
					roll: entry.vitality || "",
					gained: row.vitality ?? "—"
				}
			}
		};
	}

	/** Level mode's attribute point (Table 1.3, p29): +1 to any attribute. */
	#levelAttributesContext() {
		const system = this.preview.system;
		const index = this.draft.system.advancement.length - 1;
		const raised = this.draft.system.advancement[index].attribute;
		return {
			index,
			raised,
			attributeOptions: ATTRIBUTES.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) })),
			attributes: ATTRIBUTES.map((key) => {
				const score = system.attributes[key].permanent;
				return {
					label: t(`spycraft.attributes.${key}`),
					score,
					mod: signed(system.attributes[key].permanentMod),
					raised: key === raised
				};
			})
		};
	}

	/**
	 * The numbers the review sets side by side, before and after the level.
	 * @param {object} system An agent's derived values.
	 * @returns {{label: string, value: string}[]}
	 */
	#reviewRows(system) {
		const row = (label, value) => ({ label: t(label), value: String(value) });
		return [
			row("spycraft.agent.careerLevel", system.careerLevel),
			row("spycraft.agent.vitality", system.vitality.max),
			row("spycraft.agent.wounds", system.wounds.max),
			row("spycraft.agent.defense", system.defense.total),
			row("spycraft.agent.initiative", signed(system.initiative.total)),
			...Object.keys(SAVES).map((save) => row(`spycraft.saves.${save}`, signed(system.saves[save].total))),
			row("spycraft.agent.bab", signed(system.bab)),
			row("spycraft.agent.knowledge", signed(system.knowledge)),
			row("spycraft.agent.request", signed(system.request)),
			row("spycraft.agent.gearCheck", signed(system.gearCheck)),
			row("spycraft.agent.actionDice", `${system.actionDice.count}d${system.actionDice.die}`),
			row("spycraft.agent.maxRanksShort", system.maxRanks),
			row("spycraft.agent.wealth", system.wealth.total),
			row("spycraft.builder.gearPicks", system.gearPicks || "—"),
			row("spycraft.builder.subplotsAllowed", system.allowances.subplots)
		];
	}

	/** Level mode's review: the agent before and after the level, and the class abilities it brings. */
	#reviewContext() {
		const system = this.preview.system;
		const after = this.#reviewRows(system);
		const row = system.levels.at(-1);
		const item = row && !row.missing ? this.preview.items.get(row.classId) : null;
		return {
			rows: after.map((entry, index) => {
				const before = this.#before.rows[index]?.value ?? "—";
				return { ...entry, before, changed: before !== entry.value };
			}),
			abilities: item ? (abilityTitles(item.system.rows[row.classLevel - 1]?.abilities) || "—") : "—",
			className: item ? `${item.name} ${row.classLevel}` : "—",
			nextXp: system.nextLevel.xp == null ? "—" : system.nextLevel.xp.toLocaleString(game.i18n.lang)
		};
	}

	/** Step 4: ranks, focuses and fortes, weapon proficiencies and contacts (p14, p20, p30, p99–100). */
	#skillsContext() {
		const system = this.preview.system;
		const draft = this.draft.system;
		const hasLevel = system.careerLevel >= 1;
		const levelIndex = this.#rankLevelIndex();
		const levelRow = system.levels[levelIndex];
		const contacts = this.#draftItems("contact").map((item) => ({
			id: item._id,
			name: item.name,
			...contactMerges(item.system),
			grade: t(`spycraft.agent.contactGrades.${this.preview.items.get(item._id)?.system.grade ?? "acquaintance"}`)
		}));
		// Level mode: the origin's choices the new level brings, such as Reliable's next class skill, which prices this
		// level's ranks (p22), and any left from before.
		const originPicks = this.mode === "level" ? this.draft.items.filter((item) => ORIGIN_TYPES.includes(item.type)).flatMap((item) =>
			grantsToChoose(item.system.grants ?? [], system.careerLevel).map((index) => {
				const grant = item.system.grants[index];
				return {
					itemId: item._id, index, choice: grant.choice,
					summary: `${item.name}: ${describeGrant(grant, system.careerLevel)}`,
					choiceOptions: grantChoiceOptions(grant.type)
				};
			})) : [];
		return {
			hasLevel,
			levelIndex,
			originPicks,
			skillPointsLine: this.mode === "level" && levelRow
				? t("spycraft.builder.levelSkillPointsLine", { level: levelRow.careerLevel, spent: levelRow.skillSpent, budget: levelRow.skillPoints })
				: t("spycraft.agent.skillPoints", system.skillPoints),
			skillPointsOver: (this.mode === "level" ? levelRow?.skillRemaining : system.skillPoints.remaining) < 0,
			maxRanks: system.maxRanks,
			skills: Object.entries(SKILLS).map(([key, config]) => {
				const skill = system.skills[key];
				const { bought, max } = this.#skillRanks(key);
				return {
					key,
					label: t(`spycraft.skills.${key}`),
					focus: config.focus,
					classSkill: skill.classSkill,
					cost: skill.cost,
					bought,
					ranks: skill.ranks,
					max,
					atMin: !hasLevel || bought <= 0,
					atMax: !hasLevel || bought >= max,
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
					addLabel: t(key === "profession" ? "spycraft.agent.addProfession" : "spycraft.agent.addFocus"),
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

	/** Ranks are bought at the Career Level being made, with its class's points (p66): Level 1 at creation. */
	#rankLevelIndex() {
		return this.mode === "level" ? this.draft.system.advancement.length - 1 : 0;
	}

	/**
	 * A skill's ranks bought at the level being made, and the most it can take there:
	 * no more than the maximum rank in all (Table 1.3), counting those bought before.
	 * @param {string} key
	 * @returns {{bought: number, max: number}}
	 */
	#skillRanks(key) {
		const levelIndex = this.#rankLevelIndex();
		const bought = this.draft.system.skills[key].bought;
		const earlier = bought.slice(0, levelIndex).reduce((sum, ranks) => sum + (ranks ?? 0), 0);
		return { bought: bought[levelIndex] ?? 0, max: Math.max(0, this.preview.system.skills[key].maxRanks - earlier) };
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
			interests: this.draft.system.interests,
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
			details: AGENT_LOOKS.map((key) => ({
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

	/**
	 * Step 10: gear at creation (p217–219): the Wealth split and what it
	 * gives, Possessions and the Lifestyle's personal vehicle, personal Common
	 * Items, the load carried, and the starting Reputation or Net Worth.
	 */
	async #gearContext() {
		const system = this.preview.system;
		const { wealth, loadout } = system;
		const lang = game.i18n.lang;
		const personal = this.preview.items.filter((item) => PERSONAL_SOURCES.includes(item.system.pick?.source));
		const slots = loadout.possessions.slots;
		const room = possessionRoom(slots, personal.filter((item) => item.system.pick.source === "possession").map((item) => item.system.caliber));
		const { vehicles } = loadout;
		const vehicleRoom = vehicles.held < vehicles.allowed ? vehicles.caliber : 0;
		const filter = this.#gearFilter;
		const catalog = (await this.#gearCatalog()).map((entry) => {
			const fits = entry.caliber <= room || (entry.vehicle && entry.caliber <= vehicleRoom);
			return { ...entry, fits, hidden: !this.#gearShown({ ...entry, fits }, filter) };
		});
		const standing = standingKey(system.allegiance);
		const { taken, allowed } = loadout.commonItems;
		const fact = (label, value) => ({ label: t(label), value });
		return {
			// Personal Common Items and the starting Reputation or Net Worth come at creation only (p219).
			creation: this.mode === "create",
			wealthLine: t("spycraft.agent.wealthSummary", wealth),
			wealthOver: wealth.unspent < 0,
			wealthStats: WEALTH_STATS.map((key) => ({ key, label: t(`spycraft.wealth.${key}`), value: this.draft.system.wealth[key] })),
			facts: [
				fact("spycraft.agent.housing", t("spycraft.agent.housingValue", { count: wealth.housing })),
				fact("spycraft.agent.appearance", signed(wealth.appearance)),
				fact("spycraft.agent.vehicle", t("spycraft.agent.vehicleValue", { caliber: caliberNumeral(wealth.vehicle) })),
				...(wealth.alternatives ? [fact("spycraft.agent.alternatives", t("spycraft.agent.alternativesValue", { count: wealth.alternatives }))] : []),
				fact("spycraft.agent.possessions", wealth.possessionPicks),
				fact("spycraft.agent.missionCash", `$${wealth.cash.toLocaleString(lang)}`),
				fact("spycraft.builder.gearPicks", system.gearPicks || "—")
			],
			possessionLine: slots.map((slot) => t("spycraft.builder.possessionSlot", { caliber: caliberNumeral(slot.caliber), used: slot.used, count: slot.count }))
				.join(" · "),
			possessionsOver: loadout.possessions.unplaced > 0,
			vehicleLine: t("spycraft.builder.vehicleLine", { held: vehicles.held, allowed: vehicles.allowed, caliber: caliberNumeral(vehicles.caliber) }),
			vehiclesOver: vehicles.over > 0,
			sourceOptions: PERSONAL_SOURCES.map((source) => ({ value: source, label: t(`spycraft.pickSources.${source}`) })),
			personal: personal.sort((a, b) => b.system.caliber - a.system.caliber || a.name.localeCompare(b.name, lang)).map((item) => ({
				id: item.id,
				name: item.name,
				img: item.img,
				caliber: caliberNumeral(item.system.caliber),
				source: item.system.pick.source,
				sourceLabel: t(`spycraft.pickSources.${item.system.pick.source}`),
				// A vehicle may be a Possession or the Lifestyle's personal vehicle.
				vehicle: item.type === "vehicle"
			})),
			filter,
			categoryOptions: [{ value: "", label: t("spycraft.builder.allCategories") },
				...CATEGORY_LETTERS.map((letter) => ({ value: letter, label: t(`spycraft.gearCategories.${letter}`) }))],
			catalog,
			commonItems: this.draft.system.gear.commonItems,
			commonItemsLine: t("spycraft.loadout.personalItems", { count: taken.creation, allowed: allowed.creation }),
			commonItemsOver: taken.creation > allowed.creation,
			carryingLine: t("spycraft.loadout.carryingNow", {
				weight: t("spycraft.loadout.weight", { weight: loadout.carrying.weight }),
				load: t(`spycraft.loads.${loadout.carrying.load}`)
			}),
			encumbered: loadout.carrying.load !== "light",
			standing: fact(`spycraft.agent.${standing}`, system[standing].toLocaleString(lang))
		};
	}

	/**
	 * Whether the gear list shows an entry under its filter.
	 * @param {{name: string, category: string, fits: boolean}} entry
	 * @param {{search: string, category: string, fits: boolean}} filter
	 * @returns {boolean}
	 */
	#gearShown(entry, filter) {
		if (filter.category && entry.category !== filter.category) return false;
		if (filter.fits && !entry.fits) return false;
		return !filter.search || entry.name.toLowerCase().includes(filter.search.toLowerCase());
	}

	/**
	 * Save an input's value to the draft. An input's `name` is its path in
	 * the draft; `items.<id>.<path>` reaches into one of the draft's items.
	 * @param {Event} event
	 */
	async #onInputChange(event) {
		const input = event.target;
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
		}
		const ranks = path.match(RANKS_PATH);
		await this.#change((draft) => {
			const [head, id, ...rest] = path.split(".");
			if (head === "items") {
				const item = draft.items.find((entry) => entry._id === id);
				if (item) foundry.utils.setProperty(item, rest.join("."), value);
			} else if (ranks && ranks[1] in draft.system.skills) setRanks(draft.system.skills[ranks[1]], Number(ranks[2]), value);
			else foundry.utils.setProperty(draft, path, value);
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
	 * The feat and gear lists' filters: rows are shown or hidden in place, so
	 * typing keeps its focus.
	 * @param {Event} event
	 */
	#onFilterInput(event) {
		const input = event.target;
		const value = input.type === "checkbox" ? input.checked : input.value;
		const { featFilter, gearFilter } = input.dataset ?? {};
		if (featFilter) {
			this.#featFilter[featFilter] = value;
			for (const row of this.element.querySelectorAll("[data-feat-row]")) {
				const { name, tree, met, taken } = row.dataset;
				row.hidden = !this.#featShown({ name, tree, met: met === "true", taken: taken === "true" }, this.#featFilter);
			}
		} else if (gearFilter) {
			this.#gearFilter[gearFilter] = value;
			for (const row of this.element.querySelectorAll("[data-gear-row]")) {
				const { name, category, fits } = row.dataset;
				row.hidden = !this.#gearShown({ name, category, fits: fits === "true" }, this.#gearFilter);
			}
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
	 * Build from an archetype: every step filled in its way, over the Chapter 1
	 * choices made so far, which a confirmation keeps from being lost by a slip.
	 */
	static async #onChooseArchetype(_event, target) {
		if (this.locked) return warn("spycraft.builder.review.locked");
		const archetype = archetypeByKey(target.dataset.archetype);
		if (!archetype) return;
		const made = this.draft.items.some((item) => ["class", "talent", "specialty", "feat"].includes(item.type));
		if (made) {
			const confirmed = await DialogV2.confirm({
				window: { title: t("spycraft.archetypes.heading") },
				content: `<p>${t("spycraft.archetypes.replaceConfirm", { name: t(`spycraft.archetypes.${archetype.key}.name`) })}</p>`
			});
			if (!confirmed) return;
		}
		const previous = this.draft.archetype;
		this.draft.archetype = archetype.key;
		if (!await this.#fillFromArchetype(fillCreation)) this.draft.archetype = previous;
		await this.render();
	}

	/** Take a Talent or Specialty, replacing the one held (p19). */
	static async #onChooseOrigin(_event, target) {
		const { type, uuid } = target.dataset;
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
		await this.#goTo(this.steps[this.steps.indexOf(this.step) + 1]);
	}

	static async #onBack() {
		await this.#goTo(this.steps[this.steps.indexOf(this.step) - 1]);
	}

	/**
	 * Show a step. Any step opens at any time, since players may skip around (p14).
	 * @param {string} step
	 */
	async #goTo(step) {
		if (!this.steps.includes(step)) return;
		this.draft.step = step;
		// Kept with the next change, or on close, so moving between steps alone doesn't write to the agent.
		// A draft this user can't keep, such as one waiting for the GM, isn't left needing a save.
		if (this.#canSave) this.#dirty = true;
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
	 * Level mode: put the new level in a class the agent has, or one it enters
	 * (p29, p66). A class fetched for this level and then not taken goes again,
	 * and the vitality die is rolled for the class chosen.
	 */
	static async #onChooseLevelClass(_event, target) {
		const { uuid, classId } = target.dataset;
		const data = classId ? null : await this.#sourceItem(uuid);
		if (!classId && data?.type !== "class") return;
		const id = classId || data._id;
		const cls = data ?? this.draft.items.find((item) => item._id === id);
		if (!cls || !this.#classEntry(cls).allowed) return;
		await this.#change((draft) => {
			const entry = draft.system.advancement.at(-1);
			const previous = entry.class;
			if (data) draft.items.push(data);
			Object.assign(entry, { class: id, vitality: 0 });
			const unused = previous && previous !== id && !this.#base.has(previous) && !draft.system.advancement.some((other) => other.class === previous);
			if (unused) draft.items = draft.items.filter((item) => item._id !== previous);
		});
	}

	/** Step 1's −/+ buttons: move a bought score one step, within the point buy's range (p17). */
	static async #onAdjustAttribute(_event, target) {
		const { key, change } = target.dataset;
		if (!ATTRIBUTES.includes(key)) return;
		await this.#change((draft) => {
			const attribute = draft.system.attributes[key];
			attribute.base = Math.clamp(attribute.base + Number(change), POINT_BUY_MIN, POINT_BUY_MAX);
		});
	}

	/** Step 4's −/+ buttons: buy or refund one rank at the level being made, within its maximum (Table 1.3). */
	static async #onAdjustSkill(_event, target) {
		const { key, change } = target.dataset;
		if (!(key in SKILLS) || this.preview.system.careerLevel < 1) return;
		const levelIndex = this.#rankLevelIndex();
		const { bought, max } = this.#skillRanks(key);
		await this.#change((draft) => {
			setRanks(draft.system.skills[key], levelIndex, Math.clamp(bought + Number(change), 0, max));
		});
	}

	/** Level mode: roll the new level's vitality die into the chat log (p61, p66). */
	static async #onRollLevelVitality() {
		const count = this.draft.system.advancement.length;
		const item = this.draft.items.find((entry) => entry._id === this.draft.system.advancement.at(-1)?.class);
		if (!item) return;
		const vitality = await rollVitality(this.actor, item, count);
		await this.#change((draft) => {
			draft.system.advancement[count - 1].vitality = vitality;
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
		// A feat a class ability names for an option takes it (CSI's Examiner, p72).
		const named = (this.preview.system.allowances.feats.options ?? []).find((entry) => entry.name.toLowerCase() === data.name.toLowerCase());
		if (named && !data.system.choice && (data.system.options ?? []).some((option) => option.key === named.option)) {
			Object.assign(data.system, { choice: named.option, waived: true });
		}
		await this.#change((draft) => {
			draft.items.push(data);
		});
	}

	/**
	 * Take an item as a Possession (Table 4.2, p219) or, for a vehicle, as the
	 * Lifestyle's personal vehicle (Table 4.1, p218).
	 */
	static async #onAddGear(_event, target) {
		const { uuid, source } = target.dataset;
		if (!PERSONAL_SOURCES.includes(source)) return;
		const data = await this.#sourceItem(uuid);
		if (!PICKED_TYPES.includes(data?.type)) return;
		data.system.pick = { ...data.system.pick, source };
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

	/**
	 * Name a free-text entry, such as an Interest, a Common Item or a
	 * Profession, and add it to its list, as the sheet's add buttons do.
	 */
	static async #onAddEntry(_event, target) {
		const { path, title, label } = target.dataset;
		const name = await askText({
			title,
			label,
			icon: "fa-solid fa-plus",
			ok: { label: title, icon: "fa-solid fa-plus" },
			classes: sheetDialogClasses(this)
		});
		if (!name) return;
		await this.#change((draft) => {
			const entries = foundry.utils.getProperty(draft, path) ?? [];
			foundry.utils.setProperty(draft, path, [...new Set([...entries, name])]);
		});
	}

	/** Remove a free-text entry; a typed focus takes its fortes with it. */
	static async #onRemoveEntry(_event, target) {
		const { path, entry } = target.dataset;
		await this.#change((draft) => {
			const entries = foundry.utils.getProperty(draft, path) ?? [];
			foundry.utils.setProperty(draft, path, entries.filter((name) => name !== entry));
			const focus = path.match(/^system\.skills\.(\w+)\.focuses$/);
			if (focus) {
				const skill = draft.system.skills[focus[1]];
				skill.fortes = skill.fortes.filter((forte) => forte.focus !== entry);
			}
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
	 * overriding them, and the points left unspent confirmed. A player's build
	 * then goes to the GM, whose Finish approves it (p55, p62–63).
	 */
	static async #onFinish() {
		return this.#finish();
	}

	/**
	 * Level mode: gain this level and each after it the archetype plans, up to
	 * the level the game starts at (p29), one at a time. Each is checked as any
	 * level is, and the first with anything blocking stops there to be fixed.
	 */
	static async #onFinishLevels() {
		try {
			const actor = await this.#finishPlannedLevel();
			if (!actor) return;
			await this.close();
			actor.sheet.render(true);
			await AgentBuilder.#gainPlannedLevels(actor);
		} finally {
			Hooks.callAll(LEVELS_APPLIED_HOOK, this.actor);
		}
	}

	/**
	 * "Apply levels" after the level showing: each level after it is read,
	 * filled from the archetype's plan and written as its window would be,
	 * without drawing one. The first that blocks opens, filled in, to be fixed;
	 * past the plan's last level (ARCHETYPE_LEVELS), the next level opens for
	 * the player as after any Finish.
	 * @param {Actor} actor
	 */
	static async #gainPlannedLevels(actor) {
		while (AgentBuilder.belowStartingLevel(actor)) {
			// A level window already open is brought forward as it stands.
			if (actor.system.careerLevel >= ARCHETYPE_LEVELS || foundry.applications.instances.has(windowId(actor, "level"))) {
				return AgentBuilder.open(actor, { mode: "level" });
			}
			const builder = new AgentBuilder(actor, { mode: "level" });
			let next;
			try {
				await builder.#prepare();
				next = await builder.#finishPlannedLevel();
			} catch (error) {
				// A level the data models refuse to write stays open with its draft, as a window's Finish leaves it.
				if (builder.draft) builder.render({ force: true });
				throw error;
			}
			if (!next) return builder.render({ force: true });
			actor = next;
		}
	}

	/**
	 * Level mode, gaining levels in a row: nothing left unspent is asked
	 * about, and a level with anything blocking stops the run.
	 * @returns {Promise<Actor|null>} The agent written, or null when the level stops here.
	 */
	async #finishPlannedLevel() {
		if (this.#stale) {
			warn("spycraft.builder.levelStale");
			return null;
		}
		const { blocking } = this.status();
		if (blocking) {
			warn("spycraft.archetypes.autoStopped", { level: this.draft.level, count: blocking });
			return null;
		}
		return this.#commit();
	}

	/** @returns {boolean} Level mode: whether a level was gained or lost on the sheet since the draft was read; reopening starts it again. */
	get #stale() {
		return this.mode === "level" && this.actor.system._source.advancement.length !== this.draft.level - 1;
	}

	/** Finish the build or level. */
	async #finish() {
		if (this.locked) return;
		const levelMode = this.mode === "level";
		if (this.#stale) return warn("spycraft.builder.levelStale");
		const status = this.status();
		if (status.blocking) {
			if (!game.user.isGM) return warn("spycraft.builder.blocked", { count: status.blocking });
			const override = await DialogV2.confirm({
				window: { title: t("spycraft.builder.finish") },
				content: `<p>${t(levelMode ? "spycraft.builder.levelOverrideConfirm" : "spycraft.builder.overrideConfirm", { count: status.blocking })}</p>`
			});
			if (!override) return;
		}
		if (status.confirm.length) {
			const list = status.confirm.map((issue) => `<li>${t(issue.key, issue.data)}</li>`).join("");
			const confirmed = await DialogV2.confirm({
				window: { title: t("spycraft.builder.finish") },
				content: `<p>${t(levelMode ? "spycraft.builder.levelConfirmIntro" : "spycraft.builder.confirmIntro")}</p><ul>${list}</ul>`
			});
			if (!confirmed) return;
		}
		// The GC approves every player's build (p55, p62–63). A level goes straight to the agent.
		if (!levelMode && !game.user.isGM) return this.#submit();
		const review = this.review;
		const actor = await this.#commit();
		await this.close();
		actor.sheet.render(true);
		const below = AgentBuilder.belowStartingLevel(actor);
		// A player's build: they're told, and gain the levels after 1 themselves, from the Career tab.
		if (review) return approveBuild(review, this.holder, actor, below ? startingLevelSetting() : 0);
		// A game the GC starts above Level 1 goes on to the next level at once, one at a time (p15, p29).
		if (below) AgentBuilder.open(actor, { mode: "level" });
	}

	/**
	 * Write the finished build or level to the agent, once it's been checked:
	 * from a window's Finish, or from "Apply levels" with no window drawn.
	 * @returns {Promise<Actor>} The agent written.
	 */
	async #commit() {
		// A new agent starts with the XP of the level the game starts at (p29): 1,000 at Level 1.
		if (this.mode !== "level") {
			const xp = startingXp(this.draft.startingLevel < 1 ? 0 : Math.max(1, startingLevelSetting()), activeCampaign().xpScale);
			this.draft.system.xp = Math.max(this.draft.system.xp, xp);
		}
		// Nothing saves the draft from here on, and a save already under way lands first.
		this.#finished = true;
		await this.#saving;
		try {
			return await this.#writeBuild();
		} catch (error) {
			this.#finished = false;
			this.#dirty = true;
			throw error;
		}
	}

	/**
	 * A player's finished build goes to the GM (module/actions/build-review.js),
	 * kept as it stands. It can't be changed until the GM sends it back or the
	 * player withdraws it.
	 */
	async #submit() {
		this.#dirty = true;
		await this.#saving;
		await this.#saveDraft();
		await sendForReview(this.holder, this.draft.name);
		ui.notifications.info(t("spycraft.builder.review.sent", { name: this.draft.name }));
		await this.close();
	}

	/** Take a build back from the GM, to change it. */
	static async #onWithdraw() {
		await withdrawReview(this.holder);
		await this.render();
	}

	/** The GM sends a player's build back with a note saying what to change; the GM's own changes are kept with it. */
	static async #onSendBack() {
		const note = await DialogV2.prompt({
			window: { title: t("spycraft.builder.review.sendBack") },
			content: `<p>${t("spycraft.builder.review.noteHint")}</p><textarea name="note" rows="4"></textarea>`,
			ok: { label: t("spycraft.builder.review.sendBack"), icon: "fa-solid fa-reply", callback: (_event, button) => button.form.elements.note.value }
		});
		if (note == null) return;
		await this.#saving;
		await this.#saveDraft();
		await returnBuild(this.holder, note.trim());
		await this.close();
	}

	/**
	 * Write what the build changed to the agent, keeping whatever was changed
	 * on the sheet meanwhile. The agent's own data goes first, so the Career
	 * Levels no longer name a class about to be removed and
	 * ClassModel#_onDelete leaves them be. Then the items the build removed,
	 * changed and made (the new ones with the draft ids the Career Levels
	 * name), and last the kept draft.
	 * @returns {Promise<Actor>} The agent written.
	 */
	async #writeBuild() {
		if (this.user) return this.#createAgent();
		const actor = this.actor;
		const { items } = this.draft;
		const saved = this.#serialize();
		const changes = {};
		if ("name" in saved) changes.name = saved.name;
		if (saved.system.length) changes.system = applyDraftChanges({}, saved.system);
		// Later levels and mission picks follow the archetype the agent was built from.
		const archetype = this.draft.archetype ?? "";
		if (archetype !== (actor.getFlag(SYSTEM_ID, ARCHETYPE_FLAG) ?? "")) changes[`flags.${SYSTEM_ID}.${ARCHETYPE_FLAG}`] = archetype;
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
		await actor.unsetFlag(SYSTEM_ID, AgentBuilder.draftFlag(this.mode));
		return actor;
	}

	/**
	 * Create an agent not created yet, owned by the user whose build it is,
	 * and clear the draft from their flags. Its items keep the draft's ids,
	 * which the Career Levels name. A player with no character yet gets this
	 * agent as theirs.
	 * @returns {Promise<Actor>}
	 */
	async #createAgent() {
		const { name, system, items } = this.draft;
		const user = this.user;
		const { NONE, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		const data = { name: name || t("spycraft.builder.unnamed"), type: "agent", system, items };
		if (this.draft.archetype) data.flags = { [SYSTEM_ID]: { [ARCHETYPE_FLAG]: this.draft.archetype } };
		if (!user.isGM) data.ownership = { default: NONE, [user.id]: OWNER };
		const actor = await Actor.implementation.create(data);
		await user.unsetFlag(SYSTEM_ID, DRAFT_FLAG);
		if (!user.isGM && !user.character) await user.update({ character: actor.id });
		return actor;
	}
}

/** Called during init: the step partials, closing an agent's builder when the agent goes, and forgetting changed compendiums and gear. */
export async function registerAgentBuilder() {
	Hooks.on("deleteActor", (actor) => {
		for (const mode of BUILDER_MODES) foundry.applications.instances.get(windowId(actor, mode))?.close();
	});
	for (const hook of ["createItem", "updateItem", "deleteItem"]) {
		Hooks.on(hook, (item) => {
			// Open windows' gear steps read it again, whether it's a compendium's (module/apps/pack-entries.js forgets it first) or the world's.
			if (item.parent || !PICKED_TYPES.includes(item.type)) return;
			for (const app of foundry.applications.instances.values()) if (app instanceof AgentBuilder) app.gearChanged();
		});
	}
	await foundry.applications.handlebars.loadTemplates(AgentBuilder.STEP_TEMPLATES);
}
