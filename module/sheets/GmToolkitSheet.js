import { createBriefing, onBriefingPage, onJournalChange, openBriefingPage, openTransmitDialog, previewBriefing, setBriefingShown } from "../actions/briefing.js";
import { adjustThreatLevel } from "../actions/threat-adjust.js";
import { setBannedFeats, setCampaignBan } from "../actions/campaign-bans.js";
import { setCampaignName } from "../actions/campaign-setup.js";
import { setSeasonYear } from "../actions/campaign.js";
import { currentRun } from "../actions/tutorial.js";
import { CampaignQualitiesApp } from "../apps/CampaignQualitiesApp.js";
import { ConflictTracker } from "../apps/ConflictTracker.js";
import { IntelApp } from "../apps/IntelApp.js";
import { CrossroadsApp } from "../apps/CrossroadsApp.js";
import { DropPanelsMixin } from "../apps/drop-panel.js";
import { RollRequestApp } from "../apps/RollRequestApp.js";
import { applyOpsMotion, bootOps, flashOps } from "../apps/ops/motion.js";
import { RedrawIfChanged } from "../apps/redraw-if-changed.js";
import { playCue } from "../audio/synth.js";
import { parseDc, t } from "../i18n.js";
import { openRulebookOrSetup } from "../rulebook/RulebookSetup.js";
import { hasRulebook } from "../rulebook/store.js";
import { FILE_FILTERS } from "../rules/intel-files.js";
import { BOOK_TEXT_HOOK, CAMPAIGN_HOOK, CONFLICT_HOOK, INTEL_FILES_HOOK, MISSION_HOOK, RULEBOOK_HOOK, TUTORIAL_RUN_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { RailSheetMixin, watchWidth } from "./actor-sheets.js";
import { SETTINGS_TAB_ENTRY, SETTINGS_TAB_PART, SettingsTabMixin, saveOrWarn } from "./settings-tab.js";
import { toolkitAgentsContext } from "./toolkit-agents.js";
import { CAMPAIGN_PANEL_SETTINGS, toolkitCampaignContext } from "./toolkit-campaign.js";
import { toolkitConflictsContext } from "./toolkit-conflicts.js";
import { diagramLink, pictureRatio } from "../importer/book-art.js";
import { bookTable } from "../importer/book-text.js";
import { pickConflictType } from "../apps/conflict-picker.js";
import { DIAGRAM_KEYS } from "../rules/book-art.js";
import { DICE_ACTIONS, agentOf, forAgent, toolkitDiceContext } from "./toolkit-dice.js";
import { toolkitIntelContext } from "./toolkit-intel.js";
import { MISSION_ACTIONS, onMissionToggle, toolkitMissionContext } from "./toolkit-mission.js";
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
 * The GM Toolkit's sheet (module/actions/gm-toolkit.js), after Stonetop's GM
 * Toolkit: a banner with the toolkit's name and, at its far end, the mission's Threat Level, which drops a panel with
 * Table 7.5's steps to move it (module/sheets/toolkit-threat.js, module/actions/threat-adjust.js), the grey book
 * that opens the GM's copy of the rulebook and the bullhorn that asks for a roll (module/apps/RollRequestApp.js), and
 * pages picked from the tab rail off the window's right edge:
 * - Agents: the world's agents, with the Crossroads Titles the GC awards them (module/sheets/toolkit-agents.js).
 * - Conflicts: Create Dramatic Conflict, which asks the type from a window of cards (module/apps/conflict-picker.js),
 *   and the running conflicts, each opening the tracker (module/sheets/toolkit-conflicts.js,
 *   module/apps/conflict-start.js), and the book's diagrams.
 * - Action dice: every place action dice are kept and what each holds now, with the GC's controls over the GC's pool and
 *   the agents' (module/sheets/toolkit-dice.js).
 * - Mission: the GC's tools for the mission and the scene: the Caliber, the Intel Phase, a dramatic scene, the scene's
 *   end and the rest (module/sheets/toolkit-mission.js). This page and the dice page's controls were the Action Dice
 *   window until M202.
 * - Intel files: the GC's briefings as folders in a filing cabinet, with whether each has been shown and who has read it
 *   (module/sheets/toolkit-intel.js).
 * - Campaign: the agents' Organization, the campaign's name, the starting level and the initiative rules, written as
 *   they're changed, and the season's qualities, with a button that chooses them (module/sheets/toolkit-campaign.js).
 * - Settings: the world's and the GM's own settings.
 * Only GMs open it. A banner redrawn while its Threat Level panel is open (a player logging in moves the level) leaves
 * it open (DropPanelsMixin).
 */
export class GmToolkitSheet extends RailSheetMixin(SettingsTabMixin(DropPanelsMixin(RedrawIfChanged(HandlebarsApplicationMixin(ActorSheetV2))))) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-rail-sheet", "spycraft-gm-toolkit"],
		position: { width: 820, height: 660 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			// With no copy yet, the book sets one up rather than doing nothing.
			openRulebook: () => openRulebookOrSetup(),
			// The Campaign page's window that chooses the season's qualities.
			openQualities: () => CampaignQualitiesApp.open(),
			// Open an agent's sheet from the Agents page.
			openAgent: forAgent((agent) => {
				agent.sheet.render(true);
			}),
			// Open the window that awards an agent's Crossroads Title (module/apps/CrossroadsApp.js).
			crossroads: forAgent((agent) => CrossroadsApp.open(agent)),
			requestRoll: GmToolkitSheet.#onRequestRoll,
			// The Action dice page's controls (module/sheets/toolkit-dice.js).
			...DICE_ACTIONS,
			// The Mission page's tools, the Intel Phase window's among them (module/sheets/toolkit-mission.js).
			...MISSION_ACTIONS,
			adjustThreat: GmToolkitSheet.#onAdjustThreat,
			// The Conflicts page (module/sheets/toolkit-conflicts.js).
			createConflict: GmToolkitSheet.#onCreateConflict,
			showConflict: (_event, target) => ConflictTracker.show(target.dataset.conflictId),
			openConflicts: () => ConflictTracker.open(),
			// The Intel files page (module/sheets/toolkit-intel.js).
			toggleDrawer: GmToolkitSheet.#onToggleDrawer,
			openFile: GmToolkitSheet.#onOpenFile,
			setIntelFilter: GmToolkitSheet.#onSetIntelFilter,
			// The Intel window, beside the briefings (F-048).
			openIntel: () => IntelApp.open(),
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
		agents: { template: templatePath("actor/gm-toolkit/agents.hbs"), scrollable: [""] },
		conflicts: { template: templatePath("actor/gm-toolkit/conflicts.hbs"), scrollable: [""] },
		dice: { template: templatePath("actor/gm-toolkit/dice.hbs"), scrollable: [""] },
		mission: { template: templatePath("actor/gm-toolkit/mission.hbs"), scrollable: [""] },
		intel: { template: templatePath("actor/gm-toolkit/intel.hbs"), scrollable: [""] },
		campaign: { template: templatePath("actor/gm-toolkit/campaign.hbs"), scrollable: [""] },
		settings: SETTINGS_TAB_PART
	};

	static TABS = {
		primary: {
			initial: "agents",
			tabs: [
				{ id: "agents", icon: "fa-solid fa-user-secret", label: "spycraft.gmToolkit.tabs.agents" },
				{ id: "conflicts", icon: "fa-solid fa-chess-knight", label: "spycraft.gmToolkit.tabs.conflicts" },
				{ id: "dice", icon: "fa-solid fa-dice", label: "spycraft.gmToolkit.tabs.dice" },
				{ id: "mission", icon: "fa-solid fa-briefcase", label: "spycraft.gmToolkit.tabs.mission" },
				{ id: "intel", icon: "fa-solid fa-folder-open", label: "spycraft.gmToolkit.tabs.intel" },
				{ id: "campaign", icon: "fa-solid fa-flag", label: "spycraft.gmToolkit.tabs.campaign" },
				SETTINGS_TAB_ENTRY
			]
		}
	};

	/** @type {[string, number][]} The hooks that redraw the banner and the pages, by event. */
	#hooks = [];

	/** What the GC has open on the Intel files page: the drawers shut, the folder laid open, and the filter. */
	#intelView = { closed: new Set(), file: "", filter: FILE_FILTERS[0] };

	/**
	 * The pages redrawn only while in sight and only if what they show has changed (RedrawIfChanged): those that
	 * something changed for while out of sight, to catch up when the GC turns to them (changeTab).
	 * @type {Set<string>}
	 */
	#stale = new Set();

	/**
	 * @type {number} The die size the GC last picked to roll on the Action dice page, kept through its redraws. 0 until
	 * they pick one, which the page draws as the standard die.
	 */
	#gcDie = 0;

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
			rootId: this.id,
			// A world with no copy yet draws the book dimmed, and it opens the setup instead.
			rulebook: { have, tooltip: t(have ? "spycraft.gmToolkit.rulebook" : "spycraft.gmToolkit.rulebookSetup") }
		});
	}

	/**
	 * Each page's own context, so a redraw of the banner alone builds none of them, and each part signed with what it
	 * shows, to be drawn again only when that changes (RedrawIfChanged).
	 * @override
	 */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		if (partId === "header") {
			context.threat = toolkitThreatContext();
			this._signPart(partId, [context.threat, context.rulebook, this.actor.name]);
		}
		if (partId === "agents") this._signPart(partId, context.agents = toolkitAgentsContext());
		if (partId === "conflicts") {
			context.conflicts = toolkitConflictsContext();
			// The book's diagrams this GC can open, in the book's order, each with its picture's shape, so the cells' rows show
			// every one whole (styles/sheet-extras.css); an icon's cell is 3:4.
			context.diagrams = (await Promise.all(DIAGRAM_KEYS.map(async (key) => {
				const cell = await diagramLink(key);
				if (cell) cell.ratio = (await pictureRatio(cell.art)) ?? 0.75;
				return cell;
			}))).filter(Boolean);
			this._signPart(partId, [context.conflicts, context.diagrams]);
		}
		if (partId === "dice") this._signPart(partId, context.dice = toolkitDiceContext(this.#gcDie));
		if (partId === "mission") this._signPart(partId, context.mission = toolkitMissionContext());
		if (partId === "intel") this._signPart(partId, intelSignature(context.intel = toolkitIntelContext(this.#intelView)));
		if (partId === "campaign") this._signPart(partId, context.campaign = toolkitCampaignContext((await bookTable("qualities")) ?? {}));
		this.#stale.delete(partId);
		return context;
	}

	/**
	 * Whether a page redrawn only in sight is in sight, to be redrawn if what it shows changed. Out of sight it isn't
	 * weighed, only marked, and catches up when the GC turns to it (changeTab).
	 * @param {string} part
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

	/** @type {Set<string>} The parts waiting to be weighed once the burst of changes under way is over. */
	#waiting = new Set();

	/**
	 * Redraw parts if what they show has changed: the banner, and the page in sight. A page out of sight is only marked to
	 * catch up. Changes come in bursts (a gear package, a session start), so they're weighed once each burst is over, when
	 * every agent is prepared again.
	 * @param {...string} parts
	 */
	#redraw(...parts) {
		for (const part of parts) this.#waiting.add(part);
		this.#weigh();
	}

	#weigh = foundry.utils.debounce(() => {
		const parts = [...this.#waiting];
		this.#waiting.clear();
		if (!this.rendered) return;
		// A page the GC is typing on keeps its fields: a redraw would put them back to what's stored, and the field
		// before (the Campaign page's Organization) saves as they move on to the next.
		const typing = this.#typingIn(document.activeElement);
		const shown = parts.filter((part) => {
			if (part !== typing) return part === "header" || this.#inSight(part);
			this.#held.add(part);
			return false;
		});
		if (shown.length) this.render({ parts: shown, ifChanged: true });
	}, 50);

	/** @type {Set<string>} The pages held back from a redraw while the GC types on them, redrawn when they move off. */
	#held = new Set();

	/**
	 * The page holding a text field, which a redraw would put back to its stored value while the GC types in it.
	 * @param {EventTarget|null} field
	 * @returns {string|null}
	 */
	#typingIn(field) {
		if (!(field instanceof HTMLElement) || !this.element?.contains(field)) return null;
		if (!field.matches("textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit])")) return null;
		return field.closest("[data-application-part]")?.dataset.applicationPart ?? null;
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// The Agents list is weighed as drawn, and again whenever its width changes (the window resized, its tab shown).
		// A render that left the Agents page as it was keeps the list, and its watcher.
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
	 * Turning to a page brings it up to date with what changed while it was out of sight.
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
		const on = (event, handler) => this.#hooks.push([event, Hooks.on(event, handler)]);
		// An agent, or one of their items or effects (their weapons, armor, Subplots and conditions), changes their card,
		// their dice and, by their level, the team's default Threat Level. An NPC's goal dice are on the Action dice page.
		const redrawActor = (actor) => this.#redraw("dice", ...(actor?.type === "agent" ? ["header", "agents"] : []));
		for (const change of ["create", "update", "delete"]) {
			on(`${change}Actor`, redrawActor);
			for (const type of ["Item", "ActiveEffect"]) {
				on(`${change}${type}`, (document) => {
					const actor = document.parent instanceof Actor ? document.parent : document.parent?.parent;
					if (actor instanceof Actor) redrawActor(actor);
				});
			}
		}
		// The season's qualities say what a Threat Level's step pays and whether Titles give anything; the Mission page lists
		// those in play, and the Action dice page offers black and white's exemplary die.
		on(CAMPAIGN_HOOK, () => this.#redraw("header", "agents", "dice", "mission", "campaign"));
		// The mission's ledger holds whether its Intel Phase is on.
		on(MISSION_HOOK, () => this.#redraw("mission"));
		// The banner's book and the Conflicts page's diagrams follow the world's rulebook and the book's imported pictures,
		// and the Campaign page's quality tooltips the imported text.
		for (const event of [BOOK_TEXT_HOOK, RULEBOOK_HOOK]) on(event, () => this.#redraw("header", "conflicts", "campaign"));
		// The Campaign page shows the Campaign Setup window's names, the starting level, the initiative rules and the
		// season's qualities, from wherever they're changed (the window, the Settings page, Foundry's settings window).
		for (const event of ["createSetting", "updateSetting"]) {
			on(event, (setting) => {
				if (CAMPAIGN_PANEL_SETTINGS.includes(setting?.key)) this.#redraw("campaign");
			});
		}
		// The GC's pool, the Caliber, a dramatic scene and the GC's adjustment, which moves the Threat Level and so the
		// agents' starting dice (module/settings.js).
		on(`${SYSTEM_ID}.gcActionDice`, () => this.#redraw("header", "dice", "mission"));
		// A player logging in or out changes who the team's default Threat Level counts (module/actions/threat-level.js), and
		// which players the Intel files page lists.
		on("userConnected", () => this.#redraw("header", "dice", "intel"));
		// A conflict started, moved on or ended: its row, its sides' dice, and what those do to the Threat Level.
		on(CONFLICT_HOOK, () => this.#redraw("header", "conflicts", "dice"));
		// The Intel files page shows the briefing pages, and what's kept about each.
		on(INTEL_FILES_HOOK, () => this.#redraw("intel"));
		// The Mission page's tutorial buttons are others while there's a run. Its record is written at every step besides.
		let running = Boolean(currentRun());
		on(TUTORIAL_RUN_HOOK, () => {
			if (running === Boolean(currentRun())) return;
			running = !running;
			this.#redraw("mission");
		});
		this.#journalOff = onJournalChange(() => this.#redraw("intel"));
		// On the window, which lasts across renders. A page held back while the GC typed on it catches up once they move
		// off its text fields.
		this.element.addEventListener("focusout", (event) => {
			if (!this.#held.size) return;
			const next = this.#typingIn(event.relatedTarget);
			const parts = [...this.#held].filter((part) => part !== next);
			for (const part of parts) this.#held.delete(part);
			if (parts.length) this.#redraw(...parts);
		});
		// The tick that marks a briefing shown.
		this.element.addEventListener("change", (event) => {
			const box = event.target.closest?.("[data-shown]");
			if (!box) return;
			// It isn't one of the toolkit's own fields.
			event.stopPropagation();
			this.#onMarkShown(box);
		});
	}

	/**
	 * The Campaign page's names are written as they're changed, a ready-made Organization picked from its list too, the
	 * Mission page's dramatic scene tick starts or ends one, and the Action dice page's die size is kept. None of them is sent
	 * to the Actor: they have no name, only a data attribute.
	 * @override
	 */
	_onChangeForm(formConfig, event) {
		const data = event.target?.dataset ?? {};
		// The Action dice page's die size, kept for its redraws, and the Mission page's dramatic scene tick.
		if ("gcDie" in data) {
			this.#gcDie = Number(event.target.value) || 0;
			return;
		}
		if (data.missionToggle) {
			onMissionToggle(event.target).catch((error) => console.error(error));
			return;
		}
		// What the campaign leaves out (p43, p67, p210): a class's or a feat tree's tick, and the feats named in their field.
		if (data.campaignBan) {
			saveOrWarn(setCampaignBan(data.campaignBan, event.target.value, event.target.checked));
			return;
		}
		if ("campaignBannedFeats" in data) {
			saveOrWarn(setBannedFeats(event.target.value));
			return;
		}
		const field = data.campaignName;
		// The historical quality's year, kept with the season's qualities in the campaign setting.
		const year = "campaignYear" in data;
		if (!field && !year) return super._onChangeForm(formConfig, event);
		saveOrWarn(year ? setSeasonYear(parseDc(event.target.value)) : setCampaignName(field, event.target.value));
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
	 * Ask which Dramatic Conflict to create (module/apps/conflict-picker.js), then open the New Conflict dialog on it and
	 * the tracker on the conflict it starts (ConflictTracker.startNew).
	 */
	static async #onCreateConflict() {
		const type = await pickConflictType(this);
		if (type) await ConflictTracker.startNew({ type });
	}

	/** Move the mission's Threat Level by one of Table 7.5's steps, after showing what it changes (p425). */
	static async #onAdjustThreat(_event, target) {
		// The panel is drawn over every window, so it makes way for the dialog.
		target.closest("[popover]")?.hidePopover();
		await adjustThreatLevel(Number(target.dataset.adjustment));
	}

	/**
	 * Ask for a roll (module/apps/RollRequestApp.js): from an agent's row, of that agent; from the page's
	 * button, of the agents whose players are logged in.
	 */
	static #onRequestRoll(_event, target) {
		const agent = agentOf(target);
		RollRequestApp.open(agent ? { agents: [agent] } : {});
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#agentsFit?.disconnect();
		this.#agentsFit = null;
		this.#agentsList = null;
		for (const [event, id] of this.#hooks) Hooks.off(event, id);
		this.#hooks = [];
		this.#journalOff?.();
		this.#journalOff = null;
	}
}
