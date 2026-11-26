import { askDice, boostDefenseWithDice, healWithDice } from "../actions/action-dice.js";
import { reloadWeapon, shotsLabel, tracksAmmo } from "../actions/ammo.js";
import { attackLabel, rollAttack, weaponsOf } from "../actions/attack.js";
import { cycleReady, dropWeapon, findImprovised, handHeld } from "../actions/readiness.js";
import { escapeExposure } from "../actions/attribute-damage.js";
import { cureInjury } from "../actions/medicine.js";
import { addStatus, heldConditions, ownStatuses, removeStatuses } from "../actions/conditions.js";
import { drainLevel, recoverLevel } from "../actions/drain.js";
import { rest } from "../actions/rest.js";
import { promptSave } from "../actions/save.js";
import { SAVES } from "../config.js";
import { signed, t, warn } from "../i18n.js";
import { EXPOSURE, attributeDamageOf, exposureOf } from "../rules/attribute-damage.js";
import { CONDITIONS, SHAKEN } from "../rules/conditions.js";
import { STRESS_THRESHOLDS, SUBDUAL_THRESHOLDS, TABLE_OF_OUCH } from "../rules/damage.js";
import { qualityTags } from "./quality-tags.js";
import { dialogClasses, spycraftDialog } from "../dialogs.js";

/**
 * The combat an NPC's Combat tab shows (templates/actor/combat.hbs):
 * attacks with each weapon, saves, stress and subdual, conditions and
 * critical injuries. An agent's Main tab shows its own attacks and saves,
 * with the same conditions and injuries. Sheets route the buttons to
 * `combatActions`.
 */

/**
 * A track that builds up against a score: its total, the thresholds passed and the next one.
 * @param {number} value
 * @param {number} score
 * @param {number} level
 * @param {object[]} table
 * @returns {{value: number, level: number, next: number, label: string}}
 */
function buildUp(value, score, level, table) {
	const row = level ? table[level - 1] : null;
	return {
		value,
		level,
		next: score * (level + 1),
		label: row ? t("spycraft.combat.thresholdPassed", { level, dc: row.dc }) : t("spycraft.combat.thresholdNone")
	};
}

/** The readiness button's icon for each state (module/rules/readiness.js). */
const READY_ICONS = Object.freeze({ stowed: "fa-hand", drawn: "fa-hand-fist", dropped: "fa-hand-holding" });

/**
 * The draw/holster/pick-up button's context for a weapon held in the hands (p358), for templates/actor/ready-buttons.hbs.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {{state: string, drawn: boolean, owner: boolean, icon: string, hint: string}|null} Null for anything else.
 */
export function readyControl(actor, item) {
	if (!handHeld(item)) return null;
	const state = item.system.ready ?? "stowed";
	return { state, drawn: state === "drawn", owner: actor.isOwner, icon: READY_ICONS[state] ?? READY_ICONS.stowed, hint: `spycraft.readiness.hints.${state}` };
}

/**
 * A weapon's row in an attacks table: its attack bonus, or why it can't be used; whether it's drawn, for one held
 * in the hands (p358); and for an explosive, a button that sets it or builds a bomb (p314).
 * @param {Actor} actor
 * @param {Item} item
 * @returns {{id: string, name: string, img: string, attack: string, allowed: boolean, rollable: boolean, untrained: boolean}}
 */
export function weaponRow(actor, item) {
	const attack = attackLabel(actor, item);
	const system = item.system;
	const explosive = system.category === "explosive" ? system.explosiveForm : null;
	return {
		ready: readyControl(actor, item),
		attackIcon: explosive === "raw" ? "fa-flask" : explosive ? "fa-bomb" : "fa-crosshairs",
		attackHint: explosive === "raw" ? "spycraft.explosives.buildButton" : explosive ? "spycraft.explosives.setButton" : "spycraft.attack.roll",
		id: item.id,
		name: item.name,
		img: item.img,
		attack: attack.allowed ? attack.label : t("spycraft.loadout.cannotAttack"),
		allowed: attack.allowed,
		// Only the actor's owners attack with it; an observer sees the button greyed out.
		rollable: attack.allowed && actor.isOwner,
		untrained: !attack.trained
	};
}

/**
 * The combat section's context.
 * @param {Actor} actor An agent or NPC.
 * @returns {object}
 */
