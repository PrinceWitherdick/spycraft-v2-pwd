import { signed, t } from "../i18n.js";
import { CONDITIONS } from "../rules/conditions.js";
import { conditionTip, handRounds, onHud, roundsLeft } from "../rules/condition-tips.js";
import { actionName } from "./combat-actions.js";
import { statusAdds, statusEffectsOf } from "./conditions.js";
import { inCombat } from "./initiative.js";
import { effectDuration, effectTiming, isTimed, statusConfig } from "../foundry-compat.js";

/**
 * Conditions at a glance (M155; module/rules/condition-tips.js): each condition's tooltip, built from its numbers, on
 * the sheet's chips, the picker, the token HUD and the turn panel; the rounds a timed one has left; and "for … rounds"
 * when one is added by hand in a fight, from the sheet or the token HUD.
 */

/** Skill tags the conditions name, by their abbreviation (spycraft.conditionTips.tags). */
const tagName = (tag) => (game.i18n.has(`spycraft.conditionTips.tags.${tag}`) ? t(`spycraft.conditionTips.tags.${tag}`) : tag);

/**
 * What a condition bars, localized: "no Regroup, Refresh", say.
 * @param {string} bar A bar's key (conditionBars).
 * @param {string[]} [actions] The actions it bars, by ACTIONS key.
 * @returns {string}
 */
export const barText = (bar, actions) => t(`spycraft.turnPanel.bars.${bar}`, { actions: (actions ?? []).map(actionName).join(", ") });

/**
 * One line of a condition's tooltip, localized.
 * @param {{key: string, data: object}} line
 * @returns {string}
 */
function lineText({ key, data }) {
	if (key === "bar") return barText(data.bar, data.actions);
	const words = {
		...data,
		...(data.value !== undefined ? { value: signed(data.value), amount: Math.abs(data.value) } : {}),
		...(data.attribute ? { attribute: t(`spycraft.attributesAbbr.${data.attribute}`) } : {}),
		...(data.save ? { save: t(`spycraft.saves.${data.save}`) } : {}),
		...(data.tag ? { tag: tagName(data.tag) } : {}),
		...(data.check ? { check: t(`spycraft.checks.${data.check}`) } : {}),
		...(data.skill ? { skill: t(`spycraft.skills.${data.skill}`) } : {})
	};
	return t(`spycraft.conditionTips.lines.${key}`, words);
}

/**
 * The plain lines of a condition's tooltip: what it does, what it brings and how it ends. Its page is conditionTooltip's.
 * @param {string} id
 * @param {object} [options]
 * @param {object[]} [options.adds=[]] Numbers the held status adds to its own.
 * @param {number|null} [options.rounds=null] Rounds it has left, if timed.
 * @returns {string[]}
 */
export function conditionLines(id, { adds = [], rounds = null } = {}) {
	const tip = conditionTip(id, { adds });
	if (!tip) return [];
	const lines = tip.lines.map(lineText);
	if (!lines.length) lines.push(t("spycraft.conditionTips.noNumbers"));
	if (tip.implies.length) lines.push(t("spycraft.conditionTips.implies", { conditions: tip.implies.map((other) => t(`spycraft.conditions.${other}`)).join(", ") }));
	if (rounds !== null) lines.push(t("spycraft.turnPanel.roundsLeft", { rounds }));
	else if (tip.ends) lines.push(t(`spycraft.conditionTips.ends.${tip.ends}`));
	return lines;
}

/**
 * A condition's tooltip as HTML for `data-tooltip-html`: its name, then a line for each thing it does, and its page on a
 * line of its own at the right (.spycraft-tip-page in spycraft.css).
 * @param {string} id
 * @param {object} [options] As for conditionLines.
 * @returns {string}
 */
export function conditionTooltip(id, options = {}) {
	if (!CONDITIONS[id]) return "";
	const escape = foundry.utils.escapeHTML;
	const name = `<strong>${escape(t(`spycraft.conditions.${id}`))}</strong>`;
	const page = conditionTip(id)?.page;
	const pageLine = page ? `<span class="spycraft-tip-page">${escape(t("spycraft.conditionTips.page", { page }))}</span>` : "";
	return [name, ...conditionLines(id, options).map(escape)].join("<br>") + pageLine;
}

/**
 * The whole rounds an actor's status has left, from its effect's duration; null when it has no end.
 * @param {Actor} actor
 * @param {string} id
 * @returns {number|null}
 */
export function heldRounds(actor, id) {
	const effect = actor ? statusEffectsOf(actor, id).find((entry) => entry.active) : null;
	return effect ? effectRounds(effect) : null;
}

/**
 * The whole rounds an effect has left, or null.
 * @param {ActiveEffect} effect
 * @returns {number|null}
 */
export const effectRounds = (effect) => (effect ? roundsLeft(effectDuration(effect), { temporary: isTimed(effect), roundTime: CONFIG.time?.roundTime || 0 }) : null);

/**
 * A held condition's tooltip, with the numbers its effect adds and the rounds it has left.
 * @param {Actor} actor
 * @param {string} id
 * @param {number|null} [rounds] Its rounds left, when they're known already.
 * @returns {string}
 */
