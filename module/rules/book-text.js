/**
 * Reading the book's own words for compendium entries out of the user's PDF
 * (module/importer/). pdf.js hands over each page as text items in reading
 * order; these pure functions turn them into lines, find where each entry
 * starts (a heading, or a bold "Name:" lead-in), and cut its text off at the
 * next start. Nothing here knows about Foundry, so tests/rules/book-text.test.js
 * holds it to hand-made pages. None of the text it reads is ever committed.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { bookBlocks, mostCommon } from "./book-tables.js";

/** The second printing's page count. */
export const EXPECTED_PAGES = 502;

/**
 * Words that should be on some pages of the right book, as a check before
 * anything is read: table captions, which are mechanics rather than prose.
 */
export const LANDMARKS = Object.freeze([
	{ page: 29, text: "Table 1.3" },
	{ page: 442, text: "Table 7.10" },
	{ page: 459, text: "Table 7.14" }
]);

/**
 * The purchase watermark on every page. It holds the buyer's name and order
 * number, so it is dropped wherever it lands, here and in scripts/extract.js.
 * Table mode can print it with extra spaces, e.g. "( Order  # 123 )".
 */
export const WATERMARK = /\(\s*Order\s*#\s*\d+\s*\)/;

/** Page footers sit below this height, in PDF points from the bottom. */
export const FOOTER_Y = 45;

/** A heading's text is at least this much taller than the page's body text. */
export const HEADING_SCALE = 1.2;

/** How far past the page an entry starts on its end (the next start that ends it) is looked for. */
export const STOP_PAGES = 6;

/** Pages an entry's text runs on to past the page it starts on when nothing within STOP_PAGES ends it. */
export const MAX_EXTRA_PAGES = 2;

/**
 * @typedef {object} TextItem What pdf.js's getTextContent gives for each run of text.
 * @property {string} str
 * @property {boolean} [hasEOL]
 * @property {number[]} transform  [a, b, c, d, x, y]
 * @property {number} height
 * @property {string} fontName
 */

/**
 * @typedef {object} Line
 * @property {string} text
 * @property {number} x
 * @property {number} y
 * @property {boolean} heading    Every piece of it is heading-sized.
 * @property {number} size        Its tallest piece.
 * @property {string|null} lead   A bold "Name:" run it starts with, without the colon.
 * @property {boolean} [bold]     All of it is in one bold font with no colon: a lead-in's first line, when it wraps.
 * @property {boolean} [bullet]   Its lead-in follows a list bullet.
 * @property {{x: number, end: number, text: string}[]|null} [cells] Its runs of words parted by wide gaps, for a table's row (book-tables.js).
 */

/**
 * A name reduced to letters and digits, without a trailing bracketed note,
 * for matching the book's headings (often in small capitals, split into
 * pieces) against compendium names.
 * @param {string} text
 * @returns {string}
 */
export function normalizeName(text) {
	return String(text ?? "")
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/:\s*$/, "")
		.replace(/\s*\([^)]*\)\s*$/, "")
		.toLowerCase()
		.replace(/&/g, "and")
		.replace(/[^a-z0-9]/g, "");
}

/**
 * A page's text items as lines, in reading order, without the watermark or
 * the footer.
 * @param {TextItem[]} items
 * @param {object} [options]
 * @param {number} [options.footerY=FOOTER_Y] Drop text below this height; 0 keeps it all (the strategy cards print to the page's foot).
 * @returns {Line[]}
 */
export function pageLines(items, { footerY = FOOTER_Y } = {}) {
	const kept = withoutWatermark(items.filter((item) => typeof item.str === "string" && (item.transform?.[5] ?? 0) >= footerY));
	// The body font is the one most of the page's letters are set in.
	const fontCounts = new Map();
	for (const item of kept) fontCounts.set(item.fontName, (fontCounts.get(item.fontName) ?? 0) + item.str.trim().length);
	const body = mostCommon(fontCounts);
	const sizeCounts = new Map();
	for (const item of kept) {
		if (item.fontName === body && item.str.trim()) sizeCounts.set(round(item.height), (sizeCounts.get(round(item.height)) ?? 0) + item.str.length);
	}
	const bodySize = mostCommon(sizeCounts) ?? 0;

	const groups = [];
	let current = null;
	for (const item of kept) {
		const y = item.transform[5];
		if (!current || current.closed || Math.abs(y - current.y) > 2) {
			current = { y, items: [], closed: false };
			groups.push(current);
		}
		current.items.push(item);
		if (item.hasEOL) current.closed = true;
	}

	return columnOrder(groups.map(({ y, items: pieces }) => {
		const visible = pieces.filter((item) => item.str.trim());
		const size = Math.max(0, ...visible.map((item) => item.height));
		const heading = visible.length > 0 && bodySize > 0 && visible.every((item) => item.height >= bodySize * HEADING_SCALE);
		const lead = heading ? null : leadIn(pieces, body, bodySize);
		return {
			text: joinPieces(pieces), x: visible[0]?.transform[4] ?? 0, y, heading, size, lead,
			bold: !heading && !lead && boldLine(pieces, body, bodySize),
			bullet: Boolean(lead) && BULLET.test(visible[0].str),
			cells: lineCells(pieces)
		};
	}).filter((line) => line.text.trim()));
}

/** Fewest lines a run is to be a column of its own, not a page's title or a caption. */
const COLUMN_LINES = 5;

/** How far apart two columns' first lines may stand and still both start at the page's top, in points. */
const COLUMN_TOPS = 40;

/**
 * A page's lines with its columns left to right. A few pages hold their right column first (p178, where Battering
 * Blows starts in the right column and goes on over the page, after the left column's feats): a page that's two
 * columns, both from the top, the right one read first, is read the other way. A sidebar read after the columns is a
 * run of its own and keeps its place, so inFlow still finds it.
 * @param {Line[]} lines In the page's own order.
 * @returns {Line[]}
 */
function columnOrder(lines) {
	const runs = [];
	for (const line of lines) {
		const run = runs.at(-1);
		if (run && Math.abs(line.x - run.at(-1).x) <= COLUMN_GAP) run.push(line);
		else runs.push([line]);
	}
	if (runs.length !== 2) return lines;
	const [first, second] = runs;
	const swapped = first.length >= COLUMN_LINES && second.length >= COLUMN_LINES
		&& first[0].x > second[0].x + COLUMN_GAP && Math.abs(first[0].y - second[0].y) <= COLUMN_TOPS;
	return swapped ? [...second, ...first] : lines;
}

/**
 * Items without the watermark. pdf.js may split it over several items (the
 * buyer's name in one, "(Order #…)" in another), so it's matched in the page's
 * text as a whole, and every item on the baseline of a matched piece goes too.
 * @param {TextItem[]} items
 * @returns {TextItem[]}
 */
export function withoutWatermark(items) {
	const global = new RegExp(WATERMARK.source, "g");
	let text = "";
	const offsets = items.map((item) => {
		const start = text.length;
		text += item.str;
		return start;
	});
	const baselines = [];
	for (const match of text.matchAll(global)) {
		const end = match.index + match[0].length;
		items.forEach((item, index) => {
			const start = offsets[index];
			if (start < end && start + item.str.length > match.index) baselines.push(item.transform?.[5] ?? 0);
		});
	}
	if (!baselines.length) return items;
	return items.filter((item) => !baselines.some((y) => Math.abs((item.transform?.[5] ?? 0) - y) <= 2));
}

