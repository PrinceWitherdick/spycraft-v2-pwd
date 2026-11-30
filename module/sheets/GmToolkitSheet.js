import { createBriefing, onBriefingPage, onJournalChange, openBriefingPage, openTransmitDialog, previewBriefing, setBriefingShown } from "../actions/briefing.js";
import { adjustThreatLevel } from "../actions/threat-adjust.js";
import { CampaignSetupApp } from "../apps/CampaignSetupApp.js";
import { ConflictTracker } from "../apps/ConflictTracker.js";
import { CrossroadsApp } from "../apps/CrossroadsApp.js";
import { GcDicePanel } from "../apps/GcDicePanel.js";
import { IntelPhaseApp } from "../apps/IntelPhaseApp.js";
import { RollRequestApp } from "../apps/RollRequestApp.js";
import { applyOpsMotion, bootOps, flashOps } from "../apps/ops/motion.js";
import { RedrawIfChanged } from "../apps/redraw-if-changed.js";
import { playCue } from "../audio/synth.js";
import { t } from "../i18n.js";
import { openRulebookOrSetup } from "../rulebook/RulebookSetup.js";
import { hasRulebook } from "../rulebook/store.js";
import { FILE_FILTERS } from "../rules/intel-files.js";
import { BOOK_TEXT_HOOK, CAMPAIGN_HOOK, CONFLICT_HOOK, INTEL_FILES_HOOK, RULEBOOK_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { RailSheetMixin, watchWidth } from "./actor-sheets.js";
import { SETTINGS_TAB_ENTRY, SETTINGS_TAB_PART, SettingsTabMixin } from "./settings-tab.js";
import { drainLevel, recoverLevel } from "../actions/drain.js";
import { agentRow, toolkitAgentsContext } from "./toolkit-agents.js";
import { CAMPAIGN_PANEL_SETTINGS, toolkitCampaignContext } from "./toolkit-campaign.js";
import { toolkitConflictsContext } from "./toolkit-conflicts.js";
import { diagramLink } from "../importer/book-art.js";
import { DIAGRAM_KEYS } from "../rules/book-art.js";
import { toolkitDiceContext } from "./toolkit-dice.js";
import { toolkitIntelContext } from "./toolkit-intel.js";
import { toolkitThreatContext } from "./toolkit-threat.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * The briefing a control on the Intel files page belongs to.
 * @param {HTMLElement} target
 * @returns {Promise<JournalEntryPage|null>}
 */
const briefingOf = (target) => fromUuid(target.closest("[data-file]")?.dataset.file ?? "");

/**
 * The Intel files page as it's compared, to tell whether a change shows: without the drawers shut and the folder laid
 * open, which the GC changes in place.
 * @param {object} intel The page's context.
 * @returns {string}
 */
const intelSignature = (intel) => JSON.stringify(intel, (key, value) => (key === "closed" || key === "open" ? undefined : value));

/**
 * Put every Agents card's attributes on its name's line, or every card's under its name: beside the names only when
 * each card has room, so the cards never mix the two. Each head is measured laid out in one line at its natural width.
 * @param {HTMLElement} list The Agents list.
 */
function fitAgentHeads(list) {
	const heads = [...list.querySelectorAll(".spycraft-gm-toolkit__agent-head")];
	if (!heads.length || !list.clientWidth) return;
	list.classList.add("is-measuring");
	const fits = heads.every((head) => head.getBoundingClientRect().width <= head.parentElement.clientWidth);
	list.classList.remove("is-measuring");
	list.classList.toggle("is-inline", fits);
}

/**
 * The agent whose row in the Agents panel a button is on.
 * @param {HTMLElement} target
 * @returns {Actor|undefined}
 */
const agentOf = (target) => game.actors.get(target.closest("[data-agent-id]")?.dataset.agentId);

/**
 * The GM Toolkit's sheet (module/actions/gm-toolkit.js), after Stonetop's GM
 * Toolkit: a banner with the toolkit's name and, at its far end, the grey book
 * that opens the GM's copy of the rulebook, and pages picked from the tab rail
 * off the window's right edge. The main page holds the Campaign panel: the Campaign Setup window's names, the
 * starting level, the initiative rules and the season's qualities, with a button to change them
 * (module/sheets/toolkit-campaign.js); the mission's Threat Level and Table 7.5's steps to move it
 * (module/sheets/toolkit-threat.js, module/actions/threat-adjust.js), the Dramatic Conflicts: a chip per type that
 * starts one and the running conflicts, each opening the tracker (module/sheets/toolkit-conflicts.js,
 * module/apps/conflict-start.js), and lists the world's agents with
 * the Crossroads Titles the GC awards them (module/sheets/toolkit-agents.js),
 * and asks them for rolls (module/apps/RollRequestApp.js); the Action dice page lists every place action dice are
 * kept and what each holds now (module/sheets/toolkit-dice.js); the Intel files page keeps the GC's briefings as folders
 * in a filing cabinet, with whether each has been shown and who has read it (module/sheets/toolkit-intel.js); the
 * Settings page holds the world's and the GM's own settings. Only GMs open it.
 */
export class GmToolkitSheet extends RailSheetMixin(SettingsTabMixin(RedrawIfChanged(HandlebarsApplicationMixin(ActorSheetV2)))) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-rail-sheet", "spycraft-gm-toolkit"],
		position: { width: 820, height: 660 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			// With no copy yet, the book sets one up rather than doing nothing.
			openRulebook: () => openRulebookOrSetup(),
			// The Campaign panel's button: the Campaign Setup window, which opens the campaign qualities in turn.
			openCampaignSetup: () => CampaignSetupApp.open(),
			openAgent: GmToolkitSheet.#onOpenAgent,
			crossroads: GmToolkitSheet.#onCrossroads,
			requestRoll: GmToolkitSheet.#onRequestRoll,
			drainLevel: GmToolkitSheet.#onDrainLevel,
			recoverLevel: GmToolkitSheet.#onRecoverLevel,
			openDicePanel: () => GcDicePanel.open(),
			// The Intel Phase window: briefings, the mission bundle and the team's gear (M127).
			openIntelPhase: () => IntelPhaseApp.open(),
			adjustThreat: GmToolkitSheet.#onAdjustThreat,
			// The Dramatic Conflicts panel (module/sheets/toolkit-conflicts.js).
			newConflict: GmToolkitSheet.#onNewConflict,
			showConflict: (_event, target) => ConflictTracker.show(target.dataset.conflictId),
			openConflicts: () => ConflictTracker.open(),
			// The book's diagrams (module/importer/book-art.js).
			// The Intel files page (module/sheets/toolkit-intel.js).
			toggleDrawer: GmToolkitSheet.#onToggleDrawer,
			openFile: GmToolkitSheet.#onOpenFile,
			setIntelFilter: GmToolkitSheet.#onSetIntelFilter,
			newBriefing: () => createBriefing(),
			// Show the GC a briefing as the players will see it; ask who it goes to, then send it; open its page.
			previewBriefing: onBriefingPage(briefingOf, previewBriefing),
			transmitBriefing: onBriefingPage(briefingOf, async (page) => {
				if (await openTransmitDialog(page)) playCue("chirp");
			}),
			openBriefingPage: onBriefingPage(briefingOf, openBriefingPage)
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/gm-toolkit/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		main: { template: templatePath("actor/gm-toolkit/main.hbs"), scrollable: [""] },
		dice: { template: templatePath("actor/gm-toolkit/dice.hbs"), scrollable: [""] },
		intel: { template: templatePath("actor/gm-toolkit/intel.hbs"), scrollable: [""] },
		settings: SETTINGS_TAB_PART
	};

	static TABS = {
		primary: {
			initial: "main",
			tabs: [
				{ id: "main", icon: "fa-solid fa-clipboard-list", label: "spycraft.gmToolkit.tabs.main" },
				{ id: "dice", icon: "fa-solid fa-dice", label: "spycraft.gmToolkit.tabs.dice" },
				{ id: "intel", icon: "fa-solid fa-folder-open", label: "spycraft.gmToolkit.tabs.intel" },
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

	/** @type {string} The Threat Level panel's context as last drawn, to tell whether a change shows. */
	#drawnThreat = "";

	/** @type {string} The Dramatic Conflicts panel's context as last drawn, to tell whether a change shows. */
	#drawnConflicts = "";

	/** @type {string} The Campaign panel's context as last drawn, to tell whether a change shows. */
	#drawnCampaign = "";

	/** What the GC has open on the Intel files page: the drawers shut, the folder laid open, and the filter. */
	#intelView = { closed: new Set(), file: "", filter: FILE_FILTERS[0] };

	/**
	 * The pages redrawn only while in sight and only if what they show has changed (RedrawIfChanged): those that
	 * something changed for while out of sight, to catch up when the GC turns to them (changeTab).
	 * @type {Set<"dice"|"intel">}
	 */
	#stale = new Set();

	/** @type {string} The briefing just marked shown, whose stamp is struck when the page next draws. */
	#struck = "";

	/** @type {(() => void)|null} Stops listening to the Journal. */
	#journalOff = null;

	/** @type {ResizeObserver|null} Watches the Agents list's width, to set its cards' attributes beside or under the names. */
	#agentsFit = null;

	/** @type {HTMLElement|null} The Agents list #agentsFit watches. */
	#agentsList = null;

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
			context.campaign = toolkitCampaignContext();
			this.#drawnCampaign = JSON.stringify(context.campaign);
			context.agents = toolkitAgentsContext();
			this.#drawnRows = new Map(context.agents.rows.map((row) => [row.id, JSON.stringify(row)]));
			context.threat = toolkitThreatContext();
			this.#drawnThreat = JSON.stringify(context.threat);
			context.conflicts = toolkitConflictsContext();
			this.#drawnConflicts = JSON.stringify(context.conflicts);
			// The book's diagrams this GC can open, in the book's order.
			context.diagrams = (await Promise.all(DIAGRAM_KEYS.map((key) => diagramLink(key)))).filter(Boolean);
		}
		if (partId === "dice") this._signPart(partId, context.dice = toolkitDiceContext());
		if (partId === "intel") this._signPart(partId, intelSignature(context.intel = toolkitIntelContext(this.#intelView)));
		this.#stale.delete(partId);
		return context;
	}

	/**
	 * Whether a page redrawn only in sight is in sight, to be redrawn if what it shows changed. Out of sight it isn't
	 * weighed, only marked, and catches up when the GC turns to it (changeTab).
	 * @param {"dice"|"intel"} part
	 * @returns {boolean}
	 */
	#inSight(part) {
		if (this.tabGroups.primary === part) return true;
		this.#stale.add(part);
		return false;
	}

	/** @returns {HTMLElement|null} The Intel files page. */
	get #intelPage() {
		return this.element?.querySelector(".spycraft-intel-files") ?? null;
	}

	/** Redraw the Intel files page if what it shows has changed; out of sight, it's only marked to catch up. */
	#redrawIntel = foundry.utils.debounce(() => {
		if (this.rendered && this.#inSight("intel")) this.render({ parts: ["intel"], ifChanged: true });
	}, 50);

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// The Agents list is weighed as drawn, and again whenever its width changes (the window resized, its tab shown).
		// A render that left the main page as it was keeps the list, and its watcher.
		const list = this.element.querySelector(".spycraft-gm-toolkit__agent-list");
		if (list !== this.#agentsList) {
			this.#agentsFit?.disconnect();
			this.#agentsList = list;
			this.#agentsFit = list ? watchWidth(list, () => fitAgentHeads(list), { now: true, defer: true }) : null;
		}
		const page = this.#intelPage;
		applyOpsMotion(page);
		// The stamp of a briefing the GC just marked shown is struck as it's drawn.
		if (this.#struck && page) {
			const stamp = [...page.querySelectorAll("[data-file]")].find((file) => file.dataset.file === this.#struck)?.querySelector(".spycraft-file__stamp");
			this.#struck = "";
			if (stamp) {
				flashOps(stamp, "spycraft-file__stamp--struck", 450);
				playCue("thump");
			}
		}
	}

	/**
	 * Turning to the Action dice or Intel files page brings it up to date with what changed while it was out of sight.
	 * @override
	 */
	changeTab(tab, group, options) {
		const from = this.tabGroups[group];
		super.changeTab(tab, group, options);
		if (group !== "primary") return;
		// The cabinet powers up each time the GC turns to it.
		if (tab === "intel" && from !== "intel") bootOps(this.#intelPage, ".spycraft-intel-files__head, .spycraft-drawer");
		if (this.#stale.has(tab)) this.render({ parts: [tab], ifChanged: true });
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
		let conflictsMoved = false;
		let campaignMoved = false;
		const changed = new Set();
		const render = foundry.utils.debounce(() => {
			// The Threat Level moves with the GC's adjustment, players logging in and out, and agents' levels.
			// A conflict's change redraws the Dramatic Conflicts panel only if its row does: a pick or a prompt doesn't.
			const shows = all || (threatMoved && JSON.stringify(toolkitThreatContext()) !== this.#drawnThreat)
				|| (conflictsMoved && JSON.stringify(toolkitConflictsContext()) !== this.#drawnConflicts)
				|| (campaignMoved && JSON.stringify(toolkitCampaignContext()) !== this.#drawnCampaign) || [...changed].some((id) => {
				const actor = game.actors.get(id);
				return actor && JSON.stringify(agentRow(actor)) !== this.#drawnRows.get(id);
			});
			all = false;
			threatMoved = false;
			conflictsMoved = false;
			campaignMoved = false;
			changed.clear();
			const parts = [shows ? "main" : "", this.rendered && this.#inSight("dice") ? "dice" : ""].filter(Boolean);
			if (parts.length && this.rendered) this.render({ parts, ifChanged: true });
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
		// The main page's Diagrams row follows the book's imported pictures and whether the world keeps the rulebook.
		for (const event of [BOOK_TEXT_HOOK, RULEBOOK_HOOK]) this.#agentHooks.push([event, Hooks.on(event, () => redrawAll(null))]);
		// The Campaign panel shows the Campaign Setup window's names, the starting level, the initiative rules and the
		// season's qualities, from wherever they're changed (the window, the Settings page, Foundry's settings window).
		const redrawCampaign = (setting) => {
			if (!CAMPAIGN_PANEL_SETTINGS.includes(setting?.key)) return;
			campaignMoved = true;
			render();
		};
		for (const event of ["createSetting", "updateSetting"]) this.#agentHooks.push([event, Hooks.on(event, redrawCampaign)]);
		// A player logging in or out changes who the team's default Threat Level counts (module/actions/threat-level.js).
		for (const event of [`${SYSTEM_ID}.gcActionDice`, "userConnected"]) this.#agentHooks.push([event, Hooks.on(event, redrawThreat)]);
		// A conflict started, moved on or ended may change the Threat Level's dice and the Dramatic Conflicts panel.
		this.#agentHooks.push([CONFLICT_HOOK, Hooks.on(CONFLICT_HOOK, () => {
			conflictsMoved = true;
			redrawThreat();
		})]);
		// The Intel files page shows the briefing pages, what's kept about each, and which players are logged in.
		for (const event of [INTEL_FILES_HOOK, "userConnected"]) this.#agentHooks.push([event, Hooks.on(event, () => this.#redrawIntel())]);
		this.#journalOff = onJournalChange(() => this.#redrawIntel());
		// On the window, which lasts across renders: the tick that marks a briefing shown.
		this.element.addEventListener("change", (event) => {
			const box = event.target.closest?.("[data-shown]");
			if (!box) return;
			// It isn't one of the toolkit's own fields.
			event.stopPropagation();
			this.#onMarkShown(box);
		});
	}

	/**
	 * Mark a briefing shown, or not, from its folder's tick.
	 * @param {HTMLInputElement} box
	 */
	async #onMarkShown(box) {
		const page = await fromUuid(box.dataset.shown);
		if (!page) return;
		if (box.checked) this.#struck = page.uuid;
		await setBriefingShown(page, box.checked);
	}

	/** Slide a drawer open or shut, in place. @this {GmToolkitSheet} */
	static #onToggleDrawer(_event, target) {
		const drawer = target.closest("[data-drawer]");
		if (!drawer) return;
		const closed = drawer.classList.toggle("spycraft-drawer--closed");
		target.setAttribute("aria-expanded", String(!closed));
		if (closed) this.#intelView.closed.add(drawer.dataset.drawer);
		else this.#intelView.closed.delete(drawer.dataset.drawer);
		playCue("swish");
	}

	/** Lay a folder open, or close the one that's open, in place. One lies open at a time. @this {GmToolkitSheet} */
	static #onOpenFile(_event, target) {
		const file = target.closest("[data-file]");
		if (!file) return;
		const opening = !file.classList.contains("spycraft-file--open");
		for (const other of this.#intelPage?.querySelectorAll(".spycraft-file--open") ?? []) {
			other.classList.remove("spycraft-file--open");
			other.querySelector(".spycraft-file__tab")?.setAttribute("aria-expanded", "false");
		}
		file.classList.toggle("spycraft-file--open", opening);
		target.setAttribute("aria-expanded", String(opening));
		this.#intelView.file = opening ? file.dataset.file : "";
		playCue("swish", { volume: 0.6 });
	}

	/** Show every briefing, those not yet shown, or those shown. @this {GmToolkitSheet} */
	static #onSetIntelFilter(_event, target) {
		if (!FILE_FILTERS.includes(target.dataset.filter)) return;
		this.#intelView.filter = target.dataset.filter;
		playCue("key");
		return this.render({ parts: ["intel"] });
	}

	/**
	 * Open the New Conflict dialog (module/apps/conflict-start.js) on a chip's type, then the tracker on the conflict it
	 * starts, settling it the quick way if the GC ticked that (ConflictTracker.startNew).
	 */
	static async #onNewConflict(_event, target) {
		await ConflictTracker.startNew({ type: target.dataset.type });
	}

	/** Move the mission's Threat Level by one of Table 7.5's steps, after showing what it changes (p425). */
	static async #onAdjustThreat(_event, target) {
		await adjustThreatLevel(Number(target.dataset.adjustment));
	}

	/** Open an agent's sheet from the Agents panel. */
	static #onOpenAgent(_event, target) {
		agentOf(target)?.sheet.render(true);
	}

	/** Open the window that awards an agent's Crossroads Title (module/apps/CrossroadsApp.js). */
	static #onCrossroads(_event, target) {
		const agent = agentOf(target);
		if (agent) CrossroadsApp.open(agent);
	}

	/**
	 * Ask for a roll (module/apps/RollRequestApp.js): from an agent's row, of that agent; from the page's
	 * button, of the agents whose players are logged in.
	 */
	static #onRequestRoll(_event, target) {
		const agent = agentOf(target);
		RollRequestApp.open(agent ? { agents: [agent] } : {});
	}

	/** Drain an agent of their latest Career Level (p342; module/actions/drain.js). */
	static async #onDrainLevel(_event, target) {
		const agent = agentOf(target);
		if (agent) await drainLevel(agent);
	}

	/** Give an agent back the latest level drained from them (p343). */
	static async #onRecoverLevel(_event, target) {
		const agent = agentOf(target);
		if (agent) await recoverLevel(agent);
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#agentsFit?.disconnect();
		this.#agentsFit = null;
		this.#agentsList = null;
		if (this.#rulebookHook !== null) Hooks.off(RULEBOOK_HOOK, this.#rulebookHook);
		this.#rulebookHook = null;
		for (const [event, id] of this.#agentHooks) Hooks.off(event, id);
		this.#agentHooks = [];
		this.#journalOff?.();
		this.#journalOff = null;
	}
}
