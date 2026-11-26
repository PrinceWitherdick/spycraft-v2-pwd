/**
 * The GM Toolkit's Settings page, after the Preferences tab on Stonetop's GM
 * Toolkit and the Settings page on mythic-bastionland-pwd's.
 *
 * The page stores nothing of its own. Each control writes the setting that
 * Foundry's own settings window writes, so the two never disagree, and each
 * row's label, hint and choices come from the setting's registration. What is
 * decided here is which settings the page offers, in what order, and to whom.
 *
 * The keys are quoted in full, not built, so a search for a setting's key
 * finds every place that reads it.
 */

/** The page's id, on the rail and in the sheet's tab group. */
export const SETTINGS_TAB = "settings";

/**
 * The groups, in the order the page draws them.
 *
 * `gmOnly` groups are drawn for GMs alone, and their settings are refused to
 * anyone else. `menus` are registered settings windows, offered as buttons
 * under the group's rows.
 */
export const SETTING_GROUPS = Object.freeze([
	{
		id: "table",
		title: "spycraft.settingsTab.groups.table",
		keys: ["initiativeMode", "startingLevel", "targetReadoutDefense", "exposureFlags", "needsClock", "longTermGear", "conflictAdvancesTime", "netWorthScale", "npcAmmo"],
		menus: ["campaignMenu"],
		gmOnly: true
	},
	{
		// The fight's dials (M156, module/actions/dials.js), with M154's passing over and NPC health beside them.
		id: "fight",
		title: "spycraft.bookends.settingsGroup",
		keys: ["budgetDial", "movementDial", "offTurnMovesFree", "npcCantActDial", "flatFootedDial", "actionNotes", "roundHeadline", "passOverUnable", "npcHealth"],
		gmOnly: true
	},
	{
		id: "rulebook",
		title: "spycraft.settingsTab.groups.rulebook",
		keys: [],
		menus: ["rulebookMenu", "importerMenu"],
		gmOnly: true
	},
	{
		id: "browser",
		title: "spycraft.settingsTab.groups.browser",
		// "agentSheet" goes back first when the Modern sheet comes off hold (module/sheets/agent-sheet-style.js).
		keys: ["restoreOpenSheets", "combatWindowAuto", "targetReadout", "vehicleCrewCard"]
	},
	{
		id: "testing",
		title: "spycraft.settingsTab.groups.testing",
		keys: ["testMacros"],
		gmOnly: true
	}
]);

/**
 * @param {boolean} isGM
 * @returns {typeof SETTING_GROUPS[number][]} The groups this person is offered.
 */
export const groupsFor = (isGM) => SETTING_GROUPS.filter((group) => isGM || !group.gmOnly);

/**
 * Whether this person may change a setting from the page. Controls name the
 * setting they write in a data attribute, so without this any element that
 * grew one could write any setting, the world's included.
 * @param {string} key
 * @param {boolean} isGM
 * @returns {boolean}
 */
export const offersSetting = (key, isGM) => groupsFor(isGM).some((group) => group.keys.includes(key));

/**
 * @param {string} id
 * @param {boolean} isGM
 * @returns {boolean} Whether this person may open that settings window from the page.
 */
export const offersMenu = (id, isGM) => groupsFor(isGM).some((group) => group.menus?.includes(id));

/**
 * What kind of control a setting takes, as the sheet reads it off the registration.
 * @typedef {object} SettingShape
 * @property {"check"|"choice"|"number"} kind
 * @property {string} [name]     Localization key.
 * @property {string} [hint]     Localization key.
 * @property {Record<string, string>} [choices] Value to localization key.
 * @property {number} [min]
 * @property {number} [max]
 * @property {number} [step]
 */

/**
 * One setting as the page draws it, or null when it can't be drawn. Labels
 * are left as keys for the template to localize.
 * @param {string} key
 * @param {SettingShape|null} shape
 * @param {unknown} value The setting's current value.
 * @returns {object|null}
 */
export function settingRow(key, shape, value) {
	if (!shape) return null;
	const row = { key, label: shape.name ?? key, hint: shape.hint ?? "" };
	switch (shape.kind) {
		case "check":
			return { ...row, isCheck: true, checked: Boolean(value) };
		case "choice":
			// Choice keys are strings whatever the setting stores, so both sides are compared as strings.
			return {
				...row,
				isChoice: true,
				choices: Object.entries(shape.choices ?? {}).map(([choice, label]) => ({ value: choice, label, selected: String(value) === choice }))
			};
		case "number":
			return { ...row, isNumber: true, min: shape.min ?? null, max: shape.max ?? null, step: shape.step ?? 1, value: Number(value) || 0 };
		default:
			return null;
	}
}

/**
 * A control's value as its setting stores it. Controls hand back strings, and
 * a Number setting written from one would otherwise come back as text.
 * @param {SettingShape} shape
 * @param {unknown} raw A tick box's `checked`, or any other control's `value`.
 * @returns {unknown} Undefined for a value the setting can't take.
 */
export function settingValue(shape, raw) {
	switch (shape?.kind) {
		case "check":
			return Boolean(raw);
		case "number": {
			if (raw === "" || raw === null || raw === undefined) return undefined;
			let number = Number(raw);
			if (!Number.isFinite(number)) return undefined;
			if (Number.isInteger(shape.step ?? 1)) number = Math.round(number);
			if (Number.isFinite(shape.min)) number = Math.max(shape.min, number);
			if (Number.isFinite(shape.max)) number = Math.min(shape.max, number);
			return number;
		}
		case "choice": {
			const text = String(raw);
			return Object.hasOwn(shape.choices ?? {}, text) ? text : undefined;
		}
		default:
			return undefined;
	}
}
