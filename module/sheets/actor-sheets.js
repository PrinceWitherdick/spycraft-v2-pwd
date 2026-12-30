import { rollKnowledgeCheck, rollSkillCheck } from "../actions/check.js";
import { enterStance, leaveStance, useFeatAction } from "../actions/feat-rules.js";
import { languagesNow, linguisticsInPlay } from "../actions/talk.js";
import { HEALTH_TRACKS } from "../data-models/fields.js";
import { dialogClasses } from "../dialogs.js";
import { t } from "../i18n.js";
import { changedHealthTracks } from "../rules/damage.js";
import { startingLanguages } from "../rules/talk.js";
import { applyDelta } from "../rules/typed-delta.js";
import { templatePath } from "../system-id.js";

/**
 * What the agent, NPC and vehicle sheets share: the partials their templates
 * (and the system's other windows) include, their item and roll buttons, typed current health, and notes.
 */

/** Shared partials by name, from templates/. */
const PARTIALS = Object.freeze({
	// The Classic sheet's Front: the record sheet's first page and its skills, and its Back's Wealth panel.
	"spycraft-agent-skills": "actor/agent/skills.hbs",
	"spycraft-agent-record": "actor/agent/panels/record.hbs",
	"spycraft-agent-wealth": "actor/agent/panels/wealth.hbs",
	// The Classic sheet's header, the record sheet's top lines, which it draws on its Front only.
	"spycraft-agent-header": "actor/agent/header.hbs",
	// The record sheet's column heads, ammo slots and vehicle boxes, on the Classic sheet's Front and Back (the heads on
	// the Modern sheet's vehicle list and the Classic vehicle sheet's Record too).
	"spycraft-col": "actor/agent/record/col.hbs",
	"spycraft-ammo-band": "actor/agent/record/ammo-band.hbs",
	"spycraft-vehicle": "actor/agent/record/vehicle.hbs",
	"spycraft-vehicle-weapons": "actor/agent/record/vehicle-weapons.hbs",
	// A weapon's shots out of its capacity, on both sheets.
	"spycraft-shots": "actor/agent/record/shots.hbs",
	// Pieces both agent sheets lay out their own way: the point buy, skill spending, Subplot tags, a contact's
	// buttons, and the Wealth heading, Lifestyle and Possessions.
	"spycraft-point-buy": "actor/agent/parts/point-buy.hbs",
	"spycraft-skill-spending": "actor/agent/parts/skill-spending.hbs",
	"spycraft-subplot-tags": "actor/agent/parts/subplot-tags.hbs",
	"spycraft-contact-actions": "actor/agent/parts/contact-actions.hbs",
	"spycraft-wealth-summary": "actor/agent/parts/wealth-summary.hbs",
	"spycraft-wealth-actions": "actor/agent/parts/wealth-actions.hbs",
	"spycraft-lifestyle-facts": "actor/agent/parts/lifestyle-facts.hbs",
	"spycraft-lifestyle-instead": "actor/agent/parts/lifestyle-instead.hbs",
	"spycraft-possession-items": "actor/agent/parts/possession-items.hbs",
	// The agent file's focuses and fortes (its Career tab) and its weapon cards (the Field tab, a vehicle's on Gear).
	"spycraft-file-focuses": "actor/agent/modern/focuses.hbs",
	"spycraft-file-weapon": "actor/agent/modern/weapon-card.hbs",
	// The agent file's and the NPC file's Field tab: a skill row's roll pills, the skills' filter bar and the weapons'
	// caption line.
	"spycraft-file-skill-pills": "actor/agent/modern/skill-pills.hbs",
	"spycraft-file-skill-filter": "actor/agent/modern/skill-filter.hbs",
	"spycraft-file-weapons-head": "actor/agent/modern/weapons-head.hbs",
	// A stance or action, on the Field tab's Special Actions and the Abilities tab's rows.
	"spycraft-file-action": "actor/agent/modern/action-button.hbs",
	// The toggle that pins a skill, weapon or action to the rail (M153).
	"spycraft-file-pin": "actor/agent/modern/pin-toggle.hbs",
	// A meter: the rail's health tracks.
	"spycraft-file-meter": "actor/agent/modern/meter.hbs",
	// The panels the Classic sheet's Back lays out in two columns, some of them also on the agent file's tabs.
	"spycraft-agent-origin": "actor/agent/panels/origin.hbs",
	"spycraft-agent-proficiencies": "actor/agent/panels/proficiencies.hbs",
	"spycraft-agent-class-abilities": "actor/agent/panels/class-abilities.hbs",
	// A class ability's text, on that panel and the agent file's Abilities tab.
	"spycraft-ability-text": "actor/agent/parts/ability-text.hbs",
	"spycraft-agent-feats": "actor/agent/panels/feats.hbs",
	"spycraft-agent-profile": "actor/agent/panels/profile.hbs",
	"spycraft-agent-subplots": "actor/agent/panels/subplots.hbs",
	"spycraft-agent-contacts": "actor/agent/panels/contacts.hbs",
	"spycraft-agent-mission-gear": "actor/agent/panels/mission-gear.hbs",
	"spycraft-agent-gear-picks": "actor/agent/panels/gear-picks.hbs",
	"spycraft-agent-reserve": "actor/agent/panels/reserve.hbs",
	"spycraft-agent-common-items": "actor/agent/panels/common-items.hbs",
	"spycraft-agent-possessions": "actor/agent/panels/possessions.hbs",
	"spycraft-agent-carrying-capacity": "actor/agent/panels/carrying-capacity.hbs",
	"spycraft-agent-inventory": "actor/agent/panels/inventory.hbs",
	// A weapon's roll button and attack bonus, on the agent's weapon boxes and the combat panels.
	"spycraft-attack-button": "actor/attack-button.hbs",
	"spycraft-ready-buttons": "actor/ready-buttons.hbs",
	"spycraft-attack-cell": "actor/attack-cell.hbs",
	"spycraft-combat": "actor/combat.hbs",
	"spycraft-conditions": "actor/conditions.hbs",
	// Dice held apart from the action dice pool, under it on both agent sheets (M85).
	"spycraft-bonus-dice": "actor/agent/bonus-dice.hbs",
	"spycraft-injuries": "actor/injuries.hbs",
	"spycraft-membership": "actor/membership.hbs",
	"spycraft-notes": "actor/notes-editor.hbs",
	// Pieces both organization sheets show: the Rating buttons, the locked tools and a list entry's trash button.
	"spycraft-org-rating-actions": "actor/organization/parts/rating-actions.hbs",
	"spycraft-org-tools-locked": "actor/organization/parts/tools-locked.hbs",
	"spycraft-org-delete-entry": "actor/organization/parts/delete-entry.hbs",
	// A box's Rating at its banner's end, on the Classic organization sheet's Worksheet.
	"spycraft-worksheet-rating": "actor/organization/classic/rating.hbs",
	"spycraft-quality-tags": "actor/quality-tags.hbs",
	// A table from the GC's import of the book, after the text that names it, on the item, agent and NPC sheets and in the
	// Campaign Qualities window (module/rules/book-tables.js).
	"spycraft-book-table": "actor/book-table.hbs",
	// A sheet's warnings, under its header on every actor sheet.
	"spycraft-warnings": "actor/warnings.hbs",
	// A setting's label, control and hint, on the Settings page and Game Control's Campaign page.
	"spycraft-setting-row": "actor/setting-row.hbs",
	"spycraft-file-see-tab": "actor/agent/modern/see-tab.hbs",
	// A weapon's ledger row on the NPC file's Field tab (M205).
	"spycraft-npc-file-weapon": "actor/npc/modern/weapon-row.hbs",
	// A vehicle's driving buttons, its upgrades' buttons and its Defense and hazard hints, on both vehicle sheets.
	"spycraft-vehicle-motion": "actor/vehicle/motion.hbs",
	"spycraft-vehicle-devices": "actor/vehicle/devices.hbs",
	"spycraft-vehicle-hints": "actor/vehicle/hints.hbs",
	// What a GC's roll request fixes, on the check, Knowledge and save dialogs.
	"spycraft-request-note": "dialogs/request-note.hbs",
	// Feats' and class abilities' rules a roll dialog asks about (module/actions/feat-rules.js).
	"spycraft-feat-toggles": "dialogs/feat-toggles.hbs",
	// The roll dialogs' read-out, on the check, Knowledge, save and attack dialogs (M184, M185).
	// In a folder of its own: the layout batch draws every template in templates/dialogs as a dialog of its own.
	"spycraft-check-readout": "dialogs/parts/check-readout.hbs",
	"spycraft-modifier-field": "dialogs/parts/modifier-field.hbs",
	"spycraft-modifier-guide": "dialogs/parts/modifier-guide.hbs",
	"spycraft-advanced-summary": "dialogs/parts/advanced-summary.hbs",
	// Where a pick is delivered, on the Request and field pick dialogs.
	"spycraft-delivery-location": "dialogs/delivery-location.hbs",
	// A button that shows one of the book's diagrams, on the area card and the blast dialog.
	"spycraft-book-art-button": "chat/book-art-button.hbs",
	// The book's picture of a weapon's kind, in an item's book text and the Gear Picker's detail.
	"spycraft-kind-art": "item/kind-art.hbs",
	// What an item's sheet shows both to read and to edit (M194).
	"spycraft-item-ammo-fields": "item/parts/ammo-fields.hbs",
	"spycraft-item-book-text": "item/parts/book-text.hbs",
	"spycraft-item-gear-buttons": "item/parts/gear-buttons.hbs",
	"spycraft-item-optics-field": "item/parts/optics-field.hbs",
	"spycraft-item-origin-picks": "item/parts/origin-picks.hbs",
	"spycraft-item-requirements": "item/parts/requirements.hbs",
	"spycraft-item-tree-link": "item/parts/tree-link.hbs",
	"spycraft-item-under-field": "item/parts/under-field.hbs",
	// What it shows to read, by the kind of item.
	"spycraft-item-facts": "item/read/facts.hbs",
	"spycraft-item-read-abilities": "item/read/abilities.hbs",
	"spycraft-item-read-class": "item/read/class.hbs",
	"spycraft-item-read-contact": "item/read/contact.hbs",
	"spycraft-item-read-feat": "item/read/feat.hbs",
	"spycraft-item-read-gear": "item/read/gear.hbs",
	"spycraft-item-read-origin": "item/read/origin.hbs",
	"spycraft-item-read-rules": "item/read/rules.hbs",
	"spycraft-item-read-subplot": "item/read/subplot.hbs",
	// Their stance and action buttons, on a feat's or class ability's row.
	"spycraft-rule-buttons": "actor/rule-buttons.hbs",
	// A Strategy card and its back, in the Dramatic Conflicts window and on the Strategy item's sheet.
	"spycraft-strategy-card": "apps/conflict/strategy-card.hbs",
	"spycraft-strategy-back": "apps/conflict/card-back.hbs",
	// The Dramatic Conflicts window's stages and the GC's fields.
	"spycraft-conflict-choose": "apps/conflict/choose.hbs",
	"spycraft-conflict-faceoff": "apps/conflict/faceoff.hbs",
	"spycraft-conflict-advantages": "apps/conflict/advantages.hbs",
	"spycraft-conflict-checks": "apps/conflict/checks.hbs",
	"spycraft-conflict-seized": "apps/conflict/seized.hbs",
	"spycraft-conflict-lead-text": "apps/conflict/lead-text.hbs",
	"spycraft-conflict-field": "apps/conflict/field.hbs",
	"spycraft-conflict-change": "apps/conflict/change.hbs",
	// The search, filters and a row's picture and words, in the catalog browser and the gear picker.
	"spycraft-catalog-filters": "apps/catalog/filters.hbs",
	"spycraft-catalog-row-body": "apps/catalog/row-body.hbs"
});

