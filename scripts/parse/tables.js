/**
 * A generic reader for tables in xpdf's table mode (`npm run extract --
 * --table`), written for the gear pick tables (Chapter 4, PDF p228–277).
 * Table mode keeps each printed row on one line, with cells separated by two
 * or more spaces (or a tab) and every empty cell printed as "—". Columns keep
 * their horizontal position, which this reader learns from the rows that
 * split cleanly and uses for the rows that don't.
 *
 * A table is split into sections ("Caliber I", "Calibers III–V",
 * "Reputation/Net Worth Only", or group headings the caller names), rows and
 * footnotes. Wrapped rows are joined:
 * - a line holding only the start of a row (its name, maybe a cell or two)
 *   leads into the row below it;
 * - a line of cells continuing the row above (a name, qualities or ammunition
 *   running onto another line) is appended to it;
 * - a line whose name starts with "+" is a sub-row of the row above.
 * Everything here is a pure function over page text.
 */

import { WATERMARK } from "../extract.js";

/**
 * Footnote marks the tables print after names and in cells: *, **, †, ††,
 * ∆, ∆∆, Ω, ΩΩ and ◊. The book's Ω is the ohm sign (U+2126) and its ∆ the
 * increment sign (U+2206); the Greek letters are accepted too.
 */
const MARK = "\\*{1,2}|\\u2020{1,2}|[\\u2206\\u0394]{1,2}|[\\u2126\\u03A9]{1,2}|\\u25CA";
const MARKS = new RegExp(MARK, "g");
const MARK_CHARACTERS = /[*†∆ΔΩΩ◊]+/g;
/** A mark as the footnotes list it: the ohm sign and increment sign become Ω and ∆. */
const canonicalMark = (mark) => mark.replace(/Δ/g, "∆").replace(/Ω/g, "Ω");

/** A table's title line. Real titles point at the item descriptions; a footnote mentioning a table doesn't. */
const TITLE = /^Table\s+(\d+\.\d+)\s*:\s*(.*\(\s*descriptions.*)$/i;
const SECTION = /^(?:Calibers?\s+([IVX]+)(?:\s*[–-]\s*([IVX]+))?(?:\s+Continued)?|(Reputation\/Net Worth Only))$/i;
const FOOTNOTE = new RegExp(`^(${MARK})\\s+(.*)$`);
const CONTINUED = /^Continued\s+on\s+page\s+\d+$/i;
/** Notes printed between a table's rows and its footnotes, which are skipped. */
const NOTE = /^(?:Special Note:|For details,|For more information|N\/A = )/;

const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5 };

/**
 * A cell's text without footnote marks or doubled spaces.
 * @param {string} text
 * @returns {string}
 */
export function stripMarks(text) {
	return String(text ?? "").replace(MARK_CHARACTERS, "").replace(/\s+/g, " ").trim();
}

/**
 * The footnote marks in a cell, e.g. ["**"] for "Bicycle, mountain**".
 * @param {string} text
 * @returns {string[]}
 */
export function marksOf(text) {
	return [...String(text ?? "").matchAll(MARKS)].map(([mark]) => canonicalMark(mark));
}

const SOFT_HYPHEN = new RegExp("\\u00AD", "g");
const NO_BREAK_SPACE = new RegExp("\\u00A0", "g");

/** A line as printed, with soft hyphens dropped and trailing space trimmed. Tabs count as one column. */
function cleanLine(raw) {
	return raw.replace(SOFT_HYPHEN, "").replace(NO_BREAK_SPACE, " ").replace(/\s+$/, "");
}

/**
 * Split a line into cells: runs of text separated by two or more spaces or
 * a tab. Each keeps the column it starts at.
 * @param {string} line
 * @returns {{text: string, start: number}[]}
 */
export function splitCells(line) {
	return [...line.matchAll(/[^\s]+(?: [^\s]+)*/g)].map((match) => ({ text: match[0], start: match.index }));
}

/**
 * A line with `[find, replace]` fixes applied in turn.
 * @param {string} line
 * @param {[RegExp, string|Function][]} [fixes=[]]
 * @returns {string}
 */
const applyFixes = (line, fixes = []) => fixes.reduce((text, [find, replace]) => text.replace(find, replace), line);

