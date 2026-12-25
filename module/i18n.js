/**
 * Small text helpers shared by the sheets, apps and chat cards.
 */

import { settlePlurals } from "./plurals.js";
import { withoutTables } from "./rules/book-tables.js";
import { damageFormulaWords } from "./rules/formula-words.js";
import { KNOWLEDGE_SKILL } from "./rules/knowledge.js";

/**
 * A localized string, formatted when there's data. Its "word(s)" plurals are settled by the numbers it's filled with
 * (module/plurals.js; F-046).
 * @param {string} key  Full key, e.g. "spycraft.check.boost".
 * @param {object} [data]
 * @returns {string}
 */
export const t = (key, data) => {
	if (!data) return game.i18n.localize(key);
	const template = game.i18n.localize(key);
	if (!template.includes("(s)") && !template.includes("dice")) return game.i18n.format(key, data);
	// As core's format fills a string in.
	return settlePlurals(template, data).replace(/\{[^}]+\}/g, (part) => data[part.slice(1, -1)]);
};

/**
 * Options for a select from a list of keys, each labelled under a localization prefix.
 * @param {string[]} keys
 * @param {string} prefix
 * @returns {{value: string, label: string}[]}
 */
export const keyOptions = (keys, prefix) => keys.map((key) => ({ value: key, label: t(`${prefix}.${key}`) }));

/**
 * A check's unit of time for a count of it: one of a unit is said as one ("1 minute"), not "1 minutes" (F-025).
 * @param {number} count
 * @param {string} unit A key of spycraft.check.timeUnits.
 * @returns {string}
 */
export const checkUnitWord = (count, unit) => t(`spycraft.check.${count === 1 && game.i18n.has(`spycraft.check.timeUnitsOne.${unit}`) ? "timeUnitsOne" : "timeUnits"}.${unit}`);

/** The game language's collator, made on first use: game.i18n isn't ready when modules load. */
let collator = null;

/**
 * Compare two strings for sorting, in the game's language.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export const compareText = (a, b) => (collator ??= new Intl.Collator(globalThis.game?.i18n?.lang)).compare(a, b);

/**
 * Compare two things with names for sorting by name, in the game's language.
 * @param {{name: string}} a
 * @param {{name: string}} b
 * @returns {number}
 */
export const byName = (a, b) => compareText(a.name, b.name);

/** How formatWhen writes a moment: `clock` the time of day, `stamp` a date and a time. */
const WHEN_FORMATS = Object.freeze({
	clock: { hour: "2-digit", minute: "2-digit" },
	stamp: { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }
});

/** @type {Record<string, Intl.DateTimeFormat>} Each made on first use, like the collator. */
const whenFormatters = {};

/**
 * A moment as this browser writes it, in the game's language.
 * @param {number} at ms.
 * @param {keyof WHEN_FORMATS} format
 * @returns {string}
 */
export const formatWhen = (at, format) => (whenFormatters[format] ??= new Intl.DateTimeFormat(game.i18n.lang, WHEN_FORMATS[format])).format(at);

/** @type {Record<string, Intl.ListFormat>} Each made on first use, like the date formatters. */
const listFormatters = {};

/**
 * Words joined as a list in the game's language: "Witty and Playboy".
 * @param {string[]} items
 * @param {Intl.ListFormatType} [type] "conjunction" (and), "disjunction" (or) or "unit".
 * @returns {string}
 */
export const formatList = (items, type = "conjunction") => (listFormatters[type] ??= new Intl.ListFormat(game.i18n.lang, { type })).format(items);

/**
 * Localize a message a rules plan returns (module/rules/hits.js), and any messages in its data.
 * @param {{key: string, data?: object}} entry
 * @returns {string}
 */
export function localizeMessage(entry) {
	const data = entry.data && Object.fromEntries(Object.entries(entry.data)
		.map(([key, value]) => [key, value?.key ? localizeMessage(value) : value]));
	return t(entry.key, data);
}

/**
 * Warn this user with a localized string.
 * @param {string} key
 * @param {object} [data]
 */
export const warn = (key, data) => ui.notifications.warn(t(key, data));

/**
 * A damage formula as the cards show it, its halving in words (module/rules/formula-words.js; F-144).
 * @param {string} formula
 * @returns {string}
 */
export const damageWords = (formula) => damageFormulaWords(formula, (kind, { formula: part, fraction }) => t(`spycraft.attack.damageWords.${kind}`, { formula: part, fraction }));

