import { adjustThreatLevel } from "../actions/threat-adjust.js";
import { CrossroadsApp } from "../apps/CrossroadsApp.js";
import { GcDicePanel } from "../apps/GcDicePanel.js";
import { IntelPhaseApp } from "../apps/IntelPhaseApp.js";
import { RollRequestApp } from "../apps/RollRequestApp.js";
import { t } from "../i18n.js";
import { openRulebookOrSetup } from "../rulebook/RulebookSetup.js";
import { hasRulebook } from "../rulebook/store.js";
import { CAMPAIGN_HOOK, CONFLICT_HOOK, RULEBOOK_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { RailSheetMixin } from "./actor-sheets.js";
import { SETTINGS_TAB_ENTRY, SETTINGS_TAB_PART, SettingsTabMixin } from "./settings-tab.js";
import { agentRow, toolkitAgentsContext } from "./toolkit-agents.js";
import { toolkitDiceContext } from "./toolkit-dice.js";
import { toolkitThreatContext } from "./toolkit-threat.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * The GM Toolkit's sheet (module/actions/gm-toolkit.js), after Stonetop's GM
 * Toolkit: a banner with the toolkit's name and, at its far end, the grey book
 * that opens the GM's copy of the rulebook, and pages picked from the tab rail
 * off the window's right edge. The main page holds the mission's Threat Level and Table 7.5's steps to move it
 * (module/sheets/toolkit-threat.js, module/actions/threat-adjust.js), and lists the world's agents with
 * the Crossroads Titles the GC awards them (module/sheets/toolkit-agents.js),
 * and asks them for rolls (module/apps/RollRequestApp.js); the Action dice page lists every place action dice are
 * kept and what each holds now (module/sheets/toolkit-dice.js); the Settings page holds the world's and the GM's own settings. Only GMs open it.
 */
export class GmToolkitSheet extends RailSheetMixin(SettingsTabMixin(HandlebarsApplicationMixin(ActorSheetV2))) {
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
			requestRoll: GmToolkitSheet.#onRequestRoll,
			openDicePanel: () => GcDicePanel.open(),
			// The Intel Phase window: briefings, the mission bundle and the team's gear (M127).
			openIntelPhase: () => IntelPhaseApp.open(),
			adjustThreat: GmToolkitSheet.#onAdjustThreat
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/gm-toolkit/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		main: { template: templatePath("actor/gm-toolkit/main.hbs"), scrollable: [""] },
		dice: { template: templatePath("actor/gm-toolkit/dice.hbs"), scrollable: [""] },
		settings: SETTINGS_TAB_PART
	};

	static TABS = {
		primary: {
			initial: "main",
			tabs: [
				{ id: "main", icon: "fa-solid fa-clipboard-list", label: "spycraft.gmToolkit.tabs.main" },
				{ id: "dice", icon: "fa-solid fa-dice", label: "spycraft.gmToolkit.tabs.dice" },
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

	/** @type {string} The Action dice page's context as last drawn, to tell whether a change shows. */
	#drawnDice = "";

	/** @type {string} The Threat Level panel's context as last drawn, to tell whether a change shows. */
	#drawnThreat = "";

	/** @type {boolean} Whether something changed while the Action dice page was out of sight. */
	#diceStale = false;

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
	 * Only the main page lists the agents, and only the Action dice page their dice, so a redraw of the banner alone
	 * builds neither.
	 * @override
	 */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		if (partId === "main") {
			context.agents = toolkitAgentsContext();
			this.#drawnRows = new Map(context.agents.rows.map((row) => [row.id, JSON.stringify(row)]));
			context.threat = toolkitThreatContext();
			this.#drawnThreat = JSON.stringify(context.threat);
		}
		if (partId === "dice") {
			context.dice = toolkitDiceContext();
			this.#drawnDice = JSON.stringify(context.dice);
			this.#diceStale = false;
		}
		return context;
	}

	/** @returns {boolean} Whether the Action dice page shows anything but what's true now. */
	#diceChanged() {
		return JSON.stringify(toolkitDiceContext()) !== this.#drawnDice;
	}

	/**
	 * Turning to the Action dice page brings it up to date with what changed while it was out of sight.
	 * @override
	 */
	changeTab(tab, group, options) {
		super.changeTab(tab, group, options);
		if (group !== "primary" || tab !== "dice" || !this.#diceStale) return;
		this.#diceStale = false;
		if (this.#diceChanged()) this.render({ parts: ["dice"] });
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		this.#rulebookHook = Hooks.on(RULEBOOK_HOOK, () => this.rendered && this.render({ parts: ["header"] }));
		// An agent made or deleted, or the season's qualities changing, redraws the Agents panel. A change to an
		// agent, or to their items and effects (their weapons, armor, Subplots and conditions), redraws it only if
		// it changes what their row shows: an ammo count or a round's tick doesn't. Changes come in bursts (a gear
		// package, a session start), so they're weighed once each burst is over, when every agent is prepared again.
		// The Action dice page is weighed the same way after any actor's change (an NPC's goal dice too), the GC's
		// dice and the conflicts', and redrawn only if what it shows has changed. Out of sight it isn't weighed at all,
		// only marked, and catches up when the GC turns to it (changeTab). An NPC's change touches nothing on the main page.
		let all = false;
		let threatMoved = false;
		const changed = new Set();
		const render = foundry.utils.debounce(() => {
			// The Threat Level moves with the GC's adjustment, players logging in and out, and agents' levels.
			const shows = all || (threatMoved && JSON.stringify(toolkitThreatContext()) !== this.#drawnThreat) || [...changed].some((id) => {
				const actor = game.actors.get(id);
				return actor && JSON.stringify(agentRow(actor)) !== this.#drawnRows.get(id);
			});
			all = false;
			threatMoved = false;
			changed.clear();
			const diceShowing = this.tabGroups.primary === "dice";
			if (!diceShowing) this.#diceStale = true;
			const parts = [shows ? "main" : "", diceShowing && this.#diceChanged() ? "dice" : ""].filter(Boolean);
			if (parts.length && this.rendered) this.render({ parts });
		}, 50);
		const redrawAll = (actor) => {
			if (!actor || actor.type === "agent") all = true;
			render();
		};
		const redraw = (actor) => {
			if (actor?.type === "agent") {
				changed.add(actor.id);
				threatMoved = true;
			}
			render();
		};
		const redrawThreat = () => {
			threatMoved = true;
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
		// A player logging in or out changes who the team's default Threat Level counts (module/actions/threat-level.js).
		for (const event of [`${SYSTEM_ID}.gcActionDice`, CONFLICT_HOOK, "userConnected"]) this.#agentHooks.push([event, Hooks.on(event, redrawThreat)]);
	}

	/** Move the mission's Threat Level by one of Table 7.5's steps, after showing what it changes (p425). */
	static async #onAdjustThreat(_event, target) {
		await adjustThreatLevel(Number(target.dataset.adjustment));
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
}