/** Called during init. */
export async function registerActorPartials() {
	await foundry.applications.handlebars.loadTemplates(Object.fromEntries(Object.entries(PARTIALS)
		.map(([name, path]) => [name, templatePath(path)])));
}

/**
 * Handlers for the buttons the sheets share, for DEFAULT_OPTIONS.actions.
 * Each is called with the sheet as `this`.
 */
export const actorSheetActions = {
	/** Show an owned item: its sheet, to read. */
	viewItem(_event, target) {
		this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.sheet.render(true);
	},

	/** Edit an owned item: its sheet with its fields showing (M194), or as it opens for a sheet with no edit switch. */
	editItem(_event, target) {
		const sheet = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.sheet;
		return sheet?.startEditing ? sheet.startEditing() : sheet?.render(true);
	},

	/** Delete an owned item; an agent's class takes its Career Levels with it (ClassModel). */
	async deleteItem(_event, target) {
		await this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.deleteDialog({ classes: dialogClasses(this) });
	},

	/**
	 * Roll a skill check; a button that names an attribute (the agent file's pills) starts the dialog on it. Shift-click
	 * rolls the dialog's defaults without showing it, as for an attack (M217).
	 */
	async rollSkill(event, target) {
		const { skill, attribute } = target.dataset;
		await rollSkillCheck(this.actor, skill, { ...(attribute ? { attribute } : {}), quick: Boolean(event?.shiftKey) });
	},

	/** Roll a Knowledge check, with no dialog on a Shift-click. */
	async rollKnowledge(event) {
		await rollKnowledgeCheck(this.actor, { quick: Boolean(event?.shiftKey) });
	},

	/** Enter a feat's stance, or leave it if the character is in it (p178). */
	async featStance(_event, target) {
		const ref = target.dataset.ref;
		if (this.actor.system.stance === ref) await leaveStance(this.actor);
		else await enterStance(this.actor, ref);
	},

	/** Take a feat's or class ability's action. */
	async featAction(_event, target) {
		await useFeatAction(this.actor, target.dataset.ref);
	},

	/** Make a trick's move before its attack, then the attack (M69). */
	async featMove(_event, target) {
		const { moveThenAttack } = await import("../actions/style-moves.js");
		await moveThenAttack(this.actor, target.dataset.ref);
	}
};

