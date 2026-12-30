import { activeCampaign } from "../actions/campaign.js";
import { campaignBans, mayAddToActor } from "../actions/campaign-bans.js";
import { compareText, t } from "../i18n.js";
import { featFitsChoice } from "../rules/campaign-qualities.js";
import { boostedFacts, prerequisitesWithBoost } from "../rules/feat-picks.js";
import { CAMPAIGN_HOOK } from "../settings.js";
import { claimKeyboard } from "../sheets/actor-sheets.js";
import { SYSTEM_ID, packId, templatePath } from "../system-id.js";
import { openEntry } from "./catalog-filters.js";
import { enrichOnce } from "./enrich-once.js";
import { barredCheck, featRow, loadFeatCatalog, plainCheck } from "./feat-catalog.js";
import { activateFeatTree, featTreeContext, redrawTree, showFeatNode, shownFeatTree, shownStyle, styleOptions } from "./feat-tree-view.js";
import { SingletonApp } from "./SingletonApp.js";

/** The feats' compendium, whose changes make the window read its feats again. */
const FEATS_PACK = "feats";

/**
 * The feat trees in a window of their own (M165), to look at without a builder open: the same tabs, bands, stubs and
 * detail panel as the builder's tree view (module/apps/feat-tree-view.js), from the same rows (feat-catalog.js featRow).
 *
 * With an agent, each feat is marked taken, available, can't tell or locked against that agent's prerequisite facts
 * (with its tree's boosts, as the sheet's own checks read them), and a feat the agent holds takes its marks from the
 * agent's own check (`featChecks`). With none, every node is plain. Nodes drag as their feats, `{type: "Item", uuid}`,
 * so they drop on a sheet as a compendium row does, and the panel's "Add to" button, for the agent's owners, goes
 * through that same drop (#addToAgent). It doesn't offer Level Up's picks (Q3): with no feat choice open, the panel says
 * to use Level Up instead.
 *
 * It follows the agent: their changes and their items' redraw it, and their deletion closes it. It follows the campaign
 * too, for the feats the GC leaves out.
 */