/** @param {number} value @returns {number} To a tenth. */
const round = (value) => Math.round((value ?? 0) * 10) / 10;

/**
 * Pieces of one line joined; pdf.js gives spaces as pieces of their own.
 * @param {TextItem[]} pieces
 * @returns {string}
 */
const joinPieces = (pieces) => pieces.map((item) => item.str).join("").replace(/\s+/g, " ").trim();

/** How wide a gap between two pieces of a line is, against their height, to part a table's cells rather than words. */
const CELL_GAP = 0.8;

/**
 * A line's cells, where it's a table's row: runs of pieces parted by gaps wider than a word's space (Table 1.8's
 * columns stand 10pt or more apart, p40). Null when pdf.js gave no widths.
 * @param {TextItem[]} pieces
 * @returns {{x: number, end: number, text: string}[]|null}
 */
function lineCells(pieces) {
	const visible = pieces.filter((item) => item.str.trim());
	if (!visible.length || visible.some((item) => typeof item.width !== "number")) return null;
	const cells = [];
	let end = null;
	for (const item of pieces) {
		// A space between words stays with its cell; a gap is measured between the words either side of it.
		if (!item.str.trim()) {
			cells.at(-1)?.pieces.push(item);
			continue;
		}
		const x = item.transform[4];
		if (end === null || x - end > (item.height || 1) * CELL_GAP) cells.push({ x, pieces: [] });
		cells.at(-1).pieces.push(item);
		end = x + item.width;
	}
	return cells.map((cell) => {
		const last = cell.pieces.findLast((item) => item.str.trim());
		return { x: cell.x, end: last.transform[4] + last.width, text: joinPieces(cell.pieces) };
	});
}

/**
 * The bold run a line opens with, when it's a "Name:" lead-in: set in
 * another font from the body at the body's size, and ending in a colon.
 * @param {TextItem[]} pieces
 * @param {string} body
 * @param {number} bodySize
 * @returns {string|null}
 */
function leadIn(pieces, body, bodySize) {
	const run = [];
	let quote = null;
	for (const item of pieces) {
		if (!item.str.trim()) {
			if (run.length) run.push(item);
			continue;
		}
		// A bullet before it is set smaller, in a font of its own.
		if (!run.length && BULLET.test(item.str)) continue;
		// An opening quote is in the body's (“Any Time, Any Place”, p75).
		if (!run.length && !quote && OPEN_QUOTE.test(item.str)) {
			quote = item;
			continue;
		}
		// The run is one font: the words after it may be in a body font variant.
		if (item.fontName === body || Math.abs(item.height - bodySize) > 1 || (run.length && item.fontName !== run[0].fontName)) break;
		run.push(item);
		if (item.str.trim().endsWith(":")) break;
	}
	const text = joinPieces(quote && run.length ? [quote, ...run] : run);
	return text.endsWith(":") && text.length > 1 ? text.slice(0, -1).trim() : null;
}

/** A list bullet on its own. */
const BULLET = /^\s*[•●▪■*–-]\s*$/;

