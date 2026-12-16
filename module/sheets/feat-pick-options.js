import { PROFICIENCIES } from "../config.js";
import { t } from "../i18n.js";
import { asChoice, proficiencyChoices, skillChoices } from "../rules/ability-picks.js";
import { possessionPickChoices } from "../rules/own-gear.js";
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
	if (kind === "possession" && agent) return possessionChoices(item, agent).options;
	return null;
}

/**
 * A Possession pick's choices on an agent (F-153): each Possession by id, as each of these feats chooses 1 item (p199).
 * @param {Item} item A feat.
 * @param {Actor} agent
 * @returns {{options: {value: string, label: string}[], selected: string}}
 */
const possessionChoices = (item, agent) => possessionPickChoices(
	agent.items.filter((entry) => entry.system.pick?.source === "possession").map((entry) => ({ id: entry.id, name: entry.name })),
	{ pick: item.system.pick ?? "", pickItem: item.system.pickItem ?? "" }
);

/**
 * The value a feat's pick select shows chosen: a Possession pick's item, by id (F-153); otherwise the pick.
 * @param {Item} item A feat.
 * @returns {string}
 */
function pickSelected(item) {
	const agent = item.parent?.type === "agent" ? item.parent : null;
	return item.system.pickKind === "possession" && agent ? possessionChoices(item, agent).selected : item.system.pick ?? "";
}

/**
 * A feat's option and pick as its sheet and the builder's Feats step offer them (templates/item/feat.hbs).
 * @param {Item} item A feat.
 * @returns {{choiceOptions: {value: string, label: string}[], pickOptions: {value: string, label: string}[]|null, pickSelected: string,
 *   pickLabel: string}}
 */
export function featChoiceContext(item) {
	const { options = [], pickKind } = item.system;
	return {
		choiceOptions: options.map(asChoice),
		pickOptions: featPickOptions(item),
		pickSelected: pickSelected(item),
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
	const { choiceOptions, pickOptions, pickSelected: selected } = featChoiceContext(item);
	const named = (options, value) => (value ? options?.find((option) => option.value === value)?.label ?? value : "");
	// A Possession pick's label tells two items of one name apart (F-153).
	return [named(choiceOptions, choice), pick ? named(pickOptions, selected) || pick : ""].filter(Boolean).join(", ");
}
