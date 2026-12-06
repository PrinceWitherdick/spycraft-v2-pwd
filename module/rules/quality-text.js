/**
 * The campaign qualities' own descriptions (p408–410), read from the GC's copy of the rulebook by the importer
 * (module/importer/book-text.js) and saved with its text in the Data folder, never in the system (docs/LEGAL.md). The
 * Campaign Qualities window shows them, and our own wording where there's no import.
 *
 * Each description opens with its name and its XP in brackets, then a colon: "Name (Seasons Only: +0 XP): …" or
 * "Name (+25 XP, 1 GC Action Die): …". It runs to the next one. A table set among them (Table 7.4, by Historical), its
 * caption or its rows and note in smaller type, is skipped, and a description it sits inside goes on after it.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { linesToText, normalizeName } from "./book-text.js";
import { CAMPAIGN_QUALITIES } from "./campaign-qualities.js";

/** The pages the descriptions are printed on. */
export const QUALITY_TEXT_PAGES = Object.freeze({ first: 408, last: 410 });

/** A description's opening: its name, then its XP and any price in brackets, then a colon. */
const HEAD = /^(.+?)\s*\(([^()]*\bXP\b[^()]*)\):\s*/;

/** A table's caption. */
const TABLE = /^Table \d+\.\d+\b/;

/** How much smaller than a description's text a line is set to be a table's or a note's, not the description's. */
const SMALLER = 0.3;

/** Each quality's key, by its name reduced as normalizeName reduces the book's ("Black & White" to "blackandwhite"). */
const KEYS = new Map(Object.keys(CAMPAIGN_QUALITIES).map((key) => [key.toLowerCase(), key]));

/**
 * Every quality's description in the pages' lines, by its key. The name and brackets are left off; paragraphs are
 * kept, a blank line between them (linesToText).
 * @param {import("./book-text.js").Line[]} lines The pages' lines in reading order (pageLines).
 * @returns {Record<string, string>}
 */
export function readQualityText(lines) {
	const found = {};
	let key = null;
	let size = 0;
	let body = [];
	const close = () => {
		const text = key && body.length ? linesToText(body).trim() : "";
		if (text) found[key] = text;
		key = null;
		body = [];
	};
	for (const line of lines) {
		const text = String(line?.text ?? "");
		const head = text.match(HEAD);
		const named = head && KEYS.get(normalizeName(head[1]));
		if (named) {
			close();
			key = named;
			size = Number(line.size) || 0;
			const rest = text.slice(head[0].length).trim();
			if (rest) body.push({ ...line, text: rest, lead: null, heading: false });
			continue;
		}
		// A table's caption, or its rows and footnote, set smaller than the description (Table 7.4 by Historical): skipped,
		// and the description goes on after it.
		if (TABLE.test(text) || (size && Number(line.size) && line.size < size - SMALLER)) continue;
		if (key) body.push(line);
	}
	close();
	return found;
}
