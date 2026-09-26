import {
	addFluid,
	delayCombatant,
	fluidLabel,
	initiativeBonus,
	initiativeMode,
	pressCombatant,
	readyCombatant,
	regroupCombatant,
	removeFluid
} from "../actions/initiative.js";
import { combatantExerted, setExerted } from "../actions/exertion.js";
import { parseDc, signed, t } from "../i18n.js";
import { FLUID_EVENTS, PRESS_MINIMUM, delayFloor, limitFluid, regroupGain } from "../rules/initiative.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Table 5.2 events a player records by hand, with fixed values (p326).
 * Attacks record their own (Kick, Called Shot, both hands, tactical weapons,
 * untrained weapons), so they aren't offered here.
 */
const QUICK_EVENTS = Object.freeze(["aim", "brace", "terrain", "finalAttack", "standOff"]);

/**
 * A whole number typed into one of the window's inputs, or null when it's blank.
 * @param {HTMLElement} root
 * @param {string} name
 * @returns {number|null}
 */
function typedNumber(root, name) {
	return parseDc(root.querySelector(`[name=${name}]`)?.value);
}

/**
 * @param {Combatant} combatant
 * @returns {string} The id of a combatant's window.
 */
const windowId = (combatant) => `${SYSTEM_ID}-fluid-${combatant.id}`;

/**
 * One combatant's fluid Initiative (p325–327): the count, the round's
 * pending modifiers, and the Initiative actions that change them. Opened
 * from the combat tracker; its owner and the GM may use it.
 */
export class FluidInitiativeApp extends HandlebarsApplicationMixin(ApplicationV2) {
	/**
	 * @param {Combatant} combatant
	 * @param {object} [options]
	 */
	constructor(combatant, options = {}) {
		super({ ...options, id: windowId(combatant) });
		this.combatant = combatant;
	}

	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-fluid-app"],
		tag: "section",
		window: { icon: "fa-solid fa-bolt", resizable: true },
		position: { width: 340, height: "auto" },
		actions: {
			press: FluidInitiativeApp.#onPress,
			delay: FluidInitiativeApp.#onDelay,
			ready: FluidInitiativeApp.#onReady,
			regroup: FluidInitiativeApp.#onRegroup,
			event: FluidInitiativeApp.#onEvent,
			diversion: FluidInitiativeApp.#onDiversion,
			other: FluidInitiativeApp.#onOther,
			remove: FluidInitiativeApp.#onRemove,
			exerted: FluidInitiativeApp.#onExerted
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
			canPress: fluid && !system.pressed && Number.isFinite(count) && count >= PRESS_MINIMUM,
			mustPress: system.mustPress,
			// Bleeding hurts more after attacking or moving (p342); the owner or GM may correct what was recorded.
			bleeding: Boolean(combatant.actor?.statuses.has("bleeding")),
			exerted: combatantExerted(combatant),
			pressed: system.pressed,
			delayFloor: Number.isFinite(count) ? delayFloor({ count, bonus, delayed: system.delayed }) : 0,
			regroup: signed(regroupGain(combatant.actor?.system.attributes?.int?.mod ?? 0)),
			events: fluid ? QUICK_EVENTS.map((event) => ({ event, label: t(`spycraft.combat.events.${event}`), value: signed(FLUID_EVENTS[event].value) })) : []
		});
	}

	static async #onPress() {
		await pressCombatant(this.combatant);
	}

	static async #onDelay() {
		const to = typedNumber(this.element, "delayTo");
		if (to !== null) await delayCombatant(this.combatant, to);
	}

	static async #onReady() {
		const count = typedNumber(this.element, "readyAt");
		if (count !== null) await readyCombatant(this.combatant, count);
	}

	static async #onRegroup() {
		await regroupCombatant(this.combatant);
	}

	static async #onEvent(_event, target) {
		const event = target.dataset.event;
		if (FLUID_EVENTS[event]?.value !== undefined) await addFluid(this.combatant.actor, event, FLUID_EVENTS[event].value, "", { combatant: this.combatant });
	}

	/** A failed Sense Motive against a Diversion: −(1d4 + 1), or −(2d4 + 2) against a critical (p358). */
	static async #onDiversion(_event, target) {
		const critical = target.dataset.critical === "true";
		const roll = await new Roll(critical ? "2d4 + 2" : "1d4 + 1").evaluate();
		await addFluid(this.combatant.actor, "diversion", -roll.total, "", { combatant: this.combatant });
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
}

/** Called during init: keep open windows in step with their combatants. */
export function registerFluidInitiativeApp() {
	Hooks.on("updateCombatant", (combatant) => {
		foundry.applications.instances.get(windowId(combatant))?.render();
	});
	Hooks.on("deleteCombatant", (combatant) => {
		foundry.applications.instances.get(windowId(combatant))?.close();
	});
}
