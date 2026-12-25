import { CATEGORY_LETTERS } from "../config.js";
import { t } from "../i18n.js";
import { PICK_SOURCES } from "../rules/gear.js";
import { KEPT_SOURCE } from "../rules/long-term-gear.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { caliberNumeral } from "../rules/wealth.js";
import { carryState, wearableGear } from "../rules/carrying.js";

/**
 * Labels and select options the gear sheets and dialogs share.
 */

/**
 * @param {string} letter A gear category letter.
 * @returns {string} The category's name.
 */
export const categoryLabel = (letter) => t(`spycraft.gearCategories.${letter}`);

/**
 * A vehicle's speed with its MPH; one the book gives by the wind or the Skydiving check has none to print (Tables 4.20,
 * 4.25, p241, p244).
 * @param {string|number} mph
 * @returns {string}
 */
export const speedLabel = (mph) => (/\d/.test(String(mph)) ? t("spycraft.agent.file.vehicleSpec.mph", { mph }) : String(mph));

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
 * Whether an item can be worn (module/rules/carrying.js).
 * @param {Item} item
 * @returns {boolean}
 */
export const isWearable = (item) => wearableGear({ type: item.type, target: item.system.target, slot: item.system.slot });

/**
 * An item as the carrying rules read it (module/rules/carrying.js).
 * @param {Item} item
 * @returns {{carried?: boolean, worn?: boolean, wearable: boolean}}
 */
export const carryEntry = (item) => ({ carried: item.system.carried, worn: item.system.worn, wearable: isWearable(item) });

/** Each place an item can be: its icon. */
const CARRY_ICONS = Object.freeze({ carried: "fa-suitcase", worn: "fa-shirt", leftBehind: "fa-box-archive" });

/**
 * An inventory row's carried button: where the item is and its icon (module/rules/carrying.js).
 * None for what's never carried: a vehicle, a kit that stays put, or an upgrade installed in something (p219–220).
 * @param {Item} item
 * @returns {{state: string, icon: string, label: string}|null}
 */
export function carryControl(item) {
	const system = item.system;
	if (item.type === "vehicle" || system.portable === false || system.installedIn || !("carried" in system)) return null;
	const state = carryState(carryEntry(item));
	return { state, icon: CARRY_ICONS[state], label: t(`spycraft.gear.carry.${state}`) };
}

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
