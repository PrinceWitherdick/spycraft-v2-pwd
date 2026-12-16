import { PROFICIENCIES } from "../config.js";
import { t } from "../i18n.js";
import { asChoice, proficiencyChoices, skillChoices } from "../rules/ability-picks.js";
import { localizedChoices } from "./ability-pick-labels.js";

/**
 * What a feat's pick may name, as choices for a select; null for free text. Shared by the feat sheet and the builder's
 * Feats step (M209).
 * - A skill: any skill.
 * - A weapon proficiency: on an agent, only one the agent already has (Weapon Focus, p178);
 *   elsewhere, any. Never one the feat excludes (Weapon Focus's Unarmed).
 * - A Possession: on an agent, one of their Possessions (Favored, Signature and Trademark Gear, p199); elsewhere, typed.
 * The pick as it stands is always offered, though it names none of these now, so opening the feat doesn't lose it.
 * @param {Item} item A feat.
 * @returns {{value: string, label: string}[]|null}
 */
function featPickOptions(item) {
	const { pickKind: kind, pickExclude = [], pick = "" } = item.system;
	const agent = item.parent?.type === "agent" ? item.parent : null;
	const keep = (values) => (pick && !values.includes(pick) ? [...values, pick] : values);
	if (kind === "skill") return localizedChoices(skillChoices(kind));
	if (kind === "proficiency") {
		// The agent's own, a Set (the agent model's SetField).
		const held = agent?.system.proficiencies ?? null;
		return localizedChoices(proficiencyChoices(keep(PROFICIENCIES.filter((key) => !pickExclude.includes(key) && (!held || held.has(key))))));
	}
	if (kind === "possession" && agent) {
		const names = [...new Set(agent.items.filter((entry) => entry.system.pick?.source === "possession").map((entry) => entry.name))];
		return keep(names).sort((a, b) => a.localeCompare(b)).map((name) => ({ value: name, label: name }));
	}
	return null;
}

/**
 * A feat's option and pick as its sheet and the builder's Feats step offer them (templates/item/feat.hbs).
 * @param {Item} item A feat.
 * @returns {{choiceOptions: {value: string, label: string}[], pickOptions: {value: string, label: string}[]|null, pickLabel: string}}
 */
export function featChoiceContext(item) {
	const { options = [], pickKind } = item.system;
	return {
		choiceOptions: options.map(asChoice),
		pickOptions: featPickOptions(item),
		pickLabel: pickKind ? t(`spycraft.featRules.pick.${pickKind}`) : ""
	};
}

/**
 * A feat's option and pick in words, for its row on the agent's sheet (F-155): two copies of Favored Gear read apart.
 * @param {Item} item A feat.
 * @returns {string} "" with neither chosen.
 */
export function featChosenLabel(item) {
	const { choice = "", pick = "" } = item.system;
	if (!choice && !pick) return "";
	const { choiceOptions, pickOptions } = featChoiceContext(item);
	const named = (options, value) => (value ? options?.find((option) => option.value === value)?.label ?? value : "");
	return [named(choiceOptions, choice), named(pickOptions, pick)].filter(Boolean).join(", ");
}