/**
 * The header's cells, with a book's fixes applied (BookTables.headerFixes) and
 * a cell that runs several known column labels together ("Wgt Upg Comp Year",
 * printed a single space apart) split into one cell per label.
 * @param {string} line
 * @param {object|null} book A BookTables config, or null for the rulebook.
 * @returns {{text: string, start: number}[]}
 */
function headerCells(line, book) {
	const fixed = applyFixes(line, book?.headerFixes);
	const cells = splitCells(fixed).map((cell) => ({ ...cell, text: stripMarks(cell.text) }));
	if (!book?.labels) return cells;
	return cells.flatMap((cell) => {
		const lower = cell.text.toLowerCase();
		if (book.labels.has(lower)) return [cell];
		const words = cell.text.split(" ");
		if (words.length < 2 || !words.every((word) => book.labels.has(word.toLowerCase()))) return [cell];
		let start = cell.start;
		return words.map((word) => {
			const piece = { text: word, start };
			start += word.length + 1;
			return piece;
		});
	});
}

/**
 * Cut pages of table-mode text into table segments: one per table per page,
 * each with its header row and the lines under it. A header is the first
 * line under the title with at least `minHeader` cells, which passes over
 * the one-word headings some tables print above their columns.
 *
 * The rulebook's tables are titled "Table 4.36: … (descriptions: See page
 * 303)". A supplement's (`book`, a BookTables config from gear.js) are titled
 * "Table 1: Weapons", and get ids of its prefix and the number ("RH.1"); one
 * without titles (`untitled`) starts a segment at each header line whose first
 * cell is a column label it names, and the segment's id is the kind that
 * label stands for ("TMR.weapons"). A running head printed on a line
 * (`noise`) is dropped first.
 * @param {{page: number, text: string}[]} pages
 * @param {object} [options]
 * @param {number} [options.minHeader=5]
 * @param {object|null} [options.book=null]
 * @returns {{id: string, title: string, page: number, header: {text: string, start: number}[], lines: {raw: string, text: string}[]}[]}
 */
export function tableSegments(pages, { minHeader = 5, book = null } = {}) {
	const segments = [];
	const title = book?.title ?? TITLE;
	for (const { page, text } of pages) {
		let current = null;
		for (const raw of String(text).split(/\r?\n/)) {
			let line = cleanLine(raw);
			if (book?.noise) line = line.replace(book.noise, "");
			const trimmed = line.trim();
			// extract.js strips the purchase watermark; skip any line that still carries it. A supplement's page number
			// is a bare number at the page's foot (`pageNumbers`).
			if (!trimmed || WATERMARK.test(trimmed) || (book?.pageNumbers && /^\d{1,3}$/.test(trimmed))) continue;
			const titled = title.exec(trimmed.replace(/\s+/g, " "));
			if (titled) {
				current = { id: book ? `${book.prefix}.${titled[1]}` : titled[1], title: (titled[2] ?? "").trim(), page, header: null, lines: [] };
				segments.push(current);
				continue;
			}
			if (book?.untitled) {
				const cells = headerCells(line, book);
				const kind = cells.length >= minHeader ? book.untitled[cells[0].text.toLowerCase()] : null;
				if (kind) {
					current = { id: `${book.prefix}.${kind}`, title: "", page, header: cells, lines: [] };
					segments.push(current);
					continue;
				}
			}
			if (!current) continue;
			if (!current.header) {
				const cells = headerCells(line, book);
				if (cells.length >= minHeader) current.header = cells;
				continue;
			}
			current.lines.push({ raw: line, text: trimmed });
		}
	}
	return segments.filter((segment) => segment.header);
}

const median = (values) => {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor((sorted.length - 1) / 2)];
};

/**
 * Where each column starts and ends on a segment: the median start and end
 * of each cell in the lines that split into exactly as many cells as the
 * header has, or the header's own position for a column no such line fills.
 * Ends matter for right-aligned columns such as prices.
 * @param {{text: string, start: number}[]} header
 * @param {string[]} lines Raw lines.
 * @returns {{start: number, end: number}[]}
 */
export function columnPositions(header, lines) {
	const samples = header.map(() => ({ starts: [], ends: [] }));
	for (const line of lines) {
		const cells = splitCells(line);
		if (cells.length !== header.length) continue;
		cells.forEach((cell, index) => {
			samples[index].starts.push(cell.start);
			samples[index].ends.push(cell.start + cell.text.length);
		});
	}
	return samples.map(({ starts, ends }, index) => (starts.length
		? { start: median(starts), end: median(ends) }
		: { start: header[index].start, end: header[index].start + header[index].text.length }));
}