/**
 * "+3", "+0" or "−2".
 * @param {number} value
 * @param {(size: number) => string|number} [format] How to write the size, e.g. `money`.
 */
export const signed = (value, format = (size) => size) => (value < 0 ? `−${format(Math.abs(value))}` : `+${format(value)}`);

/** An amount of money: "$1,000". @param {number} value */
export const money = (value) => `$${value.toLocaleString(game.i18n.lang)}`;

/**
 * A number of some unit of time, "1 day" or "3 days".
 * @param {number} count
 * @param {string} unit A key of TIME_UNITS (module/rules/time.js).
 * @returns {string}
 */
export const unitText = (count, unit) => `${count} ${t(count === 1 ? `spycraft.building.unitOne.${unit}` : `spycraft.time.${unit}`)}`;

/**
 * A skill check's name: "Skill / Check", or "Skill / Untyped".
 * @param {string} skill
 * @param {string|null} check
 * @returns {string}
 */
export function checkTitle(skill, check) {
	// A task-based Knowledge check in a group check has no skill (p101): "Knowledge check / Finding the way".
	if (skill === KNOWLEDGE_SKILL) return `${t("spycraft.check.knowledge")} / ${t(`spycraft.knowledge.kinds.${check || "task"}`)}`;
	return `${t(`spycraft.skills.${skill}`)} / ${check ? t(`spycraft.checks.${check}`) : t("spycraft.check.untyped")}`;
}

/**
 * A skill check's name with its attribute: "Skill / Check (Attr)", or without one when none is given (F-051).
 * @param {string} skill
 * @param {string|null} check
 * @param {string} [attribute]
 * @returns {string}
 */
export const checkLabel = (skill, check, attribute) => (attribute ? `${checkTitle(skill, check)} (${t(`spycraft.attributesAbbr.${attribute}`)})` : checkTitle(skill, check));

/**
 * A skill with its attribute: "Skill (Attr)", or the skill alone when none is given (F-051).
 * @param {string} skill
 * @param {string} [attribute]
 * @returns {string}
 */
export const skillLabel = (skill, attribute) => (attribute ? `${t(`spycraft.skills.${skill}`)} (${t(`spycraft.attributesAbbr.${attribute}`)})` : t(`spycraft.skills.${skill}`));

/**
 * @param {string} key
 * @returns {string} A save's heading, such as "Fortitude Save".
 */
export const saveTitle = (key) => t("spycraft.save.title", { save: t(`spycraft.saves.${key}`) });

/**
 * @param {string} key
 * @returns {string} A campaign quality's name.
 */
export const qualityName = (key) => t(`spycraft.campaign.qualities.${key}.name`);

/**
 * A campaign quality's description: the book's, where the GC imported their copy (module/rules/quality-text.js), our
 * words otherwise.
 * @param {string} key
 * @param {Record<string, string>} [book] The imported descriptions, by quality.
 * @returns {string}
 */
export const qualityText = (key, book = {}) => book[key] || t(`spycraft.campaign.qualities.${key}.text`);

/**
 * A campaign quality's hover hint: its XP, then its description, without a table it carries (a tooltip can't hold one).
 * @param {string} key
 * @param {number} xp
 * @param {Record<string, string>} [book] The imported descriptions, by quality.
 * @returns {string}
 */
export const qualityHint = (key, xp, book) => `${t("spycraft.campaign.xp", { xp: signed(xp) })}. ${withoutTables(qualityText(key, book))}`;

/**
 * A check named by a "skill.check" key, as checkTitle writes it.
 * @param {string} key
 * @returns {string} Empty for no key.
 */
export const checkName = (key) => (key ? checkTitle(...key.split(".")) : "");

/** A DC typed into a form (module/rules/modifiers.js), here for the sheets and apps that read one. */
export { parseDc } from "./rules/modifiers.js";

/**
 * Settle our strings' plurals in templates too (F-076): `{{localize "spycraft.…" count=1}}` goes through t(), so
 * "{count} GC dice" reads "1 GC die" there as in code. Core's own strings, and ours with nothing to fill in, keep
 * core's helper. Called during init.
 */
export function registerLocalizeHelper() {
	const coreLocalize = Handlebars.helpers.localize;
	Handlebars.registerHelper("localize", function localize(key, options) {
		const data = options?.hash;
		if (typeof key === "string" && key.startsWith("spycraft.") && data && Object.keys(data).length) return t(key, data);
		return coreLocalize.call(this, key, options);
	});
}
