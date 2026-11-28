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
import { delayCombatant, fluidLabel, initiativeBonus, initiativeMode, pressCombatant, removeFluid, setFluid, turnUndoBlock, undoTurnChange } from "../actions/initiative.js";
import { rollAttack, weaponSlots } from "../actions/attack.js";
import { reloadWeapon, shotsLabel, tracksAmmo } from "../actions/ammo.js";
import { addStatus, ownStatuses, removeStatuses } from "../actions/conditions.js";
import { taunterOf } from "../actions/condition-play.js";
import { actorToken } from "../actions/scene.js";
import { ACTION_DRAG } from "../actions/turn.js";
import { CONDITIONS } from "../rules/conditions.js";
import { barText, heldRounds, heldTooltip } from "../actions/condition-tips.js";
import { HAND_SOURCE, PANEL_ATTACKS, PANEL_STANCES, aimLost, conditionBars, handEntered, movementLeft, stanceChoices, standOffAsked, turnReminders } from "../rules/turn-panel.js";
import { combatantExerted, roundPace, setExerted } from "../actions/exertion.js";
import { doublesInitiative, raiseOpponentCount } from "../actions/dramatic.js";
import { rollerDice } from "../actions/action-dice.js";
import { startManeuver } from "../actions/maneuvers.js";
import { MANEUVER_KEYS } from "../rules/maneuvers.js";
import { parseDc, signed, t, warn } from "../i18n.js";
import { FLUID_EVENTS, PRESS_MINIMUM, delayFloor, jointActionLimit, limitFluid, regroupGain } from "../rules/initiative.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Table 5.2 events a player records by hand, with fixed values (p326). The
 * Initiative actions record their own, and so do attacks (Kick, Called Shot,
 * both hands, tactical and untrained weapons, final attacks).
 */
const QUICK_EVENTS = Object.freeze(["terrain", "standOff"]);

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
	attackAction: (combatant, data) => attackOn(combatant.actor, data.attack),
	stance: (combatant, data) => changeStance(combatant, data.stance),
	undoTurn: (combatant) => undoTurnChange(combatant)
});

/**
 * @param {Combatant} combatant
 * @returns {string} The id of a combatant's window.
 */
const windowId = (combatant) => `${SYSTEM_ID}-fluid-${combatant.id}`;

/** The id of the GC's one window that follows the NPCs' turns (M153). */
const FOLLOW_ID = `${SYSTEM_ID}-fluid-follow`;

/**
 * The Initiative actions the shared gate greys (M153), by their buttons' data-action (also the ACTIONS key it asks of),
 * in the panel's rows: each button's icon, its name and hint (written out, so the templates test finds the keys), and
 * the context field shown after its name.
 */
