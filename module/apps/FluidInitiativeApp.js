import {
	actionName,
	actionRefusal,
	aimCombatant,
	anticipateCombatant,
	braceCombatant,
	combatantBudget,
	commandRule,
	divert,
	fightDefensivelyCombatant,
	jointAction,
	jointCandidates,
	readyCombatant,
	refreshCombatant,
	refusalFacts,
	regroupCombatant,
	setSpent,
	splitWaiting,
	totalDefenseCombatant,
	triggerReady,
	withdrawCombatant
} from "../actions/combat-actions.js";
import { delayCombatant, fluidLabel, initiativeBonus, initiativeMode, pressCombatant, removeFluid, setFluid, turnUndoOffered, undoTurnChange } from "../actions/initiative.js";
import { BUDGET_HOOK, showsBudget } from "../actions/dials.js";
import { rollAttack, weaponSlots } from "../actions/attack.js";
import { reloadWeapon, shotsLabel, tracksAmmo } from "../actions/ammo.js";
import { addStatus, ownStatuses, removeStatuses } from "../actions/conditions.js";
import { taunterOf } from "../actions/condition-play.js";
import { actorToken } from "../actions/scene.js";
import { ACTION_DRAG, saveTurnPanel, turnPanelRecord } from "../actions/turn.js";
import { CONDITIONS } from "../rules/conditions.js";
import { statusConfig } from "../foundry-compat.js";
import { barText, heldRounds, heldTooltip } from "../actions/condition-tips.js";
import { HAND_SOURCE, PANEL_STANCES, aimLost, conditionBars, foldStates, handEntered, movementLeft, stanceChoices, standOffAsked, turnReminders } from "../rules/turn-panel.js";
import { combatantExerted, roundPace, setExerted } from "../actions/exertion.js";
import { doublesInitiative, raiseOpponentCount } from "../actions/dramatic.js";
import { rollerDice } from "../actions/action-dice.js";
import { startManeuver } from "../actions/maneuvers.js";
import { MANEUVER_KEYS } from "../rules/maneuvers.js";
import { enterStance, leaveStance, ruleButtons, useFeatAction } from "../actions/feat-rules.js";
import { groupActions } from "../rules/action-groups.js";
import { formatList, parseDc, signed, t, warn } from "../i18n.js";
import { FLUID_EVENTS, PRESS_MINIMUM, delayFloor, jointActionLimit, limitFluid, regroupGain } from "../rules/initiative.js";
import { screenWidth } from "../dialogs.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { KeepTypingMixin } from "./keep-typing.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * A whole number typed into one of the window's inputs, or null when it's blank.
 * @param {HTMLElement} root
 * @param {string} name
 * @returns {number|null}
 */
function typedNumber(root, name) {
	return parseDc(root.querySelector(`[name=${name}]`)?.value);
}

/** The Initiative actions that need nothing but the combatant, by their buttons' data-action. */
const COMBATANT_ACTIONS = Object.freeze({
	press: pressCombatant,
	ready: readyCombatant,
	trigger: triggerReady,
	regroup: regroupCombatant,
	refresh: refreshCombatant,
	aim: aimCombatant,
	brace: braceCombatant,
	anticipate: anticipateCombatant,
	diversion: divert,
	withdraw: withdrawCombatant,
	totalDefense: totalDefenseCombatant,
	fightDefensively: fightDefensivelyCombatant
});

/** The panel's other actions a hotbar macro may run too, given the combatant and the button's dataset (runAction). */
const PANEL_ACTIONS = Object.freeze({
	maneuver: (combatant, data) => startManeuver(combatant.actor, data.maneuver),
	attackWith: (combatant, data) => rollAttack(combatant.actor, { weapon: data.weapon || null, quick: data.quick === "true" || data.quick === true }),
	reload: (combatant, data) => reloadOn(combatant.actor, data.weapon),
	stance: (combatant, data) => changeStance(combatant, data.stance),
	undoTurn: (combatant) => undoTurnChange(combatant),
	// A feat's, class ability's or origin's stance, action or move before its attack, as the sheet's buttons take them (F-104).
	featStance: (combatant, data) => (combatant.actor?.system.stance === data.ref ? leaveStance(combatant.actor) : enterStance(combatant.actor, data.ref)),
	featAction: (combatant, data) => useFeatAction(combatant.actor, data.ref),
	featMove: async (combatant, data) => (await import("../actions/style-moves.js")).moveThenAttack(combatant.actor, data.ref)
});

/** The rule sources whose stances and actions the turn panel offers (F-104): feats, class abilities, Talents and Specialties. */
const ABILITY_SOURCES = new Set(["feat", "ability", "origin"]);

