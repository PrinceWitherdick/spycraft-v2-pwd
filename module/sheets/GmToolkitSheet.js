import { CrossroadsApp } from "../apps/CrossroadsApp.js";
import { RollRequestApp } from "../apps/RollRequestApp.js";
import { t } from "../i18n.js";
import { openRulebookOrSetup } from "../rulebook/RulebookSetup.js";
import { hasRulebook } from "../rulebook/store.js";
import { CAMPAIGN_HOOK, RULEBOOK_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { clampBesideRail } from "./actor-sheets.js";
import { SETTINGS_TAB_ENTRY, SETTINGS_TAB_PART, SettingsTabMixin } from "./settings-tab.js";
import { agentRow, toolkitAgentsContext } from "./toolkit-agents.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * The GM Toolkit's sheet (module/actions/gm-toolkit.js), after Stonetop's GM
 * Toolkit: a banner with the toolkit's name and, at its far end, the grey book
 * that opens the GM's copy of the rulebook, and pages picked from the tab rail
 * off the window's right edge. The main page lists the world's agents with
 * the Crossroads Titles the GC awards them (module/sheets/toolkit-agents.js),
 * and asks them for rolls (module/apps/RollRequestApp.js);
 * the Settings page holds the world's and the GM's own settings. Only GMs open it.
 */
export class GmToolkitSheet extends SettingsTabMixin(HandlebarsApplicationMixin(ActorSheetV2)) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-gm-toolkit"],
		position: { width: 820, height: 660 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			// With no copy yet, the book sets one up rather than doing nothing.
			openRulebook: () => openRulebookOrSetup(),
			openAgent: GmToolkitSheet.#onOpenAgent,
			crossroads: GmToolkitSheet.#onCrossroads,
			requestRoll: GmToolkitSheet.#onRequestRoll
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/gm-toolkit/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		main: { template: templatePath("actor/gm-toolkit/main.hbs"), scrollable: [""] },
		settings: SETTINGS_TAB_PART
	};

	static TABS = {
		primary: {
			initial: "main",
			tabs: [
				{ id: "main", icon: "fa-solid fa-clipboard-list", label: "spycraft.gmToolkit.tabs.main" },
				SETTINGS_TAB_ENTRY
			]
		}
	};

	/** @type {number|null} The hook that redraws the banner when the world's book changes. */
	#rulebookHook = null;

	/** @type {[string, number][]} The hooks that redraw the Agents panel, by event. */
	#agentHooks = [];

	/** @type {Map<string, string>} Each agent's row as last drawn, to tell whether a change shows. */
	#drawnRows = new Map();

	/** @override */
	get title() {
		return this.actor.name;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const have = hasRulebook();
		return Object.assign(context, {
			actor: this.actor,
			// A world with no copy yet draws the book dimmed, and it opens the setup instead.
			rulebook: { have, tooltip: t(have ? "spycraft.gmToolkit.rulebook" : "spycraft.gmToolkit.rulebookSetup") }
		});
	}

	/**
	 * Only the main page lists the agents, so a redraw of the banner alone doesn't build their rows.
	 * @override
	 */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		if (partId === "main") {
			context.agents = toolkitAgentsContext();
			this.#drawnRows = new Map(context.agents.rows.map((row) => [row.id, JSON.stringify(row)]));
		}
		return context;
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		this.#rulebookHook = Hooks.on(RULEBOOK_HOOK, () => this.rendered && this.render({ parts: ["header"] }));
		// An agent made or deleted, or the season's qualities changing, redraws the Agents panel. A change to an
		// agent, or to their items and effects (their weapons, armor, Subplots and conditions), redraws it only if
		// it changes what their row shows: an ammo count or a round's tick doesn't. Changes come in bursts (a gear
		// package, a session start), so they're weighed once each burst is over, when every agent is prepared again.
		let all = false;
		const changed = new Set();
		const render = foundry.utils.debounce(() => {
			const shows = all || [...changed].some((id) => {
				const actor = game.actors.get(id);
				return actor && JSON.stringify(agentRow(actor)) !== this.#drawnRows.get(id);
			});
			all = false;
			changed.clear();
			if (shows && this.rendered) this.render({ parts: ["main"] });
		}, 50);
		const redrawAll = (actor) => {
			if (actor && actor.type !== "agent") return;
			all = true;
			render();
		};
		const redraw = (actor) => {
			if (actor?.type !== "agent") return;
			changed.add(actor.id);
			render();
		};
		const redrawOwner = (document) => {
			const actor = document.parent instanceof Actor ? document.parent : document.parent?.parent;
			if (actor instanceof Actor) redraw(actor);
		};
		this.#agentHooks = [
			["createActor", Hooks.on("createActor", redrawAll)],
			["deleteActor", Hooks.on("deleteActor", redrawAll)],
			["updateActor", Hooks.on("updateActor", redraw)],
			...["Item", "ActiveEffect"].flatMap((type) => ["create", "update", "delete"]
				.map((change) => [`${change}${type}`, Hooks.on(`${change}${type}`, redrawOwner)]))
		];
		this.#agentHooks.push([CAMPAIGN_HOOK, Hooks.on(CAMPAIGN_HOOK, () => redrawAll(null))]);
	}

	/** Open an agent's sheet from the Agents panel. */
	static #onOpenAgent(_event, target) {
		game.actors.get(target.closest("[data-agent-id]")?.dataset.agentId)?.sheet.render(true);
	}

	/** Open the window that awards an agent's Crossroads Title (module/apps/CrossroadsApp.js). */
	static #onCrossroads(_event, target) {
		const agent = game.actors.get(target.closest("[data-agent-id]")?.dataset.agentId);
		if (agent) CrossroadsApp.open(agent);
	}

	/**
	 * Ask for a roll (module/apps/RollRequestApp.js): from an agent's row, of that agent; from the page's
	 * button, of the agents whose players are logged in.
	 */
	static #onRequestRoll(_event, target) {
		const agent = game.actors.get(target.closest("[data-agent-id]")?.dataset.agentId);
		RollRequestApp.open(agent ? { agents: [agent] } : {});
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		if (this.#rulebookHook !== null) Hooks.off(RULEBOOK_HOOK, this.#rulebookHook);
		this.#rulebookHook = null;
		for (const [event, id] of this.#agentHooks) Hooks.off(event, id);
		this.#agentHooks = [];
	}

	/**
	 * Keep the tab rail in reach.
	 * @override
	 */
	_updatePosition(position) {
		return clampBesideRail(this, super._updatePosition(position));
	}
}