export function combatContext(actor) {
	const system = actor.system;
	return {
		weapons: weaponsOf(actor).map((item) => ({
			...weaponRow(actor, item),
			details: [item.system.damageText ?? item.system.damage, item.system.errorThreat, item.system.range].filter(Boolean).join(" · "),
			qualities: qualityTags(item),
			// An NPC's shots, when it counts them (p447; M125); an agent's show on its Gear tab.
			shots: actor.type === "npc" && tracksAmmo(actor, item) ? shotsLabel(item) : ""
		})),
		unarmed: attackLabel(actor, null).label,
		owner: actor.isOwner,
		// In a fight, the turn panel opens from here too (M153).
		fighting: actor.isOwner && game.combats.some((combat) => combat.started && combat.getCombatantsByActor(actor).length > 0),
		// Special characters heal over time; standard ones at the end of each scene (p335).
		rests: actor.isOwner && system.damageKind === "special",
		saves: Object.keys(SAVES).map((key) => ({ key, label: t(`spycraft.saves.${key}`), total: signed(system.saves[key].total) })),
		...statusContext(actor)
	};
}

/**
 * Stress and subdual, conditions and critical injuries (templates/actor/conditions.hbs and injuries.hbs).
 * @param {Actor} actor An agent or NPC.
 * @returns {object}
 */
export function statusContext(actor) {
	const system = actor.system;
	const own = ownStatuses(actor);
	// actor.statuses holds only the effects' own statuses; what they imply (flat-footed → vulnerable) comes from the rules.
	const held = heldConditions(actor);
	const conditions = Object.entries(CONDITIONS).map(([id, { img }]) => ({
		id,
		img,
		label: t(`spycraft.conditions.${id}`),
		// Held through its own effect, or only because another condition implies it.
		own: own.has(id),
		implied: held.has(id) && !own.has(id),
		// Only held conditions are listed; the search finds the rest.
		held: own.has(id) || held.has(id)
	}));
	return {
		stress: buildUp(system.stress, system.stressThreshold, system.stressLevel, STRESS_THRESHOLDS),
		subdual: buildUp(system.subdual, system.subdualThreshold, system.subdualLevel, SUBDUAL_THRESHOLDS),
		conditions,
		anyCondition: conditions.some((condition) => condition.held),
		injuries: (system.injuries ?? []).map((injury, index) => ({
			index,
			// A broken or maimed limb names the arm or leg the GC picked (Table 5.5, p334).
			label: injury.limb ? t("spycraft.combat.injuryLimb", { injury: t(`spycraft.injuries.${injury.key}`), limb: t(`spycraft.damage.limbs.${injury.limb}`) })
				: t(`spycraft.injuries.${injury.key}`),
			missions: injury.missions,
			attribute: injury.attribute ? t(`spycraft.attributes.${injury.attribute}`) : "",
			penalty: signed(TABLE_OF_OUCH.find((row) => row.key === injury.key)?.attribute?.value ?? 0)
		})),
		// Attribute damage (p19), and the cold or heat still being endured (p336, p339).
		attributeDamage: Object.entries(attributeDamageOf(system.attributeDamage)).map(([key, damage]) => ({
			key, label: t(`spycraft.attributesAbbr.${key}`), ...damage
		})),
		attributeDamaged: Object.values(attributeDamageOf(system.attributeDamage)).some((damage) => damage.temporary || damage.permanent),
		exposure: Object.entries(exposureOf(system.exposure)).filter(([, amount]) => amount > 0)
			.map(([type, amount]) => ({ type, amount, label: t(`spycraft.damageTypes.${type}`), attribute: t(`spycraft.attributesAbbr.${EXPOSURE[type].attribute}`) }))
	};
}

/** What each sheet's conditions search holds, so toggling a condition (which re-renders) keeps it. */
const conditionSearches = new WeakMap();

/**
 * Show the conditions in a list whose names hold a search. With no search, only the ones held are shown, or with
 * `all`, every one.
 * @param {HTMLElement} list
 * @param {string} search
 * @param {{all?: boolean}} [options]
 * @returns {number} How many are shown.
 */
function filterConditions(list, search, { all = false } = {}) {
	const query = search.trim().toLowerCase();
	let shown = 0;
	for (const item of list.querySelectorAll("li[data-condition-label]")) {
		const match = query ? item.dataset.conditionLabel.toLowerCase().includes(query) : all || "conditionHeld" in item.dataset;
		item.hidden = !match;
		if (match) shown++;
	}
	return shown;
}

/**
 * Wire the conditions search box (templates/actor/conditions.hbs); call it from a sheet's _onRender.
 * With the box empty the list shows only the conditions the actor holds; a search shows every match, held or not.
 * It only hides conditions in the list, so nothing is saved to the actor.
 * @param {ApplicationV2} sheet
 */
