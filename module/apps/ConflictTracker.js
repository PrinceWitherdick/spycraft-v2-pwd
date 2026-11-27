import { openCoreCommands } from "../actions/core-commands.js";
import { ROUND_GRANTS } from "../rules/core-commands.js";
import { askFields, chooseMany, formDialog, previewCheck } from "../actions/check.js";
import { endingMoves } from "../actions/conflict/actions-closing.js";
import { currentThreatLevel } from "../actions/threat-level.js";
import { QUICK_VERSIONS, quickCancellable, quickHack, quickInterrogation, quickManhunt, quickOpen } from "../rules/conflict-endings.js";
import { RATINGS } from "../rules/organizations.js";
import {
	advantageEntry,
	canTwist,
	conflictAction,
	conflictList,
	controlsSide,
	durationLabel,
	flatBonus,
	getConflict,
	groupPairs,
	helperRolls,
	holdsIceMan,
	promptStatus,
	readRoll,
	rememberPick,
	rememberedPick,
	rollForHelper,
	rollForPrompt,
	rollForSide,
	sideAdvantages,
	sideCheck,
	sideFacts,
	sideHelpers,
	sideModifiers,
	sideName,
	sideRoller,
	sideStrategies,
	startConflict,
	suggestedLead
} from "../actions/conflict.js";
import { checkLabel, checkTitle, localizeMessage, signed, skillLabel, t } from "../i18n.js";
import { PURSUITS, PURSUIT_TYPES } from "../rules/conflict-play.js";
import { findStrategy } from "../rules/conflict-strategies.js";
import {
	ACCESS,
	APPROACHES,
	CHASE_DISTANCE,
	CHASE_MODES,
	CONFLICT_KEYS,
	CONFLICT_TYPES,
	INTERROGATION_MODIFIERS,
	INTERROGATION_RISK,
	incentivesOf,
	refusedByFreePrey,
	LEAD_MAX,
	MANHUNT_MODIFIERS,
	MANHUNT_RADIUS,
	PROMPT_CHECKS,
	PUBLICITY,
	ROLES,
	ROOM_GRADES,
	chaseDistance,
	chaseSpeed,
	crisisCheck,
	hackWipes,
	otherSide,
	publicityLimit,
	roleOf,
	roomChoices,
	sideOf,
	splintered
} from "../rules/conflicts.js";
import { chaseClasses, chaseTops, sideVehicles } from "../rules/chase-fleet.js";
import { activeHand, callToAction, handOrder, involvementFacts, stageActions, stageOf, stepStrip } from "../rules/conflict-view.js";
import { raidPending } from "../rules/conflict-scenes.js";
import { CONFLICT_HOOK } from "../settings.js";
import { documentOf as getActor } from "../actions/vehicle-feats.js";
import { aboardOf } from "../actions/vehicles.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { IntelApp } from "./IntelApp.js";
import { SingletonApp } from "./SingletonApp.js";
import { strategyCardContext, strategyUuids } from "./strategy-card.js";
import { spycraftDialog } from "../dialogs.js";

/** Conflicts whose sides' organizations matter: their Strategies or the Prey's Security ask for Ratings. */
const ORG_TYPES = Object.freeze(["infiltration", "manhunt", "seduction"]);

/** Conflicts where cover identities can be shredded or faded (p372, p379, p387). */
const COVER_TYPES = Object.freeze(["brainwashing", "infiltration", "manhunt"]);

/** The roles for a second, third and fourth hunting group in a chain or a hunt (p366, p385). */
const HUNTER_ROLES = Object.freeze(["predator2", "predator3", "predator4"]);

/**
 * Choices for a select, localized under a prefix.
 * @param {string[]} keys
 * @param {string} prefix
 */
const choices = (keys, prefix) => keys.map((key) => ({ value: key, label: t(`${prefix}.${key}`) }));

/**
 * The combat a chase or hack runs alongside (p367, p373), for the setup.
 * @param {object} conflict
 * @returns {object}
 */
const combatField = (conflict) => field("combat", "select", conflict.combat ?? "", {
	options: [
		{ value: "", label: t("spycraft.conflict.noCombat") },
		...game.combats.filter((combat) => combat.started).map((combat) => ({ value: combat.id, label: combat.scene?.name ?? combat.id }))
	]
});

/**
 * A field of the setup or a side, for the template to draw.
 * @param {string} path  Where it lives in the conflict.
 * @param {string} kind  "number", "select", "checkbox", "text" or "list".
 * @param {*} value
 * @param {object} [extra] label, options, hint.
 */
const field = (path, kind, value, extra = {}) => ({
	path, kind, value: value ?? "", label: t(`spycraft.conflict.fields.${extra.name ?? path.split(".").at(-1)}`), ...extra,
	[kind]: true
});

/**
 * A Rating the GC typed, which stands when the side's documents are read again (M158): marked, with a button back.
 * @param {object} side
 * @param {string} stat
 * @returns {{typed?: boolean, hint?: string}}
 */
const typedMark = (side, stat) => (side.typed?.[stat] ? { typed: true, hint: t("spycraft.conflict.fleet.typedHint") } : {});

/**
 * The distance a Lead point of every vehicle in a chase, and whether they're mismatched (p366; M158).
 * @param {object} conflict
 * @returns {{feet: number, mismatched: boolean}}
 */
function fleetDistance(conflict) {
	const { classes, closing } = chaseClasses(conflict);
	return chaseDistance(classes, closing);
}

/**
 * The type's own setup fields.
 * @param {object} conflict
 * @returns {object[]}
 */