/** An opening quote on its own. */
const OPEN_QUOTE = /^\s*[“"]\s*$/;

/** A line opening with a list bullet. */
const BULLET_START = /^[•●▪■]\s/;

/**
 * Whether a line is all in one font other than the body's, at the body's
 * size, with no colon: the first line of a lead-in too long for one.
 * @param {TextItem[]} pieces
 * @param {string} body
 * @param {number} bodySize
 * @returns {boolean}
 */
function boldLine(pieces, body, bodySize) {
	const visible = pieces.filter((item) => item.str.trim());
	return visible.length > 0
		&& visible.every((item) => item.fontName === visible[0].fontName && item.fontName !== body && Math.abs(item.height - bodySize) <= 1)
		&& !joinPieces(visible).includes(":");
}

/**
 * @typedef {object} Start Where something on a page begins.
 * @property {number} page
 * @property {number} line     Index into the page's lines.
 * @property {"heading"|"lead"} kind
 * @property {number} size
 * @property {string} name     As printed.
 * @property {string} key      normalizeName of it.
 * @property {number} lines    How many lines it takes (a heading may wrap).
 * @property {string} [short]  A wrapped lead-in's words on its own line, without the bold line before.
 * @property {boolean} [sub]   A bulleted lead-in: one of a list inside another entry's text.
 */

/**
 * Every heading and lead-in on a page. Consecutive heading lines of one size
 * are one heading that wrapped; a bold line just above a lead-in is the start
 * of its name.
 * @param {number} page
 * @param {Line[]} lines
 * @returns {Start[]}
 */
export function pageStarts(page, lines) {
	const starts = [];
	for (const [index, line] of lines.entries()) {
		if (line.heading) {
			const previous = starts.at(-1);
			if (previous?.kind === "heading" && previous.line + previous.lines === index && Math.abs(previous.size - line.size) < 0.5) {
				previous.name = `${previous.name} ${line.text}`;
				previous.key = normalizeName(previous.name);
				previous.lines++;
				continue;
			}
			starts.push({ page, line: index, lines: 1, kind: "heading", size: line.size, name: line.text, key: normalizeName(line.text) });
		} else if (line.lead) {
			const above = lines[index - 1];
			// Text set around a picture can start each line a little further left or right.
			// A line that ends a sentence is a note in italics, not a name's first line (p85).
			const wrapped = above?.bold && !/[.!?]$/.test(above.text) && Math.abs(above.x - line.x) <= 24 && above.y - line.y > 0 && above.y - line.y < line.size * 2;
			const name = wrapped ? `${above.text} ${line.lead}` : line.lead;
			starts.push({
				page, line: index, lines: 1, kind: "lead", size: line.size, name, key: normalizeName(name),
				...(wrapped ? { short: line.lead } : {}), ...(line.bullet ? { sub: true } : {})
			});
		}
	}
	return starts;
}

/** How much smaller than a description's text a line is set to be a table's, a sidebar's or a note's, not its own. */
export const SMALLER_THAN_TEXT = 0.3;

/**
 * Each key of a table of entries, by its name reduced as normalizeName reduces the book's ("Black & White" to
 * "blackandwhite").
 * @param {object} entries Keyed by camelCase names.
 * @param {Record<string, string>} [aliases] Printed names that don't reduce to their key's letters, already reduced.
 * @returns {Map<string, string>}
 */
export function keysByName(entries, aliases = {}) {
	return new Map([...Object.keys(entries).map((key) => [key.toLowerCase(), key]), ...Object.entries(aliases)]);
}

/**
 * Gathers descriptions that each run from their opening to the next: the lines pushed while one is open are kept,
 * as paragraphs (linesToText), under its key once the next opens or the reading closes.
 * @param {object} [options]
 * @param {boolean} [options.keepFirst=true] A key read twice keeps its first description; false keeps its last.
 */
export function descriptionCollector({ keepFirst = true } = {}) {
	/** @type {Record<string, string>} */
	const found = {};
	let key = null;
	let body = [];
	const close = () => {
		const text = key && body.length ? linesToText(body).trim() : "";
		if (text && !(keepFirst && found[key])) found[key] = text;
		key = null;
		body = [];
	};
	return {
		found,
		/** @returns {string|null} The key of the description open, if any. */
		get key() {
			return key;
		},
		/**
		 * Close the one open and open another.
		 * @param {string} named Its key.
		 * @param {Line} [line] The line it opens on.
		 * @param {string} [rest] That line's words after the opening, which start the description.
		 */
		open(named, line = null, rest = "") {
			close();
			key = named;
			if (rest) body.push({ ...line, text: rest, lead: null, heading: false, bold: false });
		},
		/** @param {Line} line A line of the one open; none is open, it's passed over. */
		push(line) {
			if (key) body.push(line);
		},
		close
	};
}

/**
 * Lines as paragraphs: a line indented past the one before starts a new
 * paragraph, as does a lead-in; a word broken with a hyphen is joined up.
 * @param {Line[]} lines
 * @returns {string}
 */
export function linesToText(lines) {
	const paragraphs = [];
	let previous = null;
	// A bulleted paragraph's lines after its first hang indented.
	let bulleted = false;
	for (const [index, line] of lines.entries()) {
		const bullet = line.bullet || BULLET_START.test(line.text);
		// At the top of another column or page, a paragraph's first line is indented past the line after it;
		// with no line after it there, a paragraph that ended a sentence is taken to have ended.
		const next = lines[index + 1];
		const jumped = previous && (line.y > previous.y + 30 || Math.abs(line.x - previous.x) > COLUMN_GAP);
		const below = next && next.y < line.y && Math.abs(next.x - line.x) <= COLUMN_GAP;
		const indented = jumped
			? (below ? line.x > next.x + 4 : /[.!?:”"]$/.test(paragraphs.at(-1)))
			: line.x > previous?.x + 4 && !bulleted;
		const newParagraph = !previous || bullet || line.lead || line.heading || previous.heading || indented;
		if (newParagraph) bulleted = bullet;
		if (newParagraph) paragraphs.push(line.text);
		else {
			const last = paragraphs.length - 1;
			paragraphs[last] = /[a-z]-$/.test(paragraphs[last]) && /^[a-z]/.test(line.text)
				? `${paragraphs[last].slice(0, -1)}${line.text}`
				: `${paragraphs[last]} ${line.text}`;
		}
		previous = line;
	}
	return paragraphs.join("\n\n");
}

/**
 * @typedef {object} EntryWanted
 * @property {string} key    Where the text is filed, such as "feats.<id>".
 * @property {string} name
 * @property {number} page   The page the entry cites.
 * @property {string} [type] Its item type; ammunition is described by its kind alone.
 * @property {string[]} [aliases] Other names it may be printed under.
 * @property {string[]} [abilities] A class's ability names, whose own text is found too (abilityTexts).
 */

/**
 * Other names a variant may be described under: without its bracketed notes,
 * the base item before the comma ("Acid, corrosive" is described as "Acid"),
 * and without a closing stage numeral ("Reworked action II" as "Reworked
 * Action I–III"). Ammunition is described by its kind, so a round also goes by
 * the last words of its name, without "ammo" ("40mm smoke" as "Smoke").
 * @param {string} name
 * @param {string} [type]
 * @returns {string[]}
 */
export function nameAliases(name, type) {
	const plain = String(name ?? "").replace(/\s*\([^)]*\)/g, "").trim();
	const base = plain.split(",")[0].trim();
	const aliases = [plain, base, plain.replace(ROMAN_END, ""), base.replace(ROMAN_END, "")];
	if (type === "ammunition") {
		const words = base.replace(/\bammo\b/i, "").trim().split(/\s+/);
		for (let from = 0; from < words.length; from++) aliases.push(words.slice(from).join(" "));
	}
	return [...new Set(aliases)].filter((alias) => alias && alias !== name);
}

/** A stage numeral closing a name: "I", or a range such as "I–III". */
const ROMAN_END = /\s+[IVX]+(?:\s*[–-]\s*[IVX]+)?$/;

/** Words a fuzzy match ignores. */
const STOP_WORDS = new Set(["a", "an", "and", "of", "the", "model", "kit", "upgrade", "ammo"]);

/** Words the book writes more than one way, as one form. */
const WORD_FORMS = new Map([
	["mk", "mark"], ["no", "number"], ["i", "1"], ["ii", "2"], ["iii", "3"], ["iv", "4"], ["v", "5"], ["vi", "6"]
]);

/**
 * A word without a plural ending.
 * @param {string} word
 * @returns {string}
 */
const singular = (word) => {
	if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
	if (word.length > 3 && /[^su]s$/.test(word)) return word.slice(0, -1);
	return word;
};

/**
 * A name's words for a fuzzy match, in order: lower case, singular, with
 * abbreviations spelled one way and a trailing bracketed note and stop words
 * dropped. "Lee-Enfield No. 4 Mk. 1" and "Lee-Enfield Number 4 Mark I (UK)"
 * share their words, and "Glock 17/17L" holds both models' words.
 * @param {string} text
 * @returns {string[]}
 */
export function nameWords(text) {
	const words = String(text ?? "")
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/\s*\([^)]*\)\s*$/, "")
		.toLowerCase()
		.replace(/&/g, "")
		.split(/[^a-z0-9]+/)
		.filter(Boolean)
		.map((word) => WORD_FORMS.get(word) ?? singular(word))
		.filter((word) => !STOP_WORDS.has(word));
	return [...new Set(words)];
}

/**
 * An ability's name as printed, without its stage or note: "Fortunes of War
 * II" is "Fortunes of War", and "Behind the Scenes I (city)" is "Behind the
 * Scenes".
 * @param {string} name
 * @returns {string}
 */
const abilityName = (name) => normalizeName(String(name).replace(/\s*\([^)]*\)\s*$/, "").replace(ROMAN_END, ""));

/**
 * The keys a start can be found by: its name; its bracketed note too, when
 * one of the two is an abbreviation ("High Explosive Anti-Tank (HEAT)",
 * "WP (White Phosphorus)"); its name without a closing stage range
 * ("Precision Upgrade I–III"). A wrapped lead-in is also found by its own
 * line's words.
 * @param {Start} start
 * @returns {string[]}
 */
export function startKeys(start) {
	const names = [start.name, ...(start.short ? [start.short] : [])];
	const keys = [];
	for (const name of names) {
		const bracketed = String(name).match(/^(.*?)\s*\(([^()]*)\)\s*$/);
		keys.push(normalizeName(name), abilityName(name));
		if (bracketed && (ABBREVIATION.test(bracketed[1]) || ABBREVIATION.test(bracketed[2]))) keys.push(normalizeName(bracketed[2]));
	}
	return [...new Set(keys)].filter(Boolean);
}

/**
 * A key in the singular, for a start that names a kind of item in the plural
 * ("Bugs", "Bodies"). Only starts near the cited page are found this way.
 * @param {string} key
 * @returns {string}
 */