export function bindConditionSearch(sheet) {
	const input = sheet.element.querySelector("input[data-condition-filter]");
	if (!input) return;
	const list = input.nextElementSibling;
	const none = sheet.element.querySelector(".spycraft-conditions__none");
	const empty = sheet.element.querySelector(".spycraft-conditions__empty");
	const apply = () => {
		const query = input.value.trim();
		const shown = filterConditions(list, query);
		if (none) none.hidden = !query || shown > 0;
		if (empty) empty.hidden = !!query || shown > 0;
	};
	input.value = conditionSearches.get(sheet) ?? "";
	apply();
	input.addEventListener("input", () => {
		conditionSearches.set(sheet, input.value);
		apply();
	});
	// The box isn't a field of the actor: keep it from submitting the sheet's form.
	input.addEventListener("change", (event) => event.stopPropagation());
	input.addEventListener("keydown", (event) => {
		if (event.key === "Enter") event.preventDefault();
	});
}

/**
 * Give a condition (p342–344); shaken numerals replace each other.
 * @param {Actor} actor
 * @param {string} id
 */
async function giveCondition(actor, id) {
	if (SHAKEN.includes(id)) await removeStatuses(actor, SHAKEN);
	await addStatus(actor, id, { swap: false });
}

/**
 * Ask which condition to give: every one the actor doesn't hold through its own effect, searchable, picked with
 * a click. One the actor holds only because another implies it can still be given in its own right.
 * @param {ApplicationV2} sheet The actor's sheet, whose colour scheme the window takes.
 * @returns {Promise<string|null>} The condition's id, or null if closed.
 */
async function pickCondition(sheet) {
	const escape = foundry.utils.escapeHTML;
	const label = t("spycraft.combat.searchConditions");
	const items = statusContext(sheet.actor).conditions.filter((condition) => !condition.own).map((condition) =>
		`<li data-condition-label="${escape(condition.label)}"><button type="button" class="spycraft-condition${condition.implied ? " spycraft-condition--implied" : ""}" data-pick="${condition.id}">`
		+ `<span class="spycraft-condition__icon" style="mask-image: url('${condition.img}')" aria-hidden="true"></span> ${escape(condition.label)}</button></li>`).join("");
	let picked = null;
	await spycraftDialog.wait({
		window: { title: t("spycraft.combat.addCondition"), icon: "fa-solid fa-plus" },
		classes: dialogClasses(sheet, "spycraft-condition-picker"),
		position: { width: 520 },
		content: `<input type="search" class="spycraft-conditions__search" placeholder="${label}" aria-label="${label}" autocomplete="off" autofocus>`
			+ `<ul class="spycraft-conditions">${items}</ul>`
			+ `<p class="spycraft-hint spycraft-conditions__none" hidden>${t("spycraft.combat.noConditionsMatch")}</p>`,
		buttons: [{ action: "cancel", label: t("Cancel"), icon: "fa-solid fa-xmark", default: true }],
		rejectClose: false,
		render: (_event, dialog) => {
			const root = dialog.element;
			const input = root.querySelector(".spycraft-conditions__search");
			input.addEventListener("input", () => {
				root.querySelector(".spycraft-conditions__none").hidden = filterConditions(root, input.value, { all: true }) > 0;
			});
			// Enter picks the only match left, rather than closing the window.
			input.addEventListener("keydown", (event) => {
				if (event.key !== "Enter") return;
				event.preventDefault();
				const shown = [...root.querySelectorAll("li[data-condition-label]:not([hidden]) [data-pick]")];
				if (shown.length === 1) shown[0].click();
			});
			for (const button of root.querySelectorAll("[data-pick]")) {
				button.addEventListener("click", () => {
					picked = button.dataset.pick;
					dialog.close();
				});
			}
		}
	});
	return picked;
}

/**
 * Ask how many action dice to spend on a track, and heal it with them (p335).
 * @param {Actor} actor
 * @param {"vitality"|"wounds"} track
 */
async function healDice(actor, track) {
	const key = track === "wounds" ? "spycraft.dice.healWounds" : "spycraft.dice.heal";
	const count = await askDice({
		title: t(key),
		hint: t(`${key}Hint`),
		ok: { label: t("spycraft.dice.heal"), icon: "fa-solid fa-heart-pulse" }
	});
	if (count) await healWithDice(actor, count, track);
}

/**
 * The header menu's entries for spending dice on healing and Defense (p64, p335, p399), which combatActions handle.
 */