function setupFields(conflict) {
	const setup = conflict.setup;
	const s = (key) => `setup.${key}`;
	switch (conflict.type) {
		case "chase":
			return [
				// A chase may run alongside a combat, in step with its rounds (p367).
				combatField(conflict),
				field(s("room"), "select", setup.room, { options: choices(ROOM_GRADES, "spycraft.conflict.room") }),
				field(s("ships"), "checkbox", setup.ships),
				field(s("smash.side"), "select", setup.smash?.side ?? "", {
					name: "smashSide",
					options: [{ value: "", label: t("spycraft.conflict.nobody") }, ...["a", "b"].map((side) => ({ value: side, label: conflict.sides[side].label }))]
				}),
				field(s("smash.points"), "number", setup.smash?.points ?? 0, { name: "smashPoints" }),
				// Altitude gives Smash to a powered aircraft 200 ft. above the rest (p367).
				...["a", "b"].map((side) => field(s(`altitude.${side}`), "number", setup.altitude?.[side] ?? null, {
					nullable: true, label: t("spycraft.conflict.fields.altitude", { name: conflict.sides[side].label }), hint: t("spycraft.conflict.fields.altitudeHint")
				})),
				// A performance aircraft may close to 200 ft. a Lead point to engage other aircraft (Table 6.2 *, p367; M123).
				...["a", "b"].filter((side) => conflict.sides[side].stats?.chaseClass === "performanceAircraft").map((side) => field(s(`closeIn.${side}`), "checkbox", Boolean(setup.closeIn?.[side]), {
					label: t("spycraft.conflict.fields.closeIn", { name: conflict.sides[side].label }), hint: t("spycraft.conflict.fields.closeInHint")
				}))
			];
		case "brainwashing":
			return [field(s("approach"), "select", setup.approach, { options: choices(Object.keys(APPROACHES.brainwashing), "spycraft.conflict.approaches") })];
		case "hacking":
			return [
				// A hack may run alongside a combat, a round of it spanning its length in combat rounds (p373; M124).
				combatField(conflict),
				field(s("access"), "select", setup.access, { options: choices(ACCESS, "spycraft.conflict.access") }),
				field(s("security"), "number", setup.security),
				field(s("priorBackDoor"), "number", setup.priorBackDoor, { nullable: true }),
				field(s("silhouettes"), "number", setup.silhouettes),
				field(s("backDoor"), "number", setup.backDoor, { nullable: true }),
				// Ice Man raises the Prey's Computer or Security Power Rating by 2 (p39).
				...(holdsIceMan(conflict) ? [field(s("iceMan"), "select", setup.iceMan ?? "", {
					options: [{ value: "", label: t("spycraft.conflict.iceMan.none") }, ...["computer", "security"].map((key) => ({ value: key, label: t(`spycraft.conflict.iceMan.${key}`) }))],
					hint: t("spycraft.conflict.fields.iceManHint")
				})] : [])
			];
		case "infiltration":
			return [
				field(s("approach"), "select", setup.approach, { options: choices(Object.keys(APPROACHES.infiltration), "spycraft.conflict.approaches") }),
				field(s("contactMinutes"), "number", setup.contactMinutes),
				// A Transfer may post the infiltrator to the HQ, where a Showdown may be with the mastermind (p380–381; M123).
				field(s("posting"), "select", setup.posting ?? "site", { options: choices(["site", "hq"], "spycraft.conflict.posting"), hint: t("spycraft.conflict.fields.postingHint") })
			];
		case "interrogation":
			return [
				field(s("force"), "select", setup.force, { options: choices(["mental", "physical"], "spycraft.conflict.force") }),
				field(s("risk"), "select", setup.risk, { options: choices(Object.keys(INTERROGATION_RISK), "spycraft.conflict.risk") }),
				field(s("repeat"), "checkbox", setup.repeat),
				...["situation", "hope", "duress"].map((group) =>
					field(s(group), "select", setup[group], {
						options: choices(Object.keys(INTERROGATION_MODIFIERS[group]), `spycraft.conflict.${group}`),
						...(group === "duress" && refusedByFreePrey(setup, group, setup.duress) ? { hint: t("spycraft.conflict.fields.refusedHint") } : {})
					})),
				// Incentives stack (Table 6.11, p383; M124), each a tick; a Prey free to leave takes none of them.
				...Object.keys(INTERROGATION_MODIFIERS.incentive).filter((key) => key !== "none").map((key) => field(s(`incentives.${key}`), "checkbox", incentivesOf(setup).includes(key), {
					name: key, label: t(`spycraft.conflict.incentive.${key}`), disabled: refusedByFreePrey(setup, "incentive", key),
					...(refusedByFreePrey(setup, "incentive", key) ? { hint: t("spycraft.conflict.fields.refusedHint") } : {})
				})),
				field(s("moneyDoublings"), "number", setup.moneyDoublings),
				field(s("clues"), "number", setup.clues)
			];
		case "manhunt":
			return [
				field(s("radius"), "select", setup.radius, { options: choices(Object.keys(MANHUNT_RADIUS), "spycraft.conflict.radius") }),
				field(s("authority"), "select", setup.authority, { options: choices(Object.keys(PUBLICITY.authority), "spycraft.conflict.authority") }),
				field(s("notoriety"), "select", setup.notoriety, { options: choices(Object.keys(PUBLICITY.notoriety), "spycraft.conflict.notoriety") }),
				field(s("publicity"), "number", setup.publicity),
				field(s("clues"), "number", setup.clues),
				field(s("fakeOuts"), "number", setup.fakeOuts),
				...Object.keys(MANHUNT_MODIFIERS).map((key) =>
					field(s(`modifiers.${key}`), MANHUNT_MODIFIERS[key].per ? "number" : "checkbox", setup.modifiers?.[key] ?? 0, {
						name: key, label: t(`spycraft.conflict.modifiers.${key}`), count: true
					}))
			];
		default:
			return [];
	}
}

/**
 * A side's own fields.
 * @param {object} conflict
 * @param {string} key
 * @returns {object[]}
 */
function sideFields(conflict, key) {
	const side = conflict.sides[key];
	const p = (path) => `sides.${key}.${path}`;
	// Only characters roll; a vehicle's driver rolls for it (p366), and an organization never does (p391).
	const rollers = side.actors.map((uuid) => fromUuidSync(uuid)).filter((actor) => actor?.system?.isCharacter)
		.map((actor) => ({ value: actor.uuid, label: actor.name }));
	const fields = [
		field(p("label"), "text", side.label),
		field(p("roller"), "select", side.roller, { options: [{ value: "", label: t("spycraft.conflict.flatSide") }, ...rollers] }),
		field(p("bonus"), "number", side.bonus, { hint: t("spycraft.conflict.fields.bonusHint") })
	];
	// The side's other characters help its leader with a cooperative check (p93, p365).
	const helpers = rollers.filter((option) => option.value !== side.roller);
	if (helpers.length) {
		fields.push(field(p("helpers"), "multi", "", {
			options: helpers.map((option) => ({ ...option, selected: (side.helpers ?? []).includes(option.value) })),
			hint: t("spycraft.conflict.fields.helpersHint")
		}));
	}
	fields.push(field(p("reserve"), "number", side.reserve ?? 0, { hint: t("spycraft.conflict.fields.reserveHint") }));
	if (conflict.type === "chase") {
		fields.push(
			field(p("stats.acceleration"), "number", side.stats.acceleration, { nullable: true, ...typedMark(side, "acceleration") }),
			field(p("stats.turning"), "number", side.stats.turning, { nullable: true, ...typedMark(side, "turning") }),
			field(p("stats.top"), "number", side.stats.top, { nullable: true, ...typedMark(side, "top") }),
			field(p("stats.chaseClass"), "select", side.stats.chaseClass, { options: choices(Object.keys(CHASE_DISTANCE), "spycraft.conflict.chaseClasses"), ...typedMark(side, "chaseClass") }),
			field(p("stats.mode"), "select", side.stats.mode, { options: choices(Object.keys(CHASE_MODES), "spycraft.conflict.modes"), ...typedMark(side, "mode") })
		);
	}
	if (conflict.type === "hacking") {
		// The computer item the side hacks with or defends, which core commands act on (p376).
		const computers = side.actors.map((uuid) => fromUuidSync(uuid)).filter((actor) => actor?.system?.isCharacter)
			.flatMap((actor) => actor.items.filter((item) => item.system.computer).map((item) => ({ value: item.uuid, label: `${item.name} (${actor.name})` })));
		fields.push(
			field(p("computer"), "select", side.computer ?? "", { name: "computerItem", options: [{ value: "", label: t("spycraft.conflict.noComputer") }, ...computers] }),
			field(p("stats.computer"), "number", side.stats.computer, { nullable: true, ...typedMark(side, "computer") }),
			field(p("software.trace"), "number", side.software?.trace ?? 0, { name: "trace" }),
			field(p("software.probe"), "number", side.software?.probe ?? 0, { name: "probe" })
		);
	}
	if (COVER_TYPES.includes(conflict.type)) fields.push(field(p("covers"), "list", (side.covers ?? []).join(", ")));
	if (ORG_TYPES.includes(conflict.type)) {
		for (const rating of RATINGS) fields.push(field(p(`org.${rating}`), "number", side.org?.[rating], { nullable: true, name: rating }));
	}
	return fields;
}

/**
 * Read a field's input as the value to store.
 * @param {HTMLInputElement|HTMLSelectElement} input
 * @returns {*}
 */
function inputValue(input) {
	const kind = input.dataset.kind;
	if (kind === "checkbox") return input.dataset.count ? (input.checked ? 1 : 0) : input.checked;
	if (kind === "number") {
		if (input.value.trim() === "") return input.dataset.nullable ? null : 0;
		const value = Math.trunc(Number(input.value));
		return Number.isFinite(value) ? value : 0;
	}
	if (kind === "list") return input.value.split(/[,\s]+/).map((part) => Math.trunc(Number(part))).filter((value) => Number.isFinite(value) && value > 0);
	if (kind === "multi") return [...input.selectedOptions].map((option) => option.value);
	if (kind === "select" && input.value === "" && input.dataset.path.endsWith("smash.side")) return null;
	return input.value;
}

/**
 * Whether a side is played by someone other than the GC: a logged-in
 * player owns one of its actors. The GC picks and rolls for the rest.
 * @param {object} conflict
 * @param {string} key
 * @returns {boolean}
 */
const playedByPlayers = (conflict, key) => game.users.some((user) => user.active && !user.isGM && controlsSide(conflict, key, user));