export const singularKey = (key) => (key.endsWith("ies") ? `${key.slice(0, -3)}y` : key.replace(/([^s])s$/, "$1"));

/**
 * The models a name with slashes covers, each with the first one's maker:
 * "Bofors AT4/AT4 CS (Sweden)" is "Bofors AT4" and "Bofors AT4 CS".
 * @param {string} name
 * @returns {string[]} Nothing when it has no slash.
 */
export function slashModels(name) {
	const [first, ...others] = String(name ?? "").replace(/\s*\([^)]*\)\s*$/, "").split("/");
	if (!others.length) return [];
	const maker = first.trim().split(/\s+/).slice(0, -1).join(" ");
	return [first.trim(), ...others.map((other) => `${maker} ${other.trim()}`.trim())];
}

/** A short abbreviation in capitals, such as "HEAT" or "APC". */
const ABBREVIATION = /^[A-Z][A-Z0-9-]{1,6}$/;

/** How far a fuzzy match may be from the page an entry cites: gear is described up to about 80 pages after its table. */
const FUZZY_PAGES = Object.freeze({ before: 5, after: 90 });

/** The longest name, in words, a fuzzy match considers; longer "headings" are captions or display text. */
const FUZZY_MAX_WORDS = 8;

/**
 * How far an entry's name is from a start's, in words, or null when they don't
 * match:
 * - the same words: 0;
 * - the entry's words, at least two, all in the start's name ("Glock 17" in
 *   "Glock 17/17L"): the start's extra words;
 * - the start's words, at least two, all in the entry's name, with the
 *   entry's first word or at least three ("Mosin-Nagant M1891" for its sniper
 *   model, but not "Flash-Bang" rounds for a flash/bang grenade): the entry's
 *   extra words;
 * - for a base item's name (before a comma), a start of one word that is its
 *   last, when it has at most three ("Poison" for "Basic poison, fear").
 * @param {string[]} entry From nameWords.
 * @param {string[]} start From nameWords.
 * @param {boolean} [base] Whether the entry's words are its base item's name.
 * @returns {number|null}
 */
export function wordDistance(entry, start, base = false) {
	if (!entry.length || !start.length) return null;
	const inStart = new Set(start);
	const inEntry = new Set(entry);
	// Words in another order are a little further ("Threaded Barrel" is further than "Barrel, Threaded" from "Barrel, extended/threaded").
	const shared = entry.filter((word) => inStart.has(word));
	const order = shared.join() === start.filter((word) => inEntry.has(word)).join() ? 0 : 0.25;
	const entryInStart = shared.length === entry.length;
	if (entryInStart && entry.length === start.length) return order;
	if (entryInStart && entry.length >= 2) return start.length - entry.length + order;
	if (shared.length === start.length && start.length >= 2 && (inStart.has(entry[0]) || start.length >= 3)) return entry.length - start.length + order;
	if (base && start.length === 1 && entry.length <= 3 && entry.at(-1) === start[0]) return entry.length - 0.5;
	return null;
}

/**
 * Whether a start ends the text of an entry that began at another: a lead-in's
 * runs to the next start of any kind but the bulleted lead-ins of its own list,
 * a heading's to the next heading at least as large.
 * @param {Start} from
 * @param {Start} next
 * @returns {boolean}
 */
const ends = (from, next) => {
	if (from.kind === "lead") return from.sub || !next.sub;
	return next.kind === "heading" && next.size >= from.size - 0.5;
};

/**
 * A bulleted lead-in inside a start's text that names a variant's own part:
 * "Medical gear, blood expander" is its list's "Blood Expander".
 * @param {Start[]} starts
 * @param {number} index The start its base item matched.
 * @param {string} name  The entry's name.
 * @returns {number|null}
 */
function listItem(starts, index, name) {
	const tail = nameTail(name);
	if (!tail) return null;
	const from = starts[index];
	for (let next = index + 1; next < starts.length && starts[next].page <= from.page + MAX_EXTRA_PAGES && !ends(from, starts[next]); next++) {
		if (starts[next].sub && namesTail(starts[next], tail)) return next;
	}
	return null;
}

/**
 * A name's part after its first comma, without bracketed notes.
 * @param {string} name
 * @returns {string}
 */
const nameTail = (name) => String(name).replace(/\s*\([^)]*\)/g, "").split(",").slice(1).join(" ").trim();

/**
 * Whether a start is named by a variant's own part, its words in any order
 * ("antibiotic shot" is "Shot, Antibiotic").
 * @param {Start} start
 * @param {string} tail From nameTail.
 * @returns {boolean}
 */
const namesTail = (start, tail) => {
	if (startKeys(start).includes(normalizeName(tail))) return true;
	const words = nameWords(tail);
	const own = nameWords(start.name);
	return words.length > 0 && words.length === own.length && words.every((word) => own.includes(word));
};

/**
 * A bulleted lead-in near a page that names a variant's own part, in the list
 * of a start whose name holds all its base item's words: "Software, probe" is
 * "Probe" in the list under "Computer Software".
 * @param {Start[]} starts
 * @param {string} name
 * @param {number} page
 * @returns {number[]}
 */
function listItemsNear(starts, name, page) {
	const tail = nameTail(name);
	const base = nameWords(String(name).split(",")[0]);
	if (!tail || !base.length) return [];
	const found = [];
	let parent = null;
	for (const [index, start] of starts.entries()) {
		if (!start.sub) {
			parent = start;
			continue;
		}
		if (start.page < page - FUZZY_PAGES.before || start.page > page + FUZZY_PAGES.after || !parent) continue;
		const own = new Set(nameWords(parent.name));
		if (namesTail(start, tail) && base.every((word) => own.has(word))) found.push(index);
	}
	return found;
}

/**
 * Find each entry's text in the book. An entry matches a start whose name is
 * its own or one of its aliases; the one nearest the page it cites wins, pages
 * after it before pages before. With no such start, it matches the start near
 * that page whose words are closest to its own (wordDistance), such as "Glock
 * 17/17L (Austria)" for "Glock 17L, 9mm P" or "Red Dot Sight" for "Sight, red
 * dot". Its text runs to the next start that ends it, across at most two more
 * pages.
 * @param {Map<number, Line[]>} pages Lines by page number.
 * @param {EntryWanted[]} entries
 * @returns {{found: Record<string, {page: number, text: string}>, missing: string[]}}
 */
