/**
 * The NPC qualities' own descriptions (p448–453), read from the GC's copy of the rulebook by the importer
 * (module/importer/book-text.js) and saved with its text in the Data folder, never in the system (docs/LEGAL.md). The
 * NPC sheets show each as its quality's hover hint, and our own wording where there's no import.
 *
 * Each description opens with its name and its cost in brackets, then a colon: "Name (+3 XP): …" or
 * "Name (+2 XP — animals only, 'trained'): …". A long bracket wraps, so the name starts on the line above the colon's.
 * A description runs to the next one. A table set among them (Tables 7.12 and 7.13), its caption, rows and notes set
 * smaller, is skipped, and a description it sits inside goes on after it.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { linesToText, normalizeName } from "./book-text.js";
import { NPC_QUALITIES } from "./npc-qualities.js";

/** The pages the descriptions are printed on. */
export const NPC_QUALITY_TEXT_PAGES = Object.freeze({ first: 448, last: 453 });

/** A description's opening: its name, then its cost in brackets, then a colon. */
const HEAD = /^(.+?)\s*\(([^()]*)\):\s*/;

/** A name whose bracket wraps to the next line: its name, then a bracket left open. */
const OPENED = /^(.+?)\s*\([^()]*$/;

/** The rest of a wrapped bracket: no bracket opened before it closes, then a colon. */
const CLOSED = /^[^()]*\):\s*/;

/** How much smaller than a description's text a line is set to be a table's or a note's, not the description's. */
const SMALLER = 0.3;

/** Printed names that don't reduce to their key's letters. */
const ALIASES = Object.freeze({ alternateidentityform: "alternateIdentity" });

/** Each quality's key, by its name reduced as normalizeName reduces the book's ("Low-Light Vision" to "lowlightvision"). */
const KEYS = new Map([...Object.keys(NPC_QUALITIES).map((key) => [key.toLowerCase(), key]), ...Object.entries(ALIASES)]);

/** @param {string} name As printed. @returns {string|undefined} Its quality's key. */
const keyOf = (name) => KEYS.get(normalizeName(name));

/**
 * Every NPC quality's description in the pages' lines, by its key. The name and brackets are left off; paragraphs are
 * kept, a blank line between them (linesToText).
 * @param {import("./book-text.js").Line[]} lines The pages' lines in reading order (pageLines).
 * @returns {Record<string, string>}
 */
export function readNpcQualityText(lines) {
	const found = {};
	let key = null;
	let size = 0;
	let body = [];
	const close = () => {
		const text = key && body.length ? linesToText(body).trim() : "";
		if (text && !found[key]) found[key] = text;
		key = null;
		body = [];
	};
	const open = (named, line, rest) => {
		close();
		key = named;
		size = Number(line.size) || 0;
		if (rest) body.push({ ...line, text: rest, lead: null, heading: false, bold: false });
	};
	// How much of the next line is a wrapped bracket's end, to be left off.
	let cut = 0;
	for (const [index, read] of lines.entries()) {
		const line = cut ? { ...read, text: String(read.text).slice(cut).trim(), lead: null } : read;
		cut = 0;
		const text = String(line?.text ?? "");
		// A table's caption, rows and notes, set smaller than the description (Table 7.12, p451).
		if (size && Number(line.size) && line.size < size - SMALLER) continue;
		const head = text.match(HEAD);
		const named = head && keyOf(head[1]);
		if (named) {
			open(named, line, text.slice(head[0].length).trim());
			continue;
		}
		// A name whose bracket closes on the next line ("Seek on Command (… animals only,", then "'trained'): …").
		const opened = text.match(OPENED);
		const wrapped = opened && keyOf(opened[1]);
		const closing = wrapped && String(lines[index + 1]?.text ?? "").match(CLOSED);
		if (closing) {
			open(wrapped, line, "");
			cut = closing[0].length;
			continue;
		}
		if (key && text) body.push(line);
	}
	close();
	return found;
}
