import { PROFICIENCIES, SKILLS } from "../config.js";
import { t } from "../i18n.js";
import { asChoice } from "../rules/ability-picks.js";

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
export function featPickOptions(item) {
	const { pickKind: kind, pickExclude = [], pick = "" } = item.system;
	const agent = item.parent?.type === "agent" ? item.parent : null;
	const keep = (values) => (pick && !values.includes(pick) ? [...values, pick] : values);
	if (kind === "skill") return Object.keys(SKILLS).map((key) => ({ value: key, label: t(`spycraft.skills.${key}`) }));
	if (kind === "proficiency") {
		const held = agent?.system.proficiencies ?? null;
		const allowed = held ? new Set(held) : null;
		const keys = PROFICIENCIES.filter((key) => !pickExclude.includes(key) && (!allowed || allowed.has(key)));
		return keep(keys).map((key) => ({ value: key, label: t(`spycraft.proficiencies.${key}`) }));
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