export const heldTooltip = (actor, id, rounds = heldRounds(actor, id)) => conditionTooltip(id, { adds: [statusAdds(actor, id)].filter(Boolean), rounds });

/* -------------------------------------------- */
/*  The token HUD                                */
/* -------------------------------------------- */

/** How long after a click on the HUD's status its toggle may still take the rounds typed, in milliseconds. */
const HUD_WAIT = 2000;

/** The rounds typed in the token HUD's box, by the actor's uuid, while it's open. */
const hudRounds = new Map();

/** The search typed over the token HUD's statuses, by the actor's uuid, while it's open: core draws the HUD again as a status toggles. */
const hudSearches = new Map();

/** The status last clicked in the token HUD: {actor, id, at, rounds}, for its toggle (takeHudRounds). */
let hudClick = null;

/** The status being toggled on with rounds from the HUD, {actor, id, rounds}, while core creates its effect. */
let timing = null;

/**
 * The rounds typed in the token HUD for a status just clicked there, taken once: the actor's toggle asks as it starts
 * (module/documents/actor.js), so a click whose toggle stops short (a focus question cancelled) leaves nothing behind.
 * @param {Actor} actor
 * @param {string} id
 * @returns {number|null}
 */
export function takeHudRounds(actor, id) {
	const click = hudClick;
	if (click?.actor !== actor.uuid) return null;
	hudClick = null;
	return click.id === id && Date.now() - click.at <= HUD_WAIT ? click.rounds : null;
}

/**
 * Run core's toggle of a status on, its new effect given the rounds (timeHudEffect).
 * @param {Actor} actor
 * @param {string} id
 * @param {number} rounds
 * @param {() => Promise<unknown>} toggle
 * @returns {Promise<unknown>}
 */
export async function toggledForRounds(actor, id, rounds, toggle) {
	timing = { actor: actor.uuid, id, rounds };
	try {
		return await toggle();
	} finally {
		timing = null;
	}
}

/** Keep the HUD's own keys and clicks off a box over its statuses. */
const keepToBox = (input) => {
	for (const kind of ["click", "pointerdown", "keydown"]) input.addEventListener(kind, (event) => event.stopPropagation());
};

/**
 * Show the HUD's statuses whose names hold a search, and say so when none do.
 * @param {HTMLElement} palette
 * @param {string} search
 * @returns {HTMLElement[]} The statuses shown.
 */
function filterHud(palette, search) {
	const query = search.trim().toLowerCase();
	const shown = [];
	for (const control of palette.querySelectorAll("[data-status-id]")) {
		const match = !query || (control.dataset.spycraftName ?? "").includes(query);
		control.hidden = !match;
		if (match) shown.push(control);
	}
	const none = palette.querySelector(".spycraft-hud-tools__none");
	if (none) none.hidden = shown.length > 0;
	return shown;
}

/**
 * The search box over the token HUD's statuses: their names filter as it's typed, Enter toggles the only one left,
 * Escape clears it. It takes the focus as the palette opens.
 * @param {TokenHUD} hud
 * @param {HTMLElement} root The HUD's element.
 * @param {HTMLElement} palette
 * @param {Actor} actor
 * @returns {HTMLElement} The box's row.
 */
function hudSearch(hud, root, palette, actor) {
	const label = t("spycraft.combat.searchConditions");
	const input = Object.assign(document.createElement("input"), { type: "search", placeholder: label, autocomplete: "off", value: hudSearches.get(actor.uuid) ?? "" });
	input.classList.add("spycraft-hud-search");
	input.setAttribute("aria-label", label);
	keepToBox(input);
	input.addEventListener("input", () => {
		if (input.value) hudSearches.set(actor.uuid, input.value);
		else hudSearches.delete(actor.uuid);
		filterHud(palette, input.value);
	});
	input.addEventListener("keydown", (event) => {
		if (event.key === "Enter") {
			event.preventDefault();
			const shown = filterHud(palette, input.value);
			if (shown.length === 1) shown[0].click();
		} else if (event.key === "Escape") {
			event.preventDefault();
			input.value = "";
			input.dispatchEvent(new Event("input"));
			input.blur();
		}
	});
	// Core hands the focus back to the canvas as the palette opens; the box takes it after.
	root.querySelector(".control-icon[data-palette=effects]")?.addEventListener("click", () => setTimeout(() => {
		if (hud.activePalette === "effects" && input.isConnected) input.focus();
	}));
	const none = Object.assign(document.createElement("p"), { textContent: t("spycraft.combat.noConditionsMatch"), hidden: true });
	none.classList.add("spycraft-hud-tools__none");
	const tools = document.createElement("div");
	tools.classList.add("spycraft-hud-tools");
	tools.append(input, none);
	return tools;
}

/**
 * The token HUD's statuses (M155): only the book's conditions and the stances, each with its tooltip, a search box over
 * them, and in a fight a "for … rounds" box. Core leaves out the statuses registered with `hud: false`; any it still
 * draws are taken out here.
 * @param {TokenHUD} hud
 * @param {HTMLElement|object} html
 */
