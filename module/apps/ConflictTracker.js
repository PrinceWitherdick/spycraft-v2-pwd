import { openCoreCommands } from "../actions/core-commands.js";
import { ROUND_GRANTS } from "../rules/core-commands.js";
import { askFields, chooseMany, previewCheck } from "../actions/check.js";
import { currentThreatLevel } from "../actions/threat-level.js";
import { QUICK_VERSIONS, quickCancellable, quickHack, quickInterrogation, quickManhunt, quickOpen } from "../rules/conflict-endings.js";
import { RATINGS } from "../rules/organizations.js";
import {
	AUTO_HOOK,
	advantageEntry,
	autoCountdown,
	canTwist,
	conflictAction,
	conflictList,
	controlsSide,
	durationLabel,
	endingMoves as conflictEndingMoves,
	flatBonus,
	getConflict,
	groupPairs,
	helperRolls,
	holdsIceMan,
	missingHelpers,
	rollsTied,
	promptStatus,
	readRoll,
	rememberPick,
	rememberedPick,
	rollForHelper,
	rollForPrompt,
	bribeFloor,
	rollForSide,
	sideAdvantages,
	sideCheck,
	sideFacts,
	sideHelpers,
	sideModifiers,
	sideName,
	sideRoller,
	sideStrategies,
	stopAuto,
	suggestedLead,
	recordLine,
	undoFor
} from "../actions/conflict.js";
import { bestCards, cardShown, endingUnsettled, handAdvantages, keptCounts, nudges, pickerExtras, randomCard, untaken } from "../rules/conflict-table.js";
import { playNotice } from "../audio/notice.js";
import { checkLabel, checkTitle, keyOptions, localizeMessage, money, signed, skillLabel, t, warn } from "../i18n.js";
import { findStrategy } from "../rules/conflict-strategies.js";
import {
	CHASE_DISTANCE,
	CHASE_MODES,
	CONFLICT_TYPES,
	INTERROGATION_MODIFIERS,
	incentivesOf,
	moneyIncentiveBonus,
	refusedByFreePrey,
	LEAD_MAX,
	MANHUNT_MODIFIERS,
	PROMPT_CHECKS,
	ROLES,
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
import { CONFLICT_HOOK, SETTINGS, getSetting, safeSetting } from "../settings.js";
import { clockAt } from "../actions/class-play.js";
import { documentOf as getActor } from "../actions/vehicle-feats.js";
import { aboardOf } from "../actions/vehicles.js";
import { SYSTEM_ID, packId, templatePath } from "../system-id.js";
import { IntelApp } from "./IntelApp.js";
import { SingletonApp } from "./SingletonApp.js";
import { strategyCardContext, strategyUuids } from "./strategy-card.js";
import { spycraftDialog } from "../dialogs.js";
import { FIELD_OPTIONS, askNewConflict, sidesFromCombat } from "./conflict-start.js";
import { viewStrategy } from "./StrategyHand.js";
import { UNDO_HOOK } from "../actions/conflict/undo.js";
import { asksClock, inTheDark, leadFollows, nextRoundDue, splitEnded } from "../rules/conflict-start.js";
import { entersMain, historyStrip, lastMove, leadPath, mainAction } from "../rules/conflict-record.js";

/** The guides' Dramatic Conflicts pages (packs/src/journal), by who reads them (M162 item 4). */
const GUIDE_PAGES = Object.freeze({
	player: `Compendium.${packId("journal")}.JournalEntry.jezYHHcKXV7PZmEx.JournalEntryPage.iF1Ued0AsbaKoBro`,
	gc: `Compendium.${packId("journal")}.JournalEntry.D3NWVPNhsOHPgzOp.JournalEntryPage.GfGVDpepL4BB4ENT`
});


/** Conflicts whose sides' organizations matter: their Strategies or the Prey's Security ask for Ratings. */
const ORG_TYPES = Object.freeze(["infiltration", "manhunt", "seduction"]);

/** Conflicts where cover identities can be shredded or faded (p372, p379, p387). */
const COVER_TYPES = Object.freeze(["brainwashing", "infiltration", "manhunt"]);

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
 * What an interrogation's money offer comes to, for its field (Table 6.11 ††; M159).
 * @param {object} conflict
 * @returns {string}
 */
function moneyHint(conflict) {
	const setup = conflict.setup;
	const minimum = money(bribeFloor(conflict));
	if (!Number.isFinite(setup.moneyOffer)) return t("spycraft.conflict.fields.moneyOfferHint", { minimum });
	if (setup.moneyShort) return t("spycraft.conflict.fields.moneyShortHint", { minimum });
	return t("spycraft.conflict.fields.moneyDoublingsHint", { minimum, count: setup.moneyDoublings ?? 0, bonus: signed(moneyIncentiveBonus(setup.moneyDoublings)) });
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
				field(s("room"), "select", setup.room, { options: FIELD_OPTIONS.room() }),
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
			return [field(s("approach"), "select", setup.approach, { options: FIELD_OPTIONS.approach(conflict.type) })];
		case "hacking":
			return [
				// A hack may run alongside a combat, a round of it spanning its length in combat rounds (p373; M124).
				combatField(conflict),
				field(s("access"), "select", setup.access, { options: FIELD_OPTIONS.access() }),
				// Internal Access may be from one of the system's own terminals, at its Power Rating less 2, or from a computer
				// the hacker plugged in (p374; M159). An Access Point's terminal is set already.
				...(setup.access === "internal" && !setup.accessPoint ? [field(s("terminal"), "checkbox", Boolean(setup.terminal), { hint: t("spycraft.conflict.fields.terminalHint") })] : []),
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
				field(s("approach"), "select", setup.approach, { options: FIELD_OPTIONS.approach(conflict.type) }),
				field(s("contactMinutes"), "number", setup.contactMinutes),
				// A Transfer may post the infiltrator to the HQ, where a Showdown may be with the mastermind (p380–381; M123).
				field(s("posting"), "select", setup.posting ?? "site", { options: keyOptions(["site", "hq"], "spycraft.conflict.posting"), hint: t("spycraft.conflict.fields.postingHint") })
			];
		case "interrogation":
			return [
				field(s("force"), "select", setup.force, { options: FIELD_OPTIONS.force() }),
				field(s("risk"), "select", setup.risk, { options: FIELD_OPTIONS.risk() }),
				field(s("repeat"), "checkbox", setup.repeat),
				...["situation", "hope", "duress"].map((group) =>
					field(s(group), "select", setup[group], {
						options: keyOptions(Object.keys(INTERROGATION_MODIFIERS[group]), `spycraft.conflict.${group}`),
						...(group === "duress" && refusedByFreePrey(setup, group, setup.duress) ? { hint: t("spycraft.conflict.fields.refusedHint") } : {})
					})),
				// Incentives stack (Table 6.11, p383; M124), each a tick; a Prey free to leave takes none of them.
				...Object.keys(INTERROGATION_MODIFIERS.incentive).filter((key) => key !== "none").map((key) => field(s(`incentives.${key}`), "checkbox", incentivesOf(setup).includes(key), {
					name: key, label: t(`spycraft.conflict.incentive.${key}`), disabled: refusedByFreePrey(setup, "incentive", key),
					...(refusedByFreePrey(setup, "incentive", key) ? { hint: t("spycraft.conflict.fields.refusedHint") } : {})
				})),
				// The money offered, read against the Prey's bribe minimum (Table 6.11 ††, p383; M159).
				...(incentivesOf(setup).includes("money") ? [field(s("moneyOffer"), "number", setup.moneyOffer, {
					nullable: true, min: 0, hint: moneyHint(conflict)
				})] : []),
				field(s("clues"), "number", setup.clues)
			];
		case "manhunt":
			return [
				field(s("radius"), "select", setup.radius, { options: FIELD_OPTIONS.radius() }),
				field(s("authority"), "select", setup.authority, { options: FIELD_OPTIONS.authority() }),
				field(s("notoriety"), "select", setup.notoriety, { options: FIELD_OPTIONS.notoriety() }),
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
			field(p("stats.chaseClass"), "select", side.stats.chaseClass, { options: keyOptions(Object.keys(CHASE_DISTANCE), "spycraft.conflict.chaseClasses"), ...typedMark(side, "chaseClass") }),
			field(p("stats.mode"), "select", side.stats.mode, { options: keyOptions(Object.keys(CHASE_MODES), "spycraft.conflict.modes"), ...typedMark(side, "mode") })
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
 * Who won a conflict, once it's over: "" while it runs.
 * @param {object} conflict
 * @returns {string}
 */
function winnerText(conflict) {
	if (conflict.status === "active") return "";
	return conflict.winner === "none" ? t("spycraft.conflict.noWinner") : t("spycraft.conflict.won", { name: sideName(conflict, conflict.winner) });
}

/**
 * One side as this user stands to it (M160): whether they control it, its roller, this round's roll and its helpers',
 * and its part of the call to action (`cta`: whether they play it, have picked, can roll, and how many helper rolls they
 * may make). The window's side and the call to action read the same.
 * @param {object} conflict
 * @param {string} key
 * @returns {{controls: boolean, roller: Actor|null, roll: object|null, rollStep: boolean, helpRolls: Map<string, object|null>,
 *   cta: {mine: boolean, name: string, picked: boolean, canRoll: boolean, rolled: boolean, helpers: number}}}
 */
function sideState(conflict, key) {
	const isGM = game.user.isGM;
	const controls = controlsSide(conflict, key);
	const roller = sideRoller(conflict, key);
	const rollStep = conflict.status === "active" && conflict.step === "roll";
	const roll = conflict.step === "roll" || conflict.outcome ? (conflict.results?.[key] ?? readRoll(conflict, key)) : null;
	// Helpers roll once the leader has (p93).
	const helpRolls = rollStep ? helperRolls(conflict, key) : new Map();
	const helpers = roll ? [...helpRolls.entries()].filter(([uuid, rolled]) => !rolled && (isGM || fromUuidSync(uuid)?.isOwner)).length : 0;
	return {
		controls,
		roller,
		roll,
		rollStep,
		helpRolls,
		cta: {
			mine: isGM ? !playedByPlayers(conflict, key) : controls,
			name: sideName(conflict, key),
			picked: Boolean(conflict.picked?.[key]),
			canRoll: rollStep && !roll && (roller ? controls : isGM),
			rolled: Boolean(roll),
			helpers
		}
	};
}

/**
 * The facts callToAction reads for a conflict, for this user (M160: the window, its tabs and the nudges read the same).
 * @param {object} conflict
 * @param {(conflict: object, key: string) => {cta: object}} [stateOf=sideState] Each side's state (a render's memo).
 * @returns {object}
 */
function ctaFacts(conflict, stateOf = sideState) {
	const isGM = game.user.isGM;
	const sides = Object.fromEntries(["a", "b"].map((key) => [key, stateOf(conflict, key).cta]));
	const prompts = (conflict.prompts ?? []).map((prompt) => ({
		side: prompt.side,
		status: promptStatus(conflict, prompt),
		open: controlsSide(conflict, prompt.side) && !prompt.status && !readRoll(conflict, prompt.side, prompt)
	}));
	return {
		stage: stageOf(conflict),
		isGM,
		grouped: Boolean(conflict.group),
		paused: conflict.step === "paused",
		sides,
		winner: conflict.outcome?.winner ?? null,
		advantages: conflict.outcome?.advantages,
		tied: isGM && conflict.step === "roll" && rollsTied(conflict),
		prompts: prompts.filter((prompt) => prompt.open && sides[prompt.side]?.mine).length,
		settled: prompts.every((prompt) => prompt.status),
		fight: conflict.status === "active" && ["pending", "running"].includes(conflict.fight?.status) ? { kind: conflict.fight.kind, status: conflict.fight.status } : null,
		raid: raidPending(conflict),
		lasting: conflict.lasting?.kind ?? "",
		inside: Boolean(conflict.inside),
		ended: winnerText(conflict)
	};
}

/**
 * This user's call to action on a conflict (M160 item 1).
 * @param {object} conflict
 * @returns {{key: string, data: object, tone: string, icon: string}}
 */
const ctaOf = (conflict) => callToAction(ctaFacts(conflict));

/**
 * Whether a finished conflict's ending still waits on its winner (M160 item 8).
 * @param {object} conflict
 * @returns {boolean}
 */
const unsettled = (conflict) => endingUnsettled(conflict, conflictEndingMoves(conflict));

/**
 * What one render works out once for each conflict, by id, however many of the tabs, the board, a group's pairs and the
 * stage read it.
 */
class RenderMemo {
	#maps = new Map();

	/**
	 * @param {string} kind
	 * @param {string} id
	 * @param {() => *} make
	 */
	#get(kind, id, make) {
		let map = this.#maps.get(kind);
		if (!map) this.#maps.set(kind, (map = new Map()));
		if (!map.has(id)) map.set(id, make());
		return map.get(id);
	}

	/** sideState, once a side. */
	side = (conflict, key) => this.#get("side", `${conflict.id}|${key}`, () => sideState(conflict, key));

	/** ctaFacts, once a conflict. */
	facts = (conflict) => this.#get("facts", conflict.id, () => ctaFacts(conflict, this.side));

	/** ctaOf, once a conflict. */
	cta = (conflict) => this.#get("cta", conflict.id, () => callToAction(this.facts(conflict)));

	/** unsettled, once a conflict. */
	unsettled = (conflict) => this.#get("unsettled", conflict.id, () => unsettled(conflict));
}

/**
 * A hand's options as the GC's NPC picks read them (M160 item 7).
 * @param {{strategy: object, blocked: boolean, total: number}[]} options handOptions()
 * @returns {{key: string, blocked: boolean, total: number}[]}
 */
const npcCards = (options) => options.map((option) => ({ key: option.strategy.key, blocked: option.blocked, total: option.total }));

/**
 * The Advantage picker's counts, by Advantage.
 * @param {HTMLElement} picker
 * @returns {Record<string, number>}
 */
const pickerCounts = (picker) => Object.fromEntries([...picker.querySelectorAll("li input[type=number]")].map((input) => [input.name, Number(input.value) || 0]));

/**
 * The changes a conflict holds that nobody has applied or set aside (M160 item 5).
 * @param {object} conflict
 * @returns {{id: string, text: string}[]}
 */
const pendingChanges = (conflict) => (conflict.changes ?? []).filter((entry) => !entry.status).map((entry) => ({ id: entry.id, text: entry.text }));

/**
 * The Strategies a side may pick this round as cards, each with its whole modifier for this round (M160 item 6): the
 * Strategy's and the side's situation, as `sideModifiers` would read them with that card picked.
 * @param {object} conflict
 * @param {string} key
 * @returns {{strategy: object, met: boolean|null, terms: object[], total: number, rows: object[], blocked: boolean}[]}
 */
function handOptions(conflict, key) {
	return sideStrategies(conflict, key).map(({ strategy, met, terms }) => {
		const picked = { ...conflict, strategies: { ...conflict.strategies, [key]: strategy.key } };
		const { modifier, rows } = sideModifiers(picked, key);
		return { strategy, met, terms, total: modifier, rows, blocked: met === false };
	});
}

/**
 * Whether a streamlined interrogation's one check has a roll linked (M157).
 * @param {object} conflict
 * @returns {boolean}
 */
const quickRolled = (conflict) => {
	const check = (conflict.prompts ?? []).find((prompt) => prompt.kind === "quick");
	return Boolean(check && readRoll(conflict, check.side, check));
};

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
			viewStrategy,
			stepAdvantage: ConflictTracker.#onStepAdvantage,
			reveal: ConflictTracker.#onSimple,
			resolve: ConflictTracker.#onResolve,
			rollOff: ConflictTracker.#onSimple,
			resolvePrompts: ConflictTracker.#onSimple,
			nextRound: ConflictTracker.#onNext,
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
			groupResolve: ConflictTracker.#onResolve,
			groupNext: ConflictTracker.#onNext,
			// The round at the table (M160).
			stopAuto: ConflictTracker.#onStopAuto,
			sitOut: ConflictTracker.#onSitOut,
			npcRandom: ConflictTracker.#onNpcPick,
			npcBest: ConflictTracker.#onNpcPick,
			applyAll: ConflictTracker.#onApplyAll,
			askEnding: ConflictTracker.#onAskEnding,
			passEnding: ConflictTracker.#onSimple,
			declineEnding: ConflictTracker.#onSimple,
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
			// Starting and keeping conflicts (M161).
			clearEnded: ConflictTracker.#onClearEnded,
			tellPrey: ConflictTracker.#onSimple,
			// The record, undo and teaching (M162).
			undo: ConflictTracker.#onSimple,
			showRecord: ConflictTracker.#onShowRecord,
			conflictHelp: ConflictTracker.#onHelp,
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

	/** The picker's counts and choices as the winner left them, by `id|round`, kept across renders (M160 item 3). */
	#picks = new Map();

	/** The hand's filters (M160 item 6). */
	#filters = { hideBlocked: false, advantage: "" };

	/** The round of the history on show under the board, `{id, index}` (M162 item 1). */
	#record = null;

	/** Whether Enter is listened for on the window (M162 item 6). */
	#keys = false;

	/** What this user's call to action was on each conflict, for the nudges (M160 item 1). */
	static seen = new Map();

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
		const memo = new RenderMemo();
		// Ended conflicts whose ending is settled leave the tabs for a list of their own (M161 item 5).
		const { tabs, ended } = splitEnded(list, memo.unsettled);
		const tab = (entry) => ({
			id: entry.id, name: entry.name, type: t(`spycraft.conflict.types.${entry.type}`), active: entry.id === conflict?.id, ended: entry.status === "ended",
			// Badged while it asks something of this user, or while its ending waits on its winner (M160 items 1, 8).
			yours: entry.status === "active" && memo.cta(entry).tone === "act",
			unsettled: memo.unsettled(entry),
			// A quiet start, for the GC (M161 item 6).
			quiet: isGM && inTheDark(entry, otherSide(entry.predator)),
			pair: entry.group ? t("spycraft.conflict.pairOf", { order: (entry.group.order ?? 0) + 1, size: entry.group.size ?? 1 }) : ""
		});
		Object.assign(context, {
			isGM,
			tabs: tabs.map(tab),
			ended: ended.length ? { list: ended.map(tab), count: ended.length, open: ended.some((entry) => entry.id === conflict?.id) } : null,
			board: null,
			stage: null,
			drawer: null
		});
		if (!conflict) return context;
		const uuids = await strategyUuids();
		const sides = Object.fromEntries(["a", "b"].map((key) => [key, this.#sideContext(conflict, key, uuids, memo)]));
		const byId = new Map(list.map((entry) => [entry.id, entry]));
		/** What the board, the stage and the drawer all read. */
		const view = {
			conflict,
			memo,
			// The conflicts as this render read them, by id; one not listed is read afresh.
			read: (id) => byId.get(id) ?? getConflict(id),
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
			...memo.facts(conflict),
			// Once for the Advantage (M157).
			chase: conflict.type === "manhunt" && (conflict.applied?.choices?.chase ?? 0) > 0 && conflict.chase?.round !== conflict.round,
			// A character a failed Trace located, whom the GC may hunt down (p376; M123).
			traced: Boolean(conflict.traced && !conflict.traced.hunt),
			// A hack's file transfers, which the GC starts (p375; M124).
			hacking: conflict.type === "hacking" && conflict.status === "active",
			// An interrogation's acts of violence or torture, which the GC inflicts (p382; M124).
			interrogating: conflict.type === "interrogation" && conflict.status === "active",
			// Settling it the quick way, before the first round is under way (p366, p373, p382, p384).
			quick: quickOpen(conflict) && Boolean(QUICK_VERSIONS[conflict.type]),
			cancelQuick: isGM && quickCancellable(conflict, { rolled: quickRolled(conflict) }),
			mismatched: quickOpen(conflict) && conflict.type === "chase" && fleetDistance(conflict).mismatched,
			// A finished chase's ending moves, and the leap an Impact between vehicles offers (p369).
			endings: conflictEndingMoves(conflict),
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
	#boardContext({ conflict, stage, sides, isGM, active, grouped, facts: ctaFacts, memo, read }) {
		const lead = Math.max(0, Math.min(LEAD_MAX, conflict.lead));
		const cta = callToAction(ctaFacts);
		const allPairs = grouped ? groupPairs(conflict) : [];
		const pairs = allPairs.filter((pair) => pair.status === "active");
		const step = conflict.step;
		const facts = this.#infoLines(conflict);
		if (conflict.combat) facts.push(t("spycraft.conflict.info.combat"));
		// A slow conflict's next round on the game clock, and the GC's own note (M161 item 5).
		const due = nextRoundDue(conflict);
		const clock = due == null ? "" : clockAt(due);
		if (clock) facts.push(t("spycraft.conflict.starting.nextDue", { time: clock }));
		if (isGM && conflict.note) facts.push(t("spycraft.conflict.starting.gcNote", { note: conflict.note }));
		if (isGM && inTheDark(conflict, otherSide(conflict.predator))) facts.push(t("spycraft.conflict.starting.quietLine"));
		// The Lead follows the setup until the first reveal (M161 item 2).
		if (isGM && leadFollows(conflict)) facts.push(t("spycraft.conflict.starting.leadFollows"));
		// The count before the round reveals or resolves by itself, which the GC may stop (M160 item 2).
		const count = isGM && active ? autoCountdown(conflict) : null;
		// Where the Lead started and which way it last moved, and the rounds so far (M162 item 1).
		const history = conflict.history ?? [];
		const start = conflict.startLead ?? leadPath(history)[0] ?? null;
		const move = lastMove(history);
		const shownRecord = this.#record?.id === conflict.id ? history[this.#record.index] ?? null : null;
		// The GC's last step on this conflict, which they may take back (M162 item 2).
		const undo = isGM && active ? undoFor(conflict.id, read) : null;
		return {
			name: conflict.name,
			type: t(`spycraft.conflict.types.${conflict.type}`),
			round: t("spycraft.conflict.roundOf", { round: conflict.round }),
			duration: durationLabel(conflict.duration),
			elapsed: durationLabel(conflict.elapsed),
			lead: {
				value: conflict.lead,
				cells: Array.from({ length: LEAD_MAX + 1 }, (_, index) => ({
					value: index, here: index === lead, goal: index === 0 || index === LEAD_MAX, start: index === start && start !== lead
				})),
				start: start == null ? "" : t("spycraft.conflict.record.started", { lead: start }),
				move: move ? { icon: move < 0 ? "fa-solid fa-arrow-left" : "fa-solid fa-arrow-right", text: t(`spycraft.conflict.record.moved.${move < 0 ? "predator" : "prey"}`) } : null,
				nudge: isGM && active,
				predator: sides[sideOf(conflict, "predator")].sideName,
				prey: sides[sideOf(conflict, "prey")].sideName,
				tooltip: t("spycraft.conflict.board.leadHint")
			},
			facts: facts.map((fact) => (typeof fact === "string" ? { text: fact } : fact)),
			record: history.length ? {
				entries: historyStrip(history).map((entry) => ({
					...entry,
					label: t(`spycraft.conflict.record.chip.${entry.kind}`, { round: entry.round }),
					icon: entry.move < 0 ? "fa-solid fa-arrow-left" : entry.move > 0 ? "fa-solid fa-arrow-right" : "fa-solid fa-equals",
					active: shownRecord === history[entry.index],
					tooltip: recordLine(conflict, history[entry.index])
				})),
				shown: shownRecord ? recordLine(conflict, shownRecord) : ""
			} : null,
			undo: undo?.entry && !undo.refusal ? { tooltip: t("spycraft.conflict.undo.hint", { step: t(`spycraft.conflict.undo.steps.${undo.entry.action}`) }) } : null,
			help: t(isGM ? "spycraft.conflict.teach.guideGc" : "spycraft.conflict.teach.guidePlayer"),
			strip: stepStrip(stage).map((entry) => ({
				...entry, label: t(`spycraft.conflict.stages.${entry.key}`), current: entry.state === "current", done: entry.state === "done"
			})),
			cta: { text: localizeMessage(cta), tone: cta.tone, icon: cta.icon },
			auto: count ? { step: count.step, text: t(`spycraft.conflict.table.autoIn.${count.step}`, { seconds: count.left }) } : null,
			group: grouped ? {
				name: conflict.group.name,
				order: t(`spycraft.conflict.pursuitOrder.${conflict.group.kind}`),
				// Each pair asking something of this user is marked: the "yours to do" across them (M160 item 1).
				pairs: allPairs.map((pair) => ({
					id: pair.id, name: pair.name, lead: pair.lead, step: t(`spycraft.conflict.steps.${pair.step}`), here: pair.id === conflict.id,
					yours: pair.status === "active" && memo.cta(pair).tone === "act"
				})),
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
			// What Enter takes (M162 item 6).
			main: "",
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
		// The devices Seize Control took, until the next round's reveal (p375; M159).
		context.seized = conflict.type === "hacking" ? ordered.flatMap((side) => (conflict.sides[side.key].seized ?? [])
			.map((entry) => t("spycraft.coreCommand.seizedLine", { name: side.label, device: entry.name, computer: conflict.sides[otherSide(side.key)].label }))) : [];
		// The changes still waiting, where the GC is looking as the round ends (M160 item 5).
		context.pending = isGM && ["next", "ended"].includes(stage) ? pendingChanges(conflict) : [];
		// A finished conflict's ending: the winner's player asks for a move, the GC confirms or turns it down, and either
		// may pass (M160 item 8).
		if (stage === "ended" && view.memo.unsettled(conflict)) {
			const winnerPlays = ["a", "b"].includes(conflict.winner) && controlsSide(conflict, conflict.winner);
			const ask = conflict.endingAsk;
			context.ending = {
				asks: !isGM && winnerPlays ? conflictEndingMoves(conflict).map((move) => ({
					move, label: t(`spycraft.conflict.endingMoves.${move}`), tooltip: t(`spycraft.conflict.endingMoves.${move}Hint`), asked: ask?.move === move
				})) : [],
				asked: ask ? t("spycraft.conflict.table.endingAskedBy", { user: game.users.get(ask.user)?.name ?? "", move: t(`spycraft.conflict.endingMoves.${ask.move}`) }) : "",
				decline: isGM && Boolean(ask),
				pass: isGM || winnerPlays
			};
		}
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
				context.ended = winnerText(conflict);
		}
		context.foot = context.concede.length > 0 || context.commands.length > 0 || context.actions.length > 0 || Boolean(context.ending);
		context.main = mainAction(stage, [...context.actions, ...(context.advantages?.picker ? [{ action: "applyAdvantages" }] : [])]);
		for (const button of context.actions) button.main = button.action === context.main;
		if (context.advantages) context.advantages.main = context.main === "applyAdvantages";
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
			backs: ordered.map((side) => ({ key: side.key, label: side.sideName, picked: side.picked, pickedBy: side.pickedBy })),
			switcher: controlled.length > 1
				? controlled.map((side) => ({ key: side.key, label: side.sideName, picked: side.picked, active: side.key === shown }))
				: [],
			hands: controlled.map((side) => ({
				key: side.key,
				active: side.key === shown,
				title: t("spycraft.conflict.hand.title", { name: side.sideName }),
				cards: side.hand,
				npc: side.npc,
				filters: side.filters ?? [],
				hideBlocked: this.#filters.hideBlocked,
				advantage: this.#filters.advantage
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
		// The counts the winner had set stand through a render (M160 item 3).
		const kept = keptCounts(this.#picks.get(`${conflict.id}|${conflict.round}`)?.counts, offered, count);
		for (const entry of context.picker) entry.value = kept[entry.key] ?? 0;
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
			if (offered.includes("room")) context.roomOptions = keyOptions(roomChoices(conflict.setup.room, 3), "spycraft.conflict.room");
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
			changes: pendingChanges(conflict),
			// The GC's own note, shown on the board to them alone (M161 item 5).
			setupFields: [...setupFields(conflict), field("note", "text", conflict.note ?? "", { hint: t("spycraft.conflict.fields.noteHint") })],
			// A quiet start, until the GC tells the Prey (M161 item 6).
			quiet: inTheDark(conflict, otherSide(conflict.predator)),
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
	 * One side as the tracker shows it.
	 * @param {object} conflict
	 * @param {string} key
	 * @param {Map<string, string>} uuids The Strategy cards' compendium entries.
	 * @param {RenderMemo} memo
	 */
	#sideContext(conflict, key, uuids, memo) {
		const side = conflict.sides[key];
		const role = roleOf(conflict, key);
		// Who controls it, its roll and its helpers', and what the call to action reads of it (sideState).
		const { controls, roller, roll, rollStep, helpRolls, cta } = memo.side(conflict, key);
		const isGM = game.user.isGM;
		const active = conflict.status === "active";
		const strategy = findStrategy(conflict.type, conflict.strategies[key]);
		const sittingOut = conflict.sitOut?.[key] ?? [];
		const helpers = sideHelpers(conflict, key).map((actor) => {
			const rolled = helpRolls.get(actor.uuid);
			const out = sittingOut.includes(actor.uuid);
			return {
				uuid: actor.uuid,
				name: actor.name,
				roll: rolled ? (rolled.hidden && !isGM ? t("spycraft.conflict.rolledHidden") : t(`spycraft.conflict.help.${rolled.success ? "pass" : "fail"}`, { result: rolled.result })) : "",
				canRoll: rollStep && Boolean(roll) && !rolled && !out && (isGM || actor.isOwner),
				// A helper may sit the round out until they've rolled, so the round doesn't wait on them (M160 item 4).
				out,
				canSitOut: rollStep && !rolled && controls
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
			sideName: cta.name,
			roller: roller?.name ?? t("spycraft.conflict.flatSideBonus", { bonus: signed(flatBonus(conflict, key)) }),
			members: side.actors.map((uuid) => fromUuidSync(uuid)?.name).filter(Boolean).join(", "),
			controls,
			mine: cta.mine,
			picked: cta.picked,
			card: strategy ? strategyCardContext(strategy, { uuid: uuidOf(strategy) }) : null,
			modifiers: modifiers?.rows.map((row) => ({
				label: t(`spycraft.conflict.modifiers.${row.label}`), value: signed(row.value), error: row.error ? signed(row.error) : ""
			})) ?? [],
			total: modifiers ? signed(modifiers.modifier) : "",
			error: modifiers?.error ? signed(modifiers.error) : "",
			check: check && roller ? (check.attribute ? checkLabel(check.skill, check.check, check.attribute) : checkTitle(check.skill, check.check)) : "",
			roll: roll ? (roll.hidden && !isGM ? t("spycraft.conflict.rolledHidden") : String(roll.result)) : "",
			rolled: cta.rolled,
			// One card counts for a side each round, the first; deleting it lets the side roll again (M157).
			rerollHint: rollStep && Boolean(roll) && controls && !conflict.flat?.[key] && Boolean(conflict.cards),
			critical: roll?.critical && !roll.hidden,
			criticalFailure: roll?.criticalFailure && !roll.hidden,
			rollOff: conflict.rollOff[key],
			canRoll: cta.canRoll,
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
			const options = handOptions(conflict, key);
			// The GC's NPC hand marks the legal cards with the best modifier this round (M160 item 7).
			const npc = isGM && context.mine;
			const best = new Set(npc ? bestCards(npcCards(options)) : []);
			// Each card's whole modifier this round, its parts on hover (M160 item 6).
			context.hand = handOrder(options.map(({ strategy: entry, met, terms, total, rows }) => ({
				...strategyCardContext(entry, { terms, met, picked: entry.key === picked, pickSide: key, compact: true, uuid: uuidOf(entry) }),
				roundTotal: signed(total),
				parts: rows.map((row) => `${t(`spycraft.conflict.modifiers.${row.label}`)} ${signed(row.value)}`).join(" · "),
				best: best.has(entry.key),
				advantageKeys: Array.isArray(entry.advantages) ? entry.advantages.join(" ") : "any"
			})));
			context.npc = npc;
			context.filters = handAdvantages(options.map((option) => option.strategy))
				.map((value) => ({ value, label: t(`spycraft.conflict.advantages.${value}`) }));
		}
		// Who picked for a side several players play (M160 item 6).
		const pickers = game.users.filter((user) => user.active && !user.isGM && controlsSide(conflict, key, user));
		const by = conflict.picked?.[key] && pickers.length > 1 ? game.users.get(conflict.pickedBy?.[key] ?? "") : null;
		context.pickedBy = by ? t("spycraft.conflict.table.pickedBy", { user: by.name }) : "";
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
			// A short note beside each type's own state, as a hint (M162 item 4).
			if (speed != null) lines.push({ text: t("spycraft.conflict.info.speed", { speed }), hint: t("spycraft.conflict.teach.room") });
			lines.push(t("spycraft.conflict.info.fuel", { minutes: conflict.round - (conflict.step === "choose" ? 1 : 0) }));
			if (setup.smash?.side) {
				lines.push({ text: t("spycraft.conflict.info.smash", { name: conflict.sides[setup.smash.side].label, points: setup.smash.points }), hint: t("spycraft.conflict.teach.smash") });
			}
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
			lines.push({ text: t("spycraft.conflict.info.publicity", { publicity: setup.publicity ?? 0, limit: limit ?? "∞" }), hint: t("spycraft.conflict.teach.publicity") });
		}
		if (conflict.type === "hacking") {
			// What earlier hacks left: a back door to start from and the defender's silhouettes (p371, p375).
			if (setup.priorBackDoor != null) lines.push(t("spycraft.conflict.info.priorBackDoor", { lead: setup.priorBackDoor }));
			if (setup.silhouettes) {
				lines.push({
					text: t("spycraft.conflict.info.silhouettes", { count: setup.silhouettes, name: conflict.sides[sideOf(conflict, "predator")].label }),
					hint: t("spycraft.conflict.teach.silhouettes")
				});
			}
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
				// The choices beside the counts come back as the winner left them (M160 item 3).
				const memory = this.#picks.get(this.#pickKey());
				for (const [name, value] of Object.entries(memory?.fields ?? {})) {
					const input = picker.querySelector(`[data-extra] [name="${name}"]`);
					if (!input) continue;
					if (input.type === "checkbox") input.checked = Boolean(value);
					else input.value = value;
				}
				const remember = () => this.#rememberPicker(picker);
				picker.addEventListener("input", () => {
					this.#updatePicker(picker);
					remember();
				});
				picker.addEventListener("change", remember);
				this.#updatePicker(picker);
			}
			this.#attachHand(element);
		}
	}

	/** @returns {string} Where the picker's choices are kept for the conflict on show. */
	#pickKey() {
		const conflict = getConflict(this.selected);
		return conflict ? `${conflict.id}|${conflict.round}` : "";
	}

	/**
	 * Keep the picker's counts and choices on the window, so a render doesn't lose them (M160 item 3).
	 * @param {HTMLElement} picker
	 */
	#rememberPicker(picker) {
		const counts = pickerCounts(picker);
		const fields = Object.fromEntries([...picker.querySelectorAll("[data-extra] [name]")].map((input) => [input.name, input.type === "checkbox" ? input.checked : input.value]));
		const key = this.#pickKey();
		// Only this round's are kept.
		for (const entry of this.#picks.keys()) if (entry !== key) this.#picks.delete(entry);
		if (key) this.#picks.set(key, { counts, fields });
	}

	/**
	 * A hand's filters and its Advantages' text on focus and click, not only on hover (M160 item 6).
	 * @param {HTMLElement} element The stage.
	 */
	#attachHand(element) {
		const apply = () => {
			for (const card of element.querySelectorAll(".spycraft-conflict__hand .spycraft-strategy-card")) {
				const keys = card.dataset.advantages ?? "";
				const shown = cardShown({ blocked: card.classList.contains("spycraft-strategy-card--blocked"), advantages: keys === "any" ? "any" : keys.split(" ").filter(Boolean) }, this.#filters);
				card.hidden = !shown;
			}
		};
		for (const box of element.querySelectorAll("[name=hideBlocked]")) {
			box.addEventListener("change", () => {
				this.#filters.hideBlocked = box.checked;
				for (const other of element.querySelectorAll("[name=hideBlocked]")) other.checked = box.checked;
				apply();
			});
		}
		for (const select of element.querySelectorAll("[name=advantageFilter]")) {
			select.addEventListener("change", () => {
				this.#filters.advantage = select.value;
				for (const other of element.querySelectorAll("[name=advantageFilter]")) other.value = select.value;
				apply();
			});
		}
		apply();
		for (const entry of element.querySelectorAll(".spycraft-strategy-card__advantages li[data-tooltip]")) {
			const show = () => game.tooltip?.activate(entry);
			entry.addEventListener("focus", show);
			entry.addEventListener("click", show);
			entry.addEventListener("blur", () => game.tooltip?.deactivate());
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
		const counts = pickerCounts(picker);
		const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
		const left = count - total;
		const counter = picker.querySelector(".spycraft-conflict__left");
		if (counter) {
			counter.textContent = left >= 0 ? t("spycraft.conflict.advantagesLeft", { count: left }) : t("spycraft.conflict.advantagesOver", { count: -left });
			counter.classList.toggle("spycraft-conflict__left--over", left < 0);
			counter.classList.toggle("spycraft-conflict__left--done", left === 0);
		}
		// The Room's grade, the Smash a Lead takes, Impact's target and a hack's wipes show while their Advantage has a
		// count (M160 item 3).
		const extras = pickerExtras(counts);
		for (const label of picker.querySelectorAll("[data-extra]")) if (label.dataset.extra in extras) label.hidden = !extras[label.dataset.extra];
		for (const row of rows) {
			const value = counts[row.dataset.key] ?? 0;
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

	/**
	 * Count the board's seconds down in place, without drawing it again (M160 item 2).
	 * @returns {boolean} Whether the board shows the count running for the conflict on show, so it could.
	 */
	tickCount() {
		const line = this.element?.querySelector(".spycraft-conflict__auto[data-step]");
		const stored = line && this.selected ? getSetting(SETTINGS.conflicts)?.[this.selected] : null;
		const count = game.user.isGM && stored?.status === "active" ? autoCountdown(stored) : null;
		if (!count || count.step !== line.dataset.step) return false;
		const text = line.querySelector("span");
		if (text) text.textContent = t(`spycraft.conflict.table.autoIn.${count.step}`, { seconds: count.left });
		return true;
	}

	static #onSelect(_event, target) {
		this.selected = target.dataset.id;
		this.render();
	}

	/** Open a round of the history under the board, or close it (M162 item 1). */
	static #onShowRecord(_event, target) {
		const index = Number(target.dataset.index);
		const same = this.#record?.id === this.selected && this.#record.index === index;
		this.#record = same ? null : { id: this.selected, index };
		this.render({ parts: ["board"] });
	}

	/** The guide's Dramatic Conflicts page: the GC's Guide for the GC, the Player's Guide for players (M162 item 4). */
	static async #onHelp() {
		const page = await fromUuid(game.user.isGM ? GUIDE_PAGES.gc : GUIDE_PAGES.player).catch(() => null);
		if (!page) {
			warn("spycraft.conflict.teach.guideMissing");
			return;
		}
		page.parent?.sheet?.render({ force: true, pageId: page.id });
	}

	/**
	 * Enter takes the step's main action, when nothing that takes Enter itself has focus (M162 item 6).
	 * @override
	 */
	async _onRender(context, options) {
		await super._onRender(context, options);
		if (this.#keys) return;
		this.#keys = true;
		this.element.addEventListener("keydown", (event) => {
			if (!entersMain(event, event.target?.tagName)) return;
			const button = this.element.querySelector(".spycraft-conflict__stage [data-main]:not([disabled])");
			if (!button) return;
			event.preventDefault();
			button.click();
		});
	}

	/** Start a conflict from the dialog (GC; M161). */
	static async #onNew() {
		await ConflictTracker.startNew();
	}

	/**
	 * Ask the GC for a new conflict, then show it, settling it the quick way at once when they ticked it (M161 items
	 * 3–4). A chase out of a fight or from a vehicle's sheet comes with its type, combat and sides.
	 * @param {{type?: string, combat?: string, sides?: {a?: string[], b?: string[]}}} [preset]
	 * @returns {Promise<string|null>} The new conflict's id.
	 */
	static async startNew(preset = {}) {
		const answer = await askNewConflict(preset);
		if (!answer) return null;
		await ConflictTracker.show(answer.id);
		if (answer.quick) await ConflictTracker.askQuick(getConflict(answer.id));
		return answer.id;
	}

	/**
	 * A chase out of a fight (M161 item 4): the dialog as a chase alongside the combat, with its sides filled in.
	 * @param {Combat} combat
	 * @returns {Promise<string|null>}
	 */
	static startChaseFrom(combat) {
		return ConflictTracker.startNew({ type: "chase", combat: combat?.started ? combat.id : "", sides: sidesFromCombat(combat) });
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

	/**
	 * Ask the GC once whether to go on: false when they said no.
	 * @param {string} title A localization key.
	 * @param {string} text Already localized.
	 * @returns {Promise<boolean>}
	 */
	async #goOn(title, text) {
		return Boolean(await spycraftDialog.confirm({ window: { title: t(title) }, content: `<p>${text}</p>` }, this));
	}

	/** Resolve, going on without helpers still to roll once the GC says so: they sit the round out (M160 item 4). */
	static async #onResolve(_event, target) {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const pairs = conflict.group ? groupPairs(conflict).filter((pair) => pair.status === "active" && pair.step === "roll") : [conflict];
		const names = pairs.flatMap((pair) => ["a", "b"].flatMap((side) => missingHelpers(pair, side))).map((uuid) => fromUuidSync(uuid)?.name).filter(Boolean);
		if (names.length) {
			if (!await this.#goOn("spycraft.conflict.table.missingTitle", t("spycraft.conflict.table.missingHelpers", { names: names.join(", ") }))) return;
			await conflictAction("sitOutMissing", { id: conflict.id });
		}
		await conflictAction(target.dataset.action, { id: conflict.id });
	}

	/** On to the next round, once the GC has seen the changes still waiting (M160 item 5). */
	static async #onNext(_event, target) {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const pairs = conflict.group ? groupPairs(conflict).filter((pair) => pair.status === "active") : [conflict];
		const left = pairs.reduce((sum, pair) => sum + pendingChanges(pair).length, 0);
		if (left && !await this.#goOn("spycraft.conflict.table.changesTitle", t("spycraft.conflict.table.changesLeft", { count: left }))) return;
		// A round of a day or more asks before it moves the game clock (M161 item 5).
		let keepClock = false;
		const slow = pairs.find((pair) => asksClock(pair, getSetting(SETTINGS.conflictAdvancesTime)));
		if (slow) {
			const choice = await spycraftDialog.wait({
				window: { title: t("spycraft.conflict.starting.clockTitle") },
				content: `<p>${t("spycraft.conflict.starting.clockAsk", { length: durationLabel(slow.duration) })}</p>`,
				buttons: [
					{ action: "move", label: t("spycraft.conflict.starting.clockMove"), icon: "fa-solid fa-clock", default: true },
					{ action: "keep", label: t("spycraft.conflict.starting.clockKeep"), icon: "fa-solid fa-pause" }
				],
				rejectClose: false
			}, this);
			if (!choice) return;
			keepClock = choice === "keep";
		}
		await conflictAction(target.dataset.action, { id: conflict.id, keepClock });
	}

	/** Apply every change waiting, one at a time: each may ask the GC something (M160 item 5). */
	static async #onApplyAll() {
		const conflict = getConflict(this.selected);
		for (const change of conflict ? pendingChanges(conflict) : []) {
			await conflictAction("settleChange", { id: conflict.id, change: change.id, apply: true });
		}
	}

	/** The GC stops the count: the step waits for its button this round (M160 item 2). */
	static #onStopAuto() {
		stopAuto(getConflict(this.selected));
		this.render({ parts: ["board"] });
	}

	/** A helper sits the round out, or comes back to it (M160 item 4). */
	static async #onSitOut(_event, target) {
		await conflictAction("sitOut", { id: this.selected, side: target.dataset.side, helper: target.dataset.helper, out: target.dataset.out === "1" });
	}

	/** The GC picks for an NPC side: a legal card at random, or the first with the best modifier (M160 item 7). */
	static async #onNpcPick(_event, target) {
		const conflict = getConflict(this.selected);
		const side = target.dataset.side;
		if (!conflict || !side) return;
		const cards = npcCards(handOptions(conflict, side));
		const strategy = target.dataset.action === "npcBest" ? bestCards(cards)[0] : randomCard(cards, () => Math.random());
		if (!strategy) return warn("spycraft.conflict.table.noLegal");
		const answer = await conflictAction("pick", { id: conflict.id, side, strategy });
		if (!answer?.picked) return;
		if (game.users.activeGM !== game.user) await rememberPick(conflict, side, strategy, answer.picked);
		this.#hand = null;
		this.render({ parts: ["stage"] });
	}

	/** The winner's player asks for an ending move, which the GC confirms (M160 item 8). */
	static async #onAskEnding(_event, target) {
		await conflictAction("askEnding", { id: this.selected, move: target.dataset.move });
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
		await ConflictTracker.askQuick(getConflict(this.selected));
	}

	/**
	 * Settle a conflict the quick way (p366, p373, p382, p384): the GC confirms the numbers, or a mismatched chase posts
	 * its one opposed check. A chase that isn't mismatched is played as usual (M161 item 3).
	 * @param {object|null} conflict
	 */
	static async askQuick(conflict) {
		if (!conflict || !quickOpen(conflict)) return;
		if (conflict.type === "chase") {
			if (fleetDistance(conflict).mismatched) await conflictAction("singleCheck", { id: conflict.id });
			else warn("spycraft.conflict.starting.notMismatched");
			return;
		}
		if (!QUICK_VERSIONS[conflict.type]) return;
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
			// The Prey's Table 6.11 modifiers move the DC (p382; M159).
			const held = sideModifiers(conflict, prey);
			numbers = quickInterrogation({
				bluff: bonus("bluff", "cha"), force: conflict.setup.force, situation: { check: situation.modifier, error: situation.error }, prey: { check: held.modifier }
			});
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
		const counts = pickerCounts(picker);
		// Fewer than earned asks once (M160 item 3).
		const left = untaken(counts, Number(picker.dataset.count) || 0);
		if (left && !await this.#goOn("spycraft.conflict.apply", t("spycraft.conflict.table.fewerAdvantages", { count: left }))) return;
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
		const left = pendingChanges(getConflict(this.selected) ?? {}).length;
		if (left && !await this.#goOn("spycraft.conflict.table.changesTitle", t("spycraft.conflict.table.changesLeft", { count: left }))) return;
		await conflictAction("end", { id: this.selected, winner });
	}

	static async #onDelete() {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		// A group's pairs go together (M161 item 5).
		const text = conflict.group ? t("spycraft.conflict.starting.deleteGroup", { count: groupPairs(conflict).length, name: conflict.group.name ?? conflict.name })
			: t("spycraft.conflict.deleteConfirm");
		const confirmed = await spycraftDialog.confirm({ window: { title: t("spycraft.conflict.delete") }, content: `<p>${text}</p>` }, this);
		if (confirmed) await conflictAction("delete", { id: conflict.id });
	}

	/** Clear the ended conflicts listed apart from the tabs (M161 item 5). */
	static async #onClearEnded() {
		const { ended } = splitEnded(conflictList(), unsettled);
		if (!ended.length) return;
		if (!await this.#goOn("spycraft.conflict.starting.clearEnded", t("spycraft.conflict.starting.clearEndedConfirm", { count: ended.length }))) return;
		await conflictAction("clearEnded", { ids: ended.map((entry) => entry.id) });
	}
}

/**
 * Tell this player of each conflict that has just come to ask something of them (M160 item 1): a notice, the window
 * brought forward on the first of them, and a sound unless they turned it off. The GC, who runs every round, has the
 * badges only.
 * @param {{fresh?: boolean}} [options] Whether a conflict not seen before counts as new.
 */
function nudge({ fresh = true } = {}) {
	// The GC's badges are the window's own; nothing here is for them.
	if (game.user.isGM) return;
	const active = conflictList().filter((conflict) => conflict.status === "active");
	const ctas = new Map(active.map((conflict) => [conflict.id, ctaOf(conflict)]));
	const { nudge: ids, seen } = nudges(ConflictTracker.seen, active.map((conflict) => ({ id: conflict.id, cta: ctas.get(conflict.id) })), { fresh });
	ConflictTracker.seen = seen;
	if (!ids.length) return;
	const first = active.find((conflict) => conflict.id === ids[0]);
	const app = ConflictTracker.instance;
	// The window comes forward on the conflict, unless it's already showing another the player is busy with.
	const busy = app?.rendered && app.selected && ids.length && app.selected !== first.id && ctaOf(getConflict(app.selected) ?? {}).tone === "act";
	if (!busy) {
		ConflictTracker.show(first.id);
		app?.bringToFront?.();
	}
	for (const id of ids) {
		const conflict = active.find((entry) => entry.id === id);
		ui.notifications.info(t("spycraft.conflict.table.yourMove", { name: conflict.name, what: localizeMessage(ctas.get(id)) }));
	}
	if (safeSetting(SETTINGS.conflictSound, true) !== false) playNotice();
}

/**
 * The conflicts running alongside a fight, for the strip at the head of the combat tracker (M161 item 4): each one's
 * Lead and step, and whether it asks something of this user now.
 * @param {Combat|null} combat
 * @returns {{id: string, text: string, act: boolean}[]}
 */
export function conflictsAlongside(combat) {
	if (!combat) return [];
	return conflictList().filter((conflict) => conflict.status === "active" && conflict.combat === combat.id).map((conflict) => {
		const cta = ctaOf(conflict);
		const act = cta.tone === "act";
		return {
			id: conflict.id,
			act,
			text: t("spycraft.conflict.starting.alongside", {
				name: conflict.name, lead: conflict.lead, step: t(`spycraft.conflict.steps.${conflict.step}`)
			}),
			now: act ? localizeMessage(cta) : ""
		};
	});
}

/**
 * "Open the conflict" on a conflict's chat card (M160 item 9).
 * @param {ChatMessage} _message
 * @param {HTMLElement} html
 */
function activateConflictCard(_message, html) {
	for (const button of html.querySelectorAll?.("[data-conflict-open]") ?? []) {
		button.addEventListener("click", (event) => {
			event.preventDefault();
			ConflictTracker.show(button.dataset.conflictOpen);
		});
	}
}

/** Called during init: keep the window current, tell players when it's their move, and open conflicts from their cards. */
export function registerConflictTracker() {
	Hooks.on(CONFLICT_HOOK, () => {
		ConflictTracker.refresh();
		// The combat tracker's strip of conflicts alongside the fight (M161 item 4).
		import("./CombatTracker.js").then(({ redrawConflicts }) => redrawConflicts()).catch((error) => console.error(error));
		try {
			nudge();
		} catch (error) {
			console.error(error);
		}
	});
	// The GC's count before a round reveals or resolves by itself (M160 item 2): a second's tick counts down in place,
	// and a count starting, stopping or running out draws the board again.
	Hooks.on(AUTO_HOOK, (options) => {
		const app = ConflictTracker.instance;
		if (!app?.rendered || (options?.tick && app.tickCount())) return;
		app.render({ parts: ["board"] });
	});
	// A step the GC can take back, kept once its own save had drawn the window (M162 item 2).
	Hooks.on(UNDO_HOOK, () => {
		const app = ConflictTracker.instance;
		if (app?.rendered) app.render({ parts: ["board"] });
	});
	Hooks.on("renderChatMessageHTML", activateConflictCard);
	// What each conflict asks at the start isn't news.
	Hooks.once("ready", () => nudge({ fresh: false }));
}
