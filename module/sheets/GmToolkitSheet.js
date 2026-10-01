import { RollRequestApp } from "../apps/RollRequestApp.js";
import { t } from "../i18n.js";
import { openRulebookOrSetup } from "../rulebook/RulebookSetup.js";
import { hasRulebook } from "../rulebook/store.js";
import { CAMPAIGN_HOOK, RULEBOOK_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { clampBesideRail } from "./actor-sheets.js";
import { SETTINGS_TAB_ENTRY, SETTINGS_TAB_PART, SettingsTabMixin } from "./settings-tab.js";
import { toolkitAgentsContext } from "./toolkit-agents.js";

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
			rulebook: { have, tooltip: t(have ? "spycraft.gmToolkit.rulebook" : "spycraft.gmToolkit.rulebookSetup") },
			agents: toolkitAgentsContext()
		});
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		this.#rulebookHook = Hooks.on(RULEBOOK_HOOK, () => this.rendered && this.render({ parts: ["header"] }));
		// An agent made, changed or deleted, or the season's qualities changing, redraws the Agents panel.
		const redraw = (actor) => {
			if (this.rendered && (!actor || actor.type === "agent")) this.render({ parts: ["main"] });
		};
		this.#agentHooks = ["createActor", "updateActor", "deleteActor"].map((event) => [event, Hooks.on(event, redraw)]);
		this.#agentHooks.push([CAMPAIGN_HOOK, Hooks.on(CAMPAIGN_HOOK, () => redraw(null))]);
	}

	/** @override */
	_onRender(context, options) {
		super._onRender(context, options);
		// Each agent's Title is written to the agent, not the toolkit, so it never reaches the sheet's form.
		for (const select of this.element.querySelectorAll("select[data-crossroads]")) {
			select.addEventListener("change", async (event) => {
				event.stopPropagation();
				await game.actors.get(select.dataset.crossroads)?.update({ "system.crossroads": select.value });
			});
		}
	}

	/** Open an agent's sheet from the Agents panel. */
	static #onOpenAgent(_event, target) {
		game.actors.get(target.closest("[data-agent-id]")?.dataset.agentId)?.sheet.render(true);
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
