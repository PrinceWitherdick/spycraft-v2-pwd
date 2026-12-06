import { PROFICIENCIES, SKILLS } from "../config.js";
import { t } from "../i18n.js";

/**
 * What a feat's pick may name, as choices for a select; null for free text. Shared by the feat sheet and the builder's
 * Feats step (M208).
 * - A skill: any skill.
 * - A weapon proficiency: on an agent, only one the agent already has (Weapon Focus, p178);
 *   elsewhere, any. Never one the feat excludes (Weapon Focus's Unarmed).
 * - A Possession: on an agent, one of their Possessions (Favored, Signature and Trademark Gear, p199); elsewhere, typed.
 * The pick as it stands is always offered, though it names none of these now, so opening the feat doesn't lose it.
 * @param {Item} item A feat.
 * @param {object} [holder] What the holder has, where the item's parent isn't it (the builder's preview).
 * @param {Iterable<string>} [holder.proficiencies] The proficiencies held.
 * @param {string[]} [holder.possessions] The names of the Possessions held.
 * @returns {{value: string, label: string}[]|null}
 */
export function featPickOptions(item, holder = {}) {
	const { pickKind: kind, pickExclude = [], pick = "" } = item.system;
	const agent = item.parent?.type === "agent" ? item.parent : null;
	const keep = (values) => (pick && !values.includes(pick) ? [...values, pick] : values);
	if (kind === "skill") return Object.keys(SKILLS).map((key) => ({ value: key, label: t(`spycraft.skills.${key}`) }));
	if (kind === "proficiency") {
		const held = holder.proficiencies ?? agent?.system.proficiencies ?? null;
		const allowed = held ? new Set(held) : null;
		const keys = PROFICIENCIES.filter((key) => !pickExclude.includes(key) && (!allowed || allowed.has(key)));
		return keep(keys).map((key) => ({ value: key, label: t(`spycraft.proficiencies.${key}`) }));
	}
	if (kind === "possession" && (holder.possessions || agent)) {
		const names = holder.possessions
			?? [...new Set(agent.items.filter((entry) => entry.system.pick?.source === "possession").map((entry) => entry.name))];
		return keep([...new Set(names)]).sort((a, b) => a.localeCompare(b)).map((name) => ({ value: name, label: name }));
	}
	return null;
}
