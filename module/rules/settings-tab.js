import { matchesSearch, searchIndex } from "./catalog.js";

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
 * One entry of a section: a setting's key, or a registered settings window
 * (`menu`), offered as a button. An entry `under` another setting of its
 * section is drawn indented beneath it, as part of it, and dimmed while that
 * setting holds one of `offWhen`, where the entry does nothing.
 * @typedef {string|{key?: string, menu?: string, under?: string, offWhen?: string[]}} SectionEntry
 */

/**
 * A group, with the setting keys (`keys`) and windows (`menus`) of all its
 * sections gathered, for the checks below.
 * @param {{id: string, title: string, gmOnly?: boolean, sections: {id: string, title?: string, items: SectionEntry[]}[]}} group
 */
function makeGroup(group) {
	const entries = group.sections.flatMap(sectionEntries);
	return Object.freeze({
		...group,
		keys: entries.filter((entry) => entry.key).map((entry) => entry.key),
		menus: entries.filter((entry) => entry.menu).map((entry) => entry.menu)
	});
}

/**
 * The groups, in the order the page draws them, each in sections under
 * subheadings. A group of one section draws it with no subheading.
 *
 * `gmOnly` groups are drawn for GMs alone, and their settings are refused to
 * anyone else.
 */
export const SETTING_GROUPS = Object.freeze([
	makeGroup({
		id: "table",
		title: "spycraft.settingsTab.groups.table",
		gmOnly: true,
		sections: [
			// The same two settings and the qualities are on Game Control's Campaign page; the first button turns to it.
			{ id: "campaign", title: "spycraft.settingsTab.sections.campaign", items: ["initiativeMode", "startingLevel", { menu: "setupMenu" }, { menu: "campaignMenu" }] },
			// Missions before the book's variants, so the long variants start the second column and the two balance.
			{ id: "mission", title: "spycraft.settingsTab.sections.mission", items: ["exposureFlags", "needsClock"] },
			{ id: "optional", title: "spycraft.settingsTab.sections.optional", items: ["longTermGear", "netWorthScale", "linguistics"] },
			{ id: "conflicts", title: "spycraft.settingsTab.sections.conflicts", items: ["conflictAdvancesTime", "conflictAutoAdvance"] }
		]
	}),
	makeGroup({
		// The fight's dials (M156, module/actions/dials.js), with M154's passing over and NPC health beside them.
		id: "fight",
		title: "spycraft.bookends.settingsGroup",
		gmOnly: true,
		sections: [
			{ id: "turns", title: "spycraft.settingsTab.sections.turns", items: ["budgetDial", "passOverUnable", "flatFootedDial"] },
			// Off, nothing holds a move to the round, so there's nothing for off-turn moves to be free of.
			{ id: "movement", title: "spycraft.settingsTab.sections.movement", items: ["movementDial", { key: "offTurnMovesFree", under: "movementDial", offWhen: ["off"] }] },
			{ id: "npcs", title: "spycraft.settingsTab.sections.npcs", items: ["npcCantActDial", "npcAmmo", "npcHealth"] },
			{ id: "players", title: "spycraft.settingsTab.sections.players", items: ["targetReadoutDefense", "playersApply", "actionNotes", "roundHeadline"] }
		]
	}),
	makeGroup({
		// What the system reads off the map (module/actions/map-reading.js MAP_FEATURES). Under the group's heading, each
		// name's "Map reading:" goes without saying (trimLabels).
		id: "map",
		title: "spycraft.settingsTab.groups.map",
		gmOnly: true,
		trimLabels: true,
		sections: [
			{ id: "walls", title: "spycraft.settingsTab.sections.walls", items: ["mapReadingCover", "mapReadingBlastWalls", "mapReadingBlastMoves"] },
			{ id: "moving", title: "spycraft.settingsTab.sections.moving", items: ["mapReadingOccupancy", "mapReadingSurfaces", "mapReadingGrapples", "mapReadingFlight", "mapReadingDoors"] },
			{ id: "senses", title: "spycraft.settingsTab.sections.senses", items: ["mapReadingLight", "mapReadingSenses", "mapReadingSight"] },
			{ id: "morale", title: "spycraft.settingsTab.sections.morale", items: ["mapReadingTerrain", "mapReadingOdds", "mapReadingFleeing", "mapReadingMorale"] }
		]
	}),
	makeGroup({
		id: "effects",
		title: "spycraft.settingsTab.groups.effects",
		gmOnly: true,
		sections: [
			// The reset puts back the system's Automated Animations entries (module/actions/animations.js, M161), which
			// Animate Weapons On plays.
			{ id: "effects", items: ["animateOn", { menu: "animationResetMenu", under: "animateOn" }, "lingeringEffects", "effectMarks", "conditionEffects"] }
		]
	}),
	makeGroup({
		id: "rulebook",
		title: "spycraft.settingsTab.groups.rulebook",
		gmOnly: true,
		sections: [{ id: "rulebook", items: [{ menu: "rulebookMenu" }, { menu: "importerMenu" }] }]
	}),
	makeGroup({
		id: "browser",
		title: "spycraft.settingsTab.groups.browser",
		sections: [
			// The look is the Modern sheet's, so it does nothing while this browser opens agents on the Classic one.
			{ id: "windows", title: "spycraft.settingsTab.sections.windows",
				items: ["agentSheet", { key: "agentFileTheme", under: "agentSheet", offWhen: ["classic"] }, "restoreOpenSheets", "combatWindowAuto", "turnPanelOpens"] },
			{ id: "map", title: "spycraft.settingsTab.sections.onMap", items: ["targetReadout", "vehicleCrewCard"] },
			{ id: "sound", title: "spycraft.settingsTab.sections.sound", items: ["turnPanelSound", "conflictSound", "briefingSound"] },
			{ id: "motion", title: "spycraft.settingsTab.sections.motion", items: ["briefingMotion", "effectsMotion"] }
		]
	})
]);

/**
 * A section's entries, each as an object.
 * @param {{items: SectionEntry[]}} section
 * @returns {{key?: string, menu?: string, under?: string, offWhen?: string[]}[]}
 */
export function sectionEntries(section) {
	return section.items.map((item) => (typeof item === "string" ? { key: item } : item));
}

/**
 * Whether an entry drawn under another does nothing while that one holds `value`.
 * @param {{offWhen?: string[]}} entry
 * @param {unknown} value The setting it's drawn under, as stored.
 * @returns {boolean}
 */
export const entryIdle = (entry, value) => Boolean(entry.offWhen?.includes(String(value)));

/**
 * A setting's name under a group that says the rest: what follows its first
 * colon, begun with a capital ("Map reading: who sees whom" is "Who sees
 * whom"). A name with no colon is left as it is.
 * @param {string} name As localized.
 * @returns {string}
 */
export function trimmedLabel(name) {
	const at = name.indexOf(": ");
	if (at < 0) return name;
	const rest = name.slice(at + 2).trim();
	return rest ? rest[0].toLocaleUpperCase() + rest.slice(1) : name;
}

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
 * Whether a row of the page answers a search: every word of the query, in any
 * case, is somewhere in the row's words (its label, hint, choices or group).
 * An empty query matches every row.
 * @param {string} query
 * @param {string[]} texts The row's words as drawn, so a search matches what is localized.
 * @returns {boolean}
 */
export function settingMatches(query, texts) {
	return matchesSearch(searchIndex(texts), query);
}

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
