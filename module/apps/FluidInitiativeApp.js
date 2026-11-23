import {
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
	regroupCombatant,
	setSpent,
	totalDefenseCombatant,
	triggerReady,
	withdrawCombatant
} from "../actions/combat-actions.js";
import { addFluid, delayCombatant, fluidLabel, initiativeBonus, initiativeMode, pressCombatant, removeFluid } from "../actions/initiative.js";
import { combatantExerted, setExerted } from "../actions/exertion.js";
import { doublesInitiative, raiseOpponentCount } from "../actions/dramatic.js";
import { rollerDice } from "../actions/action-dice.js";
import { startManeuver } from "../actions/maneuvers.js";
import { MANEUVER_KEYS } from "../rules/maneuvers.js";
import { parseDc, signed, t } from "../i18n.js";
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

/**
 * @param {Combatant} combatant
 * @returns {string} The id of a combatant's window.
 */
const windowId = (combatant) => `${SYSTEM_ID}-fluid-${combatant.id}`;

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
		super({ ...options, id: windowId(combatant) });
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
			...Object.fromEntries(Object.keys(COMBATANT_ACTIONS).map((action) => [action, FluidInitiativeApp.#onAction])),
			maneuver: FluidInitiativeApp.#onManeuver,
			delay: FluidInitiativeApp.#onDelay,
			cancelReady: FluidInitiativeApp.#onCancelReady,
			joint: FluidInitiativeApp.#onJoint,
			event: FluidInitiativeApp.#onEvent,
			other: FluidInitiativeApp.#onOther,
			remove: FluidInitiativeApp.#onRemove,
			exerted: FluidInitiativeApp.#onExerted,
			spend: FluidInitiativeApp.#onSpend,
			gcRaise: FluidInitiativeApp.#onGcRaise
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
		return Object.assign(context, {
			appId: this.id,
			count: Number.isFinite(count) ? count : "—",
			rolled: Number.isFinite(count),
			bonus: signed(bonus),
			pending,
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
			regroup: signed(regroupGain(combatant.actor?.system.attributes?.int?.mod ?? 0)),
			// What Aim and Brace add to the count at the round's end; the static variant counts neither (p327).
			aimValue: fluid ? signed(FLUID_EVENTS.aim.value) : "",
			braceValue: fluid ? signed(FLUID_EVENTS.brace.value) : "",
			refreshing: system.refreshRound !== null,
			aimTarget: system.aimTarget ? fromUuidSync(system.aimTarget)?.name ?? "" : "",
			jointLimit: command ? t("spycraft.combat.jointAny", { source: command.name })
				: t("spycraft.combat.jointUpTo", { count: jointActionLimit(combatant.actor?.system.attributes?.cha?.mod ?? 0) }),
			jointLeader: system.jointLeader ? combatant.combat?.combatants.get(system.jointLeader)?.name ?? "" : "",
			jointCandidates: started ? jointCandidates(combatant).map((other) => ({ id: other.id, name: other.name })) : [],
			maneuvers: MANEUVER_KEYS.map((key) => ({ key, label: t(`spycraft.maneuvers.names.${key}`), hint: t(`spycraft.maneuvers.hints.${key}`) })),
			events: fluid ? QUICK_EVENTS.map((event) => ({ event, label: t(`spycraft.combat.events.${event}`), value: signed(FLUID_EVENTS[event].value) })) : []
		});
	}

	static async #onGcRaise() {
		await raiseOpponentCount(this.combatant);
	}

	static async #onAction(_event, target) {
		await COMBATANT_ACTIONS[target.dataset.action](this.combatant);
	}

	/** A maneuver against the user's target: Bull Rush, Feint, Taunt, Threaten, Tire or Trip (p356–363). */
	static async #onManeuver(_event, target) {
		await startManeuver(this.combatant.actor, target.dataset.maneuver);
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
		if (FLUID_EVENTS[event]?.value !== undefined) await addFluid(this.combatant.actor, event, FLUID_EVENTS[event].value, "", { combatant: this.combatant });
	}

	static async #onOther() {
		const value = typedNumber(this.element, "otherValue");
		const label = this.element.querySelector("[name=otherLabel]")?.value ?? "";
		if (value) await addFluid(this.combatant.actor, "other", value, label, { combatant: this.combatant });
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

/** Called during init: keep open windows in step with their combatants. */
export function registerFluidInitiativeApp() {
	Hooks.on("updateCombatant", (combatant) => {
		foundry.applications.instances.get(windowId(combatant))?.render();
	});
	Hooks.on("deleteCombatant", (combatant) => {
		foundry.applications.instances.get(windowId(combatant))?.close();
	});
	// Statuses change what the round allows (reeling, nauseated) and what Regroup and Refresh need.
	const onEffect = (effect) => {
		const actor = effect.parent;
		if (!(actor instanceof Actor)) return;
		for (const app of foundry.applications.instances.values()) {
			if (app instanceof FluidInitiativeApp && app.combatant.combat?.getCombatantsByActor(actor).includes(app.combatant)) app.renderSoon();
		}
	};
	Hooks.on("createActiveEffect", onEffect);
	Hooks.on("deleteActiveEffect", onEffect);
}