export function findEntries(pages, entries) {
	const numbers = [...pages.keys()].sort((a, b) => a - b);
	const starts = numbers.flatMap((page) => pageStarts(page, pages.get(page)));
	const bookSize = bookTextSize(pages);
	// Names in the plural and bulleted list items (such as the campaign types' "Transport") are only taken near the cited page.
	const byKey = new Map();
	const nearOnly = new Map();
	const file = (map, key, index) => {
		if (!map.has(key)) map.set(key, []);
		map.get(key).push(index);
	};
	for (const [index, start] of starts.entries()) {
		for (const key of startKeys(start)) {
			file(start.sub ? nearOnly : byKey, key, index);
			if (singularKey(key) !== key) file(nearOnly, singularKey(key), index);
		}
	}
	const words = starts.map((start) => [start.name, ...(start.short ? [start.short] : []), ...slashModels(start.name)]
		.map(nameWords)
		.filter((list) => list.length <= FUZZY_MAX_WORDS));

	const found = {};
	const missing = [];
	for (const entry of entries) {
		const distance = (index) => {
			const gap = starts[index].page - entry.page;
			return gap >= 0 ? gap : -gap + 0.5;
		};
		const near = (index) => starts[index].page >= entry.page - FUZZY_PAGES.before && starts[index].page <= entry.page + FUZZY_PAGES.after;
		// The first name printed anywhere wins, so a variant falls back on its base item only when it has no text of its own.
		const names = [entry.name, ...(entry.aliases ?? nameAliases(entry.name, entry.type))];
		let candidates = [];
		for (const key of names.map(normalizeName).filter(Boolean)) {
			candidates = byKey.get(key) ?? (nearOnly.get(key) ?? []).filter(near);
			if (candidates.length) break;
		}
		if (!candidates.length) {
			const base = entry.name.includes(",") ? normalizeName(entry.name.split(",")[0]) : null;
			const fuzzyNames = names.map((name) => ({ words: nameWords(name), base: normalizeName(name) === base }));
			candidates = fuzzyCandidates(starts, words, fuzzyNames, entry.page);
		}
		if (!candidates.length) candidates = listItemsNear(starts, entry.name, entry.page);
		if (!candidates.length) {
			missing.push(entry.key);
			continue;
		}
		const nearest = candidates.reduce((a, b) => (distance(b) < distance(a) ? b : a));
		const best = listItem(starts, nearest, entry.name) ?? nearest;
		// A heading found by a looser name is a category's ("Computers", "Missile Launchers"): its whole section is shown, the
		// items printed under it included, since the entry is one of them.
		const text = entryText(pages, starts, best, false, bookSize);
		if (!text) {
			missing.push(entry.key);
			continue;
		}
		found[entry.key] = { page: starts[best].page, text };
	}
	const classes = entries.filter((entry) => entry.abilities?.length && found[entry.key]);
	for (const [key, abilities] of Object.entries(abilityTexts(pages, starts, classes))) found[key].abilities = abilities;
	return { found, missing };
}

/** Pages a class's abilities may run on to past its "Core Ability" heading: a core class's take up to 3 (p32–53). */
const CLASS_PAGES = 3;

/** The heading every class's abilities start under. */
const CORE_ABILITY = normalizeName("Core Ability");

/**
 * The lead-ins under each "Core Ability" heading, up to the next one.
 * @param {Start[]} starts
 * @returns {{page: number, leads: number[]}[]}
 */
function coreSections(starts) {
	const sections = [];
	for (const [index, start] of starts.entries()) {
		if (start.key === CORE_ABILITY) sections.push({ page: start.page, leads: [] });
		else if (sections.length && start.kind === "lead" && !start.sub && start.page <= sections.at(-1).page + CLASS_PAGES) sections.at(-1).leads.push(index);
	}
	return sections;
}

/**
 * Each class's abilities in the book's words. A class's abilities are bold
 * lead-ins from its "Core Ability" heading to the next class's; its name and
 * requirements are in a box read after them, so its own heading can't mark
 * where they start. The section near the page a class cites that names the
 * most of its abilities is its own. Where the page's columns are read out of
 * order, a class's last abilities come after the next class's heading
 * (the Intruder's, p41), so an ability missing from its own section is taken
 * from the next, when no other class named it there. A staged ability has a
 * lead-in for each stage ("Fortunes of War I", "Fortunes of War II").
 * @param {Map<number, Line[]>} pages
 * @param {Start[]} starts
 * @param {EntryWanted[]} classes Entries with their ability names.
 * @returns {Record<string, Record<string, {name: string, text: string}[]>>} By entry key, then ability name: each stage's printed name and text, in order.
 */
export function abilityTexts(pages, starts, classes) {
	const sections = coreSections(starts);
	const chosen = classes.map((entry) => {
		const wanted = new Map(entry.abilities.map((name) => [abilityName(name), name]));
		const named = (index) => wanted.has(abilityName(starts[index].name));
		let best = null;
		let most = 0;
		for (const [index, section] of sections.entries()) {
			if (section.page < entry.page - 1 || section.page > entry.page + CLASS_PAGES) continue;
			const count = section.leads.filter(named).length;
			if (count > most) [best, most] = [index, count];
		}
		// With no section of its own, a class has none to spill over from either.
		if (best === null) return { entry, wanted, named, leads: [], next: undefined };
		return { entry, wanted, named, leads: sections[best].leads.filter(named), next: sections[best + 1] };
	});
	const claimed = new Set(chosen.flatMap(({ leads }) => leads));

	const result = {};
	for (const { entry, wanted, named, leads, next } of chosen) {
		const own = new Set(leads.map((index) => abilityName(starts[index].name)));
		const spilled = (next?.leads ?? []).filter((index) => !claimed.has(index) && named(index) && !own.has(abilityName(starts[index].name)));
		const found = {};
		const seen = new Set();
		for (const index of [...leads, ...spilled]) {
			const start = starts[index];
			if (seen.has(start.key)) continue;
			seen.add(start.key);
			const text = entryText(pages, starts, index, true);
			if (text) (found[wanted.get(abilityName(start.name))] ??= []).push({ name: start.name, text });
		}
		result[entry.key] = found;
	}
	return result;
}

/**
 * A text's first sentence and the rest.
 * @param {string} text
 * @returns {[string, string]}
 */
