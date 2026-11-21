import { activeAgents, missionThreatLevel, playerAgents } from "../actions/action-dice.js";
import { briefingPages, createBriefing, currentIntelFiles, onBriefingPage, onJournalChange, openTransmitDialog, playTransmission, previewBriefing, readTally, seenHere } from "../actions/briefing.js";
import { currentMission, currentReview, inIntelPhase } from "../actions/campaign.js";
import { confirm } from "../actions/check.js";
import { canSeeLocation, currentLocation, locationShown, openLocationEditor, openLocator, showLocation } from "../actions/locator.js";
import {
	addBundleEntry,
	addBundleItem,
	assignHolders,
	castVote,
	currentBoard,
	currentBundle,
	decideBundle,
	endIntelPhase,
	issueBundle,
	offerBundle,
	reclaimBundleEntry,
	removeBundleEntry,
	setObjectiveBriefed,
	setReady,
	startPlanningTimer,
	stopPlanningTimer,
	updateBundleEntry,
	withdrawBundle
} from "../actions/intel-phase.js";
import { playCue } from "../audio/synth.js";
import { CALIBERS } from "../config.js";
import { compareText, money, t } from "../i18n.js";
import { MISSION_SOURCES, mayDelayDetails } from "../rules/gear.js";
import { KEPT_SOURCE } from "../rules/long-term-gear.js";
import { nextUnshown } from "../rules/intel-files.js";
import { MAX_PLANNING_MINUTES, PLANNING_MINUTES, intelSteps, timerLeft, transmissionsFor } from "../rules/intel-phase.js";
import { briefedObjectives } from "../rules/mission.js";
import { formatCoordinates } from "../rules/globe.js";
import { locationLine } from "../rules/locator.js";
import { caliberNumeral } from "../rules/wealth.js";
import { wholeNumber } from "../rules/modifiers.js";
import { INTEL_FILES_HOOK, INTEL_PHASE_HOOK, MISSION_HOOK, SETTINGS, getSetting } from "../settings.js";
import { categoryLabel, categoryOptions } from "../sheets/gear-labels.js";
import { gearPicksContext } from "../sheets/gear-picks-context.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";
import { bundleContext } from "./intel-phase/bundle-context.js";
import { missionPickersOpen, openMissionPicker, refreshMissionPickers } from "./intel-phase/mission-gear-host.js";
import { applyOpsMotion, bootOps, decodeText, flashOps } from "./ops/motion.js";

/** How each step's chip is drawn, by where the agent stands with it. */
const STEP_CHIPS = Object.freeze({
	todo: "spycraft-ops__chip--muted",
	done: "spycraft-ops__chip--good",
	warn: "spycraft-ops__chip--amber",
	skip: "spycraft-ops__chip--muted spycraft-intel-step--skip"
});

/**
 * The planning countdown as it stands (p425), while the phase lasts.
 * @param {import("../rules/intel-phase.js").Board["timer"]} timer
 * @param {boolean} inPhase
 * @returns {(ReturnType<typeof timerLeft> & {label: string})|null} `label`: its digits, or that time's up.
 */
function countdownNow(timer, inPhase) {
	const left = inPhase ? timerLeft(timer, game.time.serverTime) : null;
	return left && { ...left, label: left.over ? t("spycraft.intelPhase.timer.up") : left.text };
}

/** @type {Intl.DateTimeFormat|null} Hours and minutes, made on first use: game.i18n isn't ready when modules load. */
let clock = null;

/** @param {number} at ms. @returns {string} The time of day, as this browser writes it. */
const timeOfDay = (at) => (clock ??= new Intl.DateTimeFormat(game.i18n.lang, { hour: "2-digit", minute: "2-digit" })).format(at);

/** @param {HTMLElement} target A control on a briefing's row. @returns {Promise<JournalEntryPage|null>} */
const briefingOf = (target) => fromUuid(target.dataset.uuid);

/**
 * The gear a control on an agent's card belongs to.
 * @param {HTMLElement} target
 * @returns {Item|null}
 */
function gearOf(target) {
	const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId ?? "");
	return actor?.items.get(target.closest("[data-item-id]")?.dataset.itemId ?? "") ?? null;
}

/**
 * A window action on the gear a control belongs to, with the gear actions (module/actions/gear.js) loaded.
 * @param {(item: Item, gear: object) => unknown} run
 */
const onGear = (run) => async (_event, target) => {
	const item = gearOf(target);
	if (item) return run(item, await import("../actions/gear.js"));
};

/**
 * The Intel Phase window (p219–221), open to the whole table, in the ops look (docs/design/ops-style.md):
 *  - the head: the mission, whether the phase is on, and the planning countdown (p425);
 *  - the mission's facts: its Caliber, Threat Level, time limit and gear restrictions, and the objectives the GC has
 *    told the team of;
 *  - where the mission is, once the GC has shown the team, with the globe that finds it (module/actions/locator.js);
 *  - the briefings sent to each player;
 *  - the mission bundle the GC builds and offers, with each agent's vote, which settles it once the team agrees (p219);
 *  - a card for every agent, with their steps through the phase in the book's order, the mission gear they've picked,
 *    and for its owner the Reserve and Common Items to fill in;
 *  - the GC's controls: the countdown, New Mission, and starting or ending the phase.
 * It opens for players when the phase starts or a bundle is offered.
 */
