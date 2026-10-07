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
import { CONFLICT_KEYS } from "./conflicts.js";

/** The pages the cards are printed on. */
export const STRATEGY_CARD_PAGES = Object.freeze({ first: 478, last: 493 });

/** How far a card reaches either side of the centre of its foot, in points. */
export const CARD_HALF_WIDTH = 90;

/** How far a card reaches above its foot, in points. */
export const CARD_HEIGHT = 240;

/** Text at least this tall is a card's name or foot; its body is set at 5–7 points. */
export const CARD_NAME_HEIGHT = 9;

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