function firstSentence(text) {
	const match = /^(.+?[.!?][”"’]?)\s+(?=[A-Z“"(])/.exec(text);
	return match ? [match[1], text.slice(match[0].length)] : [text, ""];
}

/**
 * A paragraph's lead-in, as the book sets the parts of a feat, Talent or Specialty: one to three capitalized words and
 * a colon ("Benefit:", "Special Note:", "Bonus Feat:"), with no number, so "At Level 4: …" isn't one.
 */
const LEAD_IN = /^([A-Z][a-z]+(?: [A-Z][a-z]+){0,2}):\s+(?=\S)/;

/**
 * A class ability's book text laid out for a sheet. Most abilities open with
 * a sentence on what the ability is like ("You're at home in armor."), which
 * becomes the flavor; one that opens with its rules ("At Level 4, you gain a
 * +1 bonus…") has none, and such an opening always has a number in it. Each
 * paragraph follows, a stage after the first under its printed name, and one
 * that opens on a bold lead-in ("Prerequisites:", "Benefit:", "Special
 * Note:") under that, so a sheet can set it in bold. A table after the text (module/rules/book-tables.js) is a
 * paragraph of its own, kept as its rows.
 * @param {{name: string, text: string}[]} stages As abilityTexts finds them.
 * @returns {{flavor: string, paragraphs: {label: string, text: string, table?: object}[]}}
 */
export function abilityLayout(stages) {
	let flavor = "";
	const paragraphs = [];
	for (const [index, stage] of (stages ?? []).entries()) {
		const blocks = bookBlocks(stage.text);
		const tables = blocks.filter((block) => block.table);
		const parts = blocks.filter((block) => !block.table).map((block) => block.text.replace(/\s+/g, " ").trim()).filter(Boolean);
		// A feat that opens on its Prerequisites has no flavor: "Prerequisites: Weapon Focus." isn't one.
		if (index === 0 && parts.length && !LEAD_IN.test(parts[0])) {
			const [first, rest] = firstSentence(parts[0]);
			if (!/\d/.test(first) && (rest || parts.length > 1)) {
				flavor = first;
				if (rest) parts[0] = rest;
				else parts.shift();
			}
		}
		for (const [part, text] of parts.entries()) {
			const lead = LEAD_IN.exec(text);
			if (index > 0 && part === 0) paragraphs.push({ label: stage.name, text });
			else if (lead) paragraphs.push({ label: lead[1], text: text.slice(lead[0].length) });
			else paragraphs.push({ label: "", text });
		}
		for (const { table } of tables) paragraphs.push({ label: "", text: "", table });
	}
	return { flavor, paragraphs };
}

/**
 * The starts near a page whose words are closest to any of an entry's names.
 * @param {Start[]} starts
 * @param {string[][][]} words Each start's names' words.
 * @param {{words: string[], base: boolean}[]} names The entry's names' words; which is its base item's name.
 * @param {number} page        The page the entry cites.
 * @returns {number[]} Start indexes, all equally close.
 */
function fuzzyCandidates(starts, words, names, page) {
	let closest = Infinity;
	let candidates = [];
	for (const [index, start] of starts.entries()) {
		if (start.page < page - FUZZY_PAGES.before || start.page > page + FUZZY_PAGES.after) continue;
		for (const own of words[index]) {
			for (const name of names) {
				// A base item's name doesn't match another variant of it ("Stun gun" in "Stun Gun, Melee").
				if (name.base && start.name.includes(",")) continue;
				const apart = wordDistance(name.words, own, name.base);
				if (apart === null || apart > closest) continue;
				if (apart < closest) candidates = [];
				closest = apart;
				if (!candidates.includes(index)) candidates.push(index);
			}
		}
	}
	return candidates;
}

/**
 * The text from one start to whatever ends it.
 * @param {Map<number, Line[]>} pages
 * @param {Start[]} starts In page and line order.
 * @param {number} index
 * @param {boolean} [flow]  Keep to the text's own column flow (inFlow).
 * @param {number|null} [bookSize] The book's text size (bookTextSize), for an entry not read in flow.
 * @returns {string}
 */
function entryText(pages, starts, index, flow = false, bookSize = null) {
	const from = starts[index];
	/** Headings passed over: a diagram's title, not the text's end. */
	const passed = [];
	const isPassed = (page, line) => passed.some((start) => start.page === page && line >= start.line && line < start.line + start.lines);
	/** @param {Start|undefined} stop @returns {Line[]} The text's lines up to the stop, or the fallback's pages. */
	const read = (stop) => {
		const lines = [];
		for (let page = from.page; page <= (stop ? stop.page : from.page + MAX_EXTRA_PAGES); page++) {
			const onPage = pages.get(page);
			if (!onPage) break;
			// A heading's text starts on the line after it; a lead-in's own line carries its first words.
			const first = page === from.page ? from.line + (from.kind === "heading" ? from.lines : 0) : 0;
			// A wrapped lead-in's name starts on the line above it.
			const last = stop && stop.page === page ? stop.line - (stop.short ? 1 : 0) : onPage.length;
			for (let line = first; line < last; line++) {
				if (!isPassed(page, line)) lines.push(flow ? { ...onPage[line], page } : onPage[line]);
			}
			if (stop && stop.page === page) break;
		}
		return flow ? inFlow(lines, from.size) : withoutSmaller(lines, bookSize);
	};
	/** @param {Start} start @returns {boolean} Whether a start is read after the columns: it stands above the line before it. */
	const afterColumns = (start) => {
		const onPage = pages.get(start.page) ?? [];
		return start.line > 0 && onPage[start.line].y > onPage[start.line - 1].y;
	};
	// The text runs whole to whatever ends it, however long; with nothing ending it near, to the fallback's pages. A
	// heading larger than the entry's that falls mid-sentence, read after the columns (it stands above the line before
	// it), is a diagram's title (the Chase feats' tree, p193, before Crew Dog's text goes on over the page), so it's
	// passed over.
	let stop;
	let lines = [];
	for (const next of starts.slice(index + 1)) {
		if (next.page > from.page + STOP_PAGES) break;
		if (!ends(from, next)) continue;
		lines = read(next);
		const words = lines.filter((line) => line.text).at(-1)?.text ?? "";
		if (from.kind === "heading" && next.kind === "heading" && next.size > from.size + 1 && words && !SENTENCE_END.test(words) && afterColumns(next)) {
			passed.push(next);
			continue;
		}
		stop = next;
		break;
	}
	if (!stop) lines = read(undefined);
	if (from.kind === "lead" && lines.length) {
		lines[0] = { ...lines[0], text: lines[0].text.slice(lines[0].text.indexOf(":") + 1).trim(), lead: null };
	}
	return linesToText(lines.filter((line) => line.text));
}

/**
 * An entry's lines without a table's or a sidebar's, set smaller than its text (a class's level table, p40), and
 * without a feat tree's labels. Its first line is at its text's size. The rows read as broken prose, and their numbers
 * are in the packs.
 * @param {Line[]} lines
 * @param {number|null} [bookSize] The book's text size (bookTextSize).
 * @returns {Line[]}
 */
function withoutSmaller(lines, bookSize) {
	const text = lines.filter((line) => !line.heading && line.text);
	// Its first line is the text's own, at its size; a feat tree read after it (p183) can outnumber its lines. But a
	// first line off the book's text size, a sub-title over the text or a table's row under its heading, is passed over
	// for the first at the book's size, when more of the entry's words are set in that.
	let size = text[0]?.size;
	if (size !== undefined && bookSize && Math.abs(size - bookSize) > 0.4) {
		const atBook = text.find((line) => Math.abs(line.size - bookSize) <= 0.4);
		const letters = (at) => text.filter((line) => Math.abs(line.size - at) <= 0.4).reduce((sum, line) => sum + line.text.length, 0);
		if (atBook && letters(atBook.size) > letters(size)) size = atBook.size;
	}
	return lines.filter((line) => line.heading || (!(size && line.size < size - 0.4) && !treeLabel(line)));
}

/**
 * The book's text size: the size most of its words are set in.
 * @param {Map<number, Line[]>} pages
 * @returns {number|null}
 */
function bookTextSize(pages) {
	const counts = new Map();
	for (const lines of pages.values()) {
		for (const line of lines) if (!line.heading) counts.set(round(line.size), (counts.get(round(line.size)) ?? 0) + line.text.length);
	}
	return mostCommon(counts);
}

/**
 * Whether a line is a feat tree's label: a feat's name set in capitals, at the text's own size, in the diagram read
 * after the columns it sits beside (the Chase feats' tree, p193). The text's own lines have small letters.
 * @param {Line} line
 * @returns {boolean}
 */
const treeLabel = (line) => !line.lead && /[A-Z]{3}/.test(line.text) && !/[a-z]/.test(line.text);

/** How a sentence, or a paragraph that's a list's or a heading's, ends. */
const SENTENCE_END = /[.!?:;)\]”"’]$/;