const GATED_ROWS = Object.freeze({
	moves: {
		aim: { icon: "fa-crosshairs", label: "spycraft.combat.aim", hint: "spycraft.combat.aimHint", value: "aimValue" },
		brace: { icon: "fa-person-rifle", label: "spycraft.combat.brace", hint: "spycraft.combat.braceHint", value: "braceValue" },
		anticipate: { icon: "fa-eye", label: "spycraft.combat.anticipate", hint: "spycraft.combat.anticipateHint" },
		diversion: { icon: "fa-masks-theater", label: "spycraft.combat.diversion", hint: "spycraft.combat.diversionHint" },
		withdraw: { icon: "fa-person-walking-arrow-loop-left", label: "spycraft.combat.withdraw", hint: "spycraft.combat.withdrawHint" }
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

/** Every open turn panel showing a combatant: its own, and the GC's follower while it's on that combatant. */
const panelsOf = (combatant) => panelsWhere((app) => app.combatant?.id === combatant.id);

/**
 * One combatant's fluid Initiative (p325–327): the count, the round's
 * pending modifiers, the half actions spent, and the Initiative actions
 * (p354–363). Opened from the combat tracker; its owner and the GM may use it.
 */
export class FluidInitiativeApp extends HandlebarsApplicationMixin(ApplicationV2) {
	/**
	 * @param {Combatant} combatant
	 * @param {object} [options]
	 */
	constructor(combatant, options = {}) {
		super({ ...options, id: options.id ?? windowId(combatant) });
		this.combatant = combatant;
		/** A render that waits for a burst of changes (several statuses at once, say) to finish. */
		this.renderSoon = foundry.utils.debounce(() => this.render(), 50);
	}

	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-fluid-app"],
		tag: "section",
		window: { icon: "fa-solid fa-bolt", resizable: true },
		position: { width: 360, height: "auto" },
		actions: {
			// The buttons a hotbar macro may run too go through runAction.
			...Object.fromEntries([...Object.keys(COMBATANT_ACTIONS), ...Object.keys(PANEL_ACTIONS)].map((action) => [action, FluidInitiativeApp.#onRun])),
			delay: FluidInitiativeApp.#onDelay,
			cancelReady: FluidInitiativeApp.#onCancelReady,
			joint: FluidInitiativeApp.#onJoint,
			event: FluidInitiativeApp.#onEvent,
			other: FluidInitiativeApp.#onOther,
			remove: FluidInitiativeApp.#onRemove,
			exerted: FluidInitiativeApp.#onExerted,
			spend: FluidInitiativeApp.#onSpend,
			gcRaise: FluidInitiativeApp.#onGcRaise,
			standOffAsk: FluidInitiativeApp.#onStandOffAsk
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/fluid-initiative.hbs") }
	};

	/**
	 * Open the window for a combatant, or bring it forward.
	 * @param {Combatant} combatant
	 */
	static open(combatant) {
		const existing = foundry.applications.instances.get(windowId(combatant));
		return (existing ?? new this(combatant)).render({ force: true });
	}

	/**
	 * The GC's one window, moved to the combatant whose turn it is (M153), unless that combatant's own window is open.
	 * @param {Combatant} combatant
	 */
	static follow(combatant) {
		if (foundry.applications.instances.get(windowId(combatant))) return this.open(combatant);
		const existing = foundry.applications.instances.get(FOLLOW_ID);
		if (existing) {
			existing.combatant = combatant;
			// The frame's title was drawn for the combatant before.
			return existing.render({ force: true, window: { title: existing.title } });
		}
		return new this(combatant, { id: FOLLOW_ID }).render({ force: true });
	}

	/**
	 * One of the window's actions for a combatant, as a hotbar macro asks for it (module/actions/turn.js).
	 * @param {Combatant} combatant
	 * @param {string} action A button's data-action.
	 * @param {Record<string, string>} [data] The button's dataset.
	 */
	static async runAction(combatant, action, data = {}) {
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
		return Object.assign(context, values, {
			appId: this.id,
			count: Number.isFinite(count) ? count : "—",
			rolled: Number.isFinite(count),
			bonus: signed(bonus),
			pending: pending.map((entry) => ({ ...entry, removable: game.user.isGM || (combatant.isOwner && handEntered(entry.source)) })),
			total: signed(limitFluid(system.pendingEntries.map((entry) => entry.value))),
			raw: signed(system.pendingTotal),
			fluid,
			isGM: game.user.isGM,
			started,
			// The round's half actions, spent and left (p325); the owner or GM may correct them.
			pips: Array.from({ length: halves }, (_, index) => ({ index: index + 1, spent: index < system.spent, extra: index >= budget.halves })),
			oneAction: budget.oneAction,
			// An Ambush critical success's actions in the surprise round (p170; M141).
			surpriseActions: budget.surpriseActions > 1 ? budget.surpriseActions : 0,
			canPress: fluid && !system.pressed && Number.isFinite(count) && count >= PRESS_MINIMUM,
			mustPress: fluid && system.mustPress,
			// Bleeding hurts more after attacking or moving (p342); the owner or GM may correct what was recorded.
			bleeding: Boolean(combatant.actor?.statuses.has("bleeding")),
			exerted: combatantExerted(combatant),
			pressed: system.pressed,
			// In a dramatic scene the GC's dice may raise an opponent's count at any time (p426).
			gcRaise: game.user.isGM && Number.isFinite(count) && doublesInitiative(combatant) ? { die: rollerDice(combatant.actor).die } : null,
			delayFloor: Number.isFinite(count) ? delayFloor({ count, bonus, delayed: system.delayed }) : 0,
			readied: system.readyRound !== null,
			readyAt: system.readyAt,
			aimTarget: system.aimTarget ? fromUuidSync(system.aimTarget)?.name ?? "" : "",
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
			// Hand-entered modifiers are their owner's to take off; the GC may take off any (M153).
			ownerRemoves: combatant.isOwner,
			turn: started && combatant.actor ? this.#turnContext(count, budget, facts) : null,
			events: fluid ? QUICK_EVENTS.map((event) => ({ event, label: t(`spycraft.combat.events.${event}`), value: signed(FLUID_EVENTS[event].value) })) : []
		});
	}

	/**
	 * What the turn panel shows of the turn under way (M153): the round's actions and movement left, the count it will
	 * end on, conditions held with their rounds left and bars, reminders, weapons, and the attack dialog's actions and
	 * stance changes.
	 * @param {number|null} count
	 * @param {{halves: number}} budget
	 * @param {object} facts refusalFacts for the combatant's actor.
	 * @returns {object}
	 */
	#turnContext(count, budget, facts) {
		const combatant = this.combatant;
		const actor = combatant.actor;
		const system = combatant.system;
		const token = actorToken(actor);
		const pace = token ? roundPace(token, combatant) : { speed: actor.system.speed ?? 0, step: 5 };
		const move = movementLeft(system.travelled, pace);
		const units = canvas?.scene?.grid?.units || t("spycraft.turnPanel.feet");
		const total = limitFluid(system.pendingEntries.map((entry) => entry.value));
		// Each condition held through an effect of its own, once, as the sheet's chips list them (combat-context.js).
		const conditions = [...ownStatuses(actor)].filter((id) => CONDITIONS[id] && CONFIG.statusEffects[id]).map((id) => {
			// The rounds left as the sheet's chips count them, and what it does as a tooltip (M155).
			const left = heldRounds(actor, id);
			return {
				id,
				name: t(CONFIG.statusEffects[id].name ?? id),
				rounds: left === null ? "" : t("spycraft.turnPanel.roundsLeft", { rounds: left }),
				tip: heldTooltip(actor, id, left),
				bars: conditionBars(CONDITIONS[id].effects).map((bar) => barText(bar.key, bar.actions)).join("; ")
			};
		});
		const statuses = actor.statuses;
		const aimName = system.aimTarget ? fromUuidSync(system.aimTarget)?.name ?? "" : "";
		const reminders = turnReminders({
			mustPress: initiativeMode() === "fluid" && system.mustPress,
			readied: system.readyRound !== null,
			aimTarget: aimName,
			aimLost: aimLost(system.aimMoved),
			refreshing: system.refreshRound !== null,
			bleeding: statuses.has("bleeding"),
			burning: statuses.has("burning"),
			holdingBreath: statuses.has("holdingBreath"),
			taunted: taunterOf(actor)?.name ?? "",
			splitCheck: Boolean(splitWaiting(combatant))
		}).map((entry) => ({ text: t(`spycraft.turnPanel.reminders.${entry.key}`, entry.data), bad: Boolean(entry.bad) }));
		const { weapons, primary } = weaponSlots(actor);
		const attackGate = actionRefusal(actor, null, { turn: false, facts });
		const undoBlocked = turnUndoBlock(combatant);
		return {
			halvesLeft: Math.max(0, budget.halves - system.spent),
			moved: `${move.moved} ${units}`,
			standardLeft: `${move.standardLeft} ${units}`,
			runLeft: `${move.runLeft} ${units}`,
			band: t(`spycraft.turnPanel.bands.${move.band}`),
			nextCount: Number.isFinite(count) ? count + total : "—",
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
			attacks: PANEL_ATTACKS.map((action) => ({ action, label: actionName(action), ...gateOf(actionRefusal(actor, action, { turn: false, facts }), "spycraft.turnPanel.attackActionHint") })),
			stances: stanceChoices(statuses).map((stance) => ({ stance, label: actionName(stance), ...gateOf(actionRefusal(actor, stance, { facts }), "spycraft.turnPanel.stanceHint") })),
			undo: system.turnUndo && !undoBlocked ? t(`spycraft.turnPanel.undo.${system.turnUndo.kind}`) : "",
			standOffAsk: standOffAsked(system.standOffAsk, actor.hasPlayerOwner)
		};
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender?.(context, options);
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
	}

	/** A button runAction knows, with its dataset; Shift on an attack skips the dialog. */
	static async #onRun(event, target) {
		await FluidInitiativeApp.runAction(this.combatant, target.dataset.action, { ...target.dataset, quick: Boolean(event?.shiftKey) });
	}

	static async #onStandOffAsk(_event, target) {
		if (this.combatant.isOwner) await this.combatant.update({ "system.standOffAsk": target.checked });
	}

	static async #onGcRaise() {
		await raiseOpponentCount(this.combatant);
	}

	static async #onDelay() {
		const to = typedNumber(this.element, "delayTo");
		if (to !== null) await delayCombatant(this.combatant, to);
	}

	static async #onCancelReady() {
		await triggerReady(this.combatant, { cancel: true });
	}

	static async #onJoint() {
		const members = [...this.element.querySelectorAll("[name=jointMember]:checked")]
			.map((input) => this.combatant.combat?.combatants.get(input.value)).filter(Boolean);
		await jointAction(this.combatant, members);
	}

	static async #onEvent(_event, target) {
		const event = target.dataset.event;
		if (FLUID_EVENTS[event]?.value !== undefined) await addByHand(this.combatant, event, FLUID_EVENTS[event].value);
	}

	static async #onOther() {
		const value = typedNumber(this.element, "otherValue");
		const label = this.element.querySelector("[name=otherLabel]")?.value ?? "";
		if (value) await addByHand(this.combatant, "other", value, label);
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
 * A modifier typed in from the panel, under a source its owner may remove (M153).
 * @param {Combatant} combatant
 * @param {string} event
 * @param {number} value
 * @param {string} [label]
 */
