import { ATTRIBUTES, GRANT_TYPES, INSIGHT_TARGETS, PROFICIENCIES, SKILLS } from "../config.js";
import { signed, t } from "../i18n.js";
import { EVERY_LEVEL, OPEN_KEYS, extremeChoices, grantArrives, grantKeys, grantTarget, parseLevels, scaledValue, tieTarget } from "../rules/grants.js";
import { formulaWords, isFormula, keyWords } from "../rules/formula-words.js";
import { ORIGIN_PICK_KINDS, originPickSlots, originPickValues } from "../rules/origin-options.js";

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
	if (PROFICIENCIES.includes(key)) return t(`spycraft.proficiencies.${key}`);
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
 * On an agent, the attributes each of an item's "lowest" and "highest" grants may land on (grants.js extremeChoices),
 * from the scores the item's stage reads (the agent's `tieScores`): a Talent's the bought ones, a Specialty's after the
 * Talent, a feat's or class's after both (p19, p27, p210). Empty off an agent.
 * @param {Actor|null} actor
 * @param {string} type The item's type.
 * @param {object[]} grants The item's.
 * @returns {Map<number, string[]>}
 */
export function attributeTiesOn(actor, type, grants) {
	if (actor?.type !== "agent") return new Map();
	const stage = type === "talent" || type === "specialty" ? type : "feat";
	const scores = actor.system.tieScores?.[stage]
		?? Object.fromEntries(ATTRIBUTES.map((key) => [key, actor.system.attributes?.[key]?.base ?? 10]));
	return extremeChoices(grants, scores);
}

/**
 * A grant in a few words, at a Career Level, e.g. "+2 Reflex saves (insight;
 * rises at 4/8/12/16/20)".
 * @param {object} grant
 * @param {number} careerLevel
 * @param {object} [options]
 * @param {string[]} [options.ties] For a "lowest" or "highest" attribute on an agent, the attributes tied for it
 *   (attributeTiesOn): the grant names the one it lands on, or those it may while the tie is the player's to settle.
 * @returns {string}
 */
export function describeGrant(grant, careerLevel, { ties } = {}) {
	const config = GRANT_TYPES[grant.type] ?? {};
	// A feat a class ability names for one of its options, such as CSI's Advanced Skill Mastery (Examiner) (p72).
	if (config.text && grant.featOption) return `${grant.text} (${grant.featOption.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())})`;
	// A note that asks for a name gives the answer, or says it's still to give (Clergyman's religion, p23; F-333).
	if (config.text && grant.asks) {
		const answer = String(grant.choice ?? "").trim();
		return answer ? t("spycraft.grants.answered", { text: grant.text, answer }) : `${grant.text} (${t("spycraft.grants.unchosen")})`;
	}
	if (config.text) return grant.text || t(`spycraft.grants.types.${grant.type}`);

	// A proficiency an origin names, and a focus it names or limits, such as Science (Economy) (p20–28; M112).
	if (config.named && grant.key) return t(`spycraft.grants.describe.${grant.type}Named`, { what: grantKeyLabel(grant.key) });
	if (config.limitInto === "focusLimits" && grant.text && grant.key && grant.key !== "any") {
		return t("spycraft.grants.describe.focusNamed", { what: grantKeyLabel(grant.key), limit: grant.text });
	}

	const amount = scaledValue({ value: grant.value, levels: grant.levels }, careerLevel);
	// A "lowest" or "highest" lands where the scores say, the stored choice counting only within a tie (p19).
	const tied = Array.isArray(ties) && ties.length > 1 && !ties.includes(grant.choice);
	// "Any" for a pool is no choice to make (Disciplined's focus or forte, p21; F-303).
	const pool = config.anyPool && grant.key === "any";
	const target = pool ? null : Array.isArray(ties) ? (tied ? null : tieTarget(ties, grant.choice)) : grantTarget(grant);
	const what = grant.eachOption ? t("spycraft.grants.optionPicked")
		: pool ? t("spycraft.grants.anyPool")
		: target ? grantKeyLabel(target)
			: tied ? t("spycraft.grants.tied", { which: grantKeyLabel(grant.key), names: ties.map(grantKeyLabel).join(", ") })
				// One that takes another's choice names it once that's made (Gifted's one skill, p22).
				: grant.sameAs > 0 ? t("spycraft.grants.sameChoice")
					: `${grantKeyLabel(grant.key)} (${t("spycraft.grants.unchosen")})`;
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
	const when = Object.entries(rule.when ?? {}).map(([key, value]) => whenWords(key, value)).join("; ");
	let text;
	switch (rule.kind) {
		case "modifier": {
			const amount = typeof rule.value === "number" ? signed(rule.value) : signedWords(rule.value);
			const what = rule.roll === "derived" ? t(`spycraft.featRules.derived.${rule.target}`) : t(`spycraft.featRules.rolls.${rule.roll}`);
			const field = rule.field && rule.field !== "bonus" ? ` (${t(`spycraft.featRules.fields.${rule.field}`)})` : "";
			const type = rule.type ? ` ${t(`spycraft.check.types.${rule.type}`)}` : "";
			text = `${what}${field} ${amount}${type}`;
			break;
		}
		case "effect":
			text = t(`spycraft.featRules.effects.${rule.key}`, { value: isFormula(rule.value) ? ruleFormulaWords(rule.value).text : rule.value ?? "" });
			break;
		default:
			text = rule.text ?? "";
	}
	if (rule.kind !== "note" && rule.text) text = `${rule.text} (${text})`;
	const uses = rule.uses ? t("spycraft.featRules.usesPer", { max: rule.uses.max, per: t(`spycraft.featRules.per.${rule.uses.per}`) }) : "";
	return [text, when && `[${when}]`, uses].filter(Boolean).join(" ");
}