export class FeatTreeApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-feat-tree`,
		classes: ["spycraft", "spycraft-feat-tree-app"],
		window: { title: "spycraft.featTree.window.title", icon: "fa-solid fa-sitemap", resizable: true },
		position: { width: 960, height: 720 },
		actions: {
			pickFeatTree: FeatTreeApp.#onPickFeatTree,
			pickFeatNode: FeatTreeApp.#onPickFeatNode,
			viewItem: FeatTreeApp.#onViewItem,
			addToAgent: FeatTreeApp.#onAddToAgent
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/feat-tree-window.hbs"), scrollable: [".spycraft-feat-tree-app__scroll"] }
	};

	/**
	 * Open the window, or bring it forward, on an agent, a tree or a feat.
	 * @param {object} [options]
	 * @param {Actor|null} [options.actor] The agent to mark the feats for; null for none. Left out, an open window keeps
	 *   its agent, and a feat held by an agent opens on that agent.
	 * @param {string} [options.tree] A FEAT_TREES key to show.
	 * @param {Item|string} [options.feat] A feat, or its uuid, to select: its tree is shown.
	 * @returns {Promise<FeatTreeApp>}
	 */
	static open({ actor, tree, feat } = {}) {
		return this.play((app) => app.show({ actor, tree, feat }));
	}

	/** @type {Actor|null} The agent the feats are marked for. */
	#actor = null;

	/** @type {string} The tree shown; empty for the default. */
	#tree = "";

	/** @type {string} The uuid of the feat in the detail panel. */
	#node = "";

	/** @type {string} The martial arts style marked (p189); empty for none. */
	#style = "";

	/** @type {Promise<object>|null} The feats on offer, read once and kept until one changes. */
	#catalog = null;

	/** Enriched descriptions, by feat. */
	#enriched = new Map();

	/** Stops the drawn tree's watchers (activateFeatTree). */
	#treeOff = null;

	/** @type {[string, number][]} The hooks followed while the window is open. */
	#hooks = [];

	/** @returns {Actor|null} The agent the feats are marked for. */
	get actor() {
		return this.#actor;
	}

	/** @returns {string} The tree shown. */
	get tree() {
		return shownFeatTree(this.#tree);
	}

	/** @returns {string} The martial arts style marked (p189), a key of MARTIAL_ARTS_STYLES; empty for none. */
	get style() {
		return this.#style;
	}

	/** @returns {string} The uuid of the feat selected. */
	get selected() {
		return this.#node;
	}

	/** @override */
	get title() {
		const title = t(this.options.window.title);
		return this.#actor ? t("spycraft.featTree.window.titleFor", { title, name: this.#actor.name }) : title;
	}

	/**
	 * Point the window at an agent, a tree or a feat, without drawing it.
	 * @param {{actor?: Actor|null, tree?: string, feat?: Item|string}} options As open takes them.
	 */
	async show({ actor, tree, feat } = {}) {
		const item = typeof feat === "string" ? await fromUuid(feat) : feat ?? null;
		if (actor === undefined && item?.parent?.type === "agent") actor = item.parent;
		if (actor !== undefined) this.#actor = actor?.type === "agent" ? actor : null;
		if (tree) this.#tree = tree;
		if (item || typeof feat === "string") {
			const { feat: feats } = await this.#feats();
			// A feat held by an agent is a copy: it's found in the tree by its name.
			const entry = feats.find((entry) => entry.uuid === (item?.uuid ?? feat))
				?? (item ? feats.find((entry) => entry.name.toLowerCase() === item.name.toLowerCase()) : null);
			if (entry) {
				this.#node = entry.uuid;
				this.#tree = entry.system.tree || this.#tree;
			}
		}
	}

	/** The feats on offer, read once; a change to one reads them again. */
	#feats() {
		this.#catalog ??= loadFeatCatalog().catch((error) => {
			this.#catalog = null;
			throw error;
		});
		return this.#catalog;
	}

	/**
	 * The rows the tree draws, one per feat on offer: against the agent, or plain with none.
	 * @param {object[]} feats
	 * @returns {object[]}
	 */
	#rows(feats) {
		const actor = this.#actor;
		// A feat the GC left out of the campaign reads as barred, unless the agent holds it already (p210).
		const bans = campaignBans();
		if (!actor) return feats.map((entry) => featRow(entry, barredCheck(plainCheck(entry.requirements), entry, bans), []));
		const system = actor.system;
		const owned = actor.items.filter((item) => item.type === "feat").map((item) => ({ id: item.id, name: item.name }));
		const campaign = activeCampaign();
		// A pick of Intense Study's still open reads its trees' prerequisites at a higher career level (p44; F-204), as
		// the builder's Feats step does.
		const open = (system.allowances?.feats?.bonus ?? []).filter((slot) => slot.taken < slot.count);
		const trees = new Map();
		const factsFor = (tree) => {
			if (!trees.has(tree)) {
				trees.set(tree, {
					// A feat added now is taken at the agent's career level (Career Level 1 only, p192, p210; F-134).
					facts: { ...boostedFacts(system.prerequisiteFacts, tree, system.prerequisiteBoosts), takenAt: system.careerLevel ?? 0 },
					boost: Math.max(0, ...open.filter((slot) => slot.trees.some((key) => featFitsChoice(campaign, tree, key))).map((slot) => slot.careerLevel))
				});
			}
			return trees.get(tree);
		};
		return feats.map((entry) => {
			const held = owned.find((feat) => feat.name.toLowerCase() === entry.name.toLowerCase());
			const { facts, boost } = factsFor(entry.system.tree ?? "");
			// A feat held is marked as the agent's own check reads it, which leaves the feat itself out of the count.
			const check = (held && system.featChecks?.[held.id]) || prerequisitesWithBoost(entry.requirements, facts, boost).result;
			return featRow(entry, barredCheck(check, entry, bans, Boolean(held)), owned);
		});
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const catalog = await this.#feats();
		const actor = this.#actor;
		const featTree = featTreeContext({
			rows: this.#rows(catalog.feat),
			graph: catalog.featGraph,
			tree: this.tree,
			selected: this.#node,
			idPrefix: `${this.id}-tree`,
			plain: !actor,
			draggable: true,
			style: this.#style
		});
		if (featTree.detail) {
			const document = await fromUuid(featTree.detail.uuid);
			featTree.detail.description = await enrichOnce(this.#enriched, featTree.detail.uuid, document?.system.description ?? "");
			featTree.detail.window = this.#panelContext(featTree.detail);
		}
		const feats = actor?.system.allowances?.feats;
		return Object.assign(context, {
			featTree,
			style: this.#style,
			styleOptions: styleOptions(),
			findOptions: catalog.feat.map((entry) => ({ value: entry.uuid, label: entry.name, group: t(`spycraft.featTrees.${entry.system.tree}`) }))
				.sort((a, b) => compareText(a.group, b.group) || compareText(a.label, b.label)),
			agent: actor ? {
				line: t("spycraft.featTree.window.agent", { name: actor.name }),
				taken: feats ? t("spycraft.agent.taken", feats) : ""
			} : null
		});
	}

	/**
	 * What the panel offers for the feat selected: "Add to {name}" to the agent's owners while a feat choice is open, and
	 * otherwise a word on why not. A feat the GC left out of the campaign is only the GC's to add (p210).
	 * @param {object} detail The panel's data (featTreeContext).
	 * @returns {{add: string, note: string}}
	 */
	#panelContext(detail) {
		const actor = this.#actor;
		if (!actor) return { add: "", note: t("spycraft.featTree.window.noAgentPanel") };
		if (!actor.isOwner) return { add: "", note: "" };
		if (detail.taken && !detail.againHint) return { add: "", note: t("spycraft.featTree.window.held", { name: actor.name }) };
		const { taken = 0, allowed = 0 } = actor.system.allowances?.feats ?? {};
		if (taken >= allowed) return { add: "", note: t("spycraft.featTree.window.levelUp", { name: actor.name }) };
		// One the GC left out isn't a player's to add (p210); the GC keeps the button, and is told as it's added
		// (module/actions/campaign-bans.js, the gate every new feat passes).
		if (!mayAddToActor(actor, { type: "feat", name: detail.name, system: { tree: detail.tree } }, { quiet: true })) {
			return { add: "", note: t("spycraft.bans.panelLeftOut") };
		}
		return { add: t("spycraft.featTree.window.add", { name: actor.name }), note: "" };
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// The window is no form, so core's cycleView would take Tab from its header's buttons and its own.
		claimKeyboard(this.element);
		// Core's own drag data, so a sheet takes a node as it takes a compendium row.
		this.element.addEventListener("dragstart", (event) => {
			const node = event.target.closest?.("[data-feat-node][data-uuid]");
			if (!node) return;
			event.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid: node.dataset.uuid }));
			event.dataTransfer.effectAllowed = "copy";
		});
		// The martial arts style select (p189): the tree is drawn again with the style's feats marked, its scroll kept.
		this.element.addEventListener("change", (event) => {
			if (event.target.matches?.("select[data-find-feat]")) {
				if (event.target.value) void this.#find(event.target.value);
				return;
			}
			if (!event.target.matches?.("select[data-feat-style]")) return;
			void this.markStyle(event.target.value);
		});
		const ours = (document) => Boolean(this.#actor) && document?.uuid === this.#actor.uuid;
		this.#hooks = [
			["updateActor", Hooks.on("updateActor", (actor) => ours(actor) && this.#redraw())],
			// What the GC leaves out bars a feat, and a campaign quality may open a class's picks to more trees.
			[CAMPAIGN_HOOK, Hooks.on(CAMPAIGN_HOOK, () => this.#redraw())],
			["deleteActor", Hooks.on("deleteActor", (actor) => ours(actor) && this.close())],
			...["createItem", "updateItem", "deleteItem"].map((hook) => [hook, Hooks.on(hook, (item) => this.#onItemChange(item))])
		];
	}

	/**
	 * An item was made, changed or deleted: the agent's own redraw the window, and a feat of the world or the feats'
	 * compendium has the feats read again.
	 * @param {Item} item
	 */
	#onItemChange(item) {
		if (this.#actor && item.parent?.uuid === this.#actor.uuid) return this.#redraw();
		if (item.type !== "feat" || item.parent) return;
		if (item.pack && item.pack !== packId(FEATS_PACK)) return;
		this.#catalog = null;
		this.#redraw();
	}

	/** One change can arrive as several updates, so they share a redraw. */
	#redraw = foundry.utils.debounce(() => this.rendered && this.render(), 100);

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#treeOff?.();
		this.#treeOff = activateFeatTree(this.element);
	}

	/** @override */
	async _onClose(options) {
		await super._onClose(options);
		this.#treeOff?.();
		this.#treeOff = null;
		for (const [hook, id] of this.#hooks) Hooks.off(hook, id);
		this.#hooks = [];
	}

	/**
	 * Add a feat to the agent as the agent's sheet takes a dropped one: through its own drop, so the sheet's refusals
	 * (a feat held already that doesn't repeat, M138/M147) and anything that hooks a drop apply.
	 * @param {string} uuid
	 * @returns {Promise<Item|null>} The feat made, or null.
	 */
	async addToAgent(uuid) {
		const actor = this.#actor;
		if (!actor?.isOwner) return null;
		const item = await fromUuid(uuid);
		if (!(item instanceof Item)) return null;
		const sheet = actor.sheet;
		const data = { type: "Item", uuid };
		if (Hooks.call("dropActorSheetData", actor, sheet, data) === false) return null;
		return (await sheet._onDropDocument(new DragEvent("drop"), item)) ?? null;
	}

	/**
	 * Mark a martial arts style's feats in the trees (p189), or none. It only marks: every feat stays as free to take.
	 * @param {string} key A key of MARTIAL_ARTS_STYLES; anything else clears the mark.
	 * @returns {Promise<void>}
	 */
	async markStyle(key) {
		this.#style = shownStyle(key);
		if (this.rendered) await redrawTree(this, () => this.render(), "select[data-feat-style]");
	}

	/**
	 * Show a feat found by name, in its tree.
	 * @param {string} uuid
	 */
	async #find(uuid) {
		await this.show({ feat: uuid });
		await showFeatNode(this, uuid, true, () => this.render());
	}

	/** @this {FeatTreeApp} */
	static async #onPickFeatTree(_event, target) {
		this.#tree = target.dataset.tree ?? "";
		await this.render();
	}

	/**
	 * Select a feat, filling the panel; a stub or a link to another tree's feat shows that tree. Focus comes back to the
	 * node, where the keyboard left it.
	 * @this {FeatTreeApp}
	 */
	static async #onPickFeatNode(_event, target) {
		const { uuid, tree } = target.dataset;
		const switching = Boolean(tree) && tree !== this.tree;
		this.#node = uuid ?? "";
		if (switching) this.#tree = tree;
		await showFeatNode(this, this.#node, switching, () => this.render());
	}

	/** @this {FeatTreeApp} */
	static #onViewItem(_event, target) {
		return openEntry(target.dataset.uuid);
	}

	/** @this {FeatTreeApp} */
	static async #onAddToAgent(_event, target) {
		target.disabled = true;
		try {
			await this.addToAgent(target.dataset.uuid);
		} finally {
			target.disabled = false;
		}
	}
}
