import { buildConflict } from "../actions/conflict.js";
import { keyOptions, signed, t } from "../i18n.js";
import { followBookText } from "../importer/book-text.js";
import { CONFLICT_KEYS, COVER_TYPES } from "../rules/conflicts.js";
import { handOrder } from "../rules/conflict-view.js";
import { PRACTICE_ROLES, practiceSides } from "../rules/conflict-record.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { openEntry } from "./catalog-filters.js";
import { handOptions, strategyCardContext, strategyTexts, strategyUuids } from "./strategy-card.js";
import { hasQuality } from "../rules/gear-codes.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Open a Strategy card's compendium entry, with the book's own text when it's been imported: the `viewStrategy` action
 * of this hand and of the conflict window.
 * @param {Event} _event
 * @param {HTMLElement} target
 */
export async function viewStrategy(_event, target) {
	await openEntry(target.dataset.uuid);
}

/**
 * An agent's Strategies outside a conflict (M162 item 5): the hand they'd hold in a conflict of the type and role
 * chosen, with what this agent, a vehicle of theirs, their computer and their covers allow. Opened from the agent's
 * sheet; nothing is saved.
 */
export class StrategyHand extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft", "spycraft-conflicts", "spycraft-strategy-hand"],
		tag: "section",
		window: { title: "spycraft.conflict.practice.title", icon: "fa-solid fa-chess-knight", resizable: true },
		position: { width: 720, height: 640 },
		actions: {
			viewStrategy
		}
	};

	static PARTS = {
		hand: { template: templatePath("apps/strategy-hand.hbs"), scrollable: [".spycraft-conflict__cards"] }
	};

	/**
	 * Open the hand for an agent.
	 * @param {Actor} actor
	 */
	static show(actor) {
		const id = `${SYSTEM_ID}-strategies-${actor.id}`;
		const app = foundry.applications.instances.get(id) ?? new this({ id, actor });
		return app.render({ force: true });
	}

	/** @param {object} options */
	constructor(options = {}) {
		super(options);
		this.actor = options.actor;
		// It opens on the vehicle the agent drives, or rides in, rather than on foot (F-046). A drone is flown, not ridden.
		const vehicles = this.#vehicles().filter((actor) => !hasQuality(actor.system.qualityList ?? [], "DRN"));
		const uuid = this.actor?.uuid;
		this.#choice.vehicle = (vehicles.find((actor) => actor.system.driver === uuid) ?? vehicles.find((actor) => (actor.system.occupants ?? []).includes(uuid)))?.uuid ?? "";
	}

	/** What the hand is shown for. */
	#choice = { type: "chase", role: "predator", vehicle: "", hideBlocked: false };

	/** Stops redrawing on new book text, while the window is closed. @type {(() => void)|null} */
	#bookTextOff = null;

	/** @override */
	get title() {
		return t("spycraft.conflict.practice.titleFor", { name: this.actor?.name ?? "" });
	}

	/** @returns {Actor[]} The vehicles this agent might take: those they drive, and those this user owns. */
	#vehicles() {
		return game.actors.filter((actor) => actor.type === "vehicle" && (actor.system.driver === this.actor.uuid || actor.isOwner));
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const { type, role, vehicle, hideBlocked } = this.#choice;
		const vehicles = this.#vehicles();
		const chosenVehicle = type === "chase" && vehicles.some((actor) => actor.uuid === vehicle) ? vehicle : "";
		const conflict = buildConflict({ type, name: "", sides: practiceSides(role, this.actor.uuid, chosenVehicle) });
		const key = role === "prey" ? "b" : "a";
		const [uuids, texts] = await Promise.all([strategyUuids(), strategyTexts()]);
		const cards = handOptions(conflict, key).map(({ strategy, met, terms, total, opened, barred }) => ({
			...strategyCardContext(strategy, { terms, met, opened, barred, texts, uuid: uuids.get(`${type}.${strategy.key}`) ?? "" }),
			roundTotal: signed(total)
		}));
		const shown = handOrder(cards).filter((card) => !(hideBlocked && card.blocked));
		Object.assign(context, {
			types: keyOptions(CONFLICT_KEYS, "spycraft.conflict.types"),
			roles: keyOptions(PRACTICE_ROLES, "spycraft.conflict.roles"),
			vehicles: type === "chase" ? [{ value: "", label: t("spycraft.conflict.practice.onFoot") }, ...vehicles.map((actor) => ({ value: actor.uuid, label: actor.name }))] : [],
			type,
			role,
			vehicle: chosenVehicle,
			hideBlocked,
			cards: shown,
			count: t("spycraft.conflict.practice.count", { open: cards.filter((card) => !card.blocked).length, total: cards.length }),
			computer: conflict.sides[key].computer ? fromUuidSync(conflict.sides[key].computer)?.name ?? "" : "",
			// Only where Shred or Fade can touch a cover (F-046).
			covers: COVER_TYPES.includes(type) ? (conflict.sides[key].covers ?? []).join(", ") : ""
		});
		return context;
	}

	/**
	 * The cards hold the book's text where the GC imported it, so new text redraws them.
	 * @override
	 */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		this.#bookTextOff = followBookText(this);
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#bookTextOff?.();
		this.#bookTextOff = null;
	}

	/** @override */
	_onRender(context, options) {
		super._onRender(context, options);
		for (const input of this.element.querySelectorAll("[data-choice]")) {
			input.addEventListener("change", () => {
				this.#choice[input.dataset.choice] = input.type === "checkbox" ? input.checked : input.value;
				this.render();
			});
		}
	}
}