/**
 * How far a cell sits from a column, by its start or, a little less
 * readily, its end: most columns are left-aligned, a few right-aligned.
 */
function distance(piece, column) {
	const end = piece.start + piece.text.length;
	return Math.min(Math.abs(piece.start - column.start), Math.abs(end - column.end) + 2);
}

/**
 * The columns a line's cells line up with best, keeping them in order: each
 * cell goes one column further right than the one before, and the total
 * distance from the columns' usual positions is as small as it can be.
 * @returns {number[]} A column for each cell.
 */
function alignCells(pieces, columns) {
	const m = pieces.length;
	const n = columns.length;
	// best[i][j]: the least cost of placing cells 0..i with cell i in column j.
	// A cell starting where names start can only be a name, however far it runs.
	const cost = (piece, j) => {
		if (piece.start <= columns[0].start + 2) return j === 0 ? 0 : Infinity;
		return distance(piece, columns[j]);
	};
	const best = pieces.map(() => columns.map(() => Infinity));
	const from = pieces.map(() => columns.map(() => -1));
	for (let j = 0; j < n; j++) best[0][j] = cost(pieces[0], j);
	for (let i = 1; i < m; i++) {
		for (let j = i; j < n; j++) {
			for (let k = i - 1; k < j; k++) {
				const total = best[i - 1][k] + cost(pieces[i], j);
				if (total < best[i][j]) {
					best[i][j] = total;
					from[i][j] = k;
				}
			}
		}
	}
	let column = best[m - 1].indexOf(Math.min(...best[m - 1]));
	const placed = [];
	for (let i = m - 1; i >= 0; i--) {
		placed[i] = column;
		column = from[i][column];
	}
	return placed;
}

/**
 * Put a line's cells into columns. A line that splits into one cell per
 * column takes them in order; any other line places each cell, in order,
 * where it lines up best.
 * @param {string} line
 * @param {{start: number, end: number}[]} columns From columnPositions.
 * @returns {{cells: string[], positional: boolean}}
 */
export function assignCells(line, columns) {
	const pieces = splitCells(line);
	const indent = pieces[0]?.start ?? 0;
	const positional = pieces.length !== columns.length;
	// A line that doesn't split into one cell per column: first, two pieces that both sit inside one column's span are
	// one cell that table mode broke on a wide gap ("30  ft.", "UPG (Chylevsky  device)"), unless the second starts where
	// another column does. A line with cells to spare takes only a bracketed second piece, a quality's parameter set apart
	// in a continuation ("UPG   (vertical foregrip)"). A line with one piece per column is left alone.
	const spanEnd = (index) => Math.max(columns[index].end + 1, (columns[index + 1]?.start ?? Infinity) - 2);
	const within = (piece, index) => piece.start >= columns[index].start - 1 && piece.start + piece.text.length <= spanEnd(index);
	const startsColumn = (piece) => columns.some((column) => Math.abs(piece.start - column.start) <= 2);
	for (let i = 0; i + 1 < pieces.length && pieces.length !== columns.length;) {
		const shared = columns.some((_, index) => within(pieces[i], index) && within(pieces[i + 1], index));
		const joinable = pieces.length > columns.length || pieces[i + 1].text.startsWith("(");
		if (shared && joinable && !startsColumn(pieces[i + 1])) pieces.splice(i, 2, { start: pieces[i].start, text: `${pieces[i].text} ${pieces[i + 1].text}` });
		else i++;
	}
	// More cells than columns still: join the two that sit closest together until they fit.
	while (pieces.length > columns.length) {
		const gaps = pieces.slice(1).map((piece, index) => piece.start - (pieces[index].start + pieces[index].text.length));
		const index = gaps.indexOf(Math.min(...gaps));
		pieces.splice(index, 2, { start: pieces[index].start, text: `${pieces[index].text} ${pieces[index + 1].text}` });
	}
	const placed = positional && pieces.length ? alignCells(pieces, columns) : pieces.map((_, index) => index);
	const cells = columns.map(() => "");
	pieces.forEach((piece, index) => {
		cells[placed[index]] = piece.text;
	});
	return { cells, positional, indent };
}

/**
 * Join a cell with its continuation from the next line: "20M8 or" and "30M5"
 * make "20M8 or 30M5", and "1982/" and "1994" make "1982/1994".
 */