/**
 * The languages line under the optional Linguistics rule (p126), or null without it: those known for good, how many
 * an agent starts with (Int bonus + 1), and those got by in or garbled for now.
 * @param {Actor} actor
 * @returns {{value: string, caption: string, notes: string}|null}
 */
export function languagesContext(actor) {
	if (!linguisticsInPlay()) return null;
	const known = [...(actor.system.languages ?? [])];
	const now = languagesNow(actor);
	const notes = [
		...now.gettingBy.map((entry) => t(`spycraft.talk.languages.gettingBy.${entry.lasts}`, { language: entry.name })),
		...now.garbled.map((entry) => t(`spycraft.talk.languages.garbled.${entry.lasts}`, { language: entry.name }))
	];
	return {
		value: known.join(", "),
		caption: actor.type === "agent"
			? t("spycraft.talk.languages.caption", { known: known.length, start: startingLanguages(actor.system.attributes?.int?.mod ?? 0) })
			: t("spycraft.talk.languages.label"),
		notes: notes.join(" · ")
	};
}

/**
 * Form data with the Interests and languages, each typed on one line separated by commas, as lists. For a sheet's
 * _processFormData.
 * @param {object} data The expanded form data, changed in place.
 * @returns {object} The same data.
 */
export function interestsFormData(data) {
	for (const key of ["interests", "languages"]) {
		const typed = data.system?.[key];
		if (typeof typed === "string") data.system[key] = [...new Set(typed.split(",").map((entry) => entry.trim()).filter(Boolean))];
	}
	return data;
}

