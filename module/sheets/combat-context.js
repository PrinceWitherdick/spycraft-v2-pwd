import { askDice, boostDefenseWithDice, healWithDice } from "../actions/action-dice.js";
import { reloadWeapon, shotsLabel, tracksAmmo } from "../actions/ammo.js";
import { attackLabel, rollAttack, weaponsOf } from "../actions/attack.js";
import { cycleReady, dropWeapon, findImprovised, handHeld } from "../actions/readiness.js";
import { escapeExposure } from "../actions/attribute-damage.js";
import { cureInjury } from "../actions/medicine.js";
import { addStatus, heldConditions, ownStatuses, removeStatuses } from "../actions/conditions.js";
import { actorRules } from "../actions/feat-rules.js";
import { drainLevel, recoverLevel } from "../actions/drain.js";
import { rest } from "../actions/rest.js";
import { promptSave } from "../actions/save.js";
import { SAVES } from "../config.js";
import { signed, t, warn } from "../i18n.js";
import { EXPOSURE, attributeDamageOf, exposureOf } from "../rules/attribute-damage.js";
import { CONDITIONS, SHAKEN } from "../rules/conditions.js";
import { conditionNumbers, handRounds } from "../rules/condition-tips.js";
import { attackConditionPenalty } from "../rules/combat.js";
import { conditionTooltip, heldRounds, heldTooltip } from "../actions/condition-tips.js";
import { inCombat } from "../actions/initiative.js";
import { STRESS_THRESHOLDS, SUBDUAL_THRESHOLDS, TABLE_OF_OUCH } from "../rules/damage.js";
import { bindSearchField } from "./actor-sheets.js";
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
	// A favored item set aside for the mission is out of reach: not in hand, and nothing to draw or drop (p199; F-154).
	if (!handHeld(item) || item.system.setAside) return null;
	const state = item.system.ready ?? "stowed";
	return { state, drawn: state === "drawn", owner: actor.isOwner, icon: READY_ICONS[state] ?? READY_ICONS.stowed, hint: `spycraft.readiness.hints.${state}` };
}

/**
 * A weapon's row in an attacks table: its attack bonus, or why it can't be used, and its error and threat ranges, each
 * as every attack with it starts (standingAttack, M209); whether it's drawn, for one held in the hands (p358); and for
 * an explosive, a button that sets it or builds a bomb (p314).
 * @param {Actor} actor
 * @param {Item} item
 * @param {object} [attack] attackLabel(actor, item), when the sheet has it already.
 * @returns {{id: string, name: string, img: string, attack: string, errorThreat: string, allowed: boolean, rollable: boolean, untrained: boolean, explosive: boolean}}
 */
export function weaponRow(actor, item, attack = attackLabel(actor, item)) {
	const system = item.system;
	const explosive = system.category === "explosive" ? system.explosiveForm : null;
	return {
		ready: readyControl(actor, item),
		explosive: Boolean(explosive),
		attackIcon: explosive === "raw" ? "fa-flask" : explosive ? "fa-bomb" : "fa-crosshairs",
		attackHint: explosive === "raw" ? "spycraft.explosives.buildButton" : explosive ? "spycraft.explosives.setButton" : "spycraft.attack.roll",
		id: item.id,
		name: item.name,
		img: item.img,
		attack: attack.allowed ? attack.label : t("spycraft.loadout.cannotAttack"),
		errorThreat: attack.errorThreat,
		allowed: attack.allowed,
		// Only the actor's owners attack with it; an observer sees the button greyed out. Not one set aside (F-154).
		rollable: attack.allowed && actor.isOwner && !system.setAside,
		aside: Boolean(system.setAside),
		untrained: !attack.trained
	};
}

/**
 * The combat section's context.
 * @param {Actor} actor An agent or NPC.
 * @param {import("./quality-tags.js").GearQualityText|null} [book] The qualities' descriptions from the GC's import.
 * @returns {object}
 */
