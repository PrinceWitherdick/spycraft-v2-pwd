import { markRuleEnds } from "../apps/rule-ends.js";
import { t } from "../i18n.js";
import {
	SETTINGS_TAB, entryIdle, groupsFor, offersMenu, offersSetting, sectionEntries, settingMatches, settingRow, settingValue, trimmedLabel
} from "../rules/settings-tab.js";
import { safeSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { bindSearchField } from "./actor-sheets.js";

/**
 * The GM Toolkit's Settings page, after mythic-bastionland-pwd's settings tab.
 * The groups it offers are in module/rules/settings-tab.js and the page is
 * templates/actor/settings-tab.hbs. A sheet takes it with SettingsTabMixin,
 * SETTINGS_TAB_ENTRY among its tabs and SETTINGS_TAB_PART among its parts.
 *
 * None of the page's controls has a name, so the sheet's form never sends one
 * to the Actor. Each says which setting it writes in `data-setting`, and the
 * setting's own onChange does whatever a change needs.
 */

/** The Settings page's part, drawn where `tabs.settings` is given. */
export const SETTINGS_TAB_PART = Object.freeze({ template: templatePath("actor/settings-tab.hbs"), scrollable: [""] });

/** The Settings page's entry on a sheet's tab rail. */
export const SETTINGS_TAB_ENTRY = Object.freeze({ id: SETTINGS_TAB, icon: "fa-solid fa-sliders", label: "spycraft.settingsTab.tab" });

/** @returns {Map<string, object>|undefined} Every registered setting, by `namespace.key`. */
const registered = () => game.settings?.settings;

/**
 * What control a setting takes, read off its registration the way Foundry's
 * settings window reads it: choices make a drop-down, a Boolean a tick box,
 * and a Number a number box with the field's bounds.
 * @param {object|undefined} config
 * @returns {import("../rules/settings-tab.js").SettingShape|null}
 */
function shapeOf(config) {
	if (!config) return null;
	const { BooleanField, DataField, NumberField } = foundry.data.fields;
	const field = config.type instanceof DataField ? config.type : null;
	const base = { name: config.name, hint: config.hint };
	const choices = config.choices ?? field?.choices;
	if (choices) return { ...base, kind: "choice", choices: typeof choices === "function" ? choices() : choices };
	if (config.type === Boolean || field instanceof BooleanField) return { ...base, kind: "check" };
	if (config.type === Number || field instanceof NumberField) {
		return {
			...base,
			kind: "number",
			min: config.range?.min ?? field?.min,
			max: config.range?.max ?? field?.max,
			step: config.range?.step ?? field?.step ?? (field?.integer ? 1 : undefined)
		};
	}
	return null;
}

/**
 * @param {string} key
 * @returns {unknown} The setting's value, or its default while it can't be read.
 */
const currentValue = (key) => safeSetting(key, registered()?.get(`${SYSTEM_ID}.${key}`)?.default);

/**
 * Show a setting's value in a control, as it would be drawn.
 * @param {HTMLInputElement|HTMLSelectElement} control
 * @param {unknown} value
 */
function showValue(control, value) {
	if (control.type === "checkbox") control.checked = Boolean(value);
	else control.value = String(value);
}

/**
 * One setting's control as the page draws it, for another window that offers the same setting (the campaign setup).
 * @param {string} key
 * @returns {object|null} settingRow's row, or null when the setting isn't registered or takes no control.
 */
export const settingRowFor = (key) => settingRow(key, shapeOf(registered()?.get(`${SYSTEM_ID}.${key}`)), currentValue(key));

/**
 * The groups as the page draws them, with each setting's current value. Built
 * afresh each time the sheet draws, since a value can change from Foundry's
 * settings window.
 * @param {{isGM: boolean}} [user]
 * @returns {object[]}
 */
export function settingGroupsView(user = game.user) {
	const settings = registered();
	if (!settings) return [];
	/** What an entry drawn under another adds to its row: which it's under, and whether that one leaves it idle. */
	const nesting = (entry) => entry.under && {
		under: entry.under, offWhen: (entry.offWhen ?? []).join(" "), idle: entryIdle(entry, currentValue(entry.under))
	};
	const settingView = (entry, group) => {
		const config = settings.get(`${SYSTEM_ID}.${entry.key}`);
		const row = settingRow(entry.key, shapeOf(config), currentValue(entry.key));
		if (!row) return null;
		// Localized here when the group trims it, which the template's localize then leaves as it is.
		const label = group.trimLabels ? trimmedLabel(game.i18n.localize(row.label)) : row.label;
		// The rest are this person's own; these change the game for everyone.
		return { ...row, label, forTable: config.scope === "world", ...nesting(entry) };
	};
	const menuView = (entry) => {
		const menu = game.settings.menus?.get(`${SYSTEM_ID}.${entry.menu}`);
		return menu && {
			isMenu: true, id: entry.menu, label: menu.label ?? menu.name, hint: menu.hint ?? "", icon: menu.icon ?? "fa-solid fa-gear", ...nesting(entry)
		};
	};
	return groupsFor(Boolean(user?.isGM))
		.map((group) => ({
			id: group.id,
			title: group.title,
			sections: group.sections
				.map((section) => ({
					id: section.id,
					// A group of one section needs no subheading under its own.
					title: group.sections.length > 1 ? section.title : "",
					items: sectionEntries(section).map((entry) => (entry.menu ? menuView(entry) : settingView(entry, group))).filter(Boolean)
				}))
				.filter((section) => section.items.length)
		}))
		// A group with nothing registered would be a heading over nothing.
		.filter((group) => group.sections.length);
}

/**
 * Dim each entry drawn under a setting that leaves it idle, as that setting now stands.
 * @param {ParentNode} root
 */
function markIdle(root) {
	for (const row of root.querySelectorAll(".spycraft-settings [data-settings-under]")) {
		const offWhen = row.dataset.settingsOffWhen?.split(" ").filter(Boolean) ?? [];
		row.classList.toggle("is-idle", entryIdle({ offWhen }, currentValue(row.dataset.settingsUnder)));
	}
}

/**
 * Write a setting from one of the page's controls.
 * @param {string} key
 * @param {unknown} raw A tick box's `checked`, or any other control's `value`.
 * @returns {Promise<boolean>} Whether it was written.
 */
async function changeSetting(key, raw) {
	if (!offersSetting(key, Boolean(game.user?.isGM))) return false;
	const value = settingValue(shapeOf(registered()?.get(`${SYSTEM_ID}.${key}`)), raw);
	if (value === undefined) return false;
	await setSetting(key, value);
	return true;
}

/**
 * Open one of the system's settings windows, such as the importer.
 * @param {string} id As registered with registerMenu.
 */
function openSettingsMenu(id) {
	if (!offersMenu(id, Boolean(game.user?.isGM))) return null;
	const menu = game.settings.menus?.get(`${SYSTEM_ID}.${id}`);
	if (!menu?.type) return null;
	// A window there's only one of (SingletonApp) is brought forward rather than made twice.
	return typeof menu.type.open === "function" ? menu.type.open() : new menu.type().render({ force: true });
}

/** Open Foundry's settings window on this system's settings. */
function openSystemSettings() {
	const app = game.settings.sheet;
	app.tabGroups.categories = "system";
	return app.render({ force: true });
}

/**
 * Show only the page's rows that answer a search, and the sections and groups
 * that still have one; the rows stay drawn, so the search box keeps its focus
 * and caret. A row drawn under another brings that one with it. Each row shown
 * is marked with the kind of the shown rows on either side of it in its
 * section, which the page's rules between rows go by (styles/gc-toolkit.css).
 * @param {HTMLElement} root The sheet's element, or the page.
 * @param {string} query
 */
export function filterSettings(root, query) {
	let shown = 0;
	const mark = (row, side, next) => {
		if (next) row.dataset[side] = next.dataset.settingsKind ?? "other";
		else delete row.dataset[side];
	};
	for (const group of root.querySelectorAll("[data-settings-group]")) {
		const title = group.querySelector(".spycraft-heading")?.textContent ?? "";
		let sections = 0;
		for (const section of group.querySelectorAll("[data-settings-section]")) {
			const subhead = section.querySelector(".spycraft-settings__subhead")?.textContent ?? "";
			const rows = [...section.querySelectorAll("[data-settings-row]")];
			for (const row of rows) row.hidden = !settingMatches(query, [row.textContent, subhead, title]);
			for (const row of rows) {
				if (row.hidden || !row.dataset.settingsUnder) continue;
				const parent = section.querySelector(`[data-setting="${CSS.escape(row.dataset.settingsUnder)}"]`)?.closest("[data-settings-row]");
				if (parent) parent.hidden = false;
			}
			const visible = rows.filter((row) => !row.hidden);
			visible.forEach((row, index) => {
				mark(row, "settingsAfter", visible[index - 1]);
				mark(row, "settingsBefore", visible[index + 1]);
			});
			section.hidden = !visible.length;
			if (visible.length) sections++;
		}
		group.hidden = !sections;
		if (sections) shown++;
	}
	const none = root.querySelector(".spycraft-settings__none");
	if (none) none.hidden = shown > 0;
	// Rows shown or hidden move the columns' ends (module/apps/rule-ends.js).
	markRuleEnds(root);
}

/**
 * Keep every open Settings page showing each setting as it is, whether it was
 * changed from Foundry's settings window or a macro, without drawing a sheet
 * again. Called during init.
 */
export function registerSettingsTabHooks() {
	const prefix = `${SYSTEM_ID}.`;
	const sync = (id) => {
		if (!id?.startsWith(prefix)) return;
		const key = id.slice(prefix.length);
		const value = currentValue(key);
		for (const control of document.querySelectorAll(`.spycraft-settings [data-setting="${CSS.escape(key)}"]`)) showValue(control, value);
		markIdle(document);
	};
	Hooks.on("clientSettingChanged", (id) => sync(id));
	// A world setting is a document, made the first time it's set.
	for (const hook of ["createSetting", "updateSetting"]) Hooks.on(hook, (setting) => sync(setting.key));
}

/**
 * A setting's save from a sheet's control: one that fails is logged and the user told it wasn't saved.
 * @param {Promise<unknown>} saving
 * @returns {Promise<unknown>} Settles once the save has, never rejecting.
 */
export function saveOrWarn(saving) {
	return saving.catch((error) => {
		console.error(error);
		ui.notifications.error(t("spycraft.settingsTab.notSaved"));
	});
}

/**
 * Gives an actor sheet the Settings page. The sheet lists SETTINGS_TAB_ENTRY
 * among its tabs and draws the page where `tabs.settings` is given.
 * @param {typeof foundry.applications.sheets.ActorSheetV2} Base
 */
export const SettingsTabMixin = (Base) => class extends Base {
	/** What the Settings page's search box holds, kept across redraws. */
	#settingsSearch = "";

	static DEFAULT_OPTIONS = {
		actions: {
			openSettingsMenu: (_event, target) => openSettingsMenu(target.dataset.menu),
			openAllSettings: () => openSystemSettings()
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		context.settingsSearch = this.#settingsSearch;
		return context;
	}

	/**
	 * The page's settings are read only when the page itself is drawn, so a redraw of another part reads none of them.
	 * @override
	 */
	async _preparePartContext(partId, context, options) {
		context = await super._preparePartContext(partId, context, options);
		if (partId === SETTINGS_TAB) context.settingGroups = context.tabs?.[SETTINGS_TAB] ? settingGroupsView() : [];
		return context;
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		const search = this.element.querySelector("input[data-settings-search]");
		if (!search) return;
		// A render that leaves the page as it was keeps its box, and the box its one listener.
		if (search.dataset.bound) return;
		search.dataset.bound = "true";
		const apply = () => filterSettings(this.element, this.#settingsSearch);
		bindSearchField(search, (text) => { this.#settingsSearch = text; }, apply);
		apply();
	}

	/**
	 * A page shown by its tab is laid out now, before the observer hears of it (module/apps/rule-ends.js), so its rows
	 * are marked at once.
	 * @override
	 */
	changeTab(tab, group, options) {
		super.changeTab(tab, group, options);
		markRuleEnds(this.element);
	}

	/**
	 * A control on the Settings page writes its setting, and nothing is sent to the Actor.
	 * @override
	 */
	_onChangeForm(formConfig, event) {
		const control = event.target;
		const key = control?.dataset?.setting;
		if (!key) return super._onChangeForm(formConfig, event);
		saveOrWarn(changeSetting(key, control.type === "checkbox" ? control.checked : control.value))
			// Show what was stored: a number held to its bounds, or the old value for one refused.
			.finally(() => {
				showValue(control, currentValue(key));
				markIdle(this.element);
			});
	}
};
