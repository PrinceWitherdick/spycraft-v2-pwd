import { CATEGORY_LETTERS } from "../config.js";
import { t } from "../i18n.js";
import { PICK_SOURCES } from "../rules/gear.js";
import { KEPT_SOURCE } from "../rules/long-term-gear.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { caliberNumeral } from "../rules/wealth.js";

/**
 * Labels and select options the gear sheets and dialogs share.
 */

/**
 * @param {string} letter A gear category letter.
 * @returns {string} The category's name.
 */
export const categoryLabel = (letter) => t(`spycraft.gearCategories.${letter}`);

/** @returns {{value: string, label: string}[]} Every gear category, as options for a select. */
export const categoryOptions = () => CATEGORY_LETTERS.map((letter) => ({ value: letter, label: categoryLabel(letter) }));

/** @returns {{value: string, label: string}[]} Where an owned item came from, none first, as options for a select. */
export const pickSourceOptions = () => [
	{ value: "", label: t("spycraft.pickSources.none") },
	// Kept gear is only a choice where the world plays Long-Term Gear (p224).
	...PICK_SOURCES.filter((source) => source !== KEPT_SOURCE || safeSetting(SETTINGS.longTermGear, false))
		.map((source) => ({ value: source, label: t(`spycraft.pickSources.${source}`) }))
];

/**
 * A kit's grade and what it does for checks with its Gear tag (p215).
 * @param {number} grade 1–3.
 * @returns {string}
 */
export const kitSummary = (grade) => t("spycraft.gear.kitSummary", { grade: caliberNumeral(grade), effect: t(`spycraft.gear.kitEffects.${grade}`) });

/**
 * Armor, and Table 4.14's helmets, shields and other protective gear, can be
 * worn. The rest of Table 4.14 is installed in another piece (p286–288).
 * @param {Item} item
 * @returns {boolean}
 */
export const isWearable = (item) => item.type === "armor" || (item.type === "upgrade" && item.system.target === "armor" && Boolean(item.system.slot));

/**
 * The armor columns an inventory line shows: DR, resistances, Defense and armor check penalties.
 * @param {object} system An armor's or armor upgrade's system data.
 * @returns {string[]}
 */
export const armorInfo = (system) => [
	system.damageReduction && `${t("spycraft.agent.dr")} ${system.damageReduction}`,
	system.resistances,
	system.defensePenalty && `${t("spycraft.gearColumns.defensePenalty")} ${system.defensePenalty}`,
	system.armorCheckPenalty && `${t("spycraft.gearColumns.armorCheckPenalty")} ${system.armorCheckPenalty}`
];