export function joinCell(first, second) {
	if (!first) return second ?? "";
	if (!second) return first;
	return /\/$/.test(first) ? `${first}${second}` : `${first} ${second}`;
}

/** A row whose last line breaks off mid-list: a name or cell ending in a comma, a slash or "or". */
function isOpen(row) {
	return Boolean(row) && row.cells.some((cell) => /(?:,|\/|\bor)$/.test(stripMarks(cell)));
}

/**
 * The Caliber a section line names: the lowest of a range, or "rep" for
 * picks bought only with Reputation or Net Worth.
 * @param {string} text e.g. "Calibers III–V"
 * @returns {number|"rep"|null}
 */
export function sectionCaliber(text) {
	const match = SECTION.exec(String(text).replace(/\s+/g, " ").trim());
	if (!match) return null;
	return match[3] ? "rep" : ROMAN[match[1].toUpperCase()];
}

/**
 * Read one table from its segments, in page order.
 * @param {ReturnType<typeof tableSegments>} segments The segments sharing one table id.
 * @param {object} [options]
 * @param {RegExp} [options.groups]      Group headings inside the table, e.g. "Firearm Upgrades".
 * @param {RegExp} [options.skip]        Rows that aren't items ("Any 2 Caliber I picks"), matched on the name.
 * @param {boolean} [options.modelLines] A name alone on a line is a model whose rows follow (firearms),
 *                                       unless it starts with a digit or a dot (a cartridge continuing the row above).
 * @param {[RegExp, string][]} [options.fixes] Replacements made on raw lines before they're split.
 * @returns {{
 *   id: string, title: string, items: object[], skipped: {page: number, name: string}[],
 *   footnotes: {mark: string, text: string}[], orphans: {page: number, text: string}[],
 *   positional: {page: number, text: string}[]
 * }}
 */
export function readTable(segments, { groups = null, skip = null, modelLines = false, fixes = [] } = {}) {
	const entries = [];
	const footnotes = [];
	const positional = [];
	// Each segment's lines, fixed once.
	const fixed = segments.map((segment) => segment.lines.map(({ raw }) => applyFixes(raw, fixes)).filter((raw) => raw.trim()));
	// Columns are learnt from every page the table prints the same header on, at the same places: a page of few, ragged
	// rows alone would leave them where the header's words fall.
	const keys = segments.map((segment) => segment.header.map(({ text, start }) => `${text}@${Math.round(start / 4)}`).join("|"));
	const pooled = new Map();
	segments.forEach((segment, index) => {
		if (!pooled.has(keys[index])) pooled.set(keys[index], []);
		pooled.get(keys[index]).push(...fixed[index]);
	});
	for (const [index, segment] of segments.entries()) {
		const raws = fixed[index];
		const shared = pooled.get(keys[index]);
		const columns = columnPositions(segment.header, shared.length > raws.length ? shared : raws);
		const minFilled = Math.max(3, Math.ceil(columns.length / 2));
		let inFootnotes = false;
		const first = entries.length;
		for (const raw of raws) {
			const text = raw.trim().replace(/\s+/g, " ");
			const plainText = stripMarks(text);
			if (/^None$/i.test(text) || CONTINUED.test(text) || NOTE.test(text)) continue;
			const caliber = sectionCaliber(text);
			if (caliber !== null) {
				entries.push({ kind: "section", page: segment.page, caliber, label: text });
				inFootnotes = false;
				continue;
			}
			if (groups?.test(plainText)) {
				entries.push({ kind: "group", page: segment.page, label: plainText.replace(/\s+Continued$/i, "") });
				continue;
			}
			const footnote = FOOTNOTE.exec(text);
			if (footnote) {
				footnotes.push({ mark: canonicalMark(footnote[1]), text: footnote[2] });
				inFootnotes = true;
				continue;
			}
			let { cells, positional: moved, indent } = assignCells(raw, columns);
			const filled = cells.filter(Boolean).length;
			const kind = filled >= minFilled ? "row" : "fragment";
			// A line of text starting with "+" in the table's first half is a note on the row above, whatever column it
			// starts in; one far to the right ("+20 ft. range" under Qualities) goes on with the cell above it.
			if (kind === "fragment" && text.startsWith("+") && indent < columns[Math.floor(columns.length / 2)].start) cells = columns.map((_, index) => (index ? "" : text));
			if (inFootnotes && kind === "fragment") {
				footnotes.at(-1).text = `${footnotes.at(-1).text} ${text}`;
				continue;
			}
			if (kind === "row" && moved) positional.push({ page: segment.page, text });
			entries.push({ kind, page: segment.page, cells, indent, afterFootnotes: inFootnotes });
		}
		// A row or fragment indented past the segment's leftmost is a model's configuration or cartridge (This Is My
		// Rifle, p5), where the model's own line stands at the table's edge.
		const lines = entries.slice(first).filter((entry) => entry.kind === "row" || entry.kind === "fragment");
		const left = Math.min(...lines.map((entry) => entry.indent));
		for (const entry of lines) entry.indented = entry.indent > left + 1;
	}
	return { id: segments[0]?.id ?? "", title: segments[0]?.title ?? "", footnotes, positional, ...mergeRows(entries, { skip, modelLines }) };
}

