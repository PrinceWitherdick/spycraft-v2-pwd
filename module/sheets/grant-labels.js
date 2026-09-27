import { ATTRIBUTES, GRANT_TYPES, INSIGHT_TARGETS, SKILLS } from "../config.js";
import { signed, t } from "../i18n.js";
import { EVERY_LEVEL, OPEN_KEYS, grantKeys, grantTarget, parseLevels, scaledValue } from "../rules/grants.js";

/**
 * The name of whatever a grant key points at: an attribute, a skill, an
 * insight target, or "any".
 * @param {string} key
 * @returns {string}
 */
export function grantKeyLabel(key) {
	if (ATTRIBUTES.includes(key)) return t(`spycraft.attributes.${key}`);
	if (key in SKILLS) return t(`spycraft.skills.${key}`);
	if (INSIGHT_TARGETS.includes(key)) return t(`spycraft.insightTargets.${key}`);
	if (OPEN_KEYS.includes(key)) return t(`spycraft.grants.keys.${key}`);
	return key;
}

/**
 * The keys a grant type may take, as `{value, label}` options for a select.
 * @param {string} type One of GRANT_TYPES.
 * @returns {{value: string, label: string}[]}
 */
export function grantKeyOptions(type) {
	return grantKeys(type).map((value) => ({ value, label: grantKeyLabel(value) }));
}

/**
 * What a player may pick for an open key ("any", "lowest" or "highest"):
 * every concrete key of the grant's type.
 * @param {string} type
 * @returns {{value: string, label: string}[]}
 */
export function grantChoiceOptions(type) {
	return grantKeyOptions(type).filter(({ value }) => !OPEN_KEYS.includes(value));
}

/**
 * A grant in a few words, at a Career Level, e.g. "+2 Reflex saves (insight;
 * rises at 4/8/12/16/20)".
 * @param {object} grant
 * @param {number} careerLevel
 * @returns {string}
 */
export function describeGrant(grant, careerLevel) {
	const config = GRANT_TYPES[grant.type] ?? {};
	if (config.text) return grant.text || t(`spycraft.grants.types.${grant.type}`);

	const amount = scaledValue({ value: grant.value, levels: grant.levels }, careerLevel);
	const target = grantTarget(grant);
	const what = target ? grantKeyLabel(target) : `${grantKeyLabel(grant.key)} (${t("spycraft.grants.unchosen")})`;
	const breakpoints = parseLevels(grant.levels);
	const rises = breakpoints === EVERY_LEVEL
		? t("spycraft.grants.risesEachLevel")
		: breakpoints.length ? t("spycraft.grants.rises", { levels: breakpoints.join("/") }) : "";

	let text = config.keys
		? t(`spycraft.grants.describe.${grant.type}`, { amount: signed(amount), what })
		: t(`spycraft.grants.describe.${grant.type}`, { amount: signed(amount) });
	if (config.limit && grant.text) text = t("spycraft.grants.limited", { text, limit: grant.text });
	return rises ? `${text} (${rises})` : text;
}
