import { ORIGIN_TYPES } from "../config.js";
import { fillLevel } from "../actions/archetypes.js";
import { archetypeByKey } from "../archetypes/index.js";
import { isPending, reviewOf } from "../actions/build-review.js";
import { activeCampaign } from "../actions/campaign.js";
import { standingAmount } from "../actions/gear.js";
import { standingKey } from "../rules/mission.js";
import { draftDiscredited } from "../rules/subplots.js";
import { rollVitality } from "../actions/campaign-play.js";
import { compareText, t, warn } from "../i18n.js";
import { levelsLeft } from "../rules/campaign-qualities.js";
import { canGainLevel, tierRules } from "../rules/classes.js";
import { CREATION_STEPS, LEVEL_STEPS, creationSteps, levelSteps, levelUpRefusal } from "../rules/creation.js";
import { PICKED_TYPES } from "../rules/gear.js";
import { heldKey } from "../rules/gear-picker.js";
import { checkPrerequisites, parsePrerequisites } from "../rules/prerequisites.js";
import { featGraph } from "../rules/feat-tree.js";
import { startingNetWorth } from "../rules/wealth.js";
import { BOOK_TEXT_HOOK, SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { enrichOnce } from "./enrich-once.js";
import { FEAT_TREE_PARTIALS, activateFeatTree } from "./feat-tree-view.js";
import { GearPicker, gearPickerCatalog } from "./GearPicker.js";
import { packEntries, pickCatalog } from "./pack-entries.js";
import {
	onAddContact, onAddEntry, onAddFeat, onAddForte, onAddSubplot, onAdjustAttribute, onAdjustSkill, onBack, onChooseArchetype,
	onChooseClass, onChooseLevelClass, onChooseOrigin, onFilterOrigins, onGoStep, onNext, onRemoveEntry, onRemoveForte, onRemoveItem, onRollAge, onRollHeight,
	onPickFeatNode, onPickFeatTree, onPickFeatView, onRollLevelVitality, onSortFeats, onViewItem, toggleGear
} from "./agent-builder/actions.js";
import { windowContext } from "./agent-builder/context.js";
import { loadDraft, serialize } from "./agent-builder/draft.js";
import { onFinish, onFinishLevels, onSendBack, onWithdraw } from "./agent-builder/finish.js";
import { onFilterInput, onInputChange } from "./agent-builder/inputs.js";
import { keepInternals } from "./agent-builder/internals.js";
import { gearPickSignature, gearPickState } from "./agent-builder/steps-skills-to-gear.js";
import { watchStepStrip } from "./agent-builder/step-strip.js";
import { adoptOnRender } from "./window-owner.js";
import { claimKeyboard } from "../sheets/actor-sheets.js";
import {
	BUILDER_MODES, BY_HAND_FLAG, CATALOG_PACKS, DRAFT_FLAG, LEVELS_APPLIED_HOOK, LEVEL_DRAFT_FLAG, LEVEL_PARTIALS, SHARED_PARTIALS, draftItems,
	closeBuilders, newId, newWindowId, startingLevelSetting, windowId
} from "./agent-builder/shared.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

// The window's flags, ids and modes, as other modules import them from here.
export { BUILDER_MODES, BY_HAND_FLAG, DRAFT_FLAG, LEVELS_APPLIED_HOOK, LEVEL_DRAFT_FLAG, newWindowId, startingLevelSetting, windowId };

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
		// What the window's modules reach of its private state (module/apps/agent-builder/internals.js).
		keepInternals(this, this.#exposeInternals());
	}

	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-builder"],
		tag: "section",
		window: { icon: "fa-solid fa-user-plus", resizable: true },
		position: { width: 1180, height: 760 },
		actions: {
			goStep: onGoStep,
			next: onNext,
			back: onBack,
			chooseArchetype: onChooseArchetype,
			finishLevels: onFinishLevels,
			chooseOrigin: onChooseOrigin,
			filterOrigins: onFilterOrigins,
			chooseClass: onChooseClass,
			chooseLevelClass: onChooseLevelClass,
			rollLevelVitality: onRollLevelVitality,
			adjustAttribute: onAdjustAttribute,
			adjustSkill: onAdjustSkill,
			addFeat: onAddFeat,
			sortFeats: onSortFeats,
			pickFeatView: onPickFeatView,
			pickFeatTree: onPickFeatTree,
			pickFeatNode: onPickFeatNode,
			openGearPicker: AgentBuilder.#onOpenGearPicker,
			removeItem: onRemoveItem,
			viewItem: onViewItem,
			addContact: onAddContact,
			addSubplot: onAddSubplot,
			addEntry: onAddEntry,
			removeEntry: onRemoveEntry,
			addForte: onAddForte,
			removeForte: onRemoveForte,
			rollAge: onRollAge,
			rollHeight: onRollHeight,
			finish: onFinish,
			withdraw: onWithdraw,
			sendBack: onSendBack
		}
	};

	static PARTS = {
		rail: { template: templatePath("apps/builder/rail.hbs") },
		// Who the agent is and the derived values, left of the step, under the steps' strip.
		summary: { template: templatePath("apps/builder/summary.hbs"), scrollable: [""] },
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

	/**
	 * The feat list's filter and sorted column ("name" or "tree", FEAT_SORTS), kept across renders. `view` is "list" or
	 * "tree" (blank until the Feats step first reads the player's setting), and `node` the uuid of the feat the tree's
	 * detail panel shows (M164).
	 */
	#featFilter = { search: "", tree: "", available: false, sort: "", descending: false, view: "", node: "" };

	/** Stops the drawn feat tree's watchers (activateFeatTree), before the next render and on close. */
	#featTreeOff = null;

	/** Fits the step strip to the window's width (agent-builder/step-strip.js), redrawn with each render. */
	#stepStrip = null;

	/** The Origin step's filter: the kind (ORIGIN_CATEGORIES) each half shows, "" for every kind. */
	#originFilter = { talent: "", specialty: "" };

	/** @type {Promise<{entries: object[], listed: Set<string>}>|null} What the gear step offers, loaded the first time it shows. */
	#gear = null;

	/** The gear picker's entries with their rows, loaded the first time it opens. */
	#gearPickerEntries = null;

	/** The gear picker window, made the first time it opens (module/apps/GearPicker.js). */
	#gearPicker = null;

	/** What the gear picker last drew from (gearPickSignature); null makes the next change redraw it. */
	#gearPickerDrawn = null;

	/** Whether the draft has changes not yet saved to the flag. */
	#dirty = false;

	/** Set once Finish starts writing the build, so nothing saves the draft again. */
	#finished = false;

	/** Set while a close with `discard` runs (closeBuilders, for a reset or a deleted agent): the draft isn't saved. */
	#discarding = false;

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
	 * The unfinished build (or level) kept on an agent or user, as serialize (agent-builder/draft.js) wrote it.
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
	 * Whether an agent's sheet opens on the choice between the builder and the
	 * sheet itself (templates/actor/agent/start.hbs): a blank agent whose owner
	 * hasn't chosen to fill the sheet in by hand.
	 * @param {Actor} actor
	 * @returns {boolean}
	 */
	static offersStart(actor) {
		return this.isBlank(actor) && !actor.getFlag(SYSTEM_ID, BY_HAND_FLAG);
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
			gear: async () => (await this.#gearOffer()).entries,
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
	 * Where the build stands, step by step (p14).
	 * @returns {ReturnType<typeof creationSteps>}
	 */
	creationStatus() {
		return creationSteps({
			agent: this.preview.system,
			name: this.draft.name,
			talent: draftItems(this, "talent").length > 0,
			specialty: draftItems(this, "specialty").length > 0,
			startingLevel: this.draft.startingLevel,
			// Shoe string gives every new agent a Debt Subplot (p410).
			debt: activeCampaign().debtSubplot ? draftItems(this, "subplot").some((item) => item.system?.kind === "debt") : null,
			// The GC's Net Worth scale shrinks the starting $100,000 (p442; M125).
			netWorthStart: startingNetWorth(getSetting(SETTINGS.netWorthScale)),
			// A Discredited Subplot's fall, charged at Finish (p57; M139).
			discredited: this.#discreditedFalls()
		});
	}

	/**
	 * The build's Discredited Subplots and the fall each costs, its least in words (p57; M139).
	 * @returns {{name: string, valid: boolean, min: string}[]}
	 */
	#discreditedFalls() {
		const key = standingKey(this.draft.system.allegiance);
		return draftDiscredited(this.draft.items, key, activeCampaign().money)
			.map((fall) => ({ name: fall.name, valid: fall.valid, min: standingAmount(key, fall.min) }));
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
		// Most changes, such as a name or a skill rank, leave what the picker shows as it was.
		if (this.#gearPicker?.rendered && gearPickSignature(this) !== this.#gearPickerDrawn) await this.#gearPicker.refresh();
	}

	/** Keep the draft on the agent (or the user) for next time. */
	async #saveDraft() {
		if (!this.#dirty || this.#finished || this.#discarding || !this.draft || !this.#canSave) return;
		this.#dirty = false;
		const saving = this.holder.setFlag(SYSTEM_ID, AgentBuilder.draftFlag(this.mode), JSON.stringify(serialize(this)));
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
		this.#loading = loadDraft(this);
		this.#preview = null;
		return this.render();
	}

	/** Read the gear step's offer again after gear in a compendium or the world changed. */
	gearChanged() {
		this.#gear = null;
		this.#gearPickerEntries = null;
		if (this.rendered && this.step === "gear") this.render();
		this.#gearPicker?.refresh();
	}

	/**
	 * Open the gear picker for this build (module/apps/GearPicker.js), or bring it forward. It stays open while
	 * gear is chosen, and closes with the builder.
	 * @param {{type?: string, name?: string}} [held] An item held, to show it in the picker: its tab and its details.
	 * @returns {Promise<GearPicker>}
	 */
	async openGearPicker({ type, name } = {}) {
		const builder = this;
		this.#gearPicker ??= new GearPicker({
			id: this.id,
			get title() { return t("spycraft.gearPicker.title", { name: builder.draft?.name || t("spycraft.builder.unnamed") }); },
			catalog: () => this.#pickerCatalog(),
			state: () => {
				this.#gearPickerDrawn = gearPickSignature(this);
				return gearPickState(this);
			},
			choose: (entry, { source, itemId, pressed }) => {
				// The button clicked stays disabled until a redraw, even if the choice ends up changing nothing.
				this.#gearPickerDrawn = null;
				return toggleGear(this, { uuid: entry.uuid, source, itemId, pressed });
			}
		});
		const picker = this.#gearPicker;
		const entry = name ? (await this.#pickerCatalog()).find((row) => row.type === type && row.name.toLowerCase() === name.toLowerCase()) : null;
		if (entry) picker.showEntry(entry);
		else if (picker.rendered) {
			picker.bringToFront();
			return picker;
		}
		adoptOnRender(picker, this);
		await picker.render({ force: true });
		picker.bringToFront();
		return picker;
	}

	/** @this {AgentBuilder} */
	static #onOpenGearPicker(_event, target) {
		return this.openGearPicker(target.dataset);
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
		// The feat tree view's links, read once; each render lays out only the tree it shows (M164).
		catalog.featGraph = featGraph(catalog.feat.map((entry) => ({ id: entry.uuid, name: entry.name, tree: entry.system.tree ?? "", requirements: entry.requirements })));
		this.#catalog = catalog;
	}

	/**
	 * What a pick buys, from the gear compendiums and the world, by name, with the heldKey of each: read the first
	 * time the gear step shows and again after that gear changes (gearChanged). Vehicle weapons cost upgrades (p301).
	 * @returns {Promise<{entries: object[], listed: Set<string>}>}
	 */
	#gearOffer() {
		this.#gear ??= pickCatalog({ world: true }).then((catalog) => {
			const entries = catalog.sort((a, b) => compareText(a.name, b.name));
			return { entries, listed: new Set(entries.map((entry) => heldKey(entry.type, entry.name))) };
		});
		return this.#gear;
	}

	/**
	 * The same offer as the gear picker shows it, each entry with its catalog row and tab (module/apps/GearPicker.js):
	 * they need every description, so they're read only once the picker opens.
	 * @returns {Promise<import("./GearPicker.js").GearPickerEntry[]>}
	 */
	#pickerCatalog() {
		this.#gearPickerEntries ??= gearPickerCatalog();
		return this.#gearPickerEntries;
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
		this.element.addEventListener("change", (event) => onInputChange(this, event));
		this.element.addEventListener("input", (event) => onFilterInput(this, event));
		// The window is no form, so core's cycleView would take Tab from its header's buttons and its own.
		claimKeyboard(this.element);
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#featTreeOff?.();
		this.#featTreeOff = activateFeatTree(this.element);
		this.#stepStrip?.disconnect();
		this.#stepStrip = watchStepStrip(this.element);
		for (const details of this.element.querySelectorAll("details[data-keep-open]")) {
			details.open = this.#openDetails.get(details.dataset.keepOpen) ?? false;
			details.addEventListener("toggle", () => this.#openDetails.set(details.dataset.keepOpen, details.open));
		}
	}

	/**
	 * Foundry awaits this, but not _onClose. A close with `discard` stops every later save, and waits for one under way,
	 * so a caller that then clears the agent's flags (resetAgent) isn't followed by the old draft.
	 * @override
	 */
	async _preClose(options) {
		await super._preClose(options);
		if (!options?.discard) return;
		this.#discarding = true;
		this.#dirty = false;
		await this.#saving;
	}

	/** @override */
	async _onClose(options) {
		await super._onClose(options);
		this.#featTreeOff?.();
		this.#featTreeOff = null;
		this.#stepStrip?.disconnect();
		this.#stepStrip = null;
		// The picker chooses for this build only.
		if (this.#gearPicker?.rendered) await this.#gearPicker.close();
		await this.#saveDraft();
		this.#discarding = false;
	}

	/**
	 * Read the draft and what the window offers, once, and fill a new level
	 * from the archetype's plan. The first render waits for this; "Apply
	 * levels" does it for each level after without drawing anything.
	 */
	async #prepare() {
		this.#loading ??= Promise.all([loadDraft(this), this.#loadCatalog()]);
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
		return windowContext(this, context);
	}

	/**
	 * What the window's modules (module/apps/agent-builder/) reach of its own
	 * state and steps, which stay private to the class.
	 * @returns {import("./agent-builder/internals.js").BuilderInternals}
	 */
	#exposeInternals() {
		const app = this;
		return {
			get catalog() { return app.#catalog; },
			get before() { return app.#before; },
			set before(value) { app.#before = value; },
			get featFilter() { return app.#featFilter; },
			get originFilter() { return app.#originFilter; },
			get archetypeNotes() { return app.#archetypeNotes; },
			get base() { return app.#base; },
			set base(value) { app.#base = value; },
			get snapshot() { return app.#snapshot; },
			set snapshot(value) { app.#snapshot = value; },
			get sources() { return app.#sources; },
			set sources(value) { app.#sources = value; },
			get saving() { return app.#saving; },
			get dirty() { return app.#dirty; },
			set dirty(value) { app.#dirty = value; },
			get finished() { return app.#finished; },
			set finished(value) { app.#finished = value; },
			get pendingFill() { return app.#pendingFill; },
			set pendingFill(value) { app.#pendingFill = value; },
			get canSave() { return app.#canSave; },
			enrich: (key, text) => enrichOnce(app.#enriched, key, text),
			gearListed: async () => (await app.#gearOffer()).listed,
			classEntry: (cls) => app.#classEntry(cls),
			change: (change) => app.#change(change),
			sourceItem: (uuid, id) => app.#sourceItem(uuid, id),
			fillFromArchetype: (fill) => app.#fillFromArchetype(fill),
			saveDraft: () => app.#saveDraft(),
			prepare: () => app.#prepare()
		};
	}
}

/** Called during init: the step partials, closing an agent's builder when the agent goes, and forgetting changed compendiums and gear. */
export async function registerAgentBuilder() {
	Hooks.on("deleteActor", (actor) => closeBuilders(actor));
	// The class cards show the book's pictures (agent-builder/class-art.js): an import redraws them, once, after the text is read again.
	Hooks.on(BOOK_TEXT_HOOK, foundry.utils.debounce(() => {
		for (const app of foundry.applications.instances.values()) if (app instanceof AgentBuilder && app.rendered) app.render();
	}, 250));
	for (const hook of ["createItem", "updateItem", "deleteItem"]) {
		Hooks.on(hook, (item) => {
			// Open windows' gear steps read it again, whether it's a compendium's (module/apps/pack-entries.js forgets it first) or the world's.
			if (item.parent || !PICKED_TYPES.includes(item.type)) return;
			for (const app of foundry.applications.instances.values()) if (app instanceof AgentBuilder) app.gearChanged();
		});
	}
	await foundry.applications.handlebars.loadTemplates({ ...AgentBuilder.STEP_TEMPLATES, ...FEAT_TREE_PARTIALS });
}