/** Join the classified lines of a table into items (see readTable). */
function mergeRows(entries, { skip, modelLines }) {
	const items = [];
	const skipped = [];
	const orphans = [];
	let caliber = null;
	let group = "";
	let lead = null;
	let last = null;
	let parent = null;
	// Whether a section or group heading has passed since the last item: its first item starts afresh.
	let fresh = true;

	entries.forEach((entry, index) => {
		if (entry.kind === "section") {
			caliber = entry.caliber;
			lead = last = parent = null;
			fresh = true;
			return;
		}
		if (entry.kind === "group") {
			group = entry.label;
			lead = last = parent = null;
			fresh = true;
			return;
		}
		const name = stripMarks(entry.cells[0]);
		if (name && skip?.test(name)) {
			skipped.push({ page: entry.page, name });
			lead = null;
			return;
		}
		if (/^\+/.test(name)) {
			if (!parent) {
				orphans.push({ page: entry.page, text: entry.cells.filter(Boolean).join(" | ") });
				return;
			}
			const sub = { page: entry.page, cells: [...entry.cells], isRow: entry.kind === "row", nameParts: { lead: "", main: entry.cells[0], tails: [] } };
			parent.subRows.push(sub);
			last = sub;
			return;
		}
		if (entry.kind === "fragment") {
			const onlyName = entry.cells.slice(1).every((cell) => !cell);
			const next = entries[index + 1];
			// A model's name that table mode broke on a wide gap ("Tsniitochmash SPP-1M  Underwater Pistol"): words
			// without a digit, in the table's left half, with a row under them.
			const brokenName = modelLines && Boolean(name) && !onlyName && !/^[.\d(]/.test(name) && next?.kind === "row"
				&& entry.cells.slice(1).every((cell, column) => !cell || (!/\d/.test(cell) && column + 1 < entry.cells.length / 2));
			// Names start with a capital or a digit; a lower-case start continues the row above ("light transport").
			const leads = /^[a-z]/.test(name) ? false : modelLines
				? Boolean(name) && (onlyName || brokenName) && !/^[.\d]/.test(name)
				: Boolean(name) && !isOpen(last) && next?.kind === "row" && !/^\+/.test(stripMarks(next.cells[0]));
			if (leads) {
				const named = brokenName ? { ...entry, cells: entry.cells.map((cell, column) => (column ? "" : entry.cells.filter(Boolean).join(" "))) } : entry;
				lead = lead && !modelLines ? { ...lead, cells: lead.cells.map((cell, column) => joinCell(cell, named.cells[column])) } : named;
				return;
			}
			if (!last) {
				orphans.push({ page: entry.page, text: entry.cells.filter(Boolean).join(" | ") });
				return;
			}
			last.cells = last.cells.map((cell, column) => joinCell(cell, entry.cells[column]));
			if (entry.cells[0]) last.nameParts.tails.push(entry.cells[0]);
			return;
		}
		const cells = lead && !modelLines ? lead.cells.map((cell, column) => joinCell(cell, entry.cells[column])) : [...entry.cells];
		const item = {
			page: entry.page,
			caliber,
			group,
			cells,
			indented: Boolean(entry.indented),
			afterSection: fresh,
			nameParts: { lead: lead ? lead.cells[0] : "", main: entry.cells[0], tails: [] },
			afterFootnotes: entry.afterFootnotes,
			subRows: []
		};
		items.push(item);
		lead = null;
		fresh = false;
		last = parent = item;
	});
	return { items, skipped, orphans };
}