/**
 * A number field marked `data-delta` takes "+5", "-7" and "=-3" as well as a number (module/rules/typed-delta.js): each
 * is resolved against what the document holds now. `data-delta="min0"` keeps the result at 0 or more, and
 * `data-delta="set"` takes what's typed as the value, signed or not ("+2", "−2"), never as a change. Anything that isn't a
 * whole number keeps what's there. The field shows what it resolved to at once: one that comes to what's held already
 * saves nothing, so no redraw would clear the "-3" typed into a track at 0. For a sheet's _processFormData, before the
 * data is expanded.
 * @param {foundry.abstract.Document} doc
 * @param {HTMLFormElement} form
 * @param {FormDataExtended} formData Changed in place.
 */
export function typedDeltaFormData(doc, form, formData) {
	for (const input of form.querySelectorAll("input[data-delta][name]")) {
		const typed = formData.object[input.name];
		if (typed === undefined) continue;
		const current = Number(foundry.utils.getProperty(doc, input.name)) || 0;
		const { delta } = input.dataset;
		const min = delta === "min0" ? 0 : -Infinity;
		const value = applyDelta(current, delta === "set" && typeof typed === "string" ? `=${typed}` : typed, { min });
		formData.object[input.name] = value;
		input.value = String(value);
	}
}

