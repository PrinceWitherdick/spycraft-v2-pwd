/**
 * The Dramatic Conflict Strategies compendium (p478–493), built from the
 * rules table (module/rules/conflict-strategies.js) rather than the cards'
 * pages, so it needs no extracted text. Each entry's description is a short
 * summary in our own words, made from the row and languages/en.json, and is
 * written again on every run. The cards' own text comes from Import Book.
 */
import { STRATEGIES } from "../../module/rules/conflict-strategies.js";
import { signed } from "../../module/i18n.js";
import { CONFLICT_KEYS, durationMessage } from "../../module/rules/conflicts.js";
import { advantageMessage, advantageMoreMessage, describeTerm } from "../../module/rules/conflict-view.js";
import { settlePlurals } from "../../module/plurals.js";
import { folderDocument, itemDocument, sourceFor } from "./documents.js";
import { slugify } from "./text.js";

export const STRATEGY_PACK = "strategies";

/** The core icon every Strategy card uses. */
export const STRATEGY_ICON = "icons/svg/card-hand.svg";

/**
 * A formatter over a language file, as module/i18n.js's `t` would be.
 * @param {object} lang The parsed languages/en.json.
 * @returns {{format: (key: string, data?: object) => string, has: (key: string) => boolean}}
 */
export function formatter(lang) {
	const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
	const has = (key) => typeof lookup(key) === "string";
	const format = (key, data = {}) => {
		const text = lookup(key);
		if (typeof text !== "string") throw new Error(`No string for ${key}.`);
		// "word(s)" settled by its number, as module/i18n.js does in play.
		return settlePlurals(text, data).replace(/\{(\w+)\}/g, (match, name) => (name in data ? String(data[name]) : match));
	};
	return { format, has };
}

/** Keep a description's markup safe for HTML. */
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * A Strategy described in our own words: who may play it, its modifier, the
 * check it rolls, what it needs, how long the round runs, and what a win
 * offers: each Advantage at one pick, and what each extra pick adds.
 * @param {object} row A STRATEGIES row.
 * @param {object} lang The parsed languages/en.json.
 * @returns {string} HTML.
 */
export function strategySummary(row, lang) {
	const { format, has } = formatter(lang);
	const summary = (key, data) => format(`spycraft.strategy.summary.${key}`, data);
	const conflict = format(`spycraft.conflict.types.${row.conflict}`);
	const sentences = [summary(row.side, { conflict, modifier: signed(row.modifier) })];
	if (row.skill) {
		const [skill, attribute] = row.skill;
		sentences.push(summary("skill", { skill: `${format(`spycraft.skills.${skill}`)} (${format(`spycraft.attributesAbbr.${attribute}`)})` }));
	}
	sentences.push(row.requires.length
		? summary("requires", { requires: row.requires.map((term) => describeTerm(term, format)).join("; ") })
		: summary("free"));
	if (row.time) {
		const duration = durationMessage(row.time);
		sentences.push(summary("time", { time: format(duration.key, duration.data) }));
	}
	if (row.publicity) sentences.push(summary("publicity", { change: signed(row.publicity) }));
	if (row.advantages === "any") {
		sentences.push(summary("any"));
		return `<p>${escape(sentences.join(" "))}</p>`;
	}
	sentences.push(summary("advantages"));
	const items = row.advantages.map((key) => {
		// What one pick comes to, then what each extra pick in the same round adds, from the tracker's own numbers.
		const message = advantageMessage(row.conflict, key, 1, has);
		const more = advantageMoreMessage(row.conflict, key, has);
		const text = [format(message.text, message.data), ...(more ? [format(more.text, more.data)] : [])].join(" ");
		return `<li><strong>${escape(format(message.name))}:</strong> ${escape(text)}</li>`;
	});
	return `<p>${escape(sentences.join(" "))}</p><ul>${items.join("")}</ul>`;
}

/**
 * Every Strategy as a compendium entry, foldered by conflict. A name used in
 * two conflicts (Set Up) gets a document and a file of its own in each.
 * @param {object} lang The parsed languages/en.json.
 * @returns {{file: string, document: object}[]}
 */
export function strategyDocuments(lang) {
	const { format } = formatter(lang);
	const folders = Object.fromEntries(CONFLICT_KEYS.map((type, index) => [
		type, folderDocument(STRATEGY_PACK, format(`spycraft.conflict.types.${type}`), (index + 1) * 100000)
	]));
	const entries = Object.entries(folders).map(([type, folder]) => ({ file: `folder-${type}.json`, document: folder }));
	STRATEGIES.forEach((row, index) => {
		const name = format(`spycraft.conflict.strategies.${row.key}`);
		entries.push({
			file: `${row.conflict}-${slugify(name)}.json`,
			document: itemDocument({
				pack: STRATEGY_PACK,
				name,
				idKey: `${row.conflict}:${row.key}`,
				type: "strategy",
				img: STRATEGY_ICON,
				folder: folders[row.conflict]._id,
				sort: (index + 1) * 100,
				system: { description: strategySummary(row, lang), source: sourceFor(row.page), conflict: row.conflict, key: row.key }
			})
		});
	});
	return entries;
}
