/**
 * M98: the Virtuoso's field of expertise (p86–87). Pure functions with no Foundry dependency.
 *
 * Field of Expertise names a key skill (the ability's option) and, as its own picks, the key skill's focus when it's a
 * focus skill and a related Profession focus. Its `expertField` effect carries them as `{skill, focuses: [keyFocus,
 * professionFocus]}`. The virtual feat it grants covers the key skill (that focus only, for a focus skill) and the
 * Profession focus; the masteries it gains at Levels 3, 5, 7 and 9 cover the same checks. Meticulous and Professional
 * Courtesy go by the key skill alone.
 */
import { SKILLS } from "../config.js";

/** The fewest ranks a skill needs to be picked as the key skill (p86). */
export const KEY_SKILL_RANKS = 6;

/** The slots of Field of Expertise's own picks: the key skill's focus, then the related Profession focus. */
export const FIELD_SLOTS = Object.freeze(["keyFocus", "profession"]);

/**
 * Whether two focus names are the same, case and spacing aside: focuses are typed in.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export const sameFocus = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const focusSkill = (skill) => Boolean(SKILLS[skill]?.focus);

/**
 * A field's parts, from its `expertField` entry.
 * @param {{skill?: string, focuses?: string[]}} entry
 * @returns {{skill: string, keyFocus: string, profession: string}}
 */
export function fieldParts(entry) {
	// Unpicked, the focuses may still be the "@abilityPicks" placeholder.
	const focuses = Array.isArray(entry?.focuses) ? entry.focuses : [];
	const [keyFocus = "", profession = ""] = focuses.map((focus) => String(focus ?? "").trim());
	return { skill: String(entry?.skill ?? ""), keyFocus, profession };
}

/**
 * Whether a check is in one of the character's fields (p86): made with the key skill, with its focus for a focus skill,
 * or (unless `keyOnly`) with the related Profession focus. Unknown (undefined) while the check's focus isn't known yet
 * or no focus has been picked for a focus key skill, so a roll's dialog asks; also unknown when nothing says what the
 * character's fields are (`fields` undefined).
 * @param {object[]|undefined} fields The character's `expertField` entries.
 * @param {{skill?: string, focus?: string}} check `focus` undefined while it isn't known.
 * @param {{keyOnly?: boolean}} [options] Meticulous' key skill alone (p87).
 * @returns {boolean|undefined}
 */
export function inField(fields, { skill, focus } = {}, { keyOnly = false } = {}) {
	if (fields === undefined || skill === undefined) return undefined;
	let unknown = false;
	for (const entry of fields ?? []) {
		const field = fieldParts(entry);
		if (skill === field.skill) {
			if (!focusSkill(skill)) return true;
			if (!field.keyFocus || focus === undefined) unknown = true;
			else if (sameFocus(focus, field.keyFocus)) return true;
		}
		if (!keyOnly && skill === "profession" && field.profession) {
			if (focus === undefined) unknown = true;
			else if (sameFocus(focus, field.profession)) return true;
		}
	}
	return unknown ? undefined : false;
}

/**
 * What the agent sheet warns of about a field (p86): a key skill with fewer than 6 ranks, a focus key skill with no
 * focus picked, or one the agent doesn't have, and no related Profession focus.
 * @param {object[]} fields The agent's `expertField` entries.
 * @param {Record<string, {ranks?: number, focuses?: Iterable<string>}>} skills The agent's skills.
 * @returns {{key: string, data: object}[]}
 */
export function fieldWarnings(fields, skills = {}) {
	const warnings = [];
	for (const entry of fields ?? []) {
		const field = fieldParts(entry);
		if (!SKILLS[field.skill]) continue;
		const data = { skill: field.skill, focus: field.keyFocus, ranks: KEY_SKILL_RANKS };
		if ((Number(skills[field.skill]?.ranks) || 0) < KEY_SKILL_RANKS) warnings.push({ key: "spycraft.expertise.warnings.ranks", data });
		if (focusSkill(field.skill)) {
			if (!field.keyFocus) warnings.push({ key: "spycraft.expertise.warnings.noFocus", data });
			else if (![...(skills[field.skill]?.focuses ?? [])].some((focus) => sameFocus(focus, field.keyFocus))) {
				warnings.push({ key: "spycraft.expertise.warnings.focusMissing", data });
			}
		}
		if (!field.profession) warnings.push({ key: "spycraft.expertise.warnings.noProfession", data });
	}
	return warnings;
}

/**
 * Brain Trust's directed check (p87): its watchers may use the tutor's bonus on their next identical check in place of
 * the usual synergy, which is what they take when it's better. Their own bonus is the check's, with its attribute.
 * @param {object} input
 * @param {number} input.synergy The directed check's synergy for them (+2, more for a Student).
 * @param {number|null|undefined} input.tutorBonus The tutor's bonus, when Brain Trust carried it.
 * @param {number|null|undefined} input.own The watcher's own bonus with the check.
 * @returns {{synergy: number}|{modifier: number}} The synergy, or the modifier that puts the tutor's bonus in place.
 */
export function directedBenefit({ synergy, tutorBonus, own }) {
	if (!Number.isFinite(tutorBonus) || !Number.isFinite(own)) return { synergy };
	const modifier = tutorBonus - own;
	return modifier > synergy ? { modifier } : { synergy };
}