/**
 * Form data with typed current vitality and wounds turned into damage
 * taken, which is what the models store. For a sheet's _processFormData.
 * @param {Actor} actor
 * @param {object} data The expanded form data, changed in place.
 * @returns {object} The same data.
 */
export function healthFormData(actor, data) {
	const typed = {};
	for (const track of HEALTH_TRACKS) {
		const value = data.system?.[track]?.value;
		if (value === undefined) continue;
		delete data.system[track].value;
		typed[track] = value;
	}
	// Only a track typed to something new: the other, sent as it stands, would undo a vitality spilt into wounds (F-021).
	for (const track of changedHealthTracks(typed, actor.system)) foundry.utils.mergeObject(data, actor.system.healthUpdate(track, typed[track]));
	return data;
}

/**
 * Whether a sheet's submit takes vitality or wounds down: more damage on either track than the actor has taken.
 * @param {Actor} actor
 * @param {object} submitData
 * @returns {boolean}
 */
export function typedHurt(actor, submitData) {
	return HEALTH_TRACKS.some((track) => {
		const damage = foundry.utils.getProperty(submitData, `system.${track}.damage`);
		return Number.isFinite(damage) && damage > (actor.system[track]?.damage ?? 0);
	});
}

/**
 * Form data with list rows, which come back keyed by index, merged into the
 * stored lists so the lists are written whole. For a sheet's _processFormData.
 * @param {Actor|Item} doc
 * @param {object} data The expanded form data, changed in place.
 * @param {string[]} paths The lists under `system`.
 * @returns {object} The same data.
 */
export function listFormData(doc, data, paths) {
	for (const path of paths) {
		const changes = data.system?.[path];
		if (!changes || Array.isArray(changes)) continue;
		const list = foundry.utils.deepClone(doc.system._source[path]);
		for (const [index, change] of Object.entries(changes)) if (list[index]) Object.assign(list[index], change);
		data.system[path] = list;
	}
	return data;
}

/**
 * The header's edit switch, after the Stonetop sheets' wrench toggle, put left of the window title.
 * Call it from `_renderFrame` on an editable sheet.
 * @param {ApplicationV2} app
 * @param {object} options
 * @param {boolean} options.checked     Whether the sheet opens in edit mode.
 * @param {string} options.tooltip      What edit mode lets you change.
 * @param {(on: boolean) => void} options.onChange
 */
