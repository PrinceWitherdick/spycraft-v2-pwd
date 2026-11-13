import { t } from "../i18n.js";

/**
 * The "In play" part of an owned gear item's sheet (M33): what its battery
 * holds, the software running on a computer, a sealed suit's air and breach,
 * sabotage (for the GC), and the resource picks' choices, with a button for
 * each thing the owner can do with it. Each feature registers its own section
 * from its register function (module/actions/battery.js, electronics.js,
 * sealed.js, repair.js, resources.js), and the sheet shows them in order.
 */

/**
 * @typedef {object} PlayButton
 * @property {string} play  The action's key, which a section's `actions` names.
 * @property {string} label
 * @property {string} icon
 * @property {string} value Passed to the action.
 */

/**
 * @typedef {object} GearPlayHelpers
 * @property {Actor} actor       The item's owner.
 * @property {boolean} editable  Whether this user may use the item.
 * @property {typeof button} button
 */

/**
 * @typedef {object} GearPlaySection
 * @property {number} order Where the section goes among the others, lowest first.
 * @property {(item: Item, helpers: GearPlayHelpers) => ({lines?: string[], buttons?: PlayButton[]}|null)} context
 *   The section's lines and buttons for an owned item, or null when it has none.
 * @property {Record<string, (item: Item, value: string) => unknown>} [actions] What each of its buttons does, by key.
 */

/** @type {Map<string, GearPlaySection>} The sections, by key. */
const SECTIONS = new Map();

/** @type {Map<string, {section: string, run: (item: Item, value: string) => unknown}>} Every section's actions, by button key. */
const ACTIONS = new Map();

/**
 * A button for the sheet.
 * @param {string} play  A key of a section's `actions`.
 * @param {string} label A localization key.
 * @param {string} icon
 * @param {object} [options]
 * @param {string} [options.value] Passed to the action.
 * @param {object} [options.data]  For the label.
 * @returns {PlayButton}
 */
export const button = (play, label, icon, { value = "", data = {} } = {}) => ({ play, label: t(label, data), icon, value });

/**
 * Add a section to the "In play" part of the gear sheet. Registering a key again replaces its section.
 * @param {string} key
 * @param {GearPlaySection} section
 */
export function registerGearPlay(key, section) {
	SECTIONS.set(key, section);
	for (const [play, run] of Object.entries(section.actions ?? {})) {
		const taken = ACTIONS.get(play)?.section;
		if (taken && taken !== key) console.warn(`The gear play action "${play}" of ${taken} is replaced by ${key}'s.`);
		ACTIONS.set(play, { section: key, run });
	}
}

/**
 * The play section's lines and buttons for an owned gear item, or null when it has none.
 * @param {Item} item
 * @returns {{lines: string[], buttons: PlayButton[]}|null}
 */
export function gearPlayContext(item) {
	const actor = item.parent;
	if (!actor) return null;
	// A favored item set aside for the mission is out of reach, so nothing can be done with it (p199; M92).
	const aside = Boolean(item.system.setAside);
	const helpers = { actor, editable: item.isOwner && !aside, button };
	const lines = aside ? [t("spycraft.ownGear.asideLine")] : [];
	const buttons = [];
	for (const section of [...SECTIONS.values()].sort((a, b) => a.order - b.order)) {
		const part = section.context(item, helpers);
		if (!part) continue;
		lines.push(...(part.lines ?? []));
		if (!aside) buttons.push(...(part.buttons ?? []));
	}
	return lines.length || buttons.length ? { lines, buttons } : null;
}

/**
 * Run a play button's action.
 * @param {Item} item
 * @param {string} play
 * @param {string} [value]
 * @returns {Promise<unknown>}
 */
export const runGearPlay = async (item, play, value = "") => (item.system?.setAside ? null : ACTIONS.get(play)?.run(item, value));
