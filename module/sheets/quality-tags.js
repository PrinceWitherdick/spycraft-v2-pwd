import { t } from "../i18n.js";
import { qualityParts } from "../rules/gear-codes.js";
import { VEHICLE_QUALITIES, WEAPON_QUALITIES } from "../rules/weapons.js";
import { withoutTables } from "../rules/book-tables.js";

/**
 * The weapon and vehicle qualities' descriptions from the GC's import, by code (module/rules/gear-quality-text.js).
 * @typedef {{weapons?: Record<string, string>, vehicles?: Record<string, string>}} GearQualityText
 */

/**
 * A weapon's or vehicle's qualities for the sheets, each with its name and
 * what it does (p294–297, p303–304). The actor sheets show them as written
 * with the rule as a tooltip (templates/actor/quality-tags.hbs); the item
 * sheet shows the names. The rule is the book's own description where the GC
 * imported their copy, our words otherwise.
 * @param {Item|Actor} item A weapon or vehicle.
 * @param {GearQualityText|null} [book] bookTable("gearQualities").
 * @returns {{text: string, label: string, hint: string, tooltip: string, known: boolean}[]}
 */
export function qualityTags(item, book = null) {
	const vehicle = item.type === "vehicle";
	const catalog = vehicle ? VEHICLE_QUALITIES : WEAPON_QUALITIES;
	const prefix = vehicle ? "vehicleQualities" : "weaponQualities";
	const imported = (vehicle ? book?.vehicles : book?.weapons) ?? {};
	return qualityParts(item.system.qualities).map(({ text, code, param }) => {
		const known = Object.hasOwn(catalog, code);
		const name = known ? t(`spycraft.${prefix}.${code}.name`) : text;
		const label = known && param ? `${name} (${param})` : name;
		const hint = known ? withoutTables(imported[code]) || t(`spycraft.${prefix}.${code}.hint`) : t("spycraft.gear.qualityUnknown");
		return { text, label, hint, tooltip: t("spycraft.gear.qualityTooltip", { name: label, hint }), known };
	});
}