export function addEditToggle(app, { checked, tooltip, onChange }) {
	const toggle = document.createElement("label");
	toggle.className = "spycraft-edit-toggle";
	toggle.dataset.tooltip = tooltip;
	toggle.innerHTML = `<input type="checkbox">`
		+ `<span class="spycraft-edit-toggle__track"><span class="spycraft-edit-toggle__thumb"><i class="fa-solid fa-wrench" inert></i></span></span>`;
	const checkbox = toggle.querySelector("input");
	checkbox.setAttribute("aria-label", tooltip);
	checkbox.checked = checked;
	checkbox.addEventListener("change", () => onChange(checkbox.checked));
	// Keep the header from dragging or minimizing the window, and the form from submitting, when the switch is used.
	for (const type of ["pointerdown", "dblclick", "change"]) toggle.addEventListener(type, (event) => event.stopPropagation());
	app.window.title.before(toggle);
}

/**
 * Lay an element's contents out for its width, and again whenever the width changes (the window resized, its tab
 * shown). A hidden element has no width, so it's laid out when it's next shown.
 * @param {HTMLElement} element
 * @param {() => void} fit
 * @param {{now?: boolean, defer?: boolean}} [options] `now`: lay it out at once too, not only when the observer first
 *   reports. `defer`: lay it out in the frame after a change, where laying it out resizes the element itself (the
 *   browser logs a ResizeObserver loop otherwise).
 * @returns {ResizeObserver} To disconnect when the element is drawn again or the window closes.
 */
export function watchWidth(element, fit, { now = false, defer = false } = {}) {
	let width = -1;
	if (now) {
		fit();
		width = element.clientWidth;
	}
	const observer = new ResizeObserver(() => {
		if (element.clientWidth === width) return;
		width = element.clientWidth;
		if (defer) requestAnimationFrame(() => element.isConnected && fit());
		else fit();
	});
	observer.observe(element);
	return observer;
}

/**
 * A search field that filters rows without a redraw: what's typed is kept on the sheet, and it never submits or
 * changes the form.
 * @param {HTMLInputElement|null} input
 * @param {(text: string) => void} store
 * @param {() => void} [apply]
 */
export function bindSearchField(input, store, apply = () => {}) {
	if (!input) return;
	input.addEventListener("input", () => {
		store(input.value);
		apply();
	});
	input.addEventListener("change", (event) => event.stopPropagation());
	input.addEventListener("keydown", (event) => {
		if (event.key === "Enter") event.preventDefault();
	});
}

/**
 * A segmented filter's buttons (`data-<name>-filter`), which hide rows without a redraw: a press keeps its choice on
 * the sheet and applies it, and each button's `aria-pressed` says which is chosen.
 * @param {HTMLElement} root
 * @param {string} name
 * @param {string} chosen The choice drawn.
 * @param {(choice: string) => void} store
 * @param {() => void} apply
 */
export function bindFilterButtons(root, name, chosen, store, apply) {
	const key = `${name}Filter`;
	const buttons = [...root.querySelectorAll(`[data-${name}-filter]`)];
	const mark = () => {
		for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset[key] === chosen));
	};
	for (const button of buttons) {
		button.addEventListener("click", () => {
			chosen = button.dataset[key];
			store(chosen);
			mark();
			apply();
		});
	}
	mark();
}

/**
 * Empty ruled rows to fill a Classic sheet's box out to its lines, as the paper form's.
 * @param {number} lines
 * @param {number} filled
 * @returns {null[]}
 */
export function blankRows(lines, filled) {
	return Array(Math.max(0, lines - filled)).fill(null);
}

/**
 * An actor's notes, enriched for the notes partial.
 * @param {Actor} actor
 * @returns {Promise<string>}
 */
export function enrichNotes(actor) {
	return foundry.applications.ux.TextEditor.implementation.enrichHTML(actor.system.notes, { secrets: actor.isOwner, relativeTo: actor });
}

/** Each window's CSS min-width, read once rather than on every drag. */
const minWidths = new WeakMap();