/**
 * The feats', class abilities' and origin's stances and actions, by where they're from, one that two sources give shown
 * once, as the agent file's Field tab draws them (module/rules/action-groups.js; F-104).
 * @param {Actor} actor
 * @returns {{label: string, buttons: object[]}[]}
 */
function abilityGroups(actor) {
	const bySource = Map.groupBy((actor.system.rules ?? []).filter((rule) => ABILITY_SOURCES.has(rule.source)), (rule) => rule.ref.split("/")[0]);
	const entries = [...bySource.values()].map((rules) => ({ source: rules[0].name, buttons: ruleButtons(actor, rules) })).filter((entry) => entry.buttons.length);
	return groupActions(entries).map((group) => {
		const source = formatList(group.sources);
		return {
			label: source,
			buttons: group.buttons.map((button) => ({
				action: button.action, ref: button.ref, label: button.label, icon: button.icon, uses: button.uses ?? "",
				disabled: Boolean(button.disabled), active: Boolean(button.active),
				tip: [t("spycraft.turnPanel.abilityHint", { source }), button.hint].filter(Boolean).join(" ")
			}))
		};
	});
}

/**
 * @param {Combatant} combatant
 * @returns {string} The id of a combatant's window.
 */
const windowId = (combatant) => `${SYSTEM_ID}-fluid-${combatant.id}`;

/** The panel's width, its three columns side by side (M193). */
const PANEL_WIDTH = 880;

/** The panel's width on this screen: a small one takes what there is, and the columns stack (M193). */
const panelWidth = () => Math.min(PANEL_WIDTH, screenWidth());

/**
 * Whether this client left a fold open: each starts open, the panel being wide enough for all of them (M193).
 * @param {string} key
 * @param {object} [record] turnPanelRecord(), for a caller that asks of several folds.
 */
const foldLeftOpen = (key, record = turnPanelRecord()) => record.folds?.[key] ?? true;

/**
 * Where the panel last stood on this client, kept on screen (M186); empty with nothing saved, so core centres it.
 * @returns {{left?: number, top?: number}}
 */
function savedPosition() {
	const { left, top } = turnPanelRecord().position ?? {};
	if (!Number.isFinite(left) || !Number.isFinite(top)) return {};
	const clamp = (value, max) => Math.round(Math.min(Math.max(0, value), Math.max(0, max)));
	return { left: clamp(left, window.innerWidth - panelWidth()), top: clamp(top, window.innerHeight - 100) };
}

/** The id of the GC's one window that follows the NPCs' turns (M153). */
const FOLLOW_ID = `${SYSTEM_ID}-fluid-follow`;

/**
 * The Initiative actions the shared gate greys (M153), by their buttons' data-action (also the ACTIONS key it asks of),
 * in the panel's rows: each button's icon (none in the Move and stance fold's three-across rows, M193), its name and
 * hint (written out, so the templates test finds the keys), and the context field shown after its name.
 */
const GATED_ROWS = Object.freeze({
	prepare: {
		aim: { icon: "fa-crosshairs", label: "spycraft.combat.aim", hint: "spycraft.combat.aimHint", value: "aimValue" },
		brace: { icon: "fa-person-rifle", label: "spycraft.combat.brace", hint: "spycraft.combat.braceHint", value: "braceValue" },
		anticipate: { icon: "fa-eye", label: "spycraft.combat.anticipate", hint: "spycraft.combat.anticipateHint" },
		diversion: { icon: "fa-masks-theater", label: "spycraft.combat.diversion", hint: "spycraft.combat.diversionHint" }
	},
	move: {
		withdraw: { label: "spycraft.combat.withdraw", hint: "spycraft.combat.withdrawHint" }
	},
	defence: {
		totalDefense: { icon: "fa-shield", label: "spycraft.combat.totalDefense", hint: "spycraft.combat.totalDefenseHint" },
		fightDefensively: { icon: "fa-shield-halved", label: "spycraft.combat.fightDefensively", hint: "spycraft.combat.fightDefensivelyHint" }
	},
	ready: { ready: { icon: "fa-hand", label: "spycraft.combat.ready", hint: "spycraft.combat.readyHint" } },
	// Refresh isn't dragged to the hotbar, and is off while one is under way.
	regroup: {
		regroup: { icon: "fa-arrows-rotate", label: "spycraft.combat.regroup", hint: "spycraft.combat.regroupHint", value: "regroup" },
		refresh: { icon: "fa-mug-hot", label: "spycraft.combat.refresh", hint: "spycraft.combat.refreshHint", drag: false, disabled: "refreshing" }
	}
});

