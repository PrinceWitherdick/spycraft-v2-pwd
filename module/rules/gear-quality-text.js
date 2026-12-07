/**
 * The weapon and vehicle qualities' own descriptions (vehicles p294–297, weapons p303–304), read from the GC's copy of
 * the rulebook by the importer (module/importer/book-text.js) and saved with its text in the Data folder, never in the
 * system (docs/LEGAL.md). The sheets show each as its quality tag's hover hint (module/sheets/quality-tags.js), and our
 * own wording where there's no import.
 *
 * Each description opens with its name and its code in brackets, then a colon: "Name (ABC): …" (a supplement's
 * "Two-Round Burst (2RB):" too). It runs to the next
 * one, or to a heading (the vehicle descriptions after the list, p297; the blunt weapons', p304). Lines set smaller
 * (a sidebar's or a table's) are skipped, and a description they sit inside goes on after them.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { linesToText } from "./book-text.js";

/** The pages each list is printed on. */
export const GEAR_QUALITY_TEXT_PAGES = Object.freeze({
	weapons: Object.freeze({ first: 303, last: 304 }),
	vehicles: Object.freeze({ first: 294, last: 297 })
});

/** A description's opening: its name, then its code in brackets, then a colon. */
const HEAD = /^(.+?)\s*\(([A-Z0-9]{2,4})\):\s*/;

/** How much smaller than a description's text a line is set to be a sidebar's or a table's, not the description's. */
const SMALLER = 0.3;

/**
 * Every quality's description in the pages' lines, by its code. The name and brackets are left off; paragraphs are
 * kept, a blank line between them (linesToText).
 * @param {import("./book-text.js").Line[]} lines The pages' lines in reading order (pageLines).
 * @param {Iterable<string>} codes The list's codes (WEAPON_QUALITIES' or VEHICLE_QUALITIES' keys).
 * @returns {Record<string, string>}
 */
export function readGearQualityText(lines, codes) {
	const known = new Set(codes);
	const found = {};
	let code = null;
	let size = 0;
	let body = [];
	const close = () => {
		const text = code && body.length ? linesToText(body).trim() : "";
		if (text && !found[code]) found[code] = text;
		code = null;
		body = [];
	};
	for (const line of lines) {
		const text = String(line?.text ?? "");
		if (line?.heading) {
			close();
			continue;
		}
		const head = text.match(HEAD);
		if (head && known.has(head[2])) {
			close();
			code = head[2];
			size = Number(line.size) || 0;
			const rest = text.slice(head[0].length).trim();
			if (rest) body.push({ ...line, text: rest, lead: null, heading: false, bold: false });
			continue;
		}
		if (size && Number(line.size) && line.size < size - SMALLER) continue;
		if (code && text) body.push(line);
	}
	close();
	return found;
}
