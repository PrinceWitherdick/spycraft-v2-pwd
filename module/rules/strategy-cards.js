/**
 * The Dramatic Conflict strategy cards (p478–493) for the importer: each
 * card's own text, read from pdf.js's text items. Pure, with no Foundry
 * globals, and tested with made-up pages.
 *
 * The cards sit in a grid, up to three across and three down, so reading a
 * page top to bottom runs side-by-side cards together. Each card is found
 * instead by the conflict's name printed at its foot: the card is centred
 * above it, its name is the tall text at its top, and the rest is its body.
 */
import { linesToText, normalizeName, pageLines, withoutWatermark } from "./book-text.js";
import { ADVANTAGES, CONFLICT_KEYS } from "./conflicts.js";

/** The pages the cards are printed on. */
export const STRATEGY_CARD_PAGES = Object.freeze({ first: 478, last: 493 });

/** How far a card reaches either side of the centre of its foot, in points. */
export const CARD_HALF_WIDTH = 90;

/** How far a card reaches above its foot, in points. */
export const CARD_HEIGHT = 240;

/** Text at least this tall is a card's name or foot; its body is set at 5–7 points. */
export const CARD_NAME_HEIGHT = 9;

/** Every Advantage's name, as normalizeName writes it. */
const ADVANTAGE_NAMES = new Set(ADVANTAGES.map(normalizeName));

/** Anything this tall is decoration across the page, not a card's. */
const DECORATION_HEIGHT = 30;

/**
 * @typedef {object} StrategyCard
 * @property {number} page
 * @property {string} name     As printed.
 * @property {string} key      normalizeName of it.
 * @property {string} conflict A CONFLICT_KEYS key, from the card's foot.
 * @property {string} text     Its description and Advantages, as paragraphs.
 */

const xOf = (item) => item.transform?.[4] ?? 0;
const yOf = (item) => item.transform?.[5] ?? 0;
const visible = (item) => typeof item.str === "string" && item.str.trim() !== "";

/** Pieces closer than this, on one baseline, are one word: small capitals come in a piece per run of case. */
const PIECE_GAP = 4;

/**
 * The page's tall text (names and feet) as runs of touching pieces.
 * @param {import("./book-text.js").TextItem[]} items
 * @returns {{items: object[], text: string, x: number, y: number, width: number}[]}
 */
function tallRuns(items) {
	// Pieces of one line can sit a hair off its baseline, so lines are gathered first, then read left to right.
	const lines = [];
	for (const item of items.filter((entry) => visible(entry) && entry.height >= CARD_NAME_HEIGHT).sort((x, y) => yOf(y) - yOf(x))) {
		const line = lines.find((entry) => Math.abs(entry.y - yOf(item)) <= 1.5);
		if (line) line.items.push(item);
		else lines.push({ y: yOf(item), items: [item] });
	}
	const runs = [];
	for (const line of lines) {
		let run = null;
		for (const item of line.items.sort((x, y) => xOf(x) - xOf(y))) {
			const last = run?.items.at(-1);
			if (run && xOf(item) - (xOf(last) + (last.width ?? 0)) < PIECE_GAP) run.items.push(item);
			else runs.push(run = { y: line.y, items: [item] });
		}
	}
	return runs.map((run) => {
		const last = run.items.at(-1);
		const x = xOf(run.items[0]);
		return { ...run, x, width: xOf(last) + (last.width ?? 0) - x, text: run.items.map((item) => item.str).join("") };
	});
}

/**
 * The cards on one page.
 * @param {number} page
 * @param {import("./book-text.js").TextItem[]} items
 * @returns {StrategyCard[]}
 */
export function readStrategyCards(page, items) {
	const kept = withoutWatermark(items.filter((item) => typeof item.str === "string" && (item.height ?? 0) < DECORATION_HEIGHT));
	const feet = tallRuns(kept).filter((run) => CONFLICT_KEYS.includes(normalizeName(run.text)));
	const footPieces = new Set(feet.flatMap((foot) => foot.items));
	const cards = feet.map((foot) => {
		const centre = foot.x + foot.width / 2;
		const bottom = foot.y;
		const inside = kept.filter((item) => !footPieces.has(item)
			&& xOf(item) >= centre - CARD_HALF_WIDTH && xOf(item) < centre + CARD_HALF_WIDTH
			&& yOf(item) > bottom + 1 && yOf(item) <= bottom + CARD_HEIGHT);
		const name = tallRuns(inside).map((run) => run.text).join(" ").replace(/\s+/g, " ").trim();
		const lines = pageLines(inside.filter((item) => item.height < CARD_NAME_HEIGHT), { footerY: 0 });
		// The card's header (side, requirements and modifier) ends at its modifier; our data shows those.
		const header = lines.slice(0, 8).findIndex((line) => /modifier/i.test(line.text));
		return { page, name, key: normalizeName(name), conflict: normalizeName(foot.text), text: linesToText(lines.slice(header + 1)), bottom, centre };
	});
	return cards.filter((card) => card.key)
		.sort((x, y) => y.bottom - x.bottom || x.centre - y.centre)
		.map(({ bottom: _bottom, centre: _centre, ...card }) => card);
}