export function combatContext(actor, book = null) {
	const system = actor.system;
	// Read once for every weapon's attack.
	const rules = actorRules(actor);
	return {
		weapons: weaponsOf(actor).map((item) => {
			const row = weaponRow(actor, item, attackLabel(actor, item, rules));
			return {
				...row,
				details: [item.system.damageText ?? item.system.damage, row.errorThreat, item.system.range].filter(Boolean).join(" · "),
				qualities: qualityTags(item, book),
				// An NPC's shots, when it counts them (p447; M125); an agent's show on its Gear tab.
				shots: actor.type === "npc" && tracksAmmo(actor, item) ? shotsLabel(item) : ""
			};
		}),
		unarmed: attackLabel(actor, null, rules).label,
		owner: actor.isOwner,
		// Special characters heal over time; standard ones at the end of each scene (p335).
		rests: actor.isOwner && system.damageKind === "special",
		saves: Object.keys(SAVES).map((key) => ({ key, label: t(`spycraft.saves.${key}`), total: signed(system.saves[key].total) })),
		...statusContext(actor)
	};
}

/** The tooltips of conditions not held, which hang only on the condition and the language: each built once. */
const plainTips = { lang: null, tips: new Map() };

/**
 * A condition's tooltip as a sheet shows it when it isn't held.
 * @param {string} id
 * @returns {string}
 */
