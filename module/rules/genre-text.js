/**
 * Each genre's opening paragraph (p411–424), read from the GC's copy of the rulebook by the importer
 * (module/importer/book-text.js) and saved with its text in the Data folder, never in the system (docs/LEGAL.md). The
 * Campaign Qualities window's By genre tab shows it, and our own line where there's no import.
 *
 * Each genre opens with its name as a heading ("Light-Hearted (Comedy)"), then its paragraphs, then its "Campaign
 * Qualities:" lead-in. Only the first paragraph is kept.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { linesToText, normalizeName } from "./book-text.js";
import { GENRES } from "./campaign-qualities.js";

/** The pages the genres are printed on. */
export const GENRE_TEXT_PAGES = Object.freeze({ first: 411, last: 424 });

/** The page each genre starts on, for the window's link to it. */
export const GENRE_PAGES = Object.freeze({
	apocalyptic: 411,
	chopSockey: 412,
	conspiracy: 413,
	espionage: 414,
	horror: 416,
	lightHearted: 418,
	military: 419,
	nearFuture: 420,
	pulp: 421,
	street: 422,
	western: 424
});

/** Each genre's key, by its name reduced as normalizeName reduces the book's ("Light-Hearted (Comedy)" to "lighthearted"). */
const KEYS = new Map(Object.keys(GENRES).map((key) => [key.toLowerCase(), key]));

/**
 * Every genre's first paragraph in the pages' lines, by its key: the lines from its heading to the next heading or
 * lead-in, as paragraphs (linesToText), the first of them.
 * @param {import("./book-text.js").Line[]} lines The pages' lines in reading order (pageLines).
 * @returns {Record<string, string>}
 */
export function readGenreText(lines) {
	const found = {};
	let key = null;
	let body = [];
	const close = () => {
		const text = key && body.length ? linesToText(body).split("\n\n")[0].trim() : "";
		if (text) found[key] = text;
		key = null;
		body = [];
	};
	for (const line of lines) {
		if (line?.heading) {
			close();
			const named = KEYS.get(normalizeName(line.text));
			if (named && !found[named]) key = named;
			continue;
		}
		if (line?.lead) close();
		else if (key) body.push(line);
	}
	close();
	return found;
}
