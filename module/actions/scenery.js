import { t } from "../i18n.js";
import { SCENERY_MATERIALS, SCENERY_SIZE, SCENERY_THICKNESS, scenerySaveBonus } from "../rules/damage.js";
import { askFields } from "./check.js";

/**
 * Scenery's Damage saves from Table 4.8 (p226): a form asks what the scenery is made of, and either its Size (a thing
 * blown up or smashed whole) or its thickness (a surface punched through), and gives its Damage save bonus. Smash,
 * the rubble a buried character lies under, and a Bull Rush's obstruction use it.
 */

/** A measure choice: a Size, or a thickness. */
const SIZE = "size:";
const THICKNESS = "thickness:";

/**
 * Ask for a piece of scenery's material and Size or thickness (Table 4.8, p226).
 * @param {object} input
 * @param {string} input.title
 * @param {string} [input.hint]
 * @param {string} [input.material="wood"] The material to start from.
 * @param {string} [input.measure] The measure to start from: "size:M" or "thickness:inch1".
 * @returns {Promise<{bonus: number, material: string, size: string|null, thickness: string|null, label: string}|null>}
 *   Null when the form is closed.
 */
export async function askScenery({ title, hint = "", material = "wood", measure = `${THICKNESS}inch1` }) {
	const form = await askFields({
		title, icon: "fa-solid fa-cube", hint: hint || t("spycraft.scenery.hint"),
		fields: [
			{
				name: "material", label: t("spycraft.scenery.material"), value: material,
				options: Object.keys(SCENERY_MATERIALS).map((key) => ({ value: key, label: `${t(`spycraft.scenery.materials.${key}`)} (+${SCENERY_MATERIALS[key].save})` }))
			},
			{
				name: "measure", label: t("spycraft.scenery.measure"), value: measure,
				options: [
					...Object.entries(SCENERY_THICKNESS).map(([key, bonus]) => ({ value: `${THICKNESS}${key}`, label: `${t(`spycraft.scenery.thickness.${key}`)} (+${bonus})` })),
					...Object.entries(SCENERY_SIZE).map(([key, bonus]) => ({ value: `${SIZE}${key}`, label: `${t(`spycraft.sizes.${key}`)} (+${bonus})` }))
				]
			}
		],
		ok: t("spycraft.scenery.ok")
	});
	if (!form || !(form.material in SCENERY_MATERIALS)) return null;
	const picked = String(form.measure ?? "");
	const size = picked.startsWith(SIZE) ? picked.slice(SIZE.length) : null;
	const thickness = picked.startsWith(THICKNESS) ? picked.slice(THICKNESS.length) : null;
	const bonus = scenerySaveBonus({ material: form.material, size, thickness });
	const measureLabel = size ? t(`spycraft.sizes.${size}`) : thickness ? t(`spycraft.scenery.thickness.${thickness}`) : "";
	return {
		bonus, material: form.material, size, thickness,
		label: t("spycraft.scenery.label", { material: t(`spycraft.scenery.materials.${form.material}`), measure: measureLabel, bonus })
	};
}