/**
 * Lines of running text, without what's printed among them: a table's lines
 * are set smaller, and are dropped; a sidebar is read after the columns it
 * sits beside, back at the top of an earlier column on the same page, so the
 * rest of its page is dropped (the Brawler's table and the Pointman's sidebar,
 * p67 and p43). Text that breaks off mid-sentence there goes on on the next
 * page (p43); text that ends a sentence there ends with it, so a next page that
 * opens on something else isn't taken.
 * @param {(Line & {page: number})[]} lines
 * @param {number} size The text's size.
 * @returns {Line[]}
 */
function inFlow(lines, size) {
	const kept = [];
	let skipping = null;
	for (const line of lines) {
		if (line.page === skipping) continue;
		skipping = null;
		if (line.size < size - 0.4) continue;
		const previous = kept.at(-1);
		if (previous && line.page === previous.page && line.x < previous.x - COLUMN_GAP && line.y > previous.y) {
			if (SENTENCE_END.test(previous.text)) break;
			skipping = line.page;
			continue;
		}
		kept.push(line);
	}
	return kept;
}

/** Far enough left of the line before, in points, that a line is in an earlier column (they're about 240 apart). */
const COLUMN_GAP = 120;

/**
 * Whether the landmark captions are where they should be.
 * @param {Map<number, Line[]>} pages At least the LANDMARKS pages.
 * @returns {number[]} The landmark pages that don't match.
 */
export function missingLandmarks(pages, landmarks = LANDMARKS) {
	return landmarks.filter(({ page, text }) => !(pages.get(page) ?? []).some((line) => line.text.includes(text))).map(({ page }) => page);
}

/**
 * The page a `system.source` cites, e.g. "Spycraft 2.0 Rulebook p174".
 * @param {string} source
 * @returns {number|null}
 */
export function sourcePage(source) {
	const match = String(source ?? "").match(/\bp(\d+)/);
	return match ? Number(match[1]) : null;
}

/**
 * Every page number from a range's first to its last, both included.
 * @param {{first: number, last: number}} range
 * @returns {number[]}
 */
export const pageRange = ({ first, last }) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

/**
 * The lines read from some pages, in page order; a page that wasn't read adds none.
 * @param {Map<number, Line[]>} pages
 * @param {number[]|{first: number, last: number}} range Page numbers, or a range of them.
 * @returns {Line[]}
 */
export const linesIn = (pages, range) => (Array.isArray(range) ? range : pageRange(range)).flatMap((number) => pages.get(number) ?? []);

/*
 * Pictures. Most of the book's are frames behind tables and sidebars, or
 * scenes that aren't about any one entry; the pictures of weapons on the
 * weapon tables have no caption to say which weapon they are. What can be
 * tied to an entry is a class's portrait: each core class has a card with its
 * name on it on its opening pages (p32–53), and each expert class a small
 * portrait beside its requirements (p67–86).
 */

/** Packs whose entries get a picture. */
export const ART_PACKS = Object.freeze(["classes"]);

/**
 * A class portrait's size as placed on the page, in points: the expert
 * classes' are about 110 wide, the core classes' cards about 250. Height over
 * width; an expert class's requirements box beside its portrait is a picture
 * too, but narrower and flatter.
 */
export const PORTRAIT = Object.freeze({ minWidth: 90, maxWidth: 300, minAspect: 0.95, maxAspect: 1.9 });

/**
 * @typedef {object} PaintedImage
 * @property {string|null} key    pdf.js's id for it; images shared between pages start "g_".
 * @property {number} width       In the image's own pixels.
 * @property {number} height
 * @property {number[]} box       Where it lands on the page: [left, bottom, right, top] in points.
 * @property {number[]} matrix    The transform carrying its unit square onto the page: [a, b, c, d, e, f].
 * @property {object} [inline]    An inline image's pixels.
 */

/**
 * Multiply two PDF transformation matrices.
 * @param {number[]} m
 * @param {number[]} n
 * @returns {number[]}
 */
const multiply = (m, n) => [
	m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
	m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
	m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
];

/**
 * Every picture a page paints, in drawing order, with where it lands, from
 * pdf.js's operator list (the transforms are followed through saves,
 * restores and forms).
 * @param {number[]} fnArray From `page.getOperatorList()`.
 * @param {any[]} argsArray
 * @param {object} OPS pdf.js's operator codes.
 * @returns {PaintedImage[]}
 */
export function paintedImages(fnArray, argsArray, OPS) {
	let matrix = [1, 0, 0, 1, 0, 0];
	const saved = [];
	const images = [];
	for (const [index, fn] of fnArray.entries()) {
		const args = argsArray[index];
		if (fn === OPS.save) saved.push(matrix);
		else if (fn === OPS.restore) matrix = saved.pop() ?? matrix;
		else if (fn === OPS.transform) matrix = multiply(matrix, args);
		else if (fn === OPS.paintFormXObjectBegin) {
			saved.push(matrix);
			if (args?.[0]) matrix = multiply(matrix, args[0]);
		} else if (fn === OPS.paintFormXObjectEnd) matrix = saved.pop() ?? matrix;
		else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
			const inline = fn === OPS.paintInlineImageXObject;
			// An image fills the unit square, carried onto the page by the current matrix.
			const xs = [0, matrix[0], matrix[2], matrix[0] + matrix[2]].map((x) => x + matrix[4]);
			const ys = [0, matrix[1], matrix[3], matrix[1] + matrix[3]].map((y) => y + matrix[5]);
			images.push({
				key: inline ? null : args[0],
				width: inline ? args[0].width : args[1],
				height: inline ? args[0].height : args[2],
				box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
				matrix: [...matrix],
				...(inline ? { inline: args[0] } : {})
			});
		}
	}
	return images;
}

/** How far a picture's shape on the page may differ from its pixels' (as a ratio) before it's redrawn to the page's. */
const PLACED_STRETCH = 0.02;

/** The least tilt (radians) off a quarter turn that's taken out of a picture's placing. */
const PLACED_TILT = Math.PI / 360;

/**
 * How to draw a lifted picture as the page shows it. Some of the book's art is stored mirrored, squashed or on its
 * side, and the page's transform undoes that as it paints it: infiltration's (p380), seduction's (p390) and the
 * Grunt's portrait (p73) are stored about 2.8 times too wide and mirrored. Those are drawn as the page shows them. A
 * tilt that isn't a quarter turn is the page's layout, not the picture (the pistol's, p256, is set at 39°), so it's left
 * out and the picture stays upright. A picture placed upright at its own shape needs nothing, so it's saved pixel for
 * pixel.
 * @param {PaintedImage} image
 * @returns {{width: number, height: number, transform: number[]}|null} The canvas to draw it on, and the transform
 *   (for a canvas's setTransform) carrying its pixels there; null when its pixels already stand as the page shows them.
 *   The finer of its two axes keeps its pixels, so nothing is lost.
 */
