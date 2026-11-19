import { playerAgents } from "../actions/action-dice.js";
import { briefingPages, createBriefing, onJournalChange, openTransmitDialog, playTransmission, previewBriefing } from "../actions/briefing.js";
import { currentMission, currentReview, inIntelPhase } from "../actions/campaign.js";
import {
	castVote,
	currentBoard,
	currentBundle,
	decideBundle,
	endIntelPhase,
	issueBundle,
	offerBundle,
	reclaimBundleEntry,
	removeBundleEntry,
	setReady,
	updateBundleEntry,
	withdrawBundle
} from "../actions/intel-phase.js";
import { t } from "../i18n.js";
import { MISSION_SOURCES } from "../rules/gear.js";
import { transmissionsFor } from "../rules/intel-phase.js";
import { caliberNumeral } from "../rules/wealth.js";
import { INTEL_PHASE_HOOK, MISSION_HOOK, SETTINGS, getSetting } from "../settings.js";
import { categoryLabel, categoryOptions } from "../sheets/gear-labels.js";
import { gearPicksContext } from "../sheets/gear-picks-context.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";
import { bundleContext } from "./intel-phase/bundle-context.js";
import { openMissionPicker, refreshMissionPickers } from "./intel-phase/mission-gear-host.js";

/**
 * The Intel Phase window (p219–221), open to the whole table: the briefings sent to each player, the mission bundle
 * the GC offers with each agent's vote, and a card for every agent showing the mission gear they've picked, so the
 * team sees what everyone takes. The GC's controls offer the bundle, record the team's answer, hand it out and end
 * the phase. It opens for players when the phase starts or a bundle is offered.
 */
