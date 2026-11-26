import { combatantBudget, initiativeGroups, setUpSurprise } from "../actions/combat-actions.js";
import { chaseOperators } from "../actions/conflict.js";
import { fluidLabel, initiativeMode } from "../actions/initiative.js";
import { signed, t } from "../i18n.js";
import { limitFluid } from "../rules/initiative.js";
import { drawWaiting } from "../chat/waiting.js";
import { combatWindowPosition, noteCombatWindowClosed } from "./combat-window.js";
import { FluidInitiativeApp } from "./FluidInitiativeApp.js";

const { CombatTracker } = foundry.applications.sidebar.tabs;

/**
 * The combat tracker with fluid Initiative (p325–327): each combatant shows
 * the round's pending change to its count, what it's made of, whether it
 * must Press, the half actions it has left, and what it has readied or
 * joined; its owner can open the Initiative actions. The GC's encounter menu
 * sets up a surprise round and rolls Initiative for groups of opponents.
 */
export class SpycraftCombatTracker extends CombatTracker {
	static DEFAULT_OPTIONS = {
		actions: {
			spycraftFluid: SpycraftCombatTracker.#onFluid
		}
	};

	/**
	 * The popped-out tracker opens where this reader last left it (module/apps/combat-window.js).
	 * @override
	 */
	_initializeApplicationOptions(options) {
		const initialized = super._initializeApplicationOptions(options);
		if (initialized.window?.frame) Object.assign(initialized.position, combatWindowPosition());
		return initialized;
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		if (this.isPopout) noteCombatWindowClosed(this.position, options);
	}

	/** @override */
	_getCombatContextOptions() {
		return [
			{
				label: "spycraft.combat.surpriseTitle",
				icon: "fa-solid fa-user-ninja",
				visible: () => game.user.isGM && Boolean(this.viewed) && !this.viewed.started,
				onClick: () => setUpSurprise(this.viewed)
			},
			...[
				["all", "spycraft.combat.groupInitiativeAll", "fa-solid fa-people-group"],
				["actor", "spycraft.combat.groupInitiativeKinds", "fa-solid fa-users-rectangle"]
			].map(([by, label, icon]) => ({
				label,
				icon,
				visible: () => game.user.isGM && Boolean(this.viewed) && initiativeGroups(this.viewed, by).length > 0,
				onClick: () => this.viewed.rollGroupInitiative(initiativeGroups(this.viewed, by))
			})),
			...super._getCombatContextOptions()
		];
	}

	/** @override */
	async _onRender(context, options) {
		// Foundry's tracker looks up the viewed combat's change in renderData and throws when an update
		// was to another combat (one on another scene, say). A placeholder gives it nothing to scroll for.
		if (Array.isArray(options.renderData)) options.renderData = [...options.renderData, { _id: this.viewed?.id }];
		await super._onRender(context, options);
		const combat = this.viewed;
		// The cards the fight still waits on, at the head of the tracker (M152).
		drawWaiting(this.element, combat ?? null);
		if (!combat) return;
		const fluid = initiativeMode() === "fluid";
		// A surprise round says so in place of its number (p325).
		const title = this.element.querySelector(".encounter-title");
		if (title && combat.isSurpriseRound) title.textContent = t("spycraft.combat.surpriseRound");
		const surprise = new Set(combat.surpriseList);
		const operators = chaseOperators(combat);
		for (const row of this.element.querySelectorAll("li.combatant[data-combatant-id]")) {
			const combatant = combat.combatants.get(row.dataset.combatantId);
			if (!combatant?.system || !combatant.visible) continue;
			const box = row.querySelector(".token-initiative");
			if (!box) continue;
			const system = combatant.system;
			const pending = system.pendingEntries;
			const badge = document.createElement("span");
			badge.className = "spycraft-fluid-badge";
			const total = limitFluid(pending.map((entry) => entry.value));
			if (pending.length && combatant.isOwner) {
				badge.textContent = signed(total);
				badge.dataset.tooltipHtml = pending.map((entry) => `${foundry.utils.escapeHTML(fluidLabel(entry))} ${signed(entry.value)}`).join("<br>");
				badge.classList.add(total < 0 ? "spycraft-fluid-badge--down" : "spycraft-fluid-badge--up");
			}
			const icon = (classes, tooltip) => {
				const element = document.createElement("i");
				element.className = `fa-solid ${classes} spycraft-fluid-icon`;
				element.dataset.tooltip = tooltip;
				badge.append(element);
			};
			if (fluid && system.mustPress) icon("fa-forward-fast", t("spycraft.combat.mustPressShort"));
			if (system.readyRound !== null) icon("fa-hand", t("spycraft.combat.readiedShort"));
			if (system.jointLeader && system.jointRound === combat.round) icon("fa-people-group", t("spycraft.combat.jointShort"));
			if (system.refreshRound !== null) icon("fa-mug-hot", t("spycraft.combat.refreshShort"));
			if (!combat.started && surprise.has(combatant.id)) icon("fa-user-ninja", t("spycraft.combat.surpriseShort"));
			box.prepend(badge);
			// The half actions left this round, for the owner and GM (p325).
			if (combat.started && combatant.isOwner) {
				const left = Math.max(0, combatantBudget(combatant, operators).halves - system.spent);
				const actions = document.createElement("span");
				actions.className = "spycraft-fluid-actions";
				actions.textContent = "●".repeat(Math.min(left, 3)) || "○";
				actions.dataset.tooltip = t("spycraft.combat.halvesLeft", { count: left });
				badge.append(actions);
			}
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