export class IntelPhaseApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-intel-phase`,
		// The ops look is dark in both of Foundry's themes (styles/ops.css).
		classes: ["spycraft", "spycraft-intel-phase", "spycraft-ops", "themed", "theme-dark"],
		tag: "section",
		window: { title: "spycraft.intelPhase.title", icon: "fa-solid fa-satellite-dish", resizable: true },
		position: { width: 940, height: 860 },
		actions: {
			play: IntelPhaseApp.#onPlay,
			transmit: onBriefingPage(briefingOf, openTransmitDialog),
			preview: onBriefingPage(briefingOf, previewBriefing),
			newBriefing: () => createBriefing(),
			openPage: onBriefingPage(briefingOf, (page) => page.parent?.sheet?.render({ force: true, pageId: page.id })),
			// The GC's Intel files, where every briefing is kept (the GC Toolkit's page).
			openIntelFiles: () => game.system.api.openGmToolkit("intel"),
			// The mission's place: the globe, the GC's form for it, and showing it to the team.
			viewLocation: () => openLocator({ animate: true }),
			editLocation: () => openLocationEditor(),
			showLocation: () => showLocation(),
			vote: IntelPhaseApp.#onVote,
			offer: () => offerBundle(),
			withdraw: IntelPhaseApp.#onWithdraw,
			decide: (_event, target) => decideBundle(target.dataset.status),
			issue: () => issueBundle(),
			assignHolders: () => assignHolders(),
			addBundlePick: IntelPhaseApp.#onAddBundlePick,
			addBundleCommon: IntelPhaseApp.#onAddBundleCommon,
			reclaim: (_event, target) => reclaimBundleEntry(target.dataset.id),
			removeEntry: (_event, target) => removeBundleEntry(target.dataset.id),
			openLedger: async () => (await import("./MissionLedger.js")).MissionLedger.open(),
			step: IntelPhaseApp.#onStep,
			pickGear: IntelPhaseApp.#onPickGear,
			// Leave a piece of gear's details for later, or take that back (p222).
			delayGear: onGear(async (item, gear) => {
				if (await gear.delayGearDetails(item, !item.system.pick.delayed)) playCue("key");
			}),
			// Bring a piece of kept gear on the mission as a pick, under Long-Term Gear (p224).
			bringGear: onGear(async (item, gear) => {
				if (await gear.bringKeptGear(item, true)) playCue("key");
			}),
			// Send to have delayed gear finalized: it comes in half the delivery time (p222).
			finalizeGear: onGear((item, gear) => gear.finalizeDelayedGear(item)),
			openPicks: IntelPhaseApp.#onOpenPicks,
			openSheet: IntelPhaseApp.#onOpenSheet,
			startTimer: IntelPhaseApp.#onStartTimer,
			stopTimer: () => stopPlanningTimer(),
			newMission: async () => (await import("../actions/gear.js")).newMission(),
			startPhase: async () => (await import("../actions/mission.js")).setIntelPhase(true),
			endPhase: () => endIntelPhase()
		}
	};

	static PARTS = {
		header: { template: templatePath("apps/intel-phase/header.hbs") },
		facts: { template: templatePath("apps/intel-phase/facts.hbs") },
		location: { template: templatePath("apps/intel-phase/location.hbs") },
		briefings: { template: templatePath("apps/intel-phase/briefings.hbs") },
		bundle: { template: templatePath("apps/intel-phase/bundle.hbs") },
		board: { template: templatePath("apps/intel-phase/board.hbs"), scrollable: [""] },
		gc: { template: templatePath("apps/intel-phase/gc.hbs") }
	};

	/** The agents whose Reserve and Common Items are open on their cards, by id, kept through redraws. */
	#openEditors = new Set();

	/** @type {number|null} The countdown's next tick. */
	#ticker = null;

	/**
	 * What every part reads, read once a render: the mission ledger, the board, whether the phase is on, and the
	 * mission's Caliber.
	 * @type {{mission: object, board: import("../rules/intel-phase.js").Board, inPhase: boolean, caliber: number}|null}
	 */
	#now = null;

	/** @type {string|null} The board's cards as last drawn, as JSON, so a redraw that changes none of them is skipped. */
	#drawnBoard = null;

	/** @type {object[]|null} The board's cards worked out for this render (_renderHTML). */
	#cards = null;

	/** @type {string} The agent just marked ready here, whose card flares when the board next draws. */
	#flare = "";

	/** @override */
	_configureRenderParts(options) {
		const parts = super._configureRenderParts(options);
		// Starting and ending the phase are the GC's alone.
		if (!game.user.isGM) delete parts.gc;
		return parts;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const gm = game.user.isGM;
		const mission = currentMission();
		this.#now = { mission, board: currentBoard(), inPhase: mission.intelPhase, caliber: getSetting(SETTINGS.missionCaliber) };
		// Votes and Ready ticks are sent to the GC's browser, so a player needs one logged in to make them.
		return Object.assign(context, { gm, inPhase: mission.intelPhase, canAsk: gm || Boolean(game.users.activeGM) });
	}

	/**
	 * Each part works out only what it shows, so redrawing one leaves the others' work undone.
	 * @override
	 */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		const { mission, board, caliber } = this.#now;
		if (partId === "header") Object.assign(context, this.#headerContext());
		if (partId === "facts") context.facts = this.#factsContext();
		if (partId === "location") context.location = IntelPhaseApp.#locationContext();
		if (partId === "briefings") context.briefings = this.#briefingsContext(board);
		if (partId === "bundle") {
			const { bundle } = mission;
			context.bundle = bundleContext(bundle, { missionCaliber: caliber, agents: playerAgents() });
			context.categoryOptions = categoryOptions();
			context.caliberOptions = CALIBERS.map((value) => ({ value, label: caliberNumeral(value) }));
			context.missionCaliber = caliber;
			// Entries still to be handed out that no one carries yet.
			context.needsHolders = bundle.items.some((entry) => !entry.issued && !game.actors.has(entry.holder));
		}
		if (partId === "board") context.agents = this.#cards ?? this.#boardCards();
		if (partId === "gc") {
			context.timerOn = Boolean(board.timer);
			context.minutes = board.timer?.minutes ?? PLANNING_MINUTES;
			context.maxMinutes = MAX_PLANNING_MINUTES;
		}
		return context;
	}

	/**
	 * The head of the window: the mission, whether the phase is on, how many agents are ready, and the countdown.
	 */
	#headerContext() {
		const { mission, board, inPhase, caliber } = this.#now;
		const agents = playerAgents();
		const ready = agents.filter((actor) => board.ready[actor.id]).length;
		const left = countdownNow(board.timer, inPhase);
		// A Field Analyst's Sum Up made this Intel Phase (p73): only they exchange gear in it.
		const { sumUp } = mission;
		return {
			sumUpLine: inPhase && sumUp ? t("spycraft.sumUp.status", { name: game.actors.get(sumUp.by)?.name ?? "" }) : "",
			missionName: mission.name || t("spycraft.intelPhase.untitled"),
			caliberLabel: t("spycraft.intelPhase.caliber", { caliber: caliberNumeral(caliber) }),
			phaseLabel: t(inPhase ? "spycraft.intelPhase.on" : "spycraft.intelPhase.over"),
			readyLabel: t("spycraft.intelPhase.readyCount", { ready, count: agents.length }),
			allReady: agents.length > 0 && ready === agents.length,
			countdown: left ? { text: left.label, urgent: left.urgent, over: left.over } : null,
			gcAway: !game.user.isGM && !game.users.activeGM
		};
	}

	/**
	 * What the team has been told about the mission (p425–426): its Caliber and Threat Level, a time limit, Table
	 * 7.8's gear restrictions, and the objectives the GC has marked as briefed. The GC sees every objective, to mark them.
	 */
	#factsContext() {
		const { mission: ledger, caliber } = this.#now;
		const gm = game.user.isGM;
		const threat = missionThreatLevel(activeAgents());
		// A review holds the team's picks to a lower Caliber (p406).
		const held = Math.min(caliber, ...playerAgents().map((actor) => actor.system.loadout?.missionCaliber ?? caliber));
		const review = currentReview();
		const restrictions = ledger.gearRestrictions.map((entry) => t(`spycraft.mission.gearRestrictions.${entry.key}`));
		const briefed = new Set(briefedObjectives(ledger).map((objective) => objective.id));
		const objectives = ledger.objectives.filter((objective) => gm || briefed.has(objective.id)).map((objective) => ({
			id: objective.id,
			label: objective.label || t(`spycraft.mission.objectiveTypes.${objective.type}`),
			type: objective.label ? t(`spycraft.mission.objectiveTypes.${objective.type}`) : "",
			scene: t("spycraft.intelPhase.facts.scene", { scene: objective.scene }),
			briefed: briefed.has(objective.id),
			state: objective.done ? "done" : objective.failed ? "failed" : "open",
			icon: objective.done ? "fa-circle-check" : objective.failed ? "fa-circle-xmark" : "fa-crosshairs",
			chip: objective.done ? "spycraft-tag--good" : "spycraft-tag--bad",
			stateLabel: objective.done ? t("spycraft.mission.met") : objective.failed ? t("spycraft.mission.failed") : ""
		}));
		return {
			rows: [
				{ key: "caliber", name: t("spycraft.intelPhase.facts.caliber"), value: caliberNumeral(caliber) },
				...(held < caliber ? [{
					key: "review", name: t("spycraft.intelPhase.facts.picksHeld"), value: caliberNumeral(held),
					hint: review.dice ? t("spycraft.intelPhase.facts.reviewHint") : ""
				}] : []),
				{ key: "threat", name: t("spycraft.intelPhase.facts.threat"), value: String(threat.value) },
				{
					key: "time", name: t("spycraft.intelPhase.facts.timeLimit"),
					value: ledger.timeLimit ? t("spycraft.intelPhase.facts.byScene", { scene: ledger.timeLimit.scene }) : t("spycraft.intelPhase.facts.none")
				},
				{ key: "gear", name: t("spycraft.intelPhase.facts.gear"), value: restrictions.length ? restrictions.join(" · ") : t("spycraft.intelPhase.facts.none") }
			],
			objectives,
			anyObjectives: ledger.objectives.length > 0
		};
	}

	/**
	 * Where the mission is, for whoever is let see it: the GC, and the players once they've been shown.
	 * @returns {{line: string, coordinates: string, shown: boolean}|null}
	 */
	static #locationContext() {
		const location = canSeeLocation() ? currentLocation() : null;
		if (!location) return null;
		return {
			line: locationLine(location) || t("spycraft.locator.unnamed"),
			coordinates: formatCoordinates(location.lat, location.lon, 2),
			shown: locationShown()
		};
	}

	/**
	 * The briefings sent to this user this mission, newest first. A player sees which they've yet to play here; the GC
	 * sees how many have read each, and the next briefing on file that hasn't been shown.
	 * @param {import("../rules/intel-phase.js").Board} board
	 */
	#briefingsContext(board) {
		const gm = game.user.isGM;
		const styleLabel = (style) => (style ? t(`spycraft.briefing.styles.${style}`) : "");
		const files = gm ? currentIntelFiles() : null;
		const sendings = new Map(Object.values(files?.files ?? {}).flatMap((file) => file.sent).map((sending) => [sending.id, sending]));
		const seen = gm ? [] : seenHere();
		const sent = transmissionsFor(board, game.user.id, gm).map((record) => ({
			...record,
			styleLabel: styleLabel(record.style),
			when: timeOfDay(record.at),
			audience: record.to.length ? record.to.map((id) => game.users.get(id)?.name ?? "").filter(Boolean).join(", ") : t("spycraft.intelPhase.everyone"),
			...readTally(sendings.get(record.id)),
			unread: !gm && !seen.includes(record.id)
		}));
		const pages = gm ? briefingPages() : [];
		const next = gm ? nextUnshown(pages, files) : null;
		return { sent, any: pages.length > 0, next: next ? { uuid: next.uuid, name: next.name } : null };
	}

	/**
	 * An agent's steps through the phase, in the book's order (p219–221), each with its words and what a press does.
	 * @param {object} input What intelSteps reads.
	 */
	#steps(input) {
		const steps = intelSteps(input);
		// The first step still to do or to look at is where the agent is now.
		const now = this.#now.inPhase ? steps.find((step) => step.state === "todo" || step.state === "warn")?.key : "";
		return steps.map((step, index) => ({
			key: step.key,
			state: step.state,
			number: index + 1,
			lost: step.lost ?? 0,
			label: t(`spycraft.intelPhase.steps.${step.key}.label`),
			// Ready's words warn of what would be lost, while its chip only waits.
			hint: t(`spycraft.intelPhase.steps.${step.key}.${step.lost ? "warn" : step.state}`, { left: step.left ?? 0, over: step.over ?? 0, lost: step.lost ?? 0, load: input.loadLabel }),
			chip: STEP_CHIPS[step.state],
			now: step.key === now
		}));
	}

	/**
	 * An agent's card: their steps, their picks by category, the mission gear they hold, their Common Items and their
	 * Ready tick, and for whoever owns them the Reserve and Common Items to fill in.
	 * @param {Actor} actor
	 * @param {import("../rules/intel-phase.js").Board} board
	 * @param {import("../rules/intel-phase.js").Bundle} bundle
	 */
	#agentCard(actor, board, bundle) {
		const picks = gearPicksContext(actor);
		const { loadout, gear } = actor.system;
		const owner = actor.isOwner;
		const { inPhase } = this.#now;
		const byName = (a, b) => compareText(a.name, b.name);
		const items = actor.items.filter((item) => MISSION_SOURCES.includes(item.system.pick?.source))
			.sort(byName)
			.map((item) => ({
				id: item.id,
				name: item.name,
				img: item.img,
				source: t(`spycraft.pickSources.${item.system.pick.source}`),
				sourceKey: item.system.pick.source,
				caliber: item.system.caliber ? caliberNumeral(item.system.caliber) : "",
				category: item.system.pickCategory ? categoryLabel(item.system.pickCategory) : "",
				flagged: loadout.tooHigh?.includes(item.id) || loadout.restricted?.includes(item.id),
				// Its details left to be set later (p222): declared when it's chosen, and finalized from here.
				delayed: Boolean(item.system.pick.delayed),
				canDelay: owner && mayDelayDetails({ inPhase, source: item.system.pick.source })
			}));
		// Under Long-Term Gear (p224): what the agent owns and has left behind, to bring as one of this mission's picks.
		const longTerm = loadout.longTerm;
		const kept = longTerm ? actor.items.filter((item) => item.system.pick?.source === KEPT_SOURCE)
			.sort(byName)
			.map((item) => ({ id: item.id, name: item.name, img: item.img, caliber: item.system.caliber ? caliberNumeral(item.system.caliber) : "" })) : [];
		const { taken, allowed } = loadout.commonItems;
		const commons = [...gear.missionItems, ...gear.bundleItems];
		const ready = Boolean(board.ready[actor.id]);
		const load = loadout.carrying?.load ?? "light";
		const steps = this.#steps({
			bundle: bundle.status,
			bundleEmpty: !bundle.items.length,
			voted: Boolean(bundle.votes[actor.id]),
			picks: loadout.picks.total,
			picksOver: loadout.picks.over,
			commons: { allowed: allowed.mission, taken: taken.mission },
			load,
			loadLabel: t(`spycraft.loads.${load}`),
			reserve: { limit: loadout.reserve.limit, held: loadout.reserve.held, items: gear.reserve.items },
			ready
		});
		return {
			id: actor.id,
			name: actor.name,
			img: actor.img,
			owner,
			// Only those who may see the sheet get a link to it.
			canView: actor.testUserPermission(game.user, "OBSERVER"),
			ready,
			steps,
			// Picks and Common Items neither chosen nor held in Reserve, which ticking Ready warns of (p221).
			lost: steps.find((step) => step.key === "ready")?.lost ?? 0,
			categories: picks.categories.filter((entry) => entry.class || entry.spent || entry.charisma)
				.map((entry) => ({ key: entry.key, label: entry.label, line: `${entry.spent}/${entry.class + entry.charisma}`, bad: entry.bad })),
			totalLine: picks.totalLine,
			over: loadout.picks.over,
			items,
			commonsLine: t("spycraft.loadout.missionItems", { count: taken.mission, allowed: allowed.mission }),
			commons: commons.join(", "),
			warnings: loadout.warnings.length,
			warningText: loadout.warnings.map((entry) => t(entry.key, entry.data)).join("\n"),
			teamPick: gear.teamPick ? categoryLabel(gear.teamPick) : "",
			longTerm: longTerm ? {
				kept,
				line: t("spycraft.longTerm.keptLine", { value: money(longTerm.value), netWorth: money(longTerm.netWorth) }),
				over: longTerm.over,
				canBring: owner && inPhase
			} : null,
			// What the owner fills in on the card itself (p221): the picks and Common Items held in Reserve, this
			// mission's Common Items by name, and the category given to a team pick.
			editor: owner ? {
				open: this.#openEditors.has(actor.id),
				reserveLine: t("spycraft.loadout.reserveLimit", { held: loadout.reserve.held, limit: loadout.reserve.limit }),
				reserveOver: loadout.reserve.held > loadout.reserve.limit,
				categories: picks.categories.filter((entry) => entry.class || entry.reserve)
					.map((entry) => ({ key: entry.key, label: entry.label, value: entry.reserve ?? 0 })),
				reserveItems: gear.reserve.items,
				missionItems: [...gear.missionItems].join(","),
				teamPick: gear.teamPick,
				teamPickOptions: picks.teamPickOptions
			} : null
		};
	}

	/** @returns {object[]} Every agent's card on the board. */
	#boardCards() {
		const { board, mission } = this.#now;
		return playerAgents().map((actor) => this.#agentCard(actor, board, mission.bundle));
	}

	/**
	 * An agent's actor and items change often in play (damage, ammo, action dice), and most of it doesn't show on the
	 * board. For those redraws (`boardIfChanged`, registerIntelPhaseApp) its cards are worked out first, and the part is
	 * left as drawn when they come out the same. Any other render draws it.
	 * @override
	 */
	async _renderHTML(context, options) {
		this.#cards = null;
		if (options.parts.includes("board")) {
			const cards = this.#boardCards();
			const key = JSON.stringify(cards);
			if (options.boardIfChanged && !options.isFirstRender && key === this.#drawnBoard) options.parts = options.parts.filter((part) => part !== "board");
			this.#drawnBoard = key;
			this.#cards = cards;
		}
		return super._renderHTML(context, options);
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		applyOpsMotion(this.element);
		this.#tick();
		// The card of an agent just marked ready flares once.
		if (this.#flare) {
			const card = this.element.querySelector(`[data-actor-id="${this.#flare}"].spycraft-intel-card--ready`);
			if (card) {
				this.#flare = "";
				flashOps(card, "spycraft-intel-card--flash", 700);
			}
		}
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// The window powers up once, as it opens, and the mission's name decodes.
		bootOps(this.element);
		decodeText(this.element.querySelector("[data-ops-decode]"));
		// On the window, which lasts across renders: the GC's selects for who carries each bundle entry and a kit's
		// category, the ticks that mark an objective briefed, each agent's Ready tick, and an owner's Reserve and
		// Common Items.
		this.element.addEventListener("change", (event) => {
			const { target } = event;
			if (target.matches("[data-bundle-field]")) return updateBundleEntry(target.dataset.id, { [target.dataset.bundleField]: target.value });
			if (target.matches("[data-briefed]")) return setObjectiveBriefed(target.dataset.briefed, target.checked);
			if (target.matches("[data-ready]")) {
				const actor = game.actors.get(target.dataset.ready);
				if (actor) return this.#tickReady(actor, target);
			}
			if (target.matches("[data-gear-field]")) return IntelPhaseApp.#saveGearField(target);
		});
		// A card's Reserve and Common Items stay open or shut through redraws. The event doesn't bubble.
		this.element.addEventListener("toggle", (event) => {
			const id = event.target.dataset?.gearEditor;
			if (!id) return;
			if (event.target.open) this.#openEditors.add(id);
			else this.#openEditors.delete(id);
		}, true);
		// The GC drops gear on the bundle, or on a pick with nothing chosen (p431).
		this.element.addEventListener("dragover", (event) => {
			if (game.user.isGM && event.target.closest?.("[data-bundle-drop]")) event.preventDefault();
		});
		this.element.addEventListener("drop", (event) => this.#onDrop(event));
	}

	/** @override */
	async _onClose(options) {
		clearTimeout(this.#ticker);
		this.#ticker = null;
		await super._onClose?.(options);
	}

	/**
	 * Bring the countdown's digits up to the second, in place: the head isn't redrawn for it. Each tick sets the next for
	 * just after the digits change, until time's up. A change to the board redraws the head, and its render ticks
	 * afresh, so the timer the last render read is the one running.
	 */
	#tick() {
		clearTimeout(this.#ticker);
		this.#ticker = null;
		const digits = this.element?.querySelector("[data-countdown]");
		const left = digits && this.#now ? countdownNow(this.#now.board.timer, this.#now.inPhase) : null;
		if (!left) return;
		if (digits.textContent !== left.label) digits.textContent = left.label;
		digits.classList.toggle("spycraft-ops__countdown--urgent", left.urgent);
		digits.classList.toggle("spycraft-ops__countdown--over", left.over);
		if (!left.over) this.#ticker = setTimeout(() => this.#tick(), (left.ms % 1000 || 1000) + 20);
	}

	/**
	 * Gear the GC drops on the bundle joins it, or fills the pick it was dropped on (p431).
	 * @param {DragEvent} event
	 */
	async #onDrop(event) {
		const zone = event.target.closest?.("[data-bundle-drop]");
		if (!game.user.isGM || !zone) return;
		const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
		if (data?.type !== "Item" || !data.uuid) return;
		event.preventDefault();
		const into = event.target.closest?.("[data-bundle-entry]")?.dataset.bundleEntry ?? "";
		if (await addBundleItem(await fromUuid(data.uuid), into)) playCue("key");
	}

	/**
	 * Save one of an owner's fields from their card: a Reserve count, the Common Items' names, or the team pick's category.
	 * @param {HTMLElement} target
	 */
	static #saveGearField(target) {
		const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId ?? "");
		if (!actor?.isOwner) return;
		const value = target.tagName === "STRING-TAGS" ? target.value
			: target.type === "number" ? wholeNumber(target.value)
				: target.value;
		return actor.update({ [target.dataset.gearField]: value });
	}

	/**
	 * Send an agent's Ready tick. Refused, or with no GC to take it, the box goes back: the board hasn't changed, so no
	 * redraw would put it right.
	 * @param {Actor} actor
	 * @param {HTMLInputElement} box
	 */
	async #tickReady(actor, box) {
		const on = box.checked;
		let answer = null;
		// What's neither chosen nor held in Reserve is lost when the phase ends (p221): said before they're ready.
		const lost = Number(box.dataset.lost) || 0;
		if (on && lost && !await confirm(t("spycraft.intelPhase.ready"), t("spycraft.intelPhase.steps.ready.warn", { lost }))) {
			box.checked = false;
			return;
		}
		if (on) this.#flare = actor.id;
		try {
			answer = await setReady(actor, on);
		} finally {
			if (!answer?.done) {
				box.checked = !on;
				this.#flare = "";
			} else if (on) playCue("beep");
		}
	}

	/** @this {IntelPhaseApp} */
	static async #onPlay(_event, target) {
		const record = currentBoard().transmissions.find((entry) => entry.id === target.dataset.id);
		if (record) return playTransmission(record, { animate: true });
	}

	/** @this {IntelPhaseApp} */
	static #onVote(_event, target) {
		const actor = game.actors.get(target.dataset.actor);
		if (!actor?.isOwner) return;
		// Pressing the vote already cast takes it back.
		const vote = currentBundle().votes[actor.id] === target.dataset.vote ? "" : target.dataset.vote;
		return castVote(actor, vote);
	}

	/**
	 * Take the bundle back to a draft. One the team accepted has gear out with its holders, which comes back with it,
	 * so the GC is asked first.
	 * @this {IntelPhaseApp}
	 */
	static async #onWithdraw() {
		const { status, items } = currentBundle();
		const out = items.filter((entry) => entry.issued).length;
		if (status === "accepted" && out && !await confirm(t("spycraft.bundle.reopen"), t("spycraft.bundle.reopenConfirm", { count: out }))) return;
		return withdrawBundle();
	}

	/** Add a bundle pick with no item chosen yet, at the Caliber picked beside the button. @this {IntelPhaseApp} */
	static #onAddBundlePick() {
		const caliber = Number(this.element.querySelector("[data-new-bundle-caliber]")?.value) || 1;
		return addBundleEntry("pick", { caliber });
	}

	/** Add a Common Item to the bundle, by the name typed beside the button. @this {IntelPhaseApp} */
	static #onAddBundleCommon() {
		const input = this.element.querySelector("[data-new-bundle-common]");
		return addBundleEntry("common", { name: String(input?.value ?? "").trim() });
	}

	/**
	 * A press on one of an agent's steps takes its owner to where it's done.
	 * @this {IntelPhaseApp}
	 */
	static async #onStep(_event, target) {
		const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId ?? "");
		if (!actor?.isOwner) return;
		const card = target.closest("[data-actor-id]");
		switch (target.dataset.step) {
			case "bundle": {
				const panel = this.element.querySelector(".spycraft-intel-phase__bundle");
				panel?.scrollIntoView({ block: "center", behavior: "smooth" });
				return flashOps(panel, "spycraft-intel-phase__ping", 700);
			}
			case "picks":
				return openMissionPicker(actor);
			case "commons":
			case "reserve": {
				const editor = card.querySelector("[data-gear-editor]");
				if (!editor) return;
				editor.open = true;
				this.#openEditors.add(actor.id);
				return editor.querySelector(target.dataset.step === "commons" ? "string-tags input, string-tags" : "input[type=number]")?.focus();
			}
			case "load":
				return actor.sheet?.render({ force: true });
			case "ready": {
				const box = card.querySelector("[data-ready]");
				if (!box || box.disabled) return;
				box.checked = !box.checked;
				return this.#tickReady(actor, box);
			}
		}
	}

	/** @this {IntelPhaseApp} */
	static #onPickGear(_event, target) {
		return openMissionPicker(game.actors.get(target.dataset.actor));
	}

	/** @this {IntelPhaseApp} */
	static async #onOpenPicks(_event, target) {
		const actor = game.actors.get(target.dataset.actor);
		if (!actor?.isOwner) return;
		const { GearPicksApp } = await import("./GearPicksApp.js");
		return GearPicksApp.openFor(actor);
	}

	/** @this {IntelPhaseApp} */
	static #onOpenSheet(_event, target) {
		return game.actors.get(target.dataset.actor)?.sheet?.render({ force: true });
	}

	/** Start the planning countdown at the minutes set beside the button (p425). @this {IntelPhaseApp} */
	static #onStartTimer() {
		const minutes = Number(this.element.querySelector("[data-timer-minutes]")?.value) || PLANNING_MINUTES;
		playCue("beep");
		return startPlanningTimer(minutes);
	}
}

/**
 * The ledger as this window and the pickers read it: the bundle, and the rest with the review, which also shapes what
 * agents may pick (module/actions/campaign.js missionGearRules).
 * @returns {{bundle: string, steps: string, rest: string}} `steps`: what each agent's steps read of the bundle, which
 *   is whether there's one, where it stands and who has voted.
 */
function missionState() {
	const { bundle, ...rest } = currentMission();
	return {
		bundle: JSON.stringify(bundle),
		steps: JSON.stringify([bundle.status, bundle.items.length > 0, Object.keys(bundle.votes).sort()]),
		rest: JSON.stringify([rest, currentReview()])
	};
}

/** @type {number|null} The timer that sounds when the planning countdown runs out. */
let alarm = null;

/**
 * Set the alarm for the planning countdown's end (p425): a sound and a notice for the GC and for each player with an
 * agent on the team, whether or not their window is open. It ends nothing.
 */
function armAlarm() {
	if (alarm) clearTimeout(alarm);
	alarm = null;
	const left = countdownNow(currentBoard().timer, inIntelPhase());
	if (!left || left.over) return;
	if (!game.user.isGM && !playerAgents().some((actor) => actor.isOwner)) return;
	alarm = setTimeout(() => {
		alarm = null;
		playCue("ding");
		playCue("beep", { delay: 0.25 });
		playCue("beep", { delay: 0.5 });
		ui.notifications.warn(t("spycraft.intelPhase.timer.upNotice"));
	}, left.ms);
}

/**
 * Called during init. The window redraws the parts that show what changed: the mission, the board, the Caliber, an
 * agent or the briefing pages. It opens for players when the Intel Phase starts or the GC offers a bundle. A mission
 * picker redraws for its own agent's changes, and every picker for what they all read: the team picks, who's on the
 * team, the Caliber and the mission's rules.
 */
export function registerIntelPhaseApp() {
	const everyPart = Object.keys(IntelPhaseApp.PARTS);
	const parts = new Set();
	const pickers = new Set();
	let allPickers = false;
	let missionChanged = false;
	let drawnMission = null;
	const redraw = foundry.utils.debounce(() => {
		if (missionChanged) {
			// The ledger is saved whole, so what moved is found by comparing. The bundle shows in its own part, and in
			// each agent's steps on the board. With no window or picker open there's nothing to compare with: it all
			// counts as moved, now for a window still opening and next time for one opened since.
			const now = IntelPhaseApp.instance || missionPickersOpen() ? missionState() : null;
			if (!now || now.bundle !== drawnMission?.bundle) parts.add("bundle");
			if (!now || now.steps !== drawnMission?.steps) parts.add("board");
			if (!now || now.rest !== drawnMission?.rest) {
				for (const part of everyPart) parts.add(part);
				allPickers = true;
			}
			drawnMission = now;
			missionChanged = false;
		}
		// Only the GC has the last part (_configureRenderParts).
		const drawn = [...parts].filter((part) => part !== "gc" || game.user.isGM);
		if (drawn.length) IntelPhaseApp.refresh({ parts: drawn, boardIfChanged: true });
		if (allPickers) refreshMissionPickers();
		else for (const id of pickers) refreshMissionPickers(id);
		parts.clear();
		pickers.clear();
		allPickers = false;
	}, 100);
	const redrawParts = (...names) => {
		for (const name of names) parts.add(name);
		redraw();
	};
	/**
	 * @param {Actor|null} actor Whose change it is.
	 * @param {boolean} shared Whether every agent's picker reads it.
	 * @param {string[]} [more] Parts that show it, besides the agents' cards.
	 */
	const agentChanged = (actor, shared, more = []) => {
		if (actor?.type !== "agent") return;
		if (shared) allPickers = true;
		else pickers.add(actor.id);
		redrawParts("board", ...more);
	};
	const isTeamItem = (item) => item.system.pick?.source === "team";
	let seen = null;
	const popOut = () => {
		const now = { phase: inIntelPhase(), offered: currentBundle().status === "offered" };
		const was = seen;
		seen = now;
		if (game.user.isGM || !was || IntelPhaseApp.instance) return;
		const started = now.phase && !was.phase;
		const offered = now.offered && !was.offered;
		if ((started || offered) && playerAgents().some((actor) => actor.isOwner)) IntelPhaseApp.open();
	};
	Hooks.on(MISSION_HOOK, () => {
		missionChanged = true;
		redraw();
		popOut();
		armAlarm();
	});
	Hooks.on(INTEL_PHASE_HOOK, () => {
		redrawParts("header", "location", "briefings", "board", "gc");
		armAlarm();
	});
	// The GC's list shows who has read each briefing, and which is next to send.
	Hooks.on(INTEL_FILES_HOOK, () => {
		if (game.user.isGM) redrawParts("briefings");
	});
	// A player's list marks what this browser has yet to play.
	Hooks.on("clientSettingChanged", (key) => {
		if (key === `${SYSTEM_ID}.${SETTINGS.briefingsSeen}`) redrawParts("briefings");
	});
	Hooks.on(`${SYSTEM_ID}.missionCaliber`, () => {
		allPickers = true;
		redrawParts(...everyPart);
	});
	// The Threat Level moves with the GC's step and with who is logged in; a player's votes and Ready ticks need a GC.
	Hooks.on(`${SYSTEM_ID}.gcActionDice`, () => redrawParts("facts"));
	Hooks.on("userConnected", () => redrawParts("header", "facts", "bundle", "board"));
	onJournalChange(() => {
		if (game.user.isGM) redrawParts("briefings");
	});
	Hooks.on("updateActor", (actor, changes) => {
		// A new name or picture shows in the votes too, and ownership decides who's on the team.
		const identity = ["name", "img", "ownership"].some((key) => key in changes);
		const shared = identity || foundry.utils.hasProperty(changes, "system.gear.teamPick");
		agentChanged(actor, shared, identity ? ["header", "bundle", "facts"] : []);
	});
	// An agent made or deleted joins or leaves the cards, the ready count, the votes and the bundle's holders.
	for (const hook of ["createActor", "deleteActor"]) Hooks.on(hook, (actor) => agentChanged(actor, true, ["header", "bundle"]));
	for (const hook of ["createItem", "deleteItem"]) Hooks.on(hook, (item) => agentChanged(item.parent, isTeamItem(item)));
	Hooks.on("updateItem", (item, changes) => {
		// An item moved off the team pick no longer says it was on it.
		agentChanged(item.parent, isTeamItem(item) || foundry.utils.hasProperty(changes, "system.pick.source"));
	});
	Hooks.once("ready", () => {
		seen = { phase: inIntelPhase(), offered: currentBundle().status === "offered" };
		drawnMission = missionState();
		armAlarm();
	});
}