export class IntelPhaseApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-intel-phase`,
		classes: ["spycraft", "spycraft-intel-phase"],
		tag: "section",
		window: { title: "spycraft.intelPhase.title", icon: "fa-solid fa-satellite-dish", resizable: true },
		position: { width: 900, height: 760 },
		actions: {
			play: IntelPhaseApp.#onPlay,
			transmit: IntelPhaseApp.#onTransmit,
			preview: IntelPhaseApp.#onPreview,
			newBriefing: IntelPhaseApp.#onNewBriefing,
			openPage: IntelPhaseApp.#onOpenPage,
			vote: IntelPhaseApp.#onVote,
			offer: () => offerBundle(),
			withdraw: () => withdrawBundle(),
			decide: (_event, target) => decideBundle(target.dataset.status),
			issue: () => issueBundle(),
			reclaim: (_event, target) => reclaimBundleEntry(target.dataset.id),
			removeEntry: (_event, target) => removeBundleEntry(target.dataset.id),
			openLedger: async () => (await import("./MissionLedger.js")).MissionLedger.open(),
			pickGear: IntelPhaseApp.#onPickGear,
			openPicks: IntelPhaseApp.#onOpenPicks,
			openSheet: IntelPhaseApp.#onOpenSheet,
			endPhase: () => endIntelPhase()
		}
	};

	static PARTS = {
		header: { template: templatePath("apps/intel-phase/header.hbs") },
		briefings: { template: templatePath("apps/intel-phase/briefings.hbs") },
		bundle: { template: templatePath("apps/intel-phase/bundle.hbs") },
		board: { template: templatePath("apps/intel-phase/board.hbs"), scrollable: [""] },
		gc: { template: templatePath("apps/intel-phase/gc.hbs") }
	};

	/** @override */
	_configureRenderParts(options) {
		const parts = super._configureRenderParts(options);
		// Ending the phase is the GC's alone.
		if (!game.user.isGM) delete parts.gc;
		return parts;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		return Object.assign(context, { gm: game.user.isGM, inPhase: inIntelPhase() });
	}

	/**
	 * Each part works out only what it shows, so redrawing one leaves the others' work undone.
	 * @override
	 */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		const caliber = getSetting(SETTINGS.missionCaliber);
		if (partId === "header") Object.assign(context, this.#headerContext(caliber));
		if (partId === "briefings") context.briefings = this.#briefingsContext(currentBoard());
		if (partId === "bundle") {
			context.bundle = bundleContext(currentBundle(), { missionCaliber: caliber, agents: playerAgents() });
			context.categoryOptions = categoryOptions();
		}
		if (partId === "board") {
			const board = currentBoard();
			context.agents = playerAgents().map((actor) => this.#agentCard(actor, board));
		}
		return context;
	}

	/**
	 * The head of the window: the mission, its Caliber, whether the phase is on, and how many agents are ready.
	 * @param {number} caliber
	 */
	#headerContext(caliber) {
		const { ready: marked } = currentBoard();
		const agents = playerAgents();
		const ready = agents.filter((actor) => marked[actor.id]).length;
		return {
			missionName: currentMission().name || t("spycraft.intelPhase.untitled"),
			caliberLabel: t("spycraft.intelPhase.caliber", { caliber: caliberNumeral(caliber) }),
			phaseLabel: t(inIntelPhase() ? "spycraft.intelPhase.on" : "spycraft.intelPhase.over"),
			readyLabel: t("spycraft.intelPhase.readyCount", { ready, count: agents.length }),
			allReady: agents.length > 0 && ready === agents.length
		};
	}

	/**
	 * The briefings sent to this user, newest first, and for the GC the briefing pages to send.
	 * @param {import("../rules/intel-phase.js").Board} board
	 */
	#briefingsContext(board) {
		const styleLabel = (style) => (style ? t(`spycraft.briefing.styles.${style}`) : "");
		const sent = transmissionsFor(board, game.user.id, game.user.isGM).map((record) => ({
			...record,
			styleLabel: styleLabel(record.style),
			when: new Date(record.at).toLocaleTimeString(game.i18n.lang, { hour: "2-digit", minute: "2-digit" }),
			audience: record.to.length ? record.to.map((id) => game.users.get(id)?.name ?? "").filter(Boolean).join(", ") : t("spycraft.intelPhase.everyone")
		}));
		const pages = game.user.isGM ? briefingPages().map((page) => ({
			uuid: page.uuid,
			name: page.name,
			journal: page.parent?.name ?? "",
			styleLabel: styleLabel(page.system?.style)
		})) : [];
		return { sent, pages };
	}

	/**
	 * An agent's card: their picks by category, the mission gear they hold, their Common Items, and their Ready tick.
	 * @param {Actor} actor
	 * @param {import("../rules/intel-phase.js").Board} board
	 */
	#agentCard(actor, board) {
		const picks = gearPicksContext(actor);
		const { loadout } = actor.system;
		const items = actor.items.filter((item) => MISSION_SOURCES.includes(item.system.pick?.source))
			.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
			.map((item) => ({
				id: item.id,
				name: item.name,
				img: item.img,
				source: t(`spycraft.pickSources.${item.system.pick.source}`),
				sourceKey: item.system.pick.source,
				caliber: item.system.caliber ? caliberNumeral(item.system.caliber) : "",
				category: item.system.pickCategory ? categoryLabel(item.system.pickCategory) : "",
				flagged: loadout.tooHigh?.includes(item.id) || loadout.restricted?.includes(item.id)
			}));
		const { taken, allowed } = loadout.commonItems;
		const commons = [...actor.system.gear.missionItems, ...actor.system.gear.bundleItems];
		return {
			id: actor.id,
			name: actor.name,
			img: actor.img,
			owner: actor.isOwner,
			// Only those who may see the sheet get a link to it.
			canView: actor.testUserPermission(game.user, "OBSERVER"),
			ready: Boolean(board.ready[actor.id]),
			categories: picks.categories.filter((entry) => entry.class || entry.spent || entry.charisma)
				.map((entry) => ({ key: entry.key, label: entry.label, line: `${entry.spent}/${entry.class + entry.charisma}`, bad: entry.bad })),
			totalLine: picks.totalLine,
			over: loadout.picks.over,
			items,
			commonsLine: t("spycraft.loadout.missionItems", { count: taken.mission, allowed: allowed.mission }),
			commons: commons.join(", "),
			warnings: loadout.warnings.length,
			warningText: loadout.warnings.map((entry) => t(entry.key, entry.data)).join("\n"),
			teamPick: actor.system.gear.teamPick ? categoryLabel(actor.system.gear.teamPick) : ""
		};
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// On the window, which lasts across renders: the GC's selects for who carries each bundle entry and a kit's
		// category, and each agent's Ready tick.
		this.element.addEventListener("change", (event) => {
			const { target } = event;
			if (target.matches("[data-bundle-field]")) return updateBundleEntry(target.dataset.id, { [target.dataset.bundleField]: target.value });
			if (target.matches("[data-ready]")) {
				const actor = game.actors.get(target.dataset.ready);
				if (actor) return IntelPhaseApp.#tickReady(actor, target);
			}
		});
	}

	/**
	 * Send an agent's Ready tick. Refused, or with no GC to take it, the box goes back: the board hasn't changed, so no
	 * redraw would put it right.
	 * @param {Actor} actor
	 * @param {HTMLInputElement} box
	 */
	static async #tickReady(actor, box) {
		const on = box.checked;
		let answer = null;
		try {
			answer = await setReady(actor, on);
		} finally {
			if (!answer?.done) box.checked = !on;
		}
	}

	/** @this {IntelPhaseApp} */
	static async #onPlay(_event, target) {
		const record = currentBoard().transmissions.find((entry) => entry.id === target.dataset.id);
		if (record) return playTransmission(record, { animate: true });
	}

	/** @this {IntelPhaseApp} */
	static async #onTransmit(_event, target) {
		const page = await fromUuid(target.dataset.uuid);
		if (page) return openTransmitDialog(page);
	}

	/** @this {IntelPhaseApp} */
	static async #onPreview(_event, target) {
		const page = await fromUuid(target.dataset.uuid);
		if (page) return previewBriefing(page);
	}

	/** @this {IntelPhaseApp} */
	static #onNewBriefing() {
		return createBriefing();
	}

	/** @this {IntelPhaseApp} */
	static async #onOpenPage(_event, target) {
		const page = await fromUuid(target.dataset.uuid);
		return page?.parent?.sheet?.render({ force: true, pageId: page.id });
	}

	/** @this {IntelPhaseApp} */
	static #onVote(_event, target) {
		const actor = game.actors.get(target.dataset.actor);
		if (!actor?.isOwner) return;
		// Pressing the vote already cast takes it back.
		const vote = currentBundle().votes[actor.id] === target.dataset.vote ? "" : target.dataset.vote;
		return castVote(actor, vote);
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
}

/**
 * The ledger as this window and the pickers read it: the bundle, and the rest with the review, which also shapes what
 * agents may pick (module/actions/campaign.js missionGearRules).
 * @returns {{bundle: string, rest: string}}
 */
function missionState() {
	const { bundle, ...rest } = currentMission();
	return { bundle: JSON.stringify(bundle), rest: JSON.stringify([rest, currentReview()]) };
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
			// The ledger is saved whole, so what moved is found by comparing. The bundle alone is its own part.
			const now = missionState();
			if (now.bundle !== drawnMission?.bundle) parts.add("bundle");
			if (now.rest !== drawnMission?.rest) {
				for (const part of everyPart) parts.add(part);
				allPickers = true;
			}
			drawnMission = now;
			missionChanged = false;
		}
		// Only the GC has the last part (_configureRenderParts).
		const drawn = [...parts].filter((part) => part !== "gc" || game.user.isGM);
		if (drawn.length) IntelPhaseApp.refresh({ parts: drawn });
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
	});
	Hooks.on(INTEL_PHASE_HOOK, () => redrawParts("header", "briefings", "board"));
	Hooks.on(`${SYSTEM_ID}.missionCaliber`, () => {
		allPickers = true;
		redrawParts(...everyPart);
	});
	onJournalChange(() => {
		if (game.user.isGM) redrawParts("briefings");
	});
	Hooks.on("updateActor", (actor, changes) => {
		// A new name or picture shows in the votes too, and ownership decides who's on the team.
		const identity = ["name", "img", "ownership"].some((key) => key in changes);
		const shared = identity || foundry.utils.hasProperty(changes, "system.gear.teamPick");
		agentChanged(actor, shared, identity ? ["header", "bundle"] : []);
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
	});
}
