import { GEAR_TYPES } from "../config.js";

/**
 * What the item sheet shows for each gear type. Plain data, so the
 * localization test can check every label it builds (spycraft.gearColumns.*,
 * spycraft.gear.*).
 */

/** Columns electronic picks share with Mechanisms, and armor with armor upgrades (module/data-models/gear.js). */
const ELECTRONIC_COLUMNS = ["powerRating", "cap", "range", "sizeHands", "battery", "damageSave"];
const ARMOR_COLUMNS = ["damageReduction", "resistances", "defensePenalty", "armorCheckPenalty", "speed", "noticeDc"];

/**
 * Each gear type's printed columns, in table order (column key, p225–227).
 * A name alone is a text column; `number` columns take whole numbers.
 */
export const GEAR_COLUMNS = {
	gear: [...ELECTRONIC_COLUMNS, "reputation"],
	kit: ["kit", "size"],
	mechanism: ELECTRONIC_COLUMNS,
	weapon: ["damage", "errorThreat", "ammo", "recoil", "range", "sizeHands", "qualities", "subCategory", { key: "upgrades", number: true },
		{ key: "upgradeCost", number: true }, "time"],
	armor: [...ARMOR_COLUMNS, { key: "upgrades", number: true }],
	ammunition: ["availableFor", "damage", "errorThreat", "qualities", { key: "cost", label: "ammoCost" }],
	vehicle: ["size", "occupancy", "accelerationTurning", "mph", "defenseSave", { key: "upgrades", number: true }, "cargo", "rangeFuel", "qualities"]
};

/** An upgrade's columns depend on what it's for (Tables 4.14, 4.28, 4.60–4.61). */
export const UPGRADE_COLUMNS = {
	weapon: [{ key: "cost", number: true }, "availableFor", "location", "time", "damage", "errorThreat", "sizeHands", "qualities"],
	armor: [{ key: "cost", number: true }, ...ARMOR_COLUMNS],
	vehicle: [{ key: "cost", number: true }, "group", "choice"]
};

/** Columns every gear type ends with. */
export const GEAR_TAIL = [{ key: "weight", number: true, step: 0.1 }, { key: "quantity", number: true }, "complexity", "year", "streetValue"];

/** Checkboxes some gear types have. */
export const GEAR_FLAGS = { kit: ["portable"], ammunition: ["firstStockpile"], vehicle: ["perTeam"] };

/** Owned-item links: which field points at which kind of owned item (or Common Item). */
export const GEAR_LINKS = {
	weapon: [
		{ key: "installedIn", types: ["vehicle"] },
		// What the stockpile it came with is, when it isn't standard (p322).
		{ key: "stockpileAmmo", types: ["ammunition"], hint: "spycraft.gear.stockpileAmmoHint", none: "spycraft.gear.standardAmmo" }
	],
	// An armor upgrade may go in a helmet or other protective gear that's itself from Table 4.14.
	upgrade: [{ key: "installedIn", types: ["weapon", "armor", "vehicle", "upgrade"] }],
	ammunition: [{ key: "weapon", types: ["weapon"], label: "forWeapon" }],
	mechanism: [{ key: "housing", types: GEAR_TYPES.filter((type) => type !== "mechanism"), commonItems: true, hint: "spycraft.gear.housingHint" }]
};

/** Every spycraft.gearColumns key the lists above use. */
export function gearColumnLabels() {
	const label = (entry) => (typeof entry === "string" ? entry : entry.label ?? entry.key);
	return [...new Set([...Object.values(GEAR_COLUMNS), ...Object.values(UPGRADE_COLUMNS), GEAR_TAIL].flat().map(label))];
}
