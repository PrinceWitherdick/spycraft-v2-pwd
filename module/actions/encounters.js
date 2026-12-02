import { t } from "../i18n.js";
import { ENCOUNTER_DISTANCES, encounterDistance } from "../rules/combat.js";
import { chanceOfSuccess } from "../rules/core-tables.js";
import { wholeNumber } from "../rules/modifiers.js";
import { askFields } from "./check.js";
import { postResult } from "./check-results.js";

/**
 * Two of the GC's tables (p325, p399), from Game Control's Mission page: Table 5.1's
 * base encounter distance between groups that meet, and Table 7.1's chance
 * that a bonus meets a DC.
 */

/**
 * Roll the distance two or more groups meet at (Table 5.1, p325), held to the farthest anyone there can see or
 * hear, and tell the GC. GM only.
 * @returns {Promise<void>}
 */
export async function rollEncounterDistance() {
	if (!game.user.isGM) return;
	const form = await askFields({
		title: t("spycraft.encounter.title"),
		icon: "fa-solid fa-binoculars",
		hint: t("spycraft.encounter.hint"),
		fields: [
			{ name: "location", label: t("spycraft.encounter.location"), options: Object.keys(ENCOUNTER_DISTANCES).map((key) => ({ value: key, label: t(`spycraft.encounter.locations.${key}`) })) },
			{ name: "farthest", label: t("spycraft.encounter.farthest"), value: "", min: 0 }
		],
		ok: t("spycraft.encounter.roll")
	});
	if (!form || !Object.hasOwn(ENCOUNTER_DISTANCES, form.location)) return;
	const formula = ENCOUNTER_DISTANCES[form.location];
	const title = t("spycraft.encounter.cardTitle", { location: t(`spycraft.encounter.locations.${form.location}`) });
	if (!formula) {
		await postResult(null, title, [t("spycraft.encounter.lineOfSight")], [], { mode: "gm" });
		return;
	}
	const roll = await new Roll(formula).evaluate();
	const farthest = form.farthest === "" ? null : wholeNumber(form.farthest);
	const feet = encounterDistance(roll.total, farthest);
	const lines = [t("spycraft.encounter.distance", { feet, formula: formula.replace("*", "×") })];
	if (feet < roll.total) lines.push(t("spycraft.encounter.capped", { rolled: roll.total, farthest }));
	await postResult(null, title, lines, [roll], { mode: "gm" });
}

/**
 * Work out a roll's chance against a DC or Defense (Table 7.1, p399) and tell the GC. GM only.
 * @returns {Promise<void>}
 */
export async function showOdds() {
	if (!game.user.isGM) return;
	const form = await askFields({
		title: t("spycraft.odds.title"),
		icon: "fa-solid fa-percent",
		hint: t("spycraft.odds.hint"),
		fields: [
			{ name: "dc", label: t("spycraft.odds.dc"), value: 20, min: 0 },
			{ name: "bonus", label: t("spycraft.odds.bonus"), value: 5 }
		],
		ok: t("spycraft.odds.work")
	});
	if (!form) return;
	const dc = Math.trunc(Number(form.dc)) || 0;
	const bonus = Math.trunc(Number(form.bonus)) || 0;
	await postResult(null, t("spycraft.odds.title"), [t("spycraft.odds.line", { dc, bonus, chance: chanceOfSuccess(dc, bonus) })], [], { mode: "gm" });
}