/** Each fold's states (foldStates), as their localization keys written out, so the templates test finds them (M186). */
const FOLD_STATES = Object.freeze({
	"foldState.prone": "spycraft.turnPanel.foldState.prone",
	"foldState.crouched": "spycraft.turnPanel.foldState.crouched",
	"foldState.readied": "spycraft.turnPanel.foldState.readied",
	"foldState.aiming": "spycraft.turnPanel.foldState.aiming",
	"foldState.refreshing": "spycraft.turnPanel.foldState.refreshing",
	"foldState.mustPress": "spycraft.turnPanel.foldState.mustPress",
	"foldState.pending": "spycraft.turnPanel.foldState.pending",
	"foldState.featStance": "spycraft.turnPanel.foldState.featStance"
});

/**
 * A button's tooltip and greying: the shared gate's reason when it would refuse (M153), else the button's own hint.
 * @param {{key: string, data?: object}|null} refusal
 * @param {string} hint The hint's localization key, or "" for none.
 * @returns {{barred: boolean, tip: string}}
 */
const gateOf = (refusal, hint = "") => (refusal ? { barred: true, tip: t(refusal.key, refusal.data) } : { barred: false, tip: hint ? t(hint) : "" });

/**
 * The open turn panels that pass a test.
 * @param {(app: FluidInitiativeApp) => boolean} predicate
 * @returns {FluidInitiativeApp[]}
 */
const panelsWhere = (predicate) => [...foundry.applications.instances.values()].filter((app) => app instanceof FluidInitiativeApp && predicate(app));

/**
 * Whether a panel's fight is over: its combat deleted, or the combatant taken out of it. Such a panel takes no presses
 * (F-243): what it ran would count toward no fight.
 * @param {Combatant|null|undefined} combatant
 * @returns {boolean}
 */
const fightGone = (combatant) => {
	const combat = combatant?.parent;
	return !combat || game.combats.get(combat.id) !== combat || !combat.combatants.has(combatant.id);
};

/**
 * Bring the open dialogs in front of a window that has just opened on its own, so a question already asked (Hot-Blooded's
 * die as a fight starts, Terminally Harmless before anyone acts; p73, p76) isn't hidden behind it (F-234).
 */
function raiseDialogs() {
	const { DialogV2 } = foundry.applications.api;
	for (const app of foundry.applications.instances.values()) {
		if (app instanceof DialogV2 && app.rendered && !app.minimized) app.bringToFront();
	}
}

/** Every open turn panel showing a combatant: its own, and the GC's follower while it's on that combatant. */
const panelsOf = (combatant) => panelsWhere((app) => app.combatant?.id === combatant.id);

/**
 * One combatant's fluid Initiative (p325–327): the count, the round's
 * pending modifiers, the half actions spent, and the Initiative actions
 * (p354–363). Opened from the combat tracker; its owner and the GM may use it.
 */
