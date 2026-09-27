import { fluidLabel, initiativeMode } from "../actions/initiative.js";
import { signed, t } from "../i18n.js";
import { limitFluid } from "../rules/initiative.js";
import { FluidInitiativeApp } from "./FluidInitiativeApp.js";

const { CombatTracker } = foundry.applications.sidebar.tabs;

/**
 * The combat tracker with fluid Initiative (p325–327): each combatant shows
 * the round's pending change to its count, what it's made of, and whether
 * it must Press, and its owner can open the Initiative actions.
 */
export class SpycraftCombatTracker extends CombatTracker {
	static DEFAULT_OPTIONS = {
		actions: {
			spycraftFluid: SpycraftCombatTracker.#onFluid
		}
	};

	/** @override */
	async _onRender(context, options) {
		// Foundry's tracker looks up the viewed combat's change in renderData and throws when an update
		// was to another combat (one on another scene, say). A placeholder gives it nothing to scroll for.
		if (Array.isArray(options.renderData)) options.renderData = [...options.renderData, { _id: this.viewed?.id }];
		await super._onRender(context, options);
		const combat = this.viewed;
		if (!combat) return;
		const fluid = initiativeMode() === "fluid";
		for (const row of this.element.querySelectorAll("li.combatant[data-combatant-id]")) {
			const combatant = combat.combatants.get(row.dataset.combatantId);
			if (!combatant?.system || !combatant.visible) continue;
			const box = row.querySelector(".token-initiative");
			if (!box) continue;
			const pending = combatant.system.pendingEntries;
			const badge = document.createElement("span");
			badge.className = "spycraft-fluid-badge";
			const total = limitFluid(pending.map((entry) => entry.value));
			if (pending.length && combatant.isOwner) {
				badge.textContent = signed(total);
				badge.dataset.tooltipHtml = pending.map((entry) => `${foundry.utils.escapeHTML(fluidLabel(entry))} ${signed(entry.value)}`).join("<br>");
				badge.classList.add(total < 0 ? "spycraft-fluid-badge--down" : "spycraft-fluid-badge--up");
			}
			if (fluid && combatant.system.mustPress) {
				const press = document.createElement("i");
				press.className = "fa-solid fa-forward-fast spycraft-fluid-press";
				press.dataset.tooltip = t("spycraft.combat.mustPressShort");
				badge.append(press);
			}
			box.prepend(badge);
			if (combatant.isOwner) {
				const button = document.createElement("button");
				button.type = "button";
				button.className = "inline-control combatant-control icon fa-solid fa-bolt";
				button.dataset.action = "spycraftFluid";
				button.dataset.tooltip = t("spycraft.combat.fluidTitle", { name: combatant.name });
				button.setAttribute("aria-label", button.dataset.tooltip);
				row.querySelector(".combatant-controls")?.prepend(button);
			}
		}
	}

	/**
	 * Open a combatant's Initiative actions.
	 * @this {SpycraftCombatTracker}
	 * @param {PointerEvent} event
	 * @param {HTMLElement} target
	 */
	static #onFluid(event, target) {
		event.stopPropagation();
		const combatant = this.viewed?.combatants.get(target.closest("[data-combatant-id]")?.dataset.combatantId);
		if (combatant) FluidInitiativeApp.open(combatant);
	}
}