function addByHand(combatant, event, value, label = "") {
	return setFluid(combatant.actor, `${HAND_SOURCE}${event}-${foundry.utils.randomID()}`, [{ event, value, label }], { combatant });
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
 * Open the attack dialog on one of its actions (Grapple, Disarm, Coup de Grace, Cover Fire, Suppressive Fire), with
 * the starred weapon, or unarmed for a grapple or without one.
 * @param {Actor} actor
 * @param {string} action
 */
function attackOn(actor, action) {
	if (!PANEL_ATTACKS.includes(action)) return null;
	const weapon = action === "grapple" ? null : weaponSlots(actor).primary ?? null;
	return rollAttack(actor, { weapon: weapon?.id ?? null, preset: { action } });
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
	// Feet moved, shots fired and the round's turn change what the panel shows.
	Hooks.on("updateItem", (item) => {
		const actor = item.parent;
		if (!(actor instanceof Actor)) return;
		for (const app of panelsWhere((panel) => panel.combatant.actor === actor)) app.renderSoon();
	});
	Hooks.on("updateCombat", (combat) => {
		for (const app of panelsWhere((panel) => panel.combatant.combat === combat)) app.renderSoon();
	});
	// Statuses change what the round allows (reeling, nauseated) and what Regroup and Refresh need.
	const onEffect = (effect) => {
		const actor = effect.parent;
		if (!(actor instanceof Actor)) return;
		for (const app of panelsWhere((panel) => panel.combatant.combat?.getCombatantsByActor(actor).includes(panel.combatant))) app.renderSoon();
	};
	Hooks.on("createActiveEffect", onEffect);
	Hooks.on("deleteActiveEffect", onEffect);
}