export class FluidInitiativeApp extends KeepTypingMixin(HandlebarsApplicationMixin(ApplicationV2)) {
	/**
	 * @param {Combatant} combatant
	 * @param {object} [options]
	 */
	constructor(combatant, options = {}) {
		super({ ...options, id: options.id ?? windowId(combatant), position: { width: panelWidth(), ...savedPosition(), ...options.position } });
		this.combatant = combatant;
		/** A render that waits for a burst of changes (several statuses at once, say) to finish. */
		this.renderSoon = foundry.utils.debounce(() => this.render(), 50);
	}

	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-fluid-app"],
		tag: "section",
		window: { icon: "fa-solid fa-bolt", resizable: true },
		position: { width: PANEL_WIDTH, height: "auto" },
		actions: {
			// The buttons a hotbar macro may run too go through runAction.
			...Object.fromEntries([...Object.keys(COMBATANT_ACTIONS), ...Object.keys(PANEL_ACTIONS)].map((action) => [action, FluidInitiativeApp.#onRun])),
			delay: FluidInitiativeApp.#onDelay,
			cancelReady: FluidInitiativeApp.#onCancelReady,
			joint: FluidInitiativeApp.#onJoint,
			other: FluidInitiativeApp.#onOther,
			remove: FluidInitiativeApp.#onRemove,
			exerted: FluidInitiativeApp.#onExerted,
			spend: FluidInitiativeApp.#onSpend,
			gcRaise: FluidInitiativeApp.#onGcRaise,
			standOffAsk: FluidInitiativeApp.#onStandOffAsk,
			endTurn: FluidInitiativeApp.#onEndTurn
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/fluid-initiative.hbs") }
	};

	/**
	 * Open the window for a combatant, or bring it forward.
	 * @param {Combatant} combatant
	 * @param {object} [options]
	 * @param {boolean} [options.behindDialogs=false] It opens on its own, as a turn starts (M186), so it stays behind the
	 *   dialogs already open (F-234).
	 */
	static async open(combatant, { behindDialogs = false } = {}) {
		const existing = foundry.applications.instances.get(windowId(combatant));
		const app = await (existing ?? new this(combatant)).render({ force: true });
		if (behindDialogs) raiseDialogs();
		return app;
	}

	/**
	 * Open the GC's one window that follows the NPCs' turns, on a combatant (M186), unless that combatant's own window
	 * is open already. It opens on its own, so behind the dialogs already open (F-234).
	 * @param {Combatant} combatant
	 */
	static async openFollow(combatant) {
		const own = foundry.applications.instances.get(windowId(combatant));
		if (own?.rendered) return own;
		const app = await new this(combatant, { id: FOLLOW_ID }).render({ force: true });
		raiseDialogs();
		return app;
	}

	/**
	 * Move the GC's follow window to the combatant whose turn it is (M153), quietly (M186): it neither comes forward nor
	 * un-minimizes, and it's never made here. It moves even while the combatant's own window is open, so it never stands
	 * on the turn before.
	 * @param {Combatant} combatant
	 */
	static follow(combatant) {
		const existing = foundry.applications.instances.get(FOLLOW_ID);
		if (!existing) return null;
		// What was half typed was for the combatant before, and isn't kept for this one.
		if (existing.combatant !== combatant) {
			existing.element?.querySelector("input:focus")?.blur();
			existing.#jointPicks.clear();
		}
		existing.combatant = combatant;
		// The frame's title was drawn for the combatant before; no force, which would raise the window.
		return existing.render({ window: { title: existing.title } });
	}

	/**
	 * Whether a panel that shows the combatant's turn is on screen, minimized or not: its own window, or for the GC the
	 * follow window.
	 * @param {Combatant} combatant
	 * @returns {boolean}
	 */
	static isOpenFor(combatant) {
		if (foundry.applications.instances.get(windowId(combatant))?.rendered) return true;
		return game.user.isGM && Boolean(foundry.applications.instances.get(FOLLOW_ID)?.rendered);
	}

	/**
	 * One of the window's actions for a combatant, as a hotbar macro asks for it (module/actions/turn.js).
	 * @param {Combatant} combatant
	 * @param {string} action A button's data-action.
	 * @param {Record<string, string>} [data] The button's dataset.
	 */
	static async runAction(combatant, action, data = {}) {
		if (fightGone(combatant)) return warn("spycraft.turnPanel.fightOver", { name: combatant?.name ?? "" });
		if (Object.hasOwn(COMBATANT_ACTIONS, action)) return COMBATANT_ACTIONS[action](combatant);
		if (Object.hasOwn(PANEL_ACTIONS, action)) return PANEL_ACTIONS[action](combatant, data);
		return warn("spycraft.turnPanel.unknownAction", { action });
	}

	/** @override */
	get title() {
		return t("spycraft.combat.fluidTitle", { name: this.combatant.name });
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const combatant = this.combatant;
		const system = combatant.system;
		const count = combatant.initiative;
		const bonus = initiativeBonus(combatant.actor).total;
		const mode = initiativeMode();
		const fluid = mode === "fluid";
		const pending = system.pendingEntries.map((entry) => ({ ...entry, label: fluidLabel(entry), value: signed(entry.value) }));
		const budget = combatantBudget(combatant);
		const halves = Math.max(budget.halves, system.spent);
		const started = Boolean(combatant.combat?.started);
		// The half actions show while the budget dial is above off (M188); the surprise round's tags are its rule, not a count.
		const showBudget = started && showsBudget();
		// Tactical Commander's use, while one's left, takes any number along (p72; M106).
		const command = started ? await commandRule(combatant.actor) : null;
		// What the shared gate asks whatever the action, once for all the buttons (M153).
		const facts = started && combatant.actor ? refusalFacts(combatant.actor) : null;
		const gate = (action, hint) => gateOf(started ? actionRefusal(combatant.actor, action, { facts }) : null, hint);
		const values = {
			// What Aim and Brace add to the count at the round's end; the static variant counts neither (p327).
			aimValue: fluid ? signed(FLUID_EVENTS.aim.value) : "",
			braceValue: fluid ? signed(FLUID_EVENTS.brace.value) : "",
			regroup: signed(regroupGain(combatant.actor?.system.attributes?.int?.mod ?? 0)),
			refreshing: system.refreshRound !== null
		};
		const pendingTotal = limitFluid(system.pendingEntries.map((entry) => entry.value));
		// An aim at someone who died is ended in the data (combat-actions.js onAimTargetDead; F-040).
		const aimTarget = system.aimTarget ? fromUuidSync(system.aimTarget)?.name ?? "" : "";
		// What the folds' state lines and the turn panel's reminders both read.
		const held = { readied: system.readyRound !== null, aimTarget, refreshing: values.refreshing, mustPress: fluid && system.mustPress };
		const statuses = combatant.actor?.statuses ?? new Set();
		const record = turnPanelRecord();
		// Each fold's state line, and whether the turn holds it open (M186); else as this client left it.
		const folds = Object.fromEntries(Object.entries(foldStates({
			stance: statuses.has("prone") ? "prone" : statuses.has("crouched") ? "crouched" : null,
			featStance: combatant.actor?.system.stance ? combatant.actor.system.rules?.find((rule) => rule.ref === combatant.actor.system.stance)?.text ?? "" : "",
			...held,
			pendingTotal
		})).map(([key, { state, needed }]) => {
			// The pending total reads with its sign.
			const data = state?.data && "total" in state.data ? { ...state.data, total: signed(state.data.total) } : state?.data;
			return [key, { open: needed || foldLeftOpen(key, record), needed, state: state ? t(FOLD_STATES[state.key], data) : "" }];
		}));
		return Object.assign(context, values, {
			appId: this.id,
			count: Number.isFinite(count) ? count : "—",
			rolled: Number.isFinite(count),
			// The count the round ends on, once anything's pending (p325–327).
			nextCount: Number.isFinite(count) && pendingTotal !== 0 ? count + pendingTotal : null,
			showNext: Number.isFinite(count) && pendingTotal !== 0,
			acting: started && combatant.combat.combatant?.id === combatant.id,
			// Whoever plays the combatant ends their turn from the strip, as from the tracker.
			canEndTurn: started && combatant.combat.combatant?.id === combatant.id && (game.user.isGM || combatant.isOwner),
			folds,
			bonus: signed(bonus),
			// Hand-entered modifiers are their owner's to take off; the GC may take off any (M153).
			pending: pending.map((entry) => ({ ...entry, removable: game.user.isGM || (combatant.isOwner && handEntered(entry.source)) })),
			total: signed(pendingTotal),
			raw: signed(system.pendingTotal),
			fluid,
			started,
			// The round's half actions, spent and left (p325), while the budget dial shows them (M188); the owner or GM may
			// correct them.
			showBudget,
			pips: Array.from({ length: halves }, (_, index) => ({ index: index + 1, spent: index < system.spent, extra: index >= budget.halves })),
			oneAction: budget.oneAction,
			// An Ambush critical success's actions in the surprise round (p170; M141).
			surpriseActions: budget.surpriseActions > 1 ? budget.surpriseActions : 0,
			canPress: fluid && !system.pressed && Number.isFinite(count) && count >= PRESS_MINIMUM,
			mustPress: held.mustPress,
			// Bleeding hurts more after attacking or moving (p342); the owner or GM may correct what was recorded.
			bleeding: Boolean(combatant.actor?.statuses.has("bleeding")),
			exerted: combatantExerted(combatant),
			// In a dramatic scene the GC's dice may raise an opponent's count at any time (p426).
			gcRaise: game.user.isGM && Number.isFinite(count) && doublesInitiative(combatant) ? { die: rollerDice(combatant.actor).die } : null,
			delayFloor: this.#delayFloor(),
			readied: held.readied,
			readyAt: system.readyAt,
			aimTarget,
			jointLimit: command ? t("spycraft.combat.jointAny", { source: command.name })
				: t("spycraft.combat.jointUpTo", { count: jointActionLimit(combatant.actor?.system.attributes?.cha?.mod ?? 0) }),
			jointLeader: system.jointLeader ? combatant.combat?.combatants.get(system.jointLeader)?.name ?? "" : "",
			jointCandidates: started ? jointCandidates(combatant).map((other) => ({ id: other.id, name: other.name })) : [],
			maneuvers: MANEUVER_KEYS.map((key) => ({ key, label: t(`spycraft.maneuvers.names.${key}`), ...gate(key, `spycraft.maneuvers.hints.${key}`) })),
			// The gated Initiative actions' buttons, row by row (the template's gatedButton).
			gatedRows: Object.fromEntries(Object.entries(GATED_ROWS).map(([row, buttons]) => [row, Object.entries(buttons).map(([action, button]) => ({
				action, icon: button.icon, label: t(button.label), value: button.value ? values[button.value] : "",
				drag: button.drag !== false, disabled: button.disabled ? values[button.disabled] : false, ...gate(action, button.hint)
			}))])),
			turn: started && combatant.actor ? this.#turnContext(facts, held) : null
		});
	}

	/**
	 * What the turn panel shows of the turn under way (M153): the round's movement left, conditions held with their
	 * rounds left and bars, reminders (the bad ones first, M186), weapons and stance changes.
	 * @param {object} facts refusalFacts for the combatant's actor.
	 * @param {{readied: boolean, aimTarget: string, refreshing: boolean, mustPress: boolean}} held What _prepareContext
	 *   read of the combatant's readied action, aim, refresh and Press, for the reminders.
	 * @returns {object}
	 */
	#turnContext(facts, held) {
		const combatant = this.combatant;
		const actor = combatant.actor;
		const system = combatant.system;
		const token = actorToken(actor);
		const pace = token ? roundPace(token, combatant) : { speed: actor.system.speed ?? 0, step: 5 };
		const move = movementLeft(system.travelled, pace);
		const units = canvas?.scene?.grid?.units || t("spycraft.turnPanel.feet");
		// Each condition held through an effect of its own, once, as the sheet's chips list them (combat-context.js).
		const conditions = [...ownStatuses(actor)].filter((id) => CONDITIONS[id] && statusConfig(id)).map((id) => {
			// The rounds left as the sheet's chips count them, and what it does as a tooltip (M155).
			const left = heldRounds(actor, id);
			return {
				id,
				name: t(statusConfig(id).name ?? id),
				rounds: left === null ? "" : t("spycraft.turnPanel.roundsLeft", { rounds: left }),
				tip: heldTooltip(actor, id, left),
				bars: conditionBars(CONDITIONS[id].effects).map((bar) => barText(bar.key, bar.actions)).join("; ")
			};
		});
		const statuses = actor.statuses;
		const reminders = turnReminders({
			...held,
			aimLost: aimLost(system.aimMoved),
			bleeding: statuses.has("bleeding"),
			burning: statuses.has("burning"),
			holdingBreath: statuses.has("holdingBreath"),
			taunted: taunterOf(actor)?.name ?? "",
			splitCheck: Boolean(splitWaiting(combatant))
		}).map((entry) => ({ text: t(`spycraft.turnPanel.reminders.${entry.key}`, entry.data), bad: Boolean(entry.bad) }))
			// What's wrong first, else in turnReminders' order (a stable sort).
			.sort((a, b) => Number(b.bad) - Number(a.bad));
		const { weapons, primary } = weaponSlots(actor);
		const attackGate = actionRefusal(actor, null, { turn: false, facts });
		return {
			moved: `${move.moved} ${units}`,
			standardLeft: `${move.standardLeft} ${units}`,
			runLeft: `${move.runLeft} ${units}`,
			band: t(`spycraft.turnPanel.bands.${move.band}`),
			conditions,
			reminders,
			weapons: weapons.map((weapon) => {
				const ammo = tracksAmmo(actor, weapon) ? weapon.system.ammoState : null;
				return {
					id: weapon.id, name: weapon.name, img: weapon.img, starred: weapon === primary,
					shots: ammo ? shotsLabel(weapon) : "",
					reload: Boolean(ammo) && ammo.loaded < ammo.capacity,
					...gateOf(attackGate, "spycraft.turnPanel.attackHint")
				};
			}),
			unarmed: gateOf(attackGate, "spycraft.turnPanel.attackHint"),
			stances: stanceChoices(statuses).map((stance) => ({ stance, label: actionName(stance), ...gateOf(actionRefusal(actor, stance, { facts }), "spycraft.turnPanel.stanceHint") })),
			// What the feats, class abilities and origin give to take in a turn (F-104).
			abilities: abilityGroups(actor),
			undo: system.turnUndo && turnUndoOffered(combatant) ? t(`spycraft.turnPanel.undo.${system.turnUndo.kind}`) : "",
			standOffAsk: standOffAsked(system.standOffAsk, actor.hasPlayerOwner)
		};
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender?.(context, options);
		// A panel left from a fight that's over takes no presses, and goes (F-243); the fight's end closes it as a rule.
		this.element.addEventListener("click", (event) => {
			const pressed = event.target.closest?.("[data-action]");
			if (!pressed || !pressed.closest(".window-content") || !fightGone(this.combatant)) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			warn("spycraft.turnPanel.fightOver", { name: this.combatant?.name ?? "" });
			this.close();
		}, { capture: true });
	}

	/** The characters ticked for a joint action, kept over a redraw (M217). */
	#jointPicks = new Set();

	/** Whether the joint action's list was left open. */
	#jointOpen = false;

	/** Keep the joint action's list open, and its ticks, over a redraw. */
	#bindJoint() {
		const joint = this.element.querySelector(".spycraft-fluid__joint");
		if (!joint) return;
		joint.open = this.#jointOpen;
		joint.addEventListener("toggle", () => {
			if (joint.isConnected) this.#jointOpen = joint.open;
			this.#fitSoon();
		});
		for (const tick of joint.querySelectorAll("[name=jointMember]")) {
			tick.checked = this.#jointPicks.has(tick.value);
			tick.addEventListener("change", () => this.#jointPicks[tick.checked ? "add" : "delete"](tick.value));
		}
	}

	/** @returns {number} The lowest count a Delay can go to, which the Delay field shows. */
	#delayFloor() {
		const { initiative: count, system, actor } = this.combatant;
		return Number.isFinite(count) ? delayFloor({ count, bonus: initiativeBonus(actor).total, delayed: system.delayed }) : 0;
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender?.(context, options);
		this.#bindJoint();
		// The panel's actions and weapons marked data-drag may be dragged to the hotbar, as macros of their data-action
		// (module/actions/turn.js).
		for (const element of this.element.querySelectorAll("[data-drag]")) {
			element.draggable = true;
			element.addEventListener("dragstart", (event) => {
				const { action, tooltip: _tooltip, dragLabel, dragImg, ...data } = element.dataset;
				event.dataTransfer.setData("text/plain", JSON.stringify({
					type: ACTION_DRAG, actor: this.combatant.actor?.uuid, action, label: dragLabel ?? action,
					img: dragImg ?? "", data: Object.fromEntries(Object.entries(data).filter(([key]) => !key.startsWith("drag")))
				}));
			});
		}
		// A fold the user opens or closes stays so on this client (M186). A details drawn open fires toggle once it's
		// in the page, which matches the record and so writes nothing; one the turn holds open isn't the user's choice.
		for (const fold of this.element.querySelectorAll("details[data-fold]")) {
			const key = fold.dataset.fold;
			let last = fold.open;
			fold.addEventListener("toggle", () => {
				// The event comes after the change, so the window may have closed or redrawn since.
				if (!this.rendered || !fold.isConnected) return;
				const flipped = fold.open !== last;
				last = fold.open;
				if (flipped && !context.folds?.[key]?.needed && fold.open !== foldLeftOpen(key)) {
					saveTurnPanel({ folds: { [key]: fold.open } }).catch((error) => console.error(error));
				}
				this.#fitSoon();
			});
		}
	}

	/**
	 * A redraw still under way when the window closes (the fight or the combatant gone meanwhile) has no page to fit:
	 * Foundry 13 would read the size of a parent it no longer has.
	 * @override
	 */
	setPosition(position) {
		if (this.element && !this.element.isConnected) return undefined;
		return super.setPosition(position);
	}

	/** Fit the window to its folds, once for all those drawn open together, each of which fires toggle. */
	#fitSoon = foundry.utils.debounce(() => {
		// The window may have left the page since.
		if (this.rendered && this.element.isConnected) this.setPosition({ height: "auto" });
	}, 0);

	/** @override */
	_onClose(options) {
		super._onClose(options);
		// Where it stood, for the next time it opens on this client (M186).
		const { left, top } = this.position;
		if (Number.isFinite(left) && Number.isFinite(top)) saveTurnPanel({ position: { left, top } }).catch((error) => console.error(error));
	}

	/** A button runAction knows, with its dataset; Shift on an attack skips the dialog. */
	static async #onRun(event, target) {
		await FluidInitiativeApp.runAction(this.combatant, target.dataset.action, { ...target.dataset, quick: Boolean(event?.shiftKey) });
	}

	static async #onStandOffAsk(_event, target) {
		if (this.combatant.isOwner) await this.combatant.update({ "system.standOffAsk": target.checked });
	}

	/** End the combatant's turn, as the tracker's End Turn does: only while it's theirs. */
	static async #onEndTurn() {
		const combat = this.combatant.combat;
		if (!combat?.started || combat.combatant?.id !== this.combatant.id) return;
		await combat.nextTurn();
	}

	static async #onGcRaise() {
		await raiseOpponentCount(this.combatant);
	}

	static async #onDelay() {
		// Left blank, it's the count the field shows: as low as a Delay goes.
		await delayCombatant(this.combatant, typedNumber(this.element, "delayTo") ?? this.#delayFloor());
	}

	static async #onCancelReady() {
		await triggerReady(this.combatant, { cancel: true });
	}

	static async #onJoint() {
		const members = [...this.element.querySelectorAll("[name=jointMember]:checked")]
			.map((input) => this.combatant.combat?.combatants.get(input.value)).filter(Boolean);
		await jointAction(this.combatant, members);
		this.#jointPicks.clear();
	}

	static async #onOther() {
		const value = typedNumber(this.element, "otherValue");
		const label = this.element.querySelector("[name=otherLabel]")?.value ?? "";
		if (!value) {
			warn("spycraft.combat.otherNeedsValue");
			this.element.querySelector("[name=otherValue]")?.focus();
			return;
		}
		// Under a source its owner may remove (M153).
		await setFluid(this.combatant.actor, `${HAND_SOURCE}other-${foundry.utils.randomID()}`, [{ event: "other", value, label }], { combatant: this.combatant });
	}

	static async #onRemove(_event, target) {
		await removeFluid(this.combatant, target.dataset.source, Number(target.dataset.index));
	}

	static async #onExerted(_event, target) {
		await setExerted(this.combatant, target.checked);
	}

	/** Clicking a pip spends half actions up to it, or gives back the last one spent. */
	static async #onSpend(_event, target) {
		const index = Number(target.dataset.index);
		await setSpent(this.combatant, index === this.combatant.system.spent ? index - 1 : index);
	}
}