/**
 * Show a sheet's tab scrollbar only while the tab scrolls, letting it fade a
 * moment after it stops (the CSS eases --spycraft-scroll-thumb). Scroll events
 * don't bubble, so one capturing listener hears every tab, whichever is drawn.
 * For a sheet's `_onFirstRender`.
 * @param {HTMLElement} element The sheet's element.
 */
function fadeTabScrollbars(element) {
	let fade = null;
	element.addEventListener("scroll", (event) => {
		const tab = event.target;
		if (!tab.classList?.contains("spycraft-tab")) return;
		tab.classList.add("spycraft-scrolling");
		clearTimeout(fade);
		fade = setTimeout(() => tab.classList.remove("spycraft-scrolling"), 800);
	}, { capture: true, passive: true });
}

/** The keys that move along a tab rail, each to the index it picks among `count` tabs from `index`. */
const RAIL_KEYS = {
	ArrowDown: (index, count) => (index + 1) % count,
	ArrowRight: (index, count) => (index + 1) % count,
	ArrowUp: (index, count) => (index - 1 + count) % count,
	ArrowLeft: (index, count) => (index - 1 + count) % count,
	Home: () => 0,
	End: (_index, count) => count - 1
};

/**
 * Mark the open tab on a sheet's tab rail for a screen reader (aria-selected), and make it the rail's one Tab stop,
 * so Tab passes over the rail's other tabs and the arrow keys move between them (keyboardRail).
 * @param {HTMLElement} element The sheet's element.
 */
function syncRail(element) {
	for (const tab of element.querySelectorAll("nav.spycraft-tab-rail [role=tab]")) {
		const open = tab.classList.contains("active");
		tab.setAttribute("aria-selected", String(open));
		tab.tabIndex = open ? 0 : -1;
	}
}

/** What on a sheet claimKeyboard marked `data-keyboard-focus` while it holds focus: what the keyboard is working. */
const claimed = new WeakSet();

/**
 * Let Tab leave whatever on a sheet takes focus. Core's keybindings read only a field or a form's button as holding
 * focus (KeyboardManager#hasFocus), so on a rail's tab, the portrait or a `summary` its cycleView takes Tab, and focus
 * never moves on. What takes focus other than from a mouse or a finger is marked `data-keyboard-focus` while it holds
 * it, unless it says otherwise already. What a press focused is left alone, so after a click on a tab core's keys
 * (moving a token, Space, Escape) still work, until Tab claims it to move on. Listeners on the sheet's element, which
 * outlast its renders. For a sheet's `_onFirstRender`, or any window that isn't a form (the builder): its header's
 * buttons belong to no form, so core takes Tab from them too.
 * @param {HTMLElement} element The sheet's element.
 */
export function claimKeyboard(element) {
	const claim = (target) => {
		if (!(target instanceof HTMLElement) || target === element || target.dataset.keyboardFocus !== undefined) return;
		target.dataset.keyboardFocus = "true";
		claimed.add(target);
	};
	// A press focuses what it lands on between its pointerdown and its pointerup. A key ends it too, in case its
	// pointerup fell outside the sheet.
	let pressing = false;
	element.addEventListener("pointerdown", () => pressing = true, { capture: true });
	for (const type of ["pointerup", "pointercancel", "keydown"]) element.addEventListener(type, () => pressing = false, { capture: true });
	element.addEventListener("focusin", (event) => {
		if (!pressing) claim(event.target);
		pressing = false;
	});
	element.addEventListener("focusout", (event) => {
		if (claimed.delete(event.target)) delete event.target.dataset.keyboardFocus;
	});
	element.addEventListener("keydown", (event) => {
		if (event.key === "Tab") claim(event.target);
	});
}

/**
 * The keyboard on a sheet: the tab rail's arrow keys, Home and End open the next tab, the one before, the first or the
 * last, as a tab list's do; Enter and Space press a tab, and anything else drawn as a button that isn't one (the
 * portrait, which core's editImage needs to be an img), once a press, as a button does. Only on what the keyboard
 * focused (claimKeyboard): a tab a click focused leaves the keys to core's keybindings. One listener on the sheet's
 * element, which outlasts its renders. For a sheet's `_onFirstRender`.
 * @param {HTMLElement} element The sheet's element.
 */