function plainTooltip(id) {
	if (plainTips.lang !== game.i18n.lang) {
		plainTips.lang = game.i18n.lang;
		plainTips.tips.clear();
	}
	if (!plainTips.tips.has(id)) plainTips.tips.set(id, conditionTooltip(id));
	return plainTips.tips.get(id);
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
	const conditions = Object.entries(CONDITIONS).map(([id, { img }]) => {
		// The rounds a timed one has left (M155).
		const rounds = own.has(id) ? heldRounds(actor, id) : null;
		return {
			id,
			img,
			label: t(`spycraft.conditions.${id}`),
			// Held through its own effect, or only because another condition implies it.
			own: own.has(id),
			implied: held.has(id) && !own.has(id),
			// Only held conditions are listed; the search finds the rest.
			held: own.has(id) || held.has(id),
			rounds: rounds === null ? "" : t("spycraft.conditionTips.roundsShort", { rounds }),
			// What it does, from its numbers (M155).
			tip: own.has(id) ? heldTooltip(actor, id, rounds) : plainTooltip(id)
		};
	});
	return {
		stress: buildUp(system.stress, system.stressThreshold, system.stressLevel, STRESS_THRESHOLDS),
		subdual: buildUp(system.subdual, system.subdualThreshold, system.subdualLevel, SUBDUAL_THRESHOLDS),
		conditions,
		anyCondition: conditions.some((condition) => condition.held),
		// In a fight, the turn panel opens from the combat section (M153), and a condition added by hand may be given
		// for some rounds (M155).
		fighting: actor.isOwner && inCombat(actor),
		conditionNumbers: conditionNumbersLine(actor),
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

/**
 * What conditions do to a character's Defense, Initiative, saves and attacks, as one line for under the conditions
 * (M155): "Defense −2 · Reflex −4 · Melee −2 (at the roll)". Empty when they touch none of them.
 * @param {Actor} actor
 * @returns {string}
 */
function conditionNumbersLine(actor) {
	const system = actor.system;
	const effects = system?.conditionEffects;
	if (!effects) return "";
	const attack = (ranged, attribute, kind) => attackConditionPenalty(effects, { ranged, attribute, kind });
	const entries = conditionNumbers({
		defense: system.defense?.conditions ?? 0,
		initiative: system.initiative?.conditions ?? 0,
		saves: Object.fromEntries(Object.keys(SAVES).map((key) => [key, system.saves?.[key]?.conditions ?? 0])),
		attacks: { unarmed: attack(false, "str", "unarmed"), melee: attack(false, "str", "melee"), ranged: attack(true, "dex", "firearm") }
	});
	if (!entries.length) return "";
	const name = ({ key, group }) => t(group === "save" ? `spycraft.saves.${key}` : `spycraft.conditionTips.numbers.${key}`);
	return t("spycraft.conditionTips.numbers.line", { parts: entries.map((entry) => `${name(entry)} ${signed(entry.value)}`).join(" · ") });
}

/** What each sheet's conditions search holds, so toggling a condition (which re-renders) keeps it. */
const conditionSearches = new WeakMap();

/** What each sheet's "for … rounds" box holds (M155). */
const conditionRounds = new WeakMap();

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
	// The box sits in a row with the "for … rounds" box (M155), the list after the row.
	const list = input.closest(".spycraft-conditions__tools")?.nextElementSibling ?? input.nextElementSibling;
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
	bindSearchField(input, (value) => conditionSearches.set(sheet, value), apply);
	// The "for … rounds" box (M155) isn't a field either, and keeps what's typed while the sheet re-renders.
	const rounds = sheet.element.querySelector("input[data-condition-rounds]");
	if (!rounds) return;
	rounds.value = conditionRounds.get(sheet) ?? "";
	bindSearchField(rounds, (value) => conditionRounds.set(sheet, value));
}

/**
 * Give a condition (p342–344); shaken numerals replace each other.
 * @param {Actor} actor
 * @param {string} id
 */
async function giveCondition(actor, id, rounds = null) {
	if (SHAKEN.includes(id)) await removeStatuses(actor, SHAKEN);
	// For the rounds typed beside it in a fight, as the system's own timed conditions last (M155); else until removed.
	await addStatus(actor, id, { swap: false, ...(rounds ? { rounds } : {}) });
}

/**
 * The rounds typed in a sheet's or window's "for … rounds" box, or null.
 * @param {ParentNode|null|undefined} root
 * @returns {number|null}
 */
const typedRounds = (root) => handRounds(root?.querySelector?.("input[data-condition-rounds]")?.value);

/**
 * Ask which condition to give: every one the actor doesn't hold through its own effect, searchable, picked with
 * a click. One the actor holds only because another implies it can still be given in its own right.
 * @param {ApplicationV2} sheet The actor's sheet, whose colour scheme the window takes.
 * @returns {Promise<{id: string, rounds: number|null}|null>} The condition's id and the rounds typed, or null if closed.
 */
async function pickCondition(sheet) {
	const escape = foundry.utils.escapeHTML;
	const label = t("spycraft.combat.searchConditions");
	const context = statusContext(sheet.actor);
	const items = context.conditions.filter((condition) => !condition.own).map((condition) =>
		`<li data-condition-label="${escape(condition.label)}"><button type="button" class="spycraft-condition${condition.implied ? " spycraft-condition--implied" : ""}" data-pick="${condition.id}" data-tooltip-html="${escape(condition.tip)}">`
		+ `<span class="spycraft-condition__icon" style="mask-image: url('${condition.img}')" aria-hidden="true"></span> ${escape(condition.label)}</button></li>`).join("");
	let picked = null;
	await spycraftDialog.pick({
		window: { title: t("spycraft.combat.addCondition"), icon: "fa-solid fa-plus" },
		classes: dialogClasses(sheet, "spycraft-condition-picker"),
		position: { width: 520 },
		content: `<div class="spycraft-conditions__tools"><input type="search" class="spycraft-conditions__search" placeholder="${label}" aria-label="${label}" autocomplete="off" autofocus>`
			+ (context.fighting ? roundsBox() : "") + "</div>"
			+ `<ul class="spycraft-conditions spycraft-edge-scroller">${items}</ul>`
			+ `<p class="spycraft-hint spycraft-conditions__none" hidden>${t("spycraft.combat.noConditionsMatch")}</p>`,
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
					picked = { id: button.dataset.pick, rounds: typedRounds(root) };
					dialog.close();
				});
			}
		}
	});
	return picked;
}

/**
 * The "for … rounds" box beside a conditions search in a fight (M155), as HTML: empty is until removed.
 * @returns {string}
 */
