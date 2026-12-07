import { combatantBudget, initiativeGroups, setUpSurprise } from "../actions/combat-actions.js";
import { chaseOperators } from "../actions/conflict.js";
import { showsBudget } from "../actions/dials.js";
import { addFluid, fluidLabel, initiativeMode } from "../actions/initiative.js";
import { signed, t } from "../i18n.js";
import { FLUID_EVENTS, limitFluid } from "../rules/initiative.js";
import { drawWaiting, forEachTracker, mountUnderHeader } from "../chat/waiting.js";
import { CONFLICT_HOOK, SETTINGS, getSetting } from "../settings.js";
import { combatWindowPosition, noteCombatWindowClosed } from "./combat-window.js";
import { FluidInitiativeApp } from "./FluidInitiativeApp.js";
import { attackWithGroup, kindTokens, mayAttackTogether, npcHealthMode, readiedShots, shownHealthWord } from "../actions/crowd.js";
import { passesOverUnable } from "../documents/combat.js";
import { ConflictTracker, conflictsAlongside } from "./ConflictTracker.js";

const { CombatTracker } = foundry.applications.sidebar.tabs;

/**
 * The combat tracker with fluid Initiative (p325–327): each combatant shows the round's pending change to its count, what
 * it's made of, whether it must Press, the half actions it has left (the budget dial above off), and what it has readied
 * or joined; its owner can open the Initiative actions. The GC's encounter menu sets up a surprise round and rolls
 * Initiative for groups of opponents.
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
			// A chase out of the fight, its sides from the combat's (M161 item 4).
			{
				label: "spycraft.conflict.starting.chaseFromFight",
				icon: "fa-solid fa-car-side",
				visible: () => game.user.isGM && Boolean(this.viewed),
				onClick: () => ConflictTracker.startChaseFrom(this.viewed)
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

	/**
	 * A combatant's row menu (M154): roll its kind's Initiative again, attack with all of its kind on the
	 * map, and for the GC file Table 5.2's −2 for slowing terrain (M197).
	 * **Unsure:** v14's entry callbacks are read here as v14's encounter menu's are (label, visible, onClick); the
	 * row is found from whichever argument is an element.
	 * @override
	 */
	_getEntryContextOptions() {
		const combatantOf = (...args) => {
			const element = args.find((arg) => arg instanceof HTMLElement) ?? args.find((arg) => arg?.currentTarget instanceof HTMLElement)?.currentTarget;
			const row = element?.closest?.("[data-combatant-id]");
			return row ? this.viewed?.combatants.get(row.dataset.combatantId) ?? null : null;
		};
		return [
			{
				label: "spycraft.squad.rollAgain",
				icon: "fa-solid fa-dice-d20",
				visible: (...args) => game.user.isGM && (this.viewed?.kindOf?.(combatantOf(...args)).length ?? 0) > 0,
				onClick: (...args) => {
					const combatant = combatantOf(...args);
					if (combatant) return this.viewed.rollGroupInitiative([this.viewed.kindOf(combatant)]);
				}
			},
			{
				label: "spycraft.squad.attackAllOf",
				icon: "fa-solid fa-people-arrows",
				visible: (...args) => Boolean(this.viewed?.started) && mayAttackTogether(kindTokens(combatantOf(...args))),
				onClick: (...args) => attackWithGroup(kindTokens(combatantOf(...args)))
			},
			// Where no Region or scene surface files it as they move (p326–327). It isn't filed as typed in by hand, so only the
			// GC may take it off.
			{
				label: t("spycraft.combat.slowedByTerrain", { value: signed(FLUID_EVENTS.terrain.value) }),
				icon: "fa-solid fa-person-hiking",
				visible: (...args) => game.user.isGM && Boolean(this.viewed?.started) && initiativeMode() === "fluid" && Boolean(combatantOf(...args)?.actor),
				onClick: (...args) => {
					const combatant = combatantOf(...args);
					if (combatant?.actor) return addFluid(combatant.actor, "terrain", FLUID_EVENTS.terrain.value, "", { combatant });
				}
			},
			...(super._getEntryContextOptions?.() ?? [])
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
		drawConflicts(this.element, combat ?? null);
		if (!combat) return;
		const fluid = initiativeMode() === "fluid";
		// A surprise round says so in place of its number (p325).
		const title = this.element.querySelector(".encounter-title");
		if (title && combat.isSurpriseRound) title.textContent = t("spycraft.combat.surpriseRound");
		const surprise = new Set(combat.surpriseList);
		const operators = chaseOperators(combat);
		const budgetShown = showsBudget();
		const passing = passesOverUnable();
		const healthMode = npcHealthMode();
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
			// Passed over while they can't act (M154).
			if (combat.started && passing && combatant.actor?.system?.conditionEffects?.noActions) {
				icon("fa-forward", t("spycraft.squad.passedOver"));
				row.classList.add("spycraft-passed-over");
			}
			box.prepend(badge);
			// How hurt an NPC looks, tough's pips for the GC, and the readied weapon's shots for its owner (M154).
			const details = document.createElement("span");
			details.className = "spycraft-crowd-row";
			const word = shownHealthWord(combatant.actor, healthMode);
			if (word) {
				const tag = document.createElement("span");
				tag.className = "spycraft-crowd-row__health";
				tag.textContent = word;
				details.append(tag);
			}
			// A standard NPC's failed saves tough still absorbs (module/data-models/npc.js toughLeft); 0 for the rest.
			const pips = game.user.isGM ? (combatant.actor?.system?.toughLeft ?? 0) : 0;
			if (pips) {
				const tough = document.createElement("span");
				tough.className = "spycraft-crowd-row__tough";
				tough.textContent = "◆".repeat(Math.min(pips, 5));
				tough.dataset.tooltip = t("spycraft.squad.toughLeft", { count: pips });
				details.append(tough);
			}
			const shots = combatant.isOwner ? readiedShots(combatant.actor) : null;
			if (shots) {
				const ammo = document.createElement("span");
				ammo.className = "spycraft-crowd-row__shots";
				ammo.textContent = shots.text;
				ammo.dataset.tooltip = shots.tooltip;
				ammo.setAttribute("aria-label", shots.tooltip);
				ammo.prepend(Object.assign(document.createElement("i"), { className: "fa-solid fa-gun", inert: true }), " ");
				details.append(ammo);
			}
			if (details.childElementCount) (row.querySelector(".token-name") ?? row).append(details);
			// The half actions left this round, for the owner and GM (p325), while the budget dial shows them (M188).
			if (combat.started && combatant.isOwner && budgetShown) {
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

/**
 * The conflicts running alongside the fight, as a strip at the head of the tracker (M161 item 4): each one's Lead and
 * step, "pick now" when it asks something of this user, and a button that opens the conflict.
 * @param {HTMLElement} element The tracker.
 * @param {Combat|null} combat
 */
function drawConflicts(element, combat) {
	if (!element) return;
	// Under the header, as the cards the fight waits on are (module/chat/waiting.js).
	mountUnderHeader(element, ".spycraft-combat-conflicts", conflictStrip(combat));
}

/**
 * Whether a conflict runs alongside a fight, read from the stored conflicts without copying them.
 * @param {Combat|null} combat
 * @returns {boolean}
 */
const runsAlongside = (combat) => Boolean(combat)
	&& Object.values(getSetting(SETTINGS.conflicts) ?? {}).some((conflict) => conflict?.status === "active" && conflict.combat === combat.id);

/**
 * The strip of conflicts running alongside a fight, or null with none.
 * @param {Combat|null} combat
 * @returns {HTMLElement|null}
 */
function conflictStrip(combat) {
	const rows = runsAlongside(combat) ? conflictsAlongside(combat) : [];
	if (!rows.length) return null;
	const strip = document.createElement("ul");
	strip.className = "spycraft spycraft-combat-conflicts";
	for (const row of rows) {
		const item = document.createElement("li");
		const text = document.createElement("span");
		text.className = "spycraft-combat-conflicts__text";
		text.textContent = row.text;
		if (row.act) {
			const now = document.createElement("span");
			now.className = "spycraft-combat-conflicts__act";
			now.textContent = ` ${t("spycraft.conflict.starting.pickNow")}`;
			now.dataset.tooltip = row.now;
			text.append(now);
		}
		const open = document.createElement("button");
		open.type = "button";
		open.append(Object.assign(document.createElement("i"), { className: "fa-solid fa-chess-knight", inert: true }), " ", t("spycraft.conflict.starting.open"));
		open.addEventListener("click", () => ConflictTracker.show(row.id));
		item.append(text, open);
		strip.append(item);
	}
	return strip;
}

/**
 * Draw the strip again in the sidebar tracker and its window, as a conflict changes (M161 item 4).
 */
export function redrawConflicts() {
	forEachTracker(drawConflicts);
}

/** Called during init: the strip of conflicts alongside the fight follows each change to them (M161 item 4). */
export function registerCombatTracker() {
	Hooks.on(CONFLICT_HOOK, redrawConflicts);
}
