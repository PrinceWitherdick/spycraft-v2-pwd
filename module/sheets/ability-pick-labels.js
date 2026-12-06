import { t } from "../i18n.js";

/**
 * A choice list's labels in the game's language: a skill's or proficiency's by its key, an option's as written.
 * @param {import("../rules/ability-picks.js").PickChoice[]} options
 * @returns {{value: string, label: string}[]}
 */
export const localizedChoices = (options) => options.map(({ value, label, labelKey }) => ({ value, label: labelKey ? t(labelKey) : label }));

/**
 * One slot with its choices' and its own label localized.
 * @param {import("../rules/ability-picks.js").PickSlot} slot
 */
const localizedSlot = ({ labelKey, options, ...slot }) => ({ ...slot, options: localizedChoices(options), ...(labelKey ? { label: t(labelKey) } : {}) });

/**
 * module/rules/ability-picks.js's choices, ready for a template: the class sheet's and the builder's Class step's.
 * @param {import("../rules/ability-picks.js").AbilityPicks[]} groups
 * @returns {object[]}
 */
export function localizedPickParts(groups) {
	return groups.map((group) => ({
		...group,
		picks: group.picks.map(localizedSlot),
		crossPicks: group.crossPicks.map((entry) => ({ ...entry, picks: entry.picks.map(localizedSlot) })),
		optionPicks: group.optionPicks.map((entry) => ({ ...entry, picks: entry.picks.map(localizedSlot) })),
		ownPicks: group.ownPicks.map(localizedSlot)
	}));
}