/**
 * Reload a weapon by id (p361).
 * @param {Actor} actor
 * @param {string} weaponId
 */
function reloadOn(actor, weaponId) {
	const weapon = actor?.items.get(weaponId);
	return weapon ? reloadWeapon(actor, weapon) : warn("spycraft.turnPanel.noWeapon");
}

/**
 * Crouch, Drop Prone or Stand Up (p355, p358, p362): the status changes, and its time is charged as it does
 * (module/actions/exertion.js onStatusChange).
 * @param {Combatant} combatant
 * @param {string} stance A key of PANEL_STANCES.
 */
async function changeStance(combatant, stance) {
	const change = PANEL_STANCES[stance];
	const actor = combatant.actor;
	if (!change || !actor) return;
	const refusal = actionRefusal(actor, stance);
	if (refusal) return warn(refusal.key, refusal.data);
	if (change.gain) {
		// Going prone from a crouch, or crouching from standing, leaves the other stance.
		const other = change.gain === "prone" ? "crouched" : null;
		if (other && actor.statuses.has(other)) await removeStatuses(actor, [other]);
		return addStatus(actor, change.gain);
	}
	return removeStatuses(actor, change.lose.filter((id) => actor.statuses.has(id)));
}

/** Called during init: keep open windows in step with their combatants. */
export function registerFluidInitiativeApp() {
	Hooks.on("updateCombatant", (combatant) => {
		for (const app of panelsOf(combatant)) app.renderSoon();
	});
	Hooks.on("deleteCombatant", (combatant) => {
		for (const app of panelsOf(combatant)) app.close();
	});
	// Feet moved, shots fired and the round's turn change what the panel shows, and so do weapons given or taken away
	// while it's open (F-040).
	const onItem = (item) => {
		const actor = item.parent;
		if (!(actor instanceof Actor)) return;
		for (const app of panelsWhere((panel) => panel.combatant.actor === actor)) app.renderSoon();
	};
	Hooks.on("updateItem", onItem);
	Hooks.on("createItem", onItem);
	Hooks.on("deleteItem", onItem);
	Hooks.on("updateCombat", (combat) => {
		for (const app of panelsWhere((panel) => panel.combatant.combat === combat)) app.renderSoon();
	});
	// A fight that's gone takes its panels with it (F-040).
	Hooks.on("deleteCombat", (combat) => {
		for (const app of panelsWhere((panel) => panel.combatant?.combat === combat || panel.combatant?.parent === combat)) app.close();
	});
	// Statuses change what the round allows (reeling, nauseated) and what Regroup and Refresh need.
	const onEffect = (effect) => {
		const actor = effect.parent;
		if (!(actor instanceof Actor)) return;
		for (const app of panelsWhere((panel) => panel.combatant.combat?.getCombatantsByActor(actor).includes(panel.combatant))) app.renderSoon();
	};
	Hooks.on(BUDGET_HOOK, () => {
		for (const app of panelsWhere(() => true)) app.render();
	});
	Hooks.on("createActiveEffect", onEffect);
	Hooks.on("deleteActiveEffect", onEffect);
	// A feat's stance taken or left, and an action's use spent, change the Feats and abilities fold (F-104).
	Hooks.on("updateActor", (actor, changes) => {
		if (!changes.system || !("stance" in changes.system || "featUses" in changes.system)) return;
		for (const app of panelsWhere((panel) => panel.combatant.actor === actor)) app.renderSoon();
	});
}