function decorateHud(hud, html) {
	const root = html instanceof HTMLElement ? html : html?.[0] ?? hud.element;
	const actor = hud.document?.actor ?? hud.object?.actor;
	if (!root || !actor) return;
	const controls = [...root.querySelectorAll("[data-status-id]")];
	for (const control of controls) {
		const id = control.dataset.statusId;
		if (CONDITIONS[id] && !onHud(id)) {
			control.remove();
			continue;
		}
		const status = statusConfig(id);
		control.dataset.spycraftName = (CONDITIONS[id] ? t(`spycraft.conditions.${id}`) : game.i18n.localize(status?.name ?? id)).toLowerCase();
		if (!CONDITIONS[id]) continue;
		const tip = heldTooltip(actor, id);
		delete control.dataset.tooltip;
		control.dataset.tooltipHtml = tip;
		control.setAttribute("aria-label", t(`spycraft.conditions.${id}`));
	}
	const palette = controls[0]?.parentElement;
	if (!palette) return;
	// The search goes in once; the rounds box follows the fight, so a palette decorated before it began gains one.
	let tools = palette.querySelector(".spycraft-hud-tools");
	if (!tools) {
		tools = hudSearch(hud, root, palette, actor);
		palette.prepend(tools);
		filterHud(palette, hudSearches.get(actor.uuid) ?? "");
	}
	// In a fight under way, a condition added by hand may be given for some rounds.
	const shown = tools.querySelector(".spycraft-hud-rounds");
	if (!actor.isOwner || !inCombat(actor)) {
		shown?.remove();
		return;
	}
	if (shown) return;
	const label = document.createElement("label");
	label.classList.add("spycraft-hud-rounds");
	const input = document.createElement("input");
	input.type = "number";
	input.min = "1";
	input.step = "1";
	input.placeholder = "—";
	input.value = hudRounds.get(actor.uuid) ?? "";
	input.setAttribute("aria-label", t("spycraft.conditionTips.forRoundsHint"));
	input.addEventListener("input", () => {
		const rounds = handRounds(input.value);
		if (rounds) hudRounds.set(actor.uuid, rounds);
		else hudRounds.delete(actor.uuid);
	});
	keepToBox(input);
	const words = (key) => Object.assign(document.createElement("span"), { textContent: t(key) });
	// The hint is on the words, not the box (CLAUDE.md, "Layout").
	const title = words("spycraft.conditionTips.roundsFor");
	title.dataset.tooltip = t("spycraft.conditionTips.forRoundsHint");
	label.append(title, input, words("spycraft.conditionTips.roundsUnit"));
	tools.insertBefore(label, tools.lastElementChild);
	// A click on a status the actor hasn't got, with rounds typed, gives it for those rounds (takeHudRounds). Listened
	// for once, should the box come and go with the fight on one palette.
	if (palette.dataset.spycraftRounds) return;
	palette.dataset.spycraftRounds = "1";
	palette.addEventListener("click", (event) => {
		const id = event.target.closest?.("[data-status-id]")?.dataset.statusId;
		const rounds = hudRounds.get(actor.uuid);
		hudClick = id && rounds ? { actor: actor.uuid, id, rounds, at: Date.now() } : null;
	}, { capture: true });
}

/**
 * The effect a click on the token HUD makes, given for the rounds typed beside it, as the system's own timed
 * conditions are (effectTiming: the rounds, expiring at the turn's start). A GC's own click has no prompting character,
 * so it runs from the turn it was given in.
 * @param {ActiveEffect} effect
 * @param {object} _data
 * @param {object} _options
 * @param {string} userId
 */
function timeHudEffect(effect, _data, _options, userId) {
	const toggled = timing;
	if (!toggled || userId !== game.user.id) return;
	const statuses = [...(effect.statuses ?? [])];
	if (statuses.length !== 1 || statuses[0] !== toggled.id || effect.parent?.uuid !== toggled.actor || isTimed(effect)) return;
	effect.updateSource(effectTiming(toggled.rounds, "rounds", { start: false }));
}

/** Called during init: the token HUD's tooltips, its marks left out and its rounds box. */
export function registerConditionHud() {
	Hooks.on("renderTokenHUD", (hud, html) => {
		try {
			decorateHud(hud, html);
		} catch (error) {
			console.error(error);
		}
	});
	Hooks.on("preCreateActiveEffect", timeHudEffect);
	// The rounds typed go with the HUD.
	Hooks.on("closeTokenHUD", () => {
		hudRounds.clear();
		hudSearches.clear();
		hudClick = null;
	});
	// The sheets' "for … rounds" box comes with a fight and goes with it, and their chips count the rounds down: an open
	// sheet of a combatant is drawn again as each round begins and as the fight ends.
	const redraw = (combat) => {
		// Each actor once, though several of its tokens fight.
		const actors = new Set([...(combat?.combatants ?? [])].map((combatant) => combatant.actor).filter(Boolean));
		for (const actor of actors) if (actor.sheet?.rendered) actor.sheet.render();
	};
	Hooks.on("updateCombat", (combat, changed) => {
		if ("round" in (changed ?? {})) redraw(combat);
	});
	Hooks.on("deleteCombat", redraw);
}