function keyboardRail(element) {
	element.addEventListener("keydown", (event) => {
		const target = event.target;
		if (!claimed.has(target) || event.altKey || event.ctrlKey || event.metaKey) return;
		const press = (event.key === "Enter" || event.key === " ") && target.matches("[role=tab], [role=button]:not(button)");
		if (press) {
			event.preventDefault();
			if (!event.repeat) target.click();
			return;
		}
		const move = RAIL_KEYS[event.key];
		if (!move || !target.matches("nav.spycraft-tab-rail [role=tab]")) return;
		const tabs = [...target.closest("nav").querySelectorAll("[role=tab]")];
		const next = tabs[move(tabs.indexOf(target), tabs.length)];
		if (!next) return;
		event.preventDefault();
		next.click();
		next.focus();
	});
}

/**
 * A tab rail hangs outside the window's right edge, so keep the window far
 * enough from the screen's right side, when dragged or resized, that the rail
 * stays in reach. The same clamp dnd5e uses for its rail. It never shrinks the
 * window below its CSS min-width: a window that can't narrow enough moves left
 * instead, and only a screen narrower than the window and its rail lets the
 * rail go past the edge. For a sheet's `_updatePosition`.
 * @param {ApplicationV2} app
 * @param {object} pos The position super._updatePosition returned; changed in place.
 * @returns {object} pos
 */
function clampBesideRail(app, pos) {
	const element = app.element;
	const rail = element?.querySelector("nav.spycraft-tab-rail")?.offsetWidth ?? 0;
	if (!rail) return pos;
	const { clientWidth } = element.ownerDocument.documentElement;
	const room = (width) => Math.max(clientWidth - width - rail, 0);
	let width = typeof pos.width === "number" ? pos.width : element.offsetWidth;
	pos.left = Math.clamp(pos.left, 0, room(width));
	if (typeof pos.width === "number") {
		// A minimized window's min-width is released (spycraft.css), so it's only read, and kept, from a full one.
		const minimized = element.matches(".minimized, .minimizing");
		if (!minimized && !minWidths.has(element)) minWidths.set(element, parseFloat(getComputedStyle(element).minWidth) || 0);
		width = Math.max(Math.min(pos.width, clientWidth - pos.left - rail), minWidths.get(element) ?? 0);
		pos.width = width;
		// Held at its min-width, it may still be too wide where it stands.
		pos.left = Math.min(pos.left, room(width));
	}
	return pos;
}

/**
 * A sheet whose tab rail hangs off its right edge, and whose open tab scrolls (the agent, NPC, organization and
 * Classic vehicle sheets, and Game Control): the window keeps the rail in reach (clampBesideRail), and the tabs' scrollbars fade while
 * they're still (fadeTabScrollbars). The rail is a tab list to the keyboard and to a screen reader (syncRail,
 * keyboardRail), and Tab moves on from every stop, core's keybindings notwithstanding (claimKeyboard).
 * @template {typeof foundry.applications.api.ApplicationV2} T
 * @param {T} Base
 * @returns {T}
 */
export function RailSheetMixin(Base) {
	return class RailSheet extends Base {
		/**
		 * Keep the tab rail in reach.
		 * @override
		 */
		_updatePosition(position) {
			return clampBesideRail(this, super._updatePosition(position));
		}

		/** @override */
		async _onFirstRender(context, options) {
			await super._onFirstRender(context, options);
			fadeTabScrollbars(this.element);
			keyboardRail(this.element);
			claimKeyboard(this.element);
		}

		/** @override */
		async _onRender(context, options) {
			await super._onRender(context, options);
			syncRail(this.element);
		}

		/** @override */
		changeTab(tab, group, options) {
			super.changeTab(tab, group, options);
			if (this.element) syncRail(this.element);
		}
	};
}