/**
 * Match the cards to the compendium's entries: by name, preferring a card of
 * the entry's own conflict, then the nearest page. Each card is used once, so
 * a name printed in two conflicts (Set Up) finds both.
 * @param {StrategyCard[]} cards
 * @param {{key: string, name: string, page: number, conflict?: string}[]} entries
 * @returns {{found: Record<string, {page: number, text: string}>, missing: string[]}}
 */
export function matchStrategyCards(cards, entries) {
	const used = new Set();
	const found = {};
	const missing = [];
	for (const entry of entries) {
		const key = normalizeName(entry.name);
		const rank = (card) => (card.conflict === entry.conflict ? 0 : 1000) + Math.abs(card.page - entry.page);
		const best = cards.map((card, index) => ({ card, index }))
			.filter(({ card, index }) => !used.has(index) && card.key === key)
			.sort((x, y) => rank(x.card) - rank(y.card))[0];
		if (!best) {
			missing.push(entry.key);
			continue;
		}
		used.add(best.index);
		found[entry.key] = { page: best.card.page, text: best.card.text };
	}
	return { found, missing };
}

/**
 * A card's own words, as the import read them: an Advantage's text may run to several paragraphs.
 * @typedef {object} CardWords
 * @property {string} special The Special line, without its label.
 * @property {string} flavor
 * @property {Record<string, string>} advantages Each Advantage's text, by key.
 * @property {string} ability A class ability's Strategy's text, in place of Advantages.
 * @property {string} others What's printed among the Advantages under one the Strategy doesn't offer (Fluster's card,
 *   against Table 6.5), its lead-in kept: shown after them.
 */

/** Where a card's Advantages start: the word alone, or closing the flavor's last line. */
const ADVANTAGES_START = /(?:^|\s)Advantages(?=\n\n|$)/;

/** What a paragraph under an Advantage the Strategy doesn't offer belongs to. */
const OTHER = Symbol("other");

/** An Advantage's lead-in, with the table's footnote marks. */
const LEAD_IN = /^([A-Z][A-Za-z ]*?)[\s†‡∆*]*:\s*/;

/**
 * A card's imported text in its parts.
 * @param {string} text readStrategyCards' text.
 * @param {string[]|"any"} advantages The Strategy's Advantage keys, or "any" for a class ability's.
 * @returns {CardWords}
 */
export function cardParts(text, advantages) {
	const words = { special: "", flavor: "", advantages: {}, ability: "", others: "" };
	const start = ADVANTAGES_START.exec(text ?? "");
	if (!start) return words;
	// The head's lines may have been read as paragraphs of their own, so they're run together; Special is one sentence.
	const head = text.slice(0, start.index).replace(/\s+/g, " ").trim();
	const special = /^Special:\s*(.*?[.!?])(?:\s+|$)(.*)$/.exec(head);
	words.special = special?.[1] ?? "";
	words.flavor = special ? special[2] : head;
	// The times sign's glyph reads as a yen sign.
	const paragraphs = text.slice(start.index + start[0].length).replace(/(\d) ¥ /g, "$1 × ").split(/\n\n+/).map((part) => part.trim()).filter(Boolean);
	if (advantages === "any") return { ...words, ability: paragraphs.join("\n\n") };
	const keys = new Map(advantages.map((key) => [normalizeName(key), key]));
	let current = "";
	const others = [];
	for (const paragraph of paragraphs) {
		const lead = LEAD_IN.exec(paragraph);
		const key = lead && keys.get(normalizeName(lead[1]));
		// A lead-in the Strategy doesn't offer starts what's shown apart, after the Advantages (Fluster's card, against
		// Table 6.5).
		if (key || (lead && ADVANTAGE_NAMES.has(normalizeName(lead[1])))) current = key ?? OTHER;
		if (key) words.advantages[key] = paragraph.slice(lead[0].length);
		else if (current === OTHER) others.push(paragraph);
		else if (current) words.advantages[current] += `\n\n${paragraph}`;
	}
	return { ...words, others: others.join("\n\n") };
}

/**
 * Every imported card's words. A text cut short in print is completed from another of its conflict's cards that has
 * the same Advantage in full.
 * @param {{conflict: string, key: string, advantages: string[]|"any", text: string}[]} cards
 * @returns {Map<string, CardWords>} By "conflict.key".
 */
export function cardWords(cards) {
	const read = cards.map(({ conflict, key, advantages, text }) => ({ conflict, key, words: cardParts(text, advantages) }));
	const texts = {};
	for (const { conflict, words } of read) {
		for (const [key, text] of Object.entries(words.advantages)) (texts[`${conflict}.${key}`] ??= new Set()).add(text);
	}
	for (const { conflict, words } of read) {
		for (const [key, text] of Object.entries(words.advantages)) {
			const whole = /[.!?)”]$/.test(text) ? null : [...texts[`${conflict}.${key}`]].find((other) => other !== text && other.startsWith(text));
			if (whole) words.advantages[key] = whole;
		}
	}
	return new Map(read.map(({ conflict, key, words }) => [`${conflict}.${key}`, words]));
}

/**
 * A text's paragraphs, each with whether it's a bulleted one.
 * @param {string} text
 * @returns {{text: string, bullet: boolean}[]}
 */
export function cardParagraphs(text) {
	return text.split(/\n\n+/).filter(Boolean).map((part) => ({ text: part.replace(/^•\s*/, ""), bullet: part.startsWith("•") }));
}