export function placedDrawing({ width, height, matrix }) {
	if (!matrix || !width || !height) return null;
	let [a, b, c, d] = matrix;
	const quarter = Math.PI / 2;
	const angle = Math.atan2(b, a);
	const tilt = angle - Math.round(angle / quarter) * quarter;
	if (Math.abs(tilt) >= PLACED_TILT) {
		const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
		[a, b, c, d] = [a * cos + b * sin, b * cos - a * sin, c * cos + d * sin, d * cos - c * sin];
	}
	// What the turning, and the book's rounded matrices, leave of a zero (the pistol's keeps a 0.01pt shear).
	const tiny = 0.005 * Math.max(Math.hypot(a, b), Math.hypot(c, d));
	[a, b, c, d] = [a, b, c, d].map((n) => (Math.abs(n) < tiny ? 0 : n));
	const upright = b === 0 && c === 0 && a > 0 && d > 0;
	if (upright && Math.abs((a / width) / (d / height) - 1) <= PLACED_STRETCH) return null;
	// Points per pixel along the picture's finer axis.
	const scale = Math.min(Math.hypot(a, b) / width, Math.hypot(c, d) / height);
	if (!(scale > 0)) return null;
	const xs = [0, a, c, a + c];
	const ys = [0, b, d, b + d];
	const left = Math.min(...xs);
	const top = Math.max(...ys);
	// Pixel (x, y) is at (x / width, 1 - y / height) of the unit square, which [a, b, c, d] carries onto the page (y
	// up); the canvas runs from the placed square's top left, y down, `scale` points to its pixel.
	return {
		width: Math.max(1, Math.round((Math.max(...xs) - left) / scale)),
		height: Math.max(1, Math.round((top - Math.min(...ys)) / scale)),
		transform: [a / (width * scale), -b / (width * scale), -c / (height * scale), d / (height * scale), (c - left) / scale, (top - d) / scale]
	};
}

/**
 * Whether a picture is shaped like a class portrait: one page's own (not a
 * frame shared between pages), about as tall as wide or taller, and of a
 * portrait's size. Tables' and sidebars' frames are wider or much flatter.
 * @param {PaintedImage} image
 * @returns {boolean}
 */
export function isPortrait(image) {
	if (!image.key || image.key.startsWith("g_")) return false;
	const [width, height] = placedSize(image);
	const aspect = height / width;
	return width >= PORTRAIT.minWidth && width <= PORTRAIT.maxWidth && aspect >= PORTRAIT.minAspect && aspect <= PORTRAIT.maxAspect;
}

/**
 * @param {PaintedImage} image
 * @returns {number[]} Its width and height on the page, in points.
 */
const placedSize = ({ box }) => [box[2] - box[0], box[3] - box[1]];

/**
 * A class's portrait: the largest portrait-shaped picture on the page it
 * cites, or else the page after (a core class's card can face its opening
 * page).
 * @param {(page: number) => PaintedImage[]} imagesOn
 * @param {number} page
 * @returns {{page: number, image: PaintedImage}|null}
 */
export function portraitFor(imagesOn, page) {
	for (const onPage of [page, page + 1]) {
		const portraits = (imagesOn(onPage) ?? []).filter(isPortrait);
		if (!portraits.length) continue;
		const area = (image) => placedSize(image)[0] * placedSize(image)[1];
		const image = portraits.reduce((a, b) => (area(b) > area(a) ? b : a));
		return { page: onPage, image };
	}
	return null;
}

/** pdf.js's pixel layouts (its ImageKind). */
const IMAGE_KIND = Object.freeze({ GRAYSCALE_1BPP: 1, RGB_24BPP: 2, RGBA_32BPP: 3 });

/**
 * Pixels ready for `ImageData`, keeping any transparency. pdf.js hands back
 * RGBA for images with a soft mask and RGB for the rest (as
 * mythic-bastionland-pwd/module/rules/book-art.js reads them).
 * @param {{width: number, height: number, data: Uint8ClampedArray, kind?: number}} image
 * @returns {Uint8ClampedArray|null} Null for a layout this can't read.
 */
export function rgbaPixels({ width, height, data, kind }) {
	const count = width * height;
	if (!data || !count) return null;
	const resolved = kind ?? (data.length === count * 4 ? IMAGE_KIND.RGBA_32BPP : IMAGE_KIND.RGB_24BPP);
	if (resolved === IMAGE_KIND.RGBA_32BPP && data.length === count * 4) return new Uint8ClampedArray(data);
	if (resolved !== IMAGE_KIND.RGB_24BPP || data.length !== count * 3) return null;
	const out = new Uint8ClampedArray(count * 4);
	for (let pixel = 0; pixel < count; pixel++) {
		out[pixel * 4] = data[pixel * 3];
		out[pixel * 4 + 1] = data[pixel * 3 + 1];
		out[pixel * 4 + 2] = data[pixel * 3 + 2];
		out[pixel * 4 + 3] = 255;
	}
	return out;
}

/*
 * The record sheet's logo, for the agent sheet's header. The record sheet
 * (p501, printed p499) is drawn, not a picture, so the importer draws this
 * corner of the page rather than lifting a picture out of it.
 */

/** Where the logo is: the page, and the box in points from the top left: [left, top, width, height]. */
export const RECORD_LOGO = Object.freeze({ page: 501, box: Object.freeze([445, 11, 113, 61]), scale: 4 });

/** A channel at least this light counts as the page's paper. */
const PAPER = 200;

/**
 * Clear the paper around a drawing: every light pixel reachable from the
 * edge without crossing ink turns transparent, the palest wholly. Light
 * pixels the ink encloses, like the white inside a letter, are kept.
 * @param {Uint8ClampedArray} pixels  RGBA, changed in place.
 * @param {number} width
 * @param {number} height
 * @returns {Uint8ClampedArray} The same pixels.
 */
export function clearPaper(pixels, width, height) {
	const lightness = (index) => Math.min(pixels[index * 4], pixels[index * 4 + 1], pixels[index * 4 + 2]);
	const seen = new Uint8Array(width * height);
	const stack = [];
	const visit = (x, y) => {
		if (x < 0 || y < 0 || x >= width || y >= height) return;
		const index = y * width + x;
		if (seen[index] || lightness(index) < PAPER) return;
		seen[index] = 1;
		stack.push(index);
	};
	for (let x = 0; x < width; x++) {
		visit(x, 0);
		visit(x, height - 1);
	}
	for (let y = 0; y < height; y++) {
		visit(0, y);
		visit(width - 1, y);
	}
	while (stack.length) {
		const index = stack.pop();
		// Paper fades out entirely; the lightest of the ink's soft edge fades in step with how pale it is.
		const alpha = Math.round((255 - lightness(index)) * (255 / (255 - PAPER)));
		pixels[index * 4 + 3] = Math.min(pixels[index * 4 + 3], alpha < 40 ? 0 : alpha);
		const x = index % width;
		const y = (index - x) / width;
		visit(x + 1, y);
		visit(x - 1, y);
		visit(x, y + 1);
		visit(x, y - 1);
	}
	return pixels;
}
