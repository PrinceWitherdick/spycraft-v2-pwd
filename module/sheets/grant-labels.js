import { ATTRIBUTES, GRANT_TYPES, INSIGHT_TARGETS, SKILLS } from "../config.js";
import { signed, t } from "../i18n.js";
import { EVERY_LEVEL, OPEN_KEYS, grantArrives, grantKeys, grantTarget, parseLevels, scaledValue } from "../rules/grants.js";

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
	// A feat a class ability names for one of its options, such as CSI's Advanced Skill Mastery (Examiner) (p72).
	if (config.text && grant.featOption) return `${grant.text} (${grant.featOption.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())})`;
	if (config.text) return grant.text || t(`spycraft.grants.types.${grant.type}`);

	const amount = scaledValue({ value: grant.value, levels: grant.levels }, careerLevel);
	const target = grantTarget(grant);
	const what = grant.eachOption ? t("spycraft.grants.optionPicked")
		: target ? grantKeyLabel(target) : `${grantKeyLabel(grant.key)} (${t("spycraft.grants.unchosen")})`;
	const breakpoints = parseLevels(grant.levels);
	// A class skill gained at a later Career Level comes then, rather than growing (Reliable, p22).
	const arrives = grantArrives(grant);
	const rises = arrives ? t("spycraft.grants.fromLevel", { level: arrives })
		: breakpoints === EVERY_LEVEL ? t("spycraft.grants.risesEachLevel")
			: breakpoints.length ? t("spycraft.grants.rises", { levels: breakpoints.join("/") }) : "";

	let text = config.keys
		? t(`spycraft.grants.describe.${grant.type}`, { amount: signed(amount), what })
		: t(`spycraft.grants.describe.${grant.type}`, { amount: signed(amount) });
	if (config.limit && grant.text) text = t("spycraft.grants.limited", { text, limit: grant.text });
	return rises ? `${text} (${rises})` : text;
}

/**
 * A feat's or class ability's rule in words (module/rules/feat-rules.js):
 * its own text when it has one, else what it changes and when.
 * @param {object} rule
 * @returns {string}
 */
export function describeRule(rule) {
	const when = Object.entries(rule.when ?? {}).map(([key, value]) => `${t(`spycraft.featRules.when.${key}`)}: ${whenValue(value)}`).join("; ");
	let text;
	switch (rule.kind) {
		case "modifier": {
			const amount = typeof rule.value === "number" ? signed(rule.value) : String(rule.value ?? "");
			const what = rule.roll === "derived" ? t(`spycraft.featRules.derived.${rule.target}`) : t(`spycraft.featRules.rolls.${rule.roll}`);
			const field = rule.field && rule.field !== "bonus" ? ` (${t(`spycraft.featRules.fields.${rule.field}`)})` : "";
			const type = rule.type ? ` ${t(`spycraft.check.types.${rule.type}`)}` : "";
			text = `${what}${field} ${amount}${type}`;
			break;
		}
		case "effect":
			text = t(`spycraft.featRules.effects.${rule.key}`, { value: rule.value ?? "" });
			break;
		default:
			text = rule.text ?? "";
	}
	if (rule.kind !== "note" && rule.text) text = `${rule.text} (${text})`;
	const uses = rule.uses ? t("spycraft.featRules.usesPer", { max: rule.uses.max, per: t(`spycraft.featRules.per.${rule.uses.per}`) }) : "";
	return [text, when && `[${when}]`, uses].filter(Boolean).join(" ");
}

/**
 * A condition's value in words: lists joined, objects as key=value pairs.
 * @param {unknown} value
 * @returns {string}
 */
function whenValue(value) {
	if (Array.isArray(value)) return value.join(", ");
	if (value && typeof value === "object") return Object.entries(value).map(([key, entry]) => `${key}=${whenValue(entry)}`).join(", ");
	return String(value);
}