export const DICE_CONTROLS = Object.freeze([
	// The turn panel, in a fight (M153; module/apps/FluidInitiativeApp.js).
	{ action: "turnPanel", icon: "fa-solid fa-bolt", label: "spycraft.turnPanel.open", ownership: "OWNER" },
	{ action: "healVitality", icon: "fa-solid fa-heart-pulse", label: "spycraft.dice.healVitality", ownership: "OWNER" },
	{ action: "healWounds", icon: "fa-solid fa-kit-medical", label: "spycraft.dice.healWounds", ownership: "OWNER" },
	{ action: "boostDefense", icon: "fa-solid fa-shield-halved", label: "spycraft.dice.boostDefenseControl", ownership: "OWNER" },
	// An improvised weapon found nearby for 1 action die and a Gear check (Table 5.12, p349).
	{ action: "findImprovised", icon: "fa-solid fa-chair", label: "spycraft.improvised.find", ownership: "OWNER" },
	// The GC drains a level, or gives one back, beyond what the drained status does itself (p342–343).
	{ action: "drainLevel", icon: "fa-solid fa-droplet-slash", label: "spycraft.drain.button", visible: () => game.user.isGM },
	{ action: "recoverLevel", icon: "fa-solid fa-droplet", label: "spycraft.drain.recoverButton", visible: () => game.user.isGM }
]);

/**
 * Handlers for the section's buttons, for a sheet's DEFAULT_OPTIONS.actions.
 * Each is called with the sheet as `this`.
 */
export const combatActions = {
	/** Open the character's turn panel in their fight (M153). */
	async turnPanel() {
		const { openTurnPanel } = await import("../actions/turn.js");
		await openTurnPanel(this.actor);
	},

	/** Take the Reload action with a weapon (p361). */
	async reloadWeapon(_event, target) {
		const weapon = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (weapon) await reloadWeapon(this.actor, weapon);
	},

	/** Attack with a weapon, or unarmed. */
	async rollAttack(event, target) {
		// Shift-click rolls the dialog's defaults without showing it (M153).
		await rollAttack(this.actor, { weapon: target.closest("[data-item-id]")?.dataset.itemId ?? null, quick: Boolean(event?.shiftKey) });
	},

	/** Look for an improvised weapon (Table 5.12, p349). */
	async findImprovised() {
		await findImprovised(this.actor);
	},

	/** The GC drains a level (p342–343). */
	async drainLevel() {
		await drainLevel(this.actor);
	},

	/** The GC gives the latest drained level back (p343). */
	async recoverLevel() {
		if (!(this.actor.system.drained > 0)) return warn("spycraft.drain.notDrained", { name: this.actor.name });
		await recoverLevel(this.actor);
	},

	/** Draw, holster or pick up a weapon (p358). */
	async cycleReady(_event, target) {
		const weapon = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (weapon) await cycleReady(this.actor, weapon);
	},

	/** Drop a drawn weapon, a free action (p358). */
	async dropWeapon(_event, target) {
		const weapon = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (weapon) await dropWeapon(this.actor, weapon);
	},

	/** Roll a save. */
	async rollSave(_event, target) {
		await promptSave(this.actor, target.dataset.save);
	},

	/** Toggle a condition (p342–344); shaken numerals replace each other. */
	async toggleCondition(_event, target) {
		const id = target.dataset.condition;
		if (ownStatuses(this.actor).has(id)) return removeStatuses(this.actor, [id]);
		await giveCondition(this.actor, id);
	},

	/** Pick a condition the actor doesn't hold from a window, and give it (templates/actor/conditions.hbs with `picker`). */
	async addCondition() {
		const id = await pickCondition(this);
		if (id) await giveCondition(this.actor, id);
	},

	/** Take a healed critical injury off the list, with the condition it brought unless another injury still brings it. */
	async removeInjury(_event, target) {
		await cureInjury(this.actor, Number(target.dataset.index));
	},

	/** The character escapes the cold or heat, so its fatigue and attribute damage may heal (p336, p339). */
	async escapeExposure() {
		await escapeExposure(this.actor);
	},

	/** Spend action dice on vitality (p335). */
	async healVitality() {
		await healDice(this.actor, "vitality");
	},

	/** Spend action dice on wounds (p335). */
	async healWounds() {
		await healDice(this.actor, "wounds");
	},

	/** Spend a die on +2 Defense for as many rounds as it rolls (p64, p399). */
	async boostDefense() {
		await boostDefenseWithDice(this.actor);
	},

	/** Let time pass: natural healing, and stress and subdual wearing off (p335, p341–342). */
	async rest() {
		await rest(this.actor);
	}
};
