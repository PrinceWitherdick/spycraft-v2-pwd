import { buildConflict, sideModifiers, sideStrategies } from "../actions/conflict.js";
import { keyOptions, signed, t } from "../i18n.js";
import { followBookText } from "../importer/book-text.js";
import { CONFLICT_KEYS } from "../rules/conflicts.js";
import { handOrder } from "../rules/conflict-view.js";
import { PRACTICE_ROLES, practiceSides } from "../rules/conflict-record.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { strategyCardContext, strategyTexts, strategyUuids } from "./strategy-card.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Open a Strategy card's compendium entry, with the book's own text when it's been imported: the `viewStrategy` action
 * of this hand and of the conflict window.
 * @param {Event} _event
 * @param {HTMLElement} target
 */
export async function viewStrategy(_event, target) {
	const item = await fromUuid(target.dataset.uuid);
	item?.sheet?.render(true);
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
		const cards = sideStrategies(conflict, key).map(({ strategy, met, terms }) => {
			const picked = { ...conflict, strategies: { ...conflict.strategies, [key]: strategy.key } };
			const { modifier } = sideModifiers(picked, key);
			return {
				...strategyCardContext(strategy, { terms, met, texts, uuid: uuids.get(`${type}.${strategy.key}`) ?? "" }),
				roundTotal: signed(modifier)
			};
		});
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
			covers: (conflict.sides[key].covers ?? []).join(", ")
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