/**
 * The window for running Dramatic Conflicts (p365–390). The Lead bar and a
 * strip of the round's steps sit on top, with one line saying what this
 * user should do now; below them only the current step shows: a hand of
 * Strategy cards to pick from, the face-off of the revealed cards and their
 * rolls, the winner's Advantages, the checks they call for, then the next
 * round. Everyone can open it; each user acts only for the sides they
 * control, and the GC runs the rounds from a drawer of controls players
 * never see.
 */
/**
 * Whether a streamlined interrogation's one check has a roll linked (M157).
 * @param {object} conflict
 * @returns {boolean}
 */
const quickRolled = (conflict) => {
	const check = (conflict.prompts ?? []).find((prompt) => prompt.kind === "quick");
	return Boolean(check && readRoll(conflict, check.side, check));
};

export class ConflictTracker extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-conflicts`,
		classes: ["spycraft", "spycraft-conflicts"],
		tag: "section",
		window: { title: "spycraft.conflict.appTitle", icon: "fa-solid fa-chess-knight", resizable: true },
		position: { width: 780, height: 760 },
		actions: {
			select: ConflictTracker.#onSelect,
			newConflict: ConflictTracker.#onNew,
			pick: ConflictTracker.#onPick,
			showHand: ConflictTracker.#onShowHand,
			viewStrategy: ConflictTracker.#onViewStrategy,
			stepAdvantage: ConflictTracker.#onStepAdvantage,
			reveal: ConflictTracker.#onSimple,
			resolve: ConflictTracker.#onSimple,
			rollOff: ConflictTracker.#onSimple,
			resolvePrompts: ConflictTracker.#onSimple,
			nextRound: ConflictTracker.#onSimple,
			useSuggestedLead: ConflictTracker.#onSimple,
			useDocument: ConflictTracker.#onUseDocument,
			startChase: ConflictTracker.#onSimple,
			startFight: ConflictTracker.#onSimple,
			endSurprise: ConflictTracker.#onSimple,
			endImpact: ConflictTracker.#onSimple,
			endCrisis: ConflictTracker.#onSimple,
			// The endings an infiltration's, manhunt's or brainwashing's winner picks one of, and an infiltrator inside (M123).
			endStayInside: ConflictTracker.#onSimple,
			endStealBenefit: ConflictTracker.#onSimple,
			endSetAmbush: ConflictTracker.#onSimple,
			endEject: ConflictTracker.#onSimple,
			endStringAlong: ConflictTracker.#onSimple,
			endSlowAmbush: ConflictTracker.#onSimple,
			endMoveIn: ConflictTracker.#onSimple,
			endKeepTabs: ConflictTracker.#onSimple,
			endForget: ConflictTracker.#onSimple,
			endCompel: ConflictTracker.#onSimple,
			seekBenefit: ConflictTracker.#onSimple,
			huntTraced: ConflictTracker.#onSimple,
			startTransfer: ConflictTracker.#onTransfer,
			inflict: ConflictTracker.#onInflict,
			slipAway: ConflictTracker.#onSimple,
			singleCheck: ConflictTracker.#onSimple,
			quickVersion: ConflictTracker.#onQuick,
			cancelQuick: ConflictTracker.#onSimple,
			leapAboard: ConflictTracker.#onLeap,
			fightRead: ConflictTracker.#onFight,
			fightPredator: ConflictTracker.#onFight,
			fightPrey: ConflictTracker.#onFight,
			fightNone: ConflictTracker.#onFight,
			raidEscaped: ConflictTracker.#onRaid,
			raidCaught: ConflictTracker.#onRaid,
			groupReveal: ConflictTracker.#onSimple,
			groupResolve: ConflictTracker.#onSimple,
			groupNext: ConflictTracker.#onSimple,
			roll: ConflictTracker.#onRoll,
			helperRoll: ConflictTracker.#onHelperRoll,
			demandFavor: ConflictTracker.#onDemandFavor,
			settleChange: ConflictTracker.#onSettleChange,
			promptRoll: ConflictTracker.#onPromptRoll,
			promptSkip: ConflictTracker.#onPromptSkip,
			promptSet: ConflictTracker.#onPromptSet,
			applyAdvantages: ConflictTracker.#onApplyAdvantages,
			lead: ConflictTracker.#onLead,
			concede: ConflictTracker.#onConcede,
			coreCommands: ConflictTracker.#onCoreCommands,
			end: ConflictTracker.#onEnd,
			delete: ConflictTracker.#onDelete,
			openIntel: () => IntelApp.open()
		}
	};

	static PARTS = {
		tabs: { template: templatePath("apps/conflict/tabs.hbs") },
		board: { template: templatePath("apps/conflict/board.hbs") },
		stage: { template: templatePath("apps/conflict/stage.hbs"), scrollable: [""] },
		drawer: { template: templatePath("apps/conflict/drawer.hbs"), scrollable: [".spycraft-conflict__drawer-body"] }
	};

	/** The conflict on show. */
	selected = null;

	/** The hand on show when this user plays both sides: `{id, round, side}`. */
	#hand = null;

	/** Whether the GC's drawer is open. */
	#drawerOpen = false;

	/** The winner's Advantages' text at each count, by Advantage, for the picker to show as counts change. */
	#levels = new Map();

	/**
	 * @param {object[]} list conflictList()
	 * @returns {object|null} The conflict on show, or the first.
	 */
	#chosen(list) {
		const chosen = list.find((entry) => entry.id === this.selected) ?? list[0] ?? null;
		this.selected = chosen?.id ?? null;
		return chosen;
	}

	/**
	 * Open the window on a conflict.
	 * @param {string} [id]
	 */
	static show(id) {
		const app = this.instance ?? new this();
		if (id) app.selected = id;
		return app.render({ force: true });
	}

	/** @override */
	_configureRenderParts(options) {
		const parts = super._configureRenderParts(options);
		// The setup, the document changes and the end of a conflict are the GC's alone.
		if (!game.user.isGM) delete parts.drawer;
		return parts;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const list = conflictList();
		const conflict = this.#chosen(list);
		const isGM = game.user.isGM;
		Object.assign(context, {
			isGM,
			tabs: list.map((entry) => ({
				id: entry.id, name: entry.name, type: t(`spycraft.conflict.types.${entry.type}`), active: entry.id === conflict?.id, ended: entry.status === "ended",
				pair: entry.group ? t("spycraft.conflict.pairOf", { order: (entry.group.order ?? 0) + 1, size: entry.group.size ?? 1 }) : ""
			})),
			board: null,
			stage: null,
			drawer: null
		});
		if (!conflict) return context;
		const uuids = await strategyUuids();
		const sides = Object.fromEntries(["a", "b"].map((key) => [key, this.#sideContext(conflict, key, uuids)]));
		/** What the board, the stage and the drawer all read. */
		const view = {
			conflict,
			stage: stageOf(conflict),
			sides,
			// Predator, then Prey.
			ordered: ROLES.map((role) => sides[sideOf(conflict, role)]),
			isGM,
			active: conflict.status === "active",
			grouped: Boolean(conflict.group),
			prompts: (conflict.prompts ?? []).map((prompt) => this.#promptContext(conflict, prompt))
		};
		// What this user should do now (the board's call to action) and the GC's buttons (the stage's foot) read the same facts.
		view.facts = {
			stage: view.stage,
			isGM,
			grouped: view.grouped,
			paused: conflict.step === "paused",
			sides: Object.fromEntries(Object.values(sides).map((side) => [side.key, {
				mine: side.mine, name: side.sideName, picked: side.picked, canRoll: side.canRoll, rolled: side.rolled,
				helpers: side.helpers.filter((helper) => helper.canRoll).length
			}])),
			winner: conflict.outcome?.winner ?? null,
			advantages: conflict.outcome?.advantages,
			tied: isGM && conflict.step === "roll" && this.#tied(conflict),
			prompts: view.prompts.filter((prompt) => prompt.canRoll && sides[prompt.side]?.mine).length,
			settled: view.prompts.every((prompt) => prompt.status),
			// Once for the Advantage (M157).
			chase: conflict.type === "manhunt" && (conflict.applied?.choices?.chase ?? 0) > 0 && conflict.chase?.round !== conflict.round,
			fight: conflict.status === "active" && ["pending", "running"].includes(conflict.fight?.status) ? { kind: conflict.fight.kind, status: conflict.fight.status } : null,
			// A Raid's escape still to settle (p380; M143).
			raid: raidPending(conflict),
			lasting: conflict.lasting?.kind ?? "",
			// An infiltrator who stayed inside (p381; M123).
			inside: Boolean(conflict.inside),
			// A character a failed Trace located, whom the GC may hunt down (p376; M123).
			traced: Boolean(conflict.traced && !conflict.traced.hunt),
			// A hack's file transfers, which the GC starts (p375; M124).
			hacking: conflict.type === "hacking" && conflict.status === "active",
			// An interrogation's acts of violence or torture, which the GC inflicts (p382; M124).
			interrogating: conflict.type === "interrogation" && conflict.status === "active",
			ended: this.#winnerText(conflict),
			// Settling it the quick way, before the first round is under way (p366, p373, p382, p384).
			quick: quickOpen(conflict) && Boolean(QUICK_VERSIONS[conflict.type]),
			cancelQuick: isGM && quickCancellable(conflict, { rolled: quickRolled(conflict) }),
			mismatched: quickOpen(conflict) && conflict.type === "chase" && fleetDistance(conflict).mismatched,
			// A finished chase's ending moves, and the leap an Impact between vehicles offers (p369).
			endings: endingMoves(conflict),
			leap: Boolean(conflict.leap) && (conflict.status !== "active" || conflict.leap.round === conflict.round)
		};
		// A partial render (a pick, another hand) draws only the stage, so only its context is worked out.
		const drawing = (part) => !options.parts || options.parts.includes(part);
		if (drawing("board")) context.board = this.#boardContext(view);
		if (drawing("stage")) context.stage = this.#stageContext(view);
		if (isGM && drawing("drawer")) context.drawer = this.#drawerContext(view);
		return context;
	}

	/**
	 * The top of the window: the Lead, the round, the step strip and what to do now.
	 * @param {object} view What _prepareContext works out for every part.
	 */
	#boardContext({ conflict, stage, sides, isGM, active, grouped, facts: ctaFacts }) {
		const lead = Math.max(0, Math.min(LEAD_MAX, conflict.lead));
		const cta = callToAction(ctaFacts);
		const allPairs = grouped ? groupPairs(conflict) : [];
		const pairs = allPairs.filter((pair) => pair.status === "active");
		const step = conflict.step;
		const facts = this.#infoLines(conflict);
		if (conflict.combat) facts.push(t("spycraft.conflict.info.combat"));
		return {
			name: conflict.name,
			type: t(`spycraft.conflict.types.${conflict.type}`),
			round: t("spycraft.conflict.roundOf", { round: conflict.round }),
			duration: durationLabel(conflict.duration),
			elapsed: durationLabel(conflict.elapsed),
			lead: {
				value: conflict.lead,
				cells: Array.from({ length: LEAD_MAX + 1 }, (_, index) => ({ value: index, here: index === lead, goal: index === 0 || index === LEAD_MAX })),
				nudge: isGM && active,
				predator: sides[sideOf(conflict, "predator")].sideName,
				prey: sides[sideOf(conflict, "prey")].sideName,
				tooltip: t("spycraft.conflict.board.leadHint")
			},
			facts,
			strip: stepStrip(stage).map((entry) => ({
				...entry, label: t(`spycraft.conflict.stages.${entry.key}`), current: entry.state === "current", done: entry.state === "done"
			})),
			cta: { text: localizeMessage(cta), tone: cta.tone, icon: cta.icon },
			group: grouped ? {
				name: conflict.group.name,
				order: t(`spycraft.conflict.pursuitOrder.${conflict.group.kind}`),
				pairs: allPairs.map((pair) => ({ id: pair.id, name: pair.name, lead: pair.lead, step: t(`spycraft.conflict.steps.${pair.step}`), here: pair.id === conflict.id })),
				canReveal: isGM && active && pairs.every((pair) => pair.step === "choose" && pair.picked.a && pair.picked.b),
				isChoose: active && step === "choose",
				canResolve: isGM && active && pairs.some((pair) => pair.step === "roll") && pairs.every((pair) => pair.step !== "choose"),
				canNext: isGM && active && pairs.every((pair) => ["outside", "paused"].includes(pair.step))
			} : null
		};
	}

	/**
	 * The middle of the window: only what the current step needs, and its buttons.
	 * @param {object} view What _prepareContext works out for every part.
	 */
	#stageContext(view) {
		const { conflict, stage, ordered, active, prompts, isGM } = view;
		const winner = conflict.outcome?.winner;
		const suggestion = isGM && active && conflict.round === 1 && conflict.step === "choose" ? suggestedLead(conflict) : null;
		const context = {
			key: stage,
			// The round's result stays up until the next round begins.
			outcome: winner ? `${t("spycraft.conflict.wonRound", { name: sideName(conflict, winner), margin: conflict.outcome.margin })} · ${t("spycraft.conflict.advantageCount", { count: conflict.outcome.advantages ?? 0 })}` : "",
			// The GC sees the setup's suggested Lead before the first round is under way.
			suggested: suggestion && suggestion.lead !== conflict.lead ? suggestion.lead : null,
			impervious: Boolean(suggestion?.impervious),
			concede: [],
			actions: stageActions(view.facts).map((button) => ({ ...button, label: t(button.label), tooltip: button.tooltip ? t(button.tooltip) : "" })),
			applied: []
		};
		if (active) {
			context.concede = ordered.filter((side) => side.controls)
				.map((side) => ({ key: side.key, label: t("spycraft.conflict.concedeSide", { name: side.label }) }));
		}
		// The core commands a hack's Advantages left the winner this round, on the opponent's computer (p375).
		context.commands = active && conflict.type === "hacking" ? ordered.filter((side) => side.controls).flatMap((side) => {
			const left = conflict.sides[side.key].commands ?? {};
			if (!conflict.sides[otherSide(side.key)].computer) return [];
			return ROUND_GRANTS.filter((grant) => left[grant] > 0)
				.map((grant) => ({ key: side.key, grant, label: t(`spycraft.coreCommand.use.${grant}`, { name: side.label, count: left[grant] }) }));
		}) : [];
		if (conflict.applied && ["checks", "next"].includes(stage)) {
			context.applied = Object.entries(conflict.applied.choices).map(([key, count]) => advantageEntry(conflict.type, key, count));
		}
		switch (stage) {
			case "choose":
			case "reveal":
				context.choose = this.#chooseContext(view);
				break;
			case "roll":
				context.faceoff = { sides: ordered };
				break;
			case "advantages":
				context.advantages = this.#advantagesContext(conflict);
				break;
			case "checks":
				context.checks = { prompts };
				break;
			case "next":
				break;
			default:
				context.ended = this.#winnerText(conflict);
		}
		context.foot = context.concede.length > 0 || context.commands.length > 0 || context.actions.length > 0;
		return context;
	}

	/**
	 * The hands to pick from (only the sides this user plays), and a face-down
	 * card for each side showing whether it has picked.
	 * @param {object} view What _prepareContext works out for every part.
	 */
	#chooseContext({ conflict, ordered }) {
		const controlled = ordered.filter((side) => side.controls);
		const shown = activeHand(controlled, this.#hand, conflict);
		return {
			backs: ordered.map((side) => ({ key: side.key, label: side.sideName, picked: side.picked })),
			switcher: controlled.length > 1
				? controlled.map((side) => ({ key: side.key, label: side.sideName, picked: side.picked, active: side.key === shown }))
				: [],
			hands: controlled.map((side) => ({
				key: side.key,
				active: side.key === shown,
				title: t("spycraft.conflict.hand.title", { name: side.sideName }),
				cards: side.hand
			}))
		};
	}

	/**
	 * The winner's Advantages to choose, with the text each says at every count.
	 * @param {object} conflict
	 */
	#advantagesContext(conflict) {
		const winner = conflict.outcome?.winner;
		const count = conflict.outcome?.advantages ?? 0;
		const context = { count };
		if (!winner || !controlsSide(conflict, winner)) return context;
		const offered = sideAdvantages(conflict, winner);
		this.#levels.clear();
		context.picker = offered.map((key) => {
			const levels = Array.from({ length: Math.max(1, count) }, (_, index) => advantageEntry(conflict.type, key, index + 1));
			this.#levels.set(key, levels.map((level) => level.text));
			return { key, name: levels[0].name, text: levels[0].text };
		});
		context.smash = conflict.type === "chase" && conflict.setup.smash?.side === winner && conflict.setup.smash.points > 0;
		// Back Door and Silhouette may wipe out the opponent's instead (p375).
		if (conflict.type === "hacking") {
			const key = ["backDoor", "silhouette"].find((entry) => offered.includes(entry));
			const wipes = key ? hackWipes(conflict.setup, key) : 0;
			if (wipes) context.wipes = { max: wipes, label: t(`spycraft.conflict.wipe.${key}`) };
		}
		if (conflict.type === "chase") {
			const loser = otherSide(winner);
			// Room: the grade to leave the chase in, checked against the picks when applied (p369).
			if (offered.includes("room")) context.roomOptions = choices(roomChoices(conflict.setup.room, 3), "spycraft.conflict.room");
			// Lead: extra points may come off the opponent's Smash (p369).
			if (offered.includes("lead") && conflict.setup.smash?.side === loser) context.smashInstead = conflict.setup.smash.points;
			// Impact: the opponent the winner strikes (p369).
			if (offered.includes("impact")) {
				context.impactOptions = conflict.sides[loser].actors.map((uuid) => fromUuidSync(uuid))
					.filter((actor) => actor && actor.type !== "organization").map((actor) => ({ value: actor.uuid, label: actor.name }));
			}
		}
		return context;
	}

	/**
	 * The GC's drawer: the type's setup, each side's own fields, the changes
	 * waiting to be applied, and ending or deleting the conflict.
	 * @param {object} view What _prepareContext works out for every part.
	 */
	#drawerContext({ conflict, ordered, active }) {
		return {
			open: this.#drawerOpen,
			active,
			page: CONFLICT_TYPES[conflict.type].page,
			changes: (conflict.changes ?? []).filter((entry) => !entry.status).map((entry) => ({ id: entry.id, text: entry.text })),
			setupFields: setupFields(conflict),
			sides: ordered.map((side) => ({
				key: side.key, heading: side.sideName, roller: side.roller, members: side.members, fields: sideFields(conflict, side.key)
			})),
			endOptions: [
				{ value: "a", label: conflict.sides.a.label },
				{ value: "b", label: conflict.sides.b.label },
				{ value: "none", label: t("spycraft.conflict.nobody") }
			]
		};
	}

	/**
	 * @param {object} conflict
	 * @returns {string} Who won, once it's over.
	 */
	#winnerText(conflict) {
		if (conflict.status === "active") return "";
		return conflict.winner === "none" ? t("spycraft.conflict.noWinner") : t("spycraft.conflict.won", { name: sideName(conflict, conflict.winner) });
	}

	/**
	 * @param {object} conflict
	 * @returns {boolean} Whether the two rolls are level on result and bonus with no roll-off to settle it.
	 */
	#tied(conflict) {
		const [a, b] = ["a", "b"].map((side) => readRoll(conflict, side));
		return Boolean(a && b && a.result === b.result && a.bonus === b.bonus && conflict.rollOff.a === conflict.rollOff.b);
	}


	/**
	 * One side as the tracker shows it.
	 * @param {object} conflict
	 * @param {string} key
	 * @param {Map<string, string>} uuids The Strategy cards' compendium entries.
	 */
	#sideContext(conflict, key, uuids) {
		const side = conflict.sides[key];
		const role = roleOf(conflict, key);
		const controls = controlsSide(conflict, key);
		const isGM = game.user.isGM;
		const active = conflict.status === "active";
		const strategy = findStrategy(conflict.type, conflict.strategies[key]);
		const roller = sideRoller(conflict, key);
		const roll = conflict.step === "roll" || conflict.outcome ? (conflict.results?.[key] ?? readRoll(conflict, key)) : null;
		const rollStep = active && conflict.step === "roll";
		// Helpers roll once the leader has (p93).
		const helpRolls = rollStep ? helperRolls(conflict, key) : new Map();
		const helpers = sideHelpers(conflict, key).map((actor) => {
			const rolled = helpRolls.get(actor.uuid);
			return {
				uuid: actor.uuid,
				name: actor.name,
				roll: rolled ? (rolled.hidden && !isGM ? t("spycraft.conflict.rolledHidden") : t(`spycraft.conflict.help.${rolled.success ? "pass" : "fail"}`, { result: rolled.result })) : "",
				canRoll: rollStep && Boolean(roll) && !rolled && (isGM || actor.isOwner)
			};
		});
		const modifiers = strategy ? sideModifiers(conflict, key) : null;
		const check = strategy ? sideCheck(conflict, key) : null;
		const uuidOf = (entry) => uuids.get(`${conflict.type}.${entry.key}`) ?? "";
		const context = {
			key,
			role,
			roleLabel: t(`spycraft.conflict.roles.${role}`),
			label: side.label,
			sideName: sideName(conflict, key),
			roller: roller?.name ?? t("spycraft.conflict.flatSideBonus", { bonus: signed(flatBonus(conflict, key)) }),
			members: side.actors.map((uuid) => fromUuidSync(uuid)?.name).filter(Boolean).join(", "),
			controls,
			mine: isGM ? !playedByPlayers(conflict, key) : controls,
			picked: Boolean(conflict.picked[key]),
			card: strategy ? strategyCardContext(strategy, { uuid: uuidOf(strategy) }) : null,
			modifiers: modifiers?.rows.map((row) => ({
				label: t(`spycraft.conflict.modifiers.${row.label}`), value: signed(row.value), error: row.error ? signed(row.error) : ""
			})) ?? [],
			total: modifiers ? signed(modifiers.modifier) : "",
			error: modifiers?.error ? signed(modifiers.error) : "",
			check: check && roller ? (check.attribute ? checkLabel(check.skill, check.check, check.attribute) : checkTitle(check.skill, check.check)) : "",
			roll: roll ? (roll.hidden && !isGM ? t("spycraft.conflict.rolledHidden") : String(roll.result)) : "",
			rolled: Boolean(roll),
			// One card counts for a side each round, the first; deleting it lets the side roll again (M157).
			rerollHint: rollStep && Boolean(roll) && controls && !conflict.flat?.[key] && Boolean(conflict.cards),
			critical: roll?.critical && !roll.hidden,
			criticalFailure: roll?.criticalFailure && !roll.hidden,
			rollOff: conflict.rollOff[key],
			canRoll: rollStep && !roll && (roller ? controls : isGM),
			twists: canTwist(conflict, key) && controls && conflict.step === "roll" && roller
				? CONFLICT_TYPES[conflict.type].twist.map(([skill, attribute], index) => ({
					index, label: skillLabel(skill, attribute)
				}))
				: [],
			covers: (side.covers ?? []).join(", "),
			helpers,
			splintered: splintered(conflict, key),
			reserve: side.reserve ? t("spycraft.conflict.reserveLeft", { count: side.reserve }) : "",
			favors: (side.favors ?? []).length,
			canDemand: active && controls && (side.favors ?? []).length > 0,
			hand: []
		};
		// Only the side's own users (and the GC) see the Strategies it may pick.
		if (active && conflict.step === "choose" && controls) {
			const picked = conflict.picked[key] ? rememberedPick(conflict, key) : "";
			context.hand = handOrder(sideStrategies(conflict, key).map(({ strategy: entry, met, terms }) => strategyCardContext(entry, {
				terms, met, picked: entry.key === picked, pickSide: key, compact: true, uuid: uuidOf(entry)
			})));
		}
		return context;
	}

	/**
	 * A pending check an Advantage called for.
	 * @param {object} conflict
	 * @param {object} prompt
	 */
	#promptContext(conflict, prompt) {
		const controls = controlsSide(conflict, prompt.side);
		const roll = readRoll(conflict, prompt.side, prompt);
		// A roll made blind shows players neither its result nor what it came to, until the GC settles it (M157).
		const veiled = Boolean(roll?.hidden) && !game.user.isGM && !prompt.status;
		const status = veiled ? null : promptStatus(conflict, prompt);
		const saves = prompt.kind === "crisis" ? crisisCheck(conflict, roleOf(conflict, prompt.side)).saves : null;
		return {
			id: prompt.id,
			side: prompt.side,
			// A Crisis is each participant's own, so it names them (p369, p372; M123).
			name: (prompt.kind === "crisis" && prompt.actor && fromUuidSync(prompt.actor)?.name) || sideName(conflict, prompt.side),
			kind: t(`spycraft.conflict.prompts.${prompt.kind}`),
			dc: prompt.dc,
			arrival: prompt.arrival ? t(`spycraft.conflict.arrival.${prompt.arrival}`) : "",
			status,
			statusLabel: status ? t(`spycraft.conflict.status.${status}`) : t(veiled ? "spycraft.conflict.rolledHidden" : "spycraft.conflict.status.waiting"),
			roll: veiled ? "" : roll?.result ?? "",
			canRoll: controls && !status && !roll,
			saves: saves ? saves.map((key) => ({ key, label: t(`spycraft.saves.${key}`) })) : null,
			// A Profile's Canvass Area or Perception, the roller's pick (p387; M143).
			checks: !saves && (PROMPT_CHECKS[prompt.kind]?.length ?? 0) > 1
				? PROMPT_CHECKS[prompt.kind].map((entry, index) => ({ index, label: checkTitle(entry.skill, entry.check) })) : null,
			// As the action checks: only one not yet rolled (M157).
			canSkip: controls && !status && !roll && conflict.step === "prompts" && ["crisis", "trace", "probe"].includes(prompt.kind),
			isGM: game.user.isGM
		};
	}

	/**
	 * Lines about the state of play: distance, speed, fuel and Smash in a
	 * chase; publicity in a manhunt; back doors, old and new, and silhouettes in a hack.
	 * @param {object} conflict
	 * @returns {string[]}
	 */
	#infoLines(conflict) {
		const lines = [];
		const setup = conflict.setup;
		if (conflict.type === "chase") {
			const { feet, mismatched } = fleetDistance(conflict);
			lines.push(t("spycraft.conflict.info.distance", { feet: feet * Math.max(0, conflict.lead), per: feet }));
			if (mismatched) lines.push(t("spycraft.conflict.info.mismatched"));
			// A side of several vehicles, its leader first (p366; M158).
			for (const side of ["a", "b"]) {
				const vehicles = sideVehicles(conflict.sides[side]).map((uuid) => fromUuidSync(uuid)?.name).filter(Boolean);
				if (vehicles.length > 1) lines.push(t("spycraft.conflict.fleet.vehicles", { name: conflict.sides[side].label, vehicles: vehicles.join(", ") }));
			}
			const speed = chaseSpeed(setup.room, chaseTops(conflict));
			if (speed != null) lines.push(t("spycraft.conflict.info.speed", { speed }));
			lines.push(t("spycraft.conflict.info.fuel", { minutes: conflict.round - (conflict.step === "choose" ? 1 : 0) }));
			if (setup.smash?.side) lines.push(t("spycraft.conflict.info.smash", { name: conflict.sides[setup.smash.side].label, points: setup.smash.points }));
			// Attack and Defense won last round still count against the other participants (p369).
			for (const side of ["a", "b"]) {
				const edge = conflict.sides[side].edge;
				if (edge?.attack) lines.push(t("spycraft.conflict.info.attackEdge", { name: conflict.sides[side].label, bonus: edge.attack, threat: edge.threat }));
				if (edge?.defense) lines.push(t("spycraft.conflict.info.defenseEdge", { name: conflict.sides[side].label, bonus: edge.defense, error: edge.error }));
			}
		}
		// A lasting seduction's rounds still to play (p60, p379).
		if (conflict.lasting) lines.push(t(`spycraft.conflict.info.lasting.${conflict.lasting.kind}`, { left: conflict.lasting.left ?? 0 }));
		if (conflict.fight && conflict.status === "active" && conflict.fight.status !== "over") lines.push(t(`spycraft.conflict.info.fight.${conflict.fight.kind}`));
		if (raidPending(conflict)) lines.push(t("spycraft.conflict.info.raid"));
		// How much of the round each side must be there for (p370–389; M143).
		const names = Object.fromEntries(ROLES.map((role) => [role, sideName(conflict, sideOf(conflict, role))]));
		for (const fact of involvementFacts(conflict, names)) lines.push(t(fact.key, { ...fact.data, time: fact.time ? localizeMessage(fact.time) : "" }));
		if (conflict.type === "manhunt") {
			const limit = publicityLimit(setup.authority, setup.notoriety);
			lines.push(t("spycraft.conflict.info.publicity", { publicity: setup.publicity ?? 0, limit: limit ?? "∞" }));
		}
		if (conflict.type === "hacking") {
			// What earlier hacks left: a back door to start from and the defender's silhouettes (p371, p375).
			if (setup.priorBackDoor != null) lines.push(t("spycraft.conflict.info.priorBackDoor", { lead: setup.priorBackDoor }));
			if (setup.silhouettes) lines.push(t("spycraft.conflict.info.silhouettes", { count: setup.silhouettes, name: conflict.sides[sideOf(conflict, "predator")].label }));
			if (setup.backDoor != null) lines.push(t("spycraft.conflict.info.backDoor", { lead: setup.backDoor }));
		}
		if (conflict.paused) lines.push(t("spycraft.conflict.info.paused", { rounds: conflict.paused }));
		return lines;
	}

	/** @override Each part's listeners, bound only when that part is drawn again. */
	_attachPartListeners(partId, element, options) {
		super._attachPartListeners(partId, element, options);
		if (partId === "drawer") {
			// The GC's inputs save as they change.
			for (const input of element.querySelectorAll("[data-path]")) {
				input.addEventListener("change", () => {
					const id = this.selected;
					if (id) conflictAction("patch", { id, path: input.dataset.path, value: inputValue(input) });
				});
			}
			const drawer = element.matches("details.spycraft-conflict__drawer") ? element : element.querySelector("details.spycraft-conflict__drawer");
			drawer?.addEventListener("toggle", () => {
				this.#drawerOpen = drawer.open;
			});
		}
		if (partId === "stage") {
			// Keep the Advantages' count, and what each comes to, in view as the winner picks.
			const picker = element.querySelector(".spycraft-conflict__picker");
			if (picker) {
				picker.addEventListener("input", () => this.#updatePicker(picker));
				this.#updatePicker(picker);
			}
		}
	}

	/**
	 * Show how many Advantages are left, mark the chosen ones with the text for
	 * their count, and stop adding once none are left.
	 * @param {HTMLElement} picker
	 */
	#updatePicker(picker) {
		const count = Number(picker.dataset.count) || 0;
		const rows = [...picker.querySelectorAll("li.spycraft-conflict__advantage")];
		const total = rows.reduce((sum, row) => sum + (Number(row.querySelector("input[type=number]")?.value) || 0), 0);
		const left = count - total;
		const counter = picker.querySelector(".spycraft-conflict__left");
		if (counter) {
			counter.textContent = left >= 0 ? t("spycraft.conflict.advantagesLeft", { count: left }) : t("spycraft.conflict.advantagesOver", { count: -left });
			counter.classList.toggle("spycraft-conflict__left--over", left < 0);
			counter.classList.toggle("spycraft-conflict__left--done", left === 0);
		}
		for (const row of rows) {
			const value = Number(row.querySelector("input[type=number]")?.value) || 0;
			row.classList.toggle("spycraft-conflict__advantage--chosen", value > 0);
			const text = row.querySelector(".spycraft-conflict__advantage-text");
			const levels = this.#levels.get(row.dataset.key) ?? [];
			if (text && levels.length) text.textContent = levels[Math.min(levels.length, Math.max(1, value)) - 1];
			const add = row.querySelector("[data-action=stepAdvantage][data-change='1']");
			if (add) add.disabled = left <= 0;
			const remove = row.querySelector("[data-action=stepAdvantage][data-change='-1']");
			if (remove) remove.disabled = value <= 0;
		}
	}

	static #onSelect(_event, target) {
		this.selected = target.dataset.id;
		this.render();
	}

	/** Start a conflict from the actors on the scene, the world's agents and its organizations (GC). */
	static async #onNew() {
		const seen = new Set();
		const candidates = [];
		const add = (actor) => {
			if (!actor || seen.has(actor.uuid) || !["agent", "npc", "vehicle", "organization"].includes(actor.type)) return;
			seen.add(actor.uuid);
			candidates.push({ uuid: actor.uuid, name: actor.name, img: actor.img });
		};
		for (const token of canvas?.scene?.tokens ?? []) add(token.actor);
		for (const actor of game.actors.filter((entry) => entry.type === "agent")) add(actor);
		// An organization on a side gives it its Ratings, as the Prey of an infiltration (p377).
		for (const actor of game.actors.filter((entry) => entry.type === "organization")) add(actor);
		const form = await formDialog("new-conflict", {
			typeOptions: choices(CONFLICT_KEYS, "spycraft.conflict.types"),
			pursuitOptions: choices(PURSUITS, "spycraft.conflict.pursuits"),
			pursuitTypes: PURSUIT_TYPES.map((key) => t(`spycraft.conflict.types.${key}`)).join(", "),
			hunterRoles: HUNTER_ROLES.map((role, index) => ({ value: role, label: t("spycraft.conflict.hunter", { number: index + 2 }) })),
			candidates
		}, t("spycraft.conflict.newTitle"), { label: t("spycraft.conflict.start"), icon: "fa-solid fa-chess-knight", okIcon: "fa-solid fa-flag" });
		if (!form) return;
		const data = foundry.utils.expandObject(form);
		const members = (role) => Object.entries(data.role ?? {}).filter(([, value]) => value === role).map(([index]) => candidates[Number(index)]?.uuid).filter(Boolean);
		const sides = Object.fromEntries([["a", "predator"], ["b", "prey"]].map(([key, role]) => [key, {
			actors: members(role),
			label: data[role]?.label ?? "",
			bonus: Number(data[role]?.bonus) || 0
		}]));
		// More hunting groups make a chain or several hunters after one Prey (p366, p385).
		const hunters = HUNTER_ROLES.map((role) => ({ actors: members(role), label: "", bonus: 0 }));
		const answer = await startConflict({ type: data.type, name: data.name, pursuit: data.pursuit, sides, hunters });
		if (answer?.id) ConflictTracker.show(answer.id);
	}

	/** Pick a card; a side may change its pick until the reveal. */
	static async #onPick(_event, target) {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const { side, strategy } = target.dataset;
		const answer = await conflictAction("pick", { id: conflict.id, side, strategy });
		if (!answer?.picked) return;
		// The world only records that a side has picked, and the active GC's client which; anyone else keeps their own.
		if (game.users.activeGM !== game.user) await rememberPick(conflict, side, strategy, answer.picked);
		// Move on to a hand that still has to pick. The saved pick draws the rest again.
		this.#hand = null;
		this.render({ parts: ["stage"] });
	}

	/** Show another side's hand, for a user who plays both. */
	static #onShowHand(_event, target) {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		this.#hand = { id: conflict.id, round: conflict.round, side: target.dataset.side };
		this.render({ parts: ["stage"] });
	}

	/** Open a card's compendium entry, with the book's own text when it's been imported. */
	static async #onViewStrategy(_event, target) {
		const item = await fromUuid(target.dataset.uuid);
		item?.sheet?.render(true);
	}

	/** Add or remove one of an Advantage, within what the winner may take. */
	static #onStepAdvantage(_event, target) {
		const picker = target.closest(".spycraft-conflict__picker");
		const input = picker?.querySelector(`input[type=number][name="${target.dataset.key}"]`);
		if (!input) return;
		const max = Number(input.max) || 0;
		input.value = String(Math.max(0, Math.min(max, (Number(input.value) || 0) + Number(target.dataset.change))));
		input.dispatchEvent(new Event("input", { bubbles: true }));
	}

	/** Buttons whose action needs only the conflict. */
	static async #onSimple(_event, target) {
		const answer = await conflictAction(target.dataset.action, { id: this.selected });
		if (answer?.id) ConflictTracker.show(answer.id);
	}

	/** Let go of a Rating the GC typed, back to the side's documents (M158). */
	static async #onUseDocument(_event, target) {
		await conflictAction("useDocument", { id: this.selected, path: target.dataset.path });
	}

	/**
	 * Inflict an act of violence or torture on an interrogation's Prey (p382; M124): its lethal damage, and for torture
	 * whether it was a critical injury. The act sets the duress once it qualifies; a Prey free to leave never submits.
	 */
	static async #onInflict() {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const form = await askFields({
			title: t("spycraft.conflict.inflict.title"), icon: "fa-solid fa-hand-back-fist", hint: t("spycraft.conflict.inflict.hint"),
			fields: [
				{ name: "act", label: t("spycraft.conflict.inflict.act"), value: "violence", options: ["violence", "torture"].map((value) => ({ value, label: t(`spycraft.conflict.inflict.${value === "torture" ? "actTorture" : "actViolence"}`) })) },
				{ name: "damage", label: t("spycraft.conflict.inflict.damage"), value: 5, min: 0 },
				{ name: "critical", label: t("spycraft.conflict.inflict.critical"), value: "no", options: ["no", "yes"].map((value) => ({ value, label: t(`spycraft.conflict.inflict.criticalChoice.${value}`) })) }
			],
			ok: t("spycraft.conflict.inflict.ok")
		});
		if (form) await conflictAction("inflict", { id: conflict.id, act: form.act, damage: form.damage, critical: form.critical === "yes" });
	}
	/** Start an Extract File's transfer (p375; M124): whose, the file's Complexity DC, and any Research time. */
	static async #onTransfer() {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const form = await askFields({
			title: t("spycraft.conflict.transferTitle"), icon: "fa-solid fa-file-export", hint: t("spycraft.conflict.transferHint"),
			fields: [
				{ name: "side", label: t("spycraft.conflict.transferSide"), value: sideOf(conflict, "predator"), options: ["a", "b"].map((side) => ({ value: side, label: conflict.sides[side].label })) },
				{ name: "dc", label: t("spycraft.conflict.transferDc"), value: 20, min: 1 },
				{ name: "research", label: t("spycraft.conflict.transferResearch"), value: 0, min: 0 }
			],
			ok: t("spycraft.conflict.startTransfer")
		});
		if (form) await conflictAction("startTransfer", { id: conflict.id, side: form.side, dc: form.dc, research: form.research });
	}

	/** How a Showdown's or Confront's fight went (p380, p387): read from the fighters, or the GC's word. */
	static async #onFight(_event, target) {
		const outcome = {
			fightRead: { read: true },
			fightPredator: { preyOut: true },
			fightPrey: { predatorOut: true },
			fightNone: {}
		}[target.dataset.action];
		if (outcome) await conflictAction("settleFight", { id: this.selected, ...outcome });
	}

	/** How a Raid's escape went (p380; M143): the Predator got out, or was caught. */
	static async #onRaid(_event, target) {
		await conflictAction("settleRaid", { id: this.selected, caught: target.dataset.action === "raidCaught" });
	}

	static async #onRoll(_event, target) {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const twist = target.dataset.twist === undefined || target.dataset.twist === "" ? null : Number(target.dataset.twist);
		await rollForSide(conflict, target.dataset.side, twist);
	}

	static async #onHelperRoll(_event, target) {
		const conflict = getConflict(this.selected);
		if (conflict) await rollForHelper(conflict, target.dataset.side, target.dataset.helper);
	}

	/**
	 * The GC settles the conflict the quick way (p373, p382, p384), with the numbers worked out from the sides to start
	 * from: a hack's or manhunt's Challenges and DC, an interrogation's DC and Table 6.11 modifiers.
	 */
	static async #onQuick() {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const predator = sideOf(conflict, "predator");
		const prey = sideOf(conflict, "prey");
		const preyRoller = getActor(conflict.sides[prey].roller);
		const bonus = (skill, attribute) => (preyRoller?.system?.skills?.[skill] ? previewCheck(preyRoller, skill, null, attribute).bonus : flatBonus(conflict, prey));
		let numbers;
		if (conflict.type === "hacking") {
			// The Prey's ratings with Ice Man's raise on the one it was set on (p39).
			const { computer, security } = sideFacts(conflict, prey).stats;
			numbers = quickHack({
				rating: Number.isFinite(computer) ? computer : security ?? 0,
				sysOp: preyRoller?.system?.skills?.computers ? previewCheck(preyRoller, "computers", null, "int").bonus : null,
				threatLevel: currentThreatLevel()
			});
		} else if (conflict.type === "manhunt") numbers = quickManhunt({ lead: conflict.lead, blend: bonus("blend", "cha") });
		else {
			const situation = sideModifiers(conflict, predator);
			numbers = quickInterrogation({ bluff: bonus("bluff", "cha"), force: conflict.setup.force, situation: { check: situation.modifier, error: situation.error } });
		}
		const task = QUICK_VERSIONS[conflict.type].how === "task";
		const form = await askFields({
			title: t("spycraft.conflictEndings.quickTitle"),
			icon: "fa-solid fa-forward-fast",
			hint: t(`spycraft.conflictEndings.quickHint.${conflict.type}`),
			fields: [
				...(task ? [{ name: "challenges", label: t("spycraft.conflictEndings.challenges"), value: numbers.challenges, min: 1 }] : []),
				{ name: "dc", label: t("spycraft.check.dc"), value: numbers.dc, min: 0 },
				...(task ? [] : [
					{ name: "modifier", label: t("spycraft.conflictEndings.modifier"), value: numbers.modifier },
					{ name: "error", label: t("spycraft.conflictEndings.error"), value: numbers.error }
				])
			],
			ok: t("spycraft.conflictEndings.quickOk")
		});
		if (!form) return;
		await conflictAction("quickVersion", { id: conflict.id, ...form, attribute: numbers.attribute });
	}

	/** With the GC's permission, those in the Impact winner's vehicle leap onto the other (p369): the GC picks who. */
	static async #onLeap() {
		const conflict = getConflict(this.selected);
		const vehicle = getActor(conflict?.leap?.vehicle);
		if (!conflict || !vehicle) return;
		const aboard = aboardOf(vehicle).filter((actor) => actor?.system?.isCharacter);
		const picked = aboard.length ? await chooseMany({
			title: t("spycraft.conflict.leapAboard"), icon: "fa-solid fa-person-falling", hint: t("spycraft.conflict.leapAboardHint"),
			entries: aboard.map((actor, index) => ({ id: `leaper${index}`, label: actor.name, checked: actor.uuid !== vehicle.system.driver })),
			ok: t("spycraft.conflict.leapAboard")
		}) : new Set();
		if (!picked) return;
		const actors = aboard.filter((_actor, index) => picked.has(`leaper${index}`)).map((actor) => actor.uuid);
		await conflictAction("leapAboard", { id: conflict.id, actors });
	}

	/** Call in a Favor (p389). One won with a Strategy Table 6.17 marks asks how long it takes, for the round (p390; M143). */
	static async #onDemandFavor(_event, target) {
		const side = target.dataset.side;
		const favor = getConflict(this.selected)?.sides[side]?.favors?.[0];
		let minutes = 0;
		if (favor?.timed) {
			const form = await askFields({
				title: t("spycraft.conflict.favorTitle"), icon: "fa-solid fa-clock", hint: t("spycraft.conflict.favorTimeHint"),
				fields: [{ name: "minutes", label: t("spycraft.conflict.favorMinutes"), value: 10, min: 0 }],
				ok: t("spycraft.conflict.demandFavor")
			});
			if (!form) return;
			minutes = form.minutes;
		}
		await conflictAction("demandFavor", { id: this.selected, side, minutes });
	}

	static async #onSettleChange(_event, target) {
		await conflictAction("settleChange", { id: this.selected, change: target.dataset.change, apply: target.dataset.apply === "1" });
	}

	static async #onPromptRoll(_event, target) {
		const conflict = getConflict(this.selected);
		const prompt = conflict?.prompts.find((entry) => entry.id === target.dataset.prompt);
		if (prompt) await rollForPrompt(conflict, prompt, target.dataset.save, target.dataset.check);
	}

	static async #onPromptSkip(_event, target) {
		await conflictAction("promptSkip", { id: this.selected, prompt: target.dataset.prompt });
	}

	static async #onPromptSet(_event, target) {
		await conflictAction("promptSet", { id: this.selected, prompt: target.dataset.prompt, status: target.dataset.status });
	}

	static async #onApplyAdvantages() {
		const picker = this.element.querySelector(".spycraft-conflict__picker");
		const counts = Object.fromEntries([...picker.querySelectorAll("li input[type=number]")].map((input) => [input.name, Number(input.value) || 0]));
		const spendSmash = Boolean(picker.querySelector("[name=spendSmash]")?.checked);
		// Not "room": that's the Room Advantage's own count input.
		const room = picker.querySelector("[name=roomGrade]")?.value || null;
		const smashInstead = Number(picker.querySelector("[name=smashInstead]")?.value) || 0;
		const impactTarget = picker.querySelector("[name=impactTarget]")?.value ?? "";
		const wipes = Number(picker.querySelector("[name=wipes]")?.value) || 0;
		await conflictAction("advantages", { id: this.selected, choices: counts, spendSmash, room, smashInstead, impactTarget, wipes });
	}

	/** The GC nudges the Lead by hand. */
	static async #onLead(_event, target) {
		const conflict = getConflict(this.selected);
		if (conflict) await conflictAction("patch", { id: conflict.id, path: "lead", value: conflict.lead + Number(target.dataset.change) });
	}

	/** Run one of the core commands an Advantage left a side this round (p375). */
	static async #onCoreCommands(_event, target) {
		const conflict = getConflict(this.selected);
		const side = target.dataset.side;
		const computer = conflict?.sides[otherSide(side)]?.computer;
		if (!computer) return;
		await openCoreCommands(computer, { grant: target.dataset.grant, conflict: conflict.id, side, actor: conflict.sides[side].roller ?? "" });
	}

	static async #onConcede(_event, target) {
		const confirmed = await spycraftDialog.confirm({
			window: { title: t("spycraft.conflict.concede") },
			content: `<p>${t("spycraft.conflict.concedeConfirm")}</p>`
		}, this);
		if (confirmed) await conflictAction("concede", { id: this.selected, side: target.dataset.side });
	}

	static async #onEnd() {
		const winner = this.element.querySelector("[name=endWinner]")?.value ?? "none";
		await conflictAction("end", { id: this.selected, winner });
	}

	static async #onDelete() {
		const confirmed = await spycraftDialog.confirm({
			window: { title: t("spycraft.conflict.delete") },
			content: `<p>${t("spycraft.conflict.deleteConfirm")}</p>`
		}, this);
		if (confirmed) await conflictAction("delete", { id: this.selected });
	}
}

/** Called during init: keep the window current, and open it once for players drawn into a new conflict. */
export function registerConflictTracker() {
	const opened = new Set();
	Hooks.on(CONFLICT_HOOK, () => {
		ConflictTracker.refresh();
		if (game.user.isGM) return;
		for (const conflict of conflictList()) {
			if (conflict.status !== "active" || opened.has(conflict.id)) continue;
			opened.add(conflict.id);
			if (["a", "b"].some((side) => controlsSide(conflict, side)) && !ConflictTracker.instance) ConflictTracker.show(conflict.id);
		}
	});
	Hooks.once("ready", () => {
		for (const conflict of conflictList()) opened.add(conflict.id);
	});
}