/** Where a condition's values are named, by the condition (module/rules/feat-rules.js `when`). */
const WHEN_VALUE_LABELS = {
	skill: "spycraft.skills",
	attribute: "spycraft.attributes",
	check: "spycraft.checks",
	conflict: "spycraft.conflict.types",
	role: "spycraft.conflict.roles",
	save: "spycraft.saves",
	gearKind: "spycraft.gearKinds",
	gearCategory: "spycraft.gearCategories",
	withFeat: "spycraft.featTrees",
	withoutFeat: "spycraft.featTrees"
};

/**
 * A localized name when there is one, else the key in words.
 * @param {string} prefix
 * @param {string} key
 * @returns {string}
 */
const named = (prefix, key) => (prefix && game.i18n.has(`${prefix}.${key}`) ? t(`${prefix}.${key}`) : keyWords(key));

/**
 * A condition in words, "conflict: Manhunt": a switch that's on is just its name, one that's off "not" it.
 * @param {string} key
 * @param {unknown} value
 * @returns {string}
 */
function whenWords(key, value) {
	const label = named("spycraft.featRules.when", key);
	if (value === true) return label;
	if (value === false) return t("spycraft.featRules.whenNot", { what: label });
	return `${label}: ${whenValue(value, WHEN_VALUE_LABELS[key])}`;
}

/**
 * A condition's value in words: lists joined, objects as "key value" pairs, keys named where the system names them.
 * @param {unknown} value
 * @param {string} [prefix] Where its values are named.
 * @returns {string}
 */
function whenValue(value, prefix) {
	if (Array.isArray(value)) return value.map((entry) => whenValue(entry, prefix)).join(", ");
	if (value && typeof value === "object") return Object.entries(value).map(([key, entry]) => `${keyWords(key)} ${whenValue(entry)}`).join(", ");
	if (typeof value === "string") return isFormula(value) ? ruleFormulaWords(value).text : named(prefix, value);
	return String(value);
}

/**
 * What a formula's @reference stands for, such as "Investigation ranks" for "ranks.investigation".
 * @param {string} path
 * @returns {string}
 */
function referenceWords(path) {
	const [head, tail] = path.split(".");
	const words = "spycraft.featRules.formula";
	switch (tail && head) {
		case "ranks":
			return tail.startsWith("@") ? t(`${words}.chosenRanks`) : t(`${words}.ranks`, { skill: named("spycraft.skills", tail) });
		case "mod":
			return t(`${words}.mod`, { attribute: named("spycraft.attributes", tail) });
		case "featCount":
			return t(`${words}.featCount`, { tree: named("spycraft.featTrees", tail) });
		case "base":
			return t(`${words}.base`, { save: named("spycraft.saves", tail) });
		case "markValue":
			return t(`${words}.markValue`);
		default: {
			const key = tail ? `${head}${tail[0].toUpperCase()}${tail.slice(1)}` : head;
			return named(`${words}.refs`, key);
		}
	}
}

/**
 * A rule's formula in words (module/rules/formula-words.js).
 * @param {string} formula
 * @returns {{text: string, simple: boolean}}
 */
function ruleFormulaWords(formula) {
	const words = "spycraft.featRules.formula";
	return formulaWords(formula, (kind, data) => (kind === "ref" ? referenceWords(data.path) : t(`${words}.${kind}`, data)));
}

/**
 * A modifier's amount when it isn't a plain number: "+Wisdom modifier", "+(Investigation ranks ÷ 5, rounded down, up
 * to 5)", or plain words as they are.
 * @param {unknown} value
 * @returns {string}
 */
function signedWords(value) {
	if (!isFormula(value)) return String(value ?? "");
	const { text, simple } = ruleFormulaWords(value);
	if (!simple) return `+(${text})`;
	return text.startsWith("−") ? text : `+${text}`;
}

/**
 * An origin's option picks as selects show them (Test Subject's NPC qualities, p27; M112): one slot each pick it offers,
 * with every option, those the other slots took left out, and the option's own pick where it asks one (camouflaged's
 * terrain).
 * @param {{options?: object[], optionCount?: number, picks?: object[]}} system An origin's.
 * @returns {{slot: number, number: number, option: string, pick: string, options: {value: string, label: string}[], pickOptions: {value: string, label: string}[]}[]}
 */
export function originPickContext(system) {
	const slots = originPickSlots(system);
	return slots.map(({ option, pick }, slot) => {
		const taken = new Set(slots.filter((_, other) => other !== slot).map((entry) => entry.option).filter(Boolean));
		const chosen = (system.options ?? []).find((entry) => entry.key === option);
		const kind = chosen?.picks?.count > 0 ? chosen.picks.kind : "";
		return {
			slot,
			number: slot + 1,
			option,
			pick,
			options: (system.options ?? []).filter((entry) => !taken.has(entry.key)).map((entry) => ({ value: entry.key, label: entry.label })),
			pickOptions: kind ? originPickValues(kind).map((value) => ({ value, label: t(ORIGIN_PICK_KINDS[kind].label(value)) })) : []
		};
	});
}

/**
 * A Talent's or Specialty's options picked in words, each with its own pick, for its row on the agent's sheet (Test
 * Subject's NPC qualities, p27; F-155).
 * @param {object} system The origin's system data.
 * @returns {string} "" with none picked.
 */
export function originChosenLabel(system) {
	return originPickContext(system).filter((slot) => slot.option).map((slot) => {
		const label = (system.options ?? []).find((entry) => entry.key === slot.option)?.label || slot.option;
		const pick = slot.pick ? slot.pickOptions.find((entry) => entry.value === slot.pick)?.label ?? slot.pick : "";
		return pick ? `${label} (${pick})` : label;
	}).join(", ");
}