function roundsBox() {
	const escape = foundry.utils.escapeHTML;
	const hint = escape(t("spycraft.conditionTips.forRoundsHint"));
	return `<label class="spycraft-conditions__rounds"><span data-tooltip="${hint}">${escape(t("spycraft.conditionTips.roundsFor"))}</span>`
		+ `<input type="number" min="1" step="1" placeholder="—" data-condition-rounds aria-label="${hint}"><span>${escape(t("spycraft.conditionTips.roundsUnit"))}</span></label>`;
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
 * The agent and NPC sheets' buttons: the turn panel, healing and boosting with dice (p64, p335, p399), an improvised
 * weapon (p349), resting (p335) and the Strategies hand.
 */
const TOOLS = Object.freeze({
	healVitality: { label: "spycraft.dice.healVitality", icon: "fa-solid fa-heart-pulse", hint: "spycraft.dice.healHint" },
	healWounds: { label: "spycraft.dice.healWounds", icon: "fa-solid fa-kit-medical", hint: "spycraft.dice.healWoundsHint" },
	boostDefense: { label: "spycraft.dice.boostDefenseControl", icon: "fa-solid fa-shield-halved", hint: "spycraft.dice.boostDefenseHint" },
	findImprovised: { label: "spycraft.improvised.find", icon: "fa-solid fa-chair" },
	turnPanel: { label: "spycraft.turnPanel.open", icon: "fa-solid fa-bolt", hint: "spycraft.turnPanel.openHint" },
	rest: { label: "spycraft.rest.button", icon: "fa-solid fa-bed", hint: "spycraft.rest.hint" },
	strategies: { label: "spycraft.conflict.practice.button", icon: "fa-solid fa-chess-knight", hint: "spycraft.conflict.practice.hint" }
});

/**
 * One of those buttons, which combatActions handles.
 * @param {keyof TOOLS} action
 * @returns {{action: string, label: string, icon: string, hint?: string}}
 */
export function sheetTool(action) {
	const { label, icon, hint } = TOOLS[action];
	return { action, label: t(label), icon, ...(hint ? { hint: t(hint) } : {}) };
}

/**
 * The agent sheets' buttons for the turn panel, spending dice on healing and Defense (p64, p335, p399), an improvised
 * weapon (Table 5.12, p349), resting (p335) and the Strategies hand (M162), which combatActions and AgentSheet handle.
 * An agent's drained levels go by the Drained condition, by hand (module/actions/drain.js). Once the header's menu (M190):
 * the Classic record draws them all under its Action Dice; the agent file keeps the dice in its rail and the rest atop
 * its Field tab (`dice: false`).
 * @param {Actor} actor
 * @param {{dice?: boolean}} [options]
 * @returns {{action: string, label: string, icon: string, hint?: string}[]}
 */
export function agentTools(actor, { dice = true } = {}) {
	const owner = actor.isOwner;
	return [
		...(owner && inCombat(actor) ? ["turnPanel"] : []),
		...(owner && dice ? ["healVitality", "healWounds", "boostDefense"] : []),
		...(owner ? ["findImprovised", "rest"] : []),
		"strategies"
	].map(sheetTool);
}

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

	/** Roll a save, with no dialog on a Shift-click (M217). */
	async rollSave(event, target) {
		await promptSave(this.actor, target.dataset.save, { quick: Boolean(event?.shiftKey) });
	},

	/** Toggle a condition (p342–344); shaken numerals replace each other. */
	async toggleCondition(_event, target) {
		const id = target.dataset.condition;
		if (ownStatuses(this.actor).has(id)) return removeStatuses(this.actor, [id]);
		await giveCondition(this.actor, id, typedRounds(this.element));
	},

	/** Pick a condition the actor doesn't hold from a window, and give it (templates/actor/conditions.hbs with `picker`). */
	async addCondition() {
		const picked = await pickCondition(this);
		if (picked) await giveCondition(this.actor, picked.id, picked.rounds);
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
