/**
 * The book's tables, read from the GC's copy of the rulebook (module/importer/book-text.js) with their rows and
 * columns, so the text that names one can show it whole (docs/LEGAL.md: saved in the Data folder, never in the
 * system). A class's text carries its own level table (Table 1.8, The Intruder, p40), and any text that names a table
 * ("see Table 7.12") carries that table after it.
 *
 * A table is a caption ("Table 7.12: Natural Attacks") set smaller than the page's text, then its rows below it, set
 * smaller too: a heading row, and rows whose words stand in columns, parted by gaps wider than a space (pageLines'
 * cells). A row's words that wrap go on in a line of their own under their column. A line opening with a footnote's
 * mark is a note. A table printed over several pages, its caption repeated, is left out: those are the pick tables,
 * whose rows are the packs'.
 *
 * In saved text a table is a paragraph of its own: its caption's line, then a line for each row with a tab between
 * cells (the first is its heading row), then a line for each note. No paragraph of prose holds a tab.
 * Page numbers are PDF page indexes (printed page + 2).
 */

/** A table's caption: its number and its name. */
const CAPTION = /^Table (\d+\.\d+)\s*[:.]?\s*(.*)$/i;

/** A repeated caption, for a table that runs over the page. */
const CONTINUED = /\bcontinued\b/i;

/** A note under a table opens with a footnote's mark. */
const NOTE = /^[*†‡∆§]/;

/** How much smaller than a page's text a table's lines are set. */
const SMALLER = 0.4;

/** The widest gap between two of a table's rows, in points: its heading row stands a little further off. */
const ROW_GAP = 20;

/** How far from its caption a table's heading row may stand, in points: past a banner over its columns (Table 7.13, p452). */
const CAPTION_GAP = 40;

/**
 * @typedef {object} BookTable
 * @property {string} number  "7.12".
 * @property {string} caption Its name, as printed (in small capitals, so read in mixed case; shown lower case).
 * @property {string[]} head  The heading row's cells.
 * @property {string[][]} rows Each row's cells, one per column ("" where it has none).
 * @property {string[]} notes
 * @property {number} page
 */

/** @param {number} value @returns {number} Rounded to a tenth: pdf.js gives a line's size with noise in it. */
export const tenth = (value) => Math.round(value * 10) / 10;

/**
 * The most common value, weighted; the first counted wins a tie.
 * @param {Map<*, number>} counts
 * @returns {*}
 */
export function mostCommon(counts) {
	let best = null;
	let most = -1;
	for (const [value, count] of counts) {
		if (count > most) {
			best = value;
			most = count;
		}
	}
	return best;
}

/**
 * Add to a value's count, rounded to a tenth.
 * @param {Map<number, number>} counts
 * @param {number} value
 * @param {number} [weight]
 */
function countTenth(counts, value, weight = 1) {
	if (weight > 0) counts.set(tenth(value), (counts.get(tenth(value)) ?? 0) + weight);
}
/**
 * The column a cell stands in: the one whose heading's middle is nearest its own. Columns are centred under their
 * headings (Table 7.12, p451) or set from their left (a class's, p40), and either way a cell's middle is nearest its
 * own heading's.
 * @param {{x: number, end: number}} cell
 * @param {number[]} middles The heading cells' middles, left to right.
 * @returns {number}
 */
function columnOf(cell, middles) {
	const middle = (cell.x + cell.end) / 2;
	let best = 0;
	for (const [index, at] of middles.entries()) if (Math.abs(at - middle) < Math.abs(middles[best] - middle)) best = index;
	return best;
}

/**
 * The table under a caption on its page, or null when what's under it doesn't read as one.
 * @param {import("./book-text.js").Line[]} lines The page's lines.
 * @param {import("./book-text.js").Line} caption
 * @param {number} bodySize The page's text size.
 * @param {Set<import("./book-text.js").Line>} own The page's captions of tables printed on it alone.
 * @returns {{head: string[], rows: string[][], notes: string[]}|null}
 */
function tableUnder(lines, caption, bodySize, own) {
	const smaller = lines
		.filter((line) => line !== caption && line.y < caption.y && line.size < bodySize - SMALLER && line.cells?.length)
		.sort((a, b) => b.y - a.y);
	const taken = [];
	let left = 0;
	let right = 0;
	let noted = false;
	/** Lines of prose that open the table's notes. */
	const prose = new Set();
	for (const line of smaller) {
		const start = line.cells[0].x;
		const end = line.cells.at(-1).end;
		const across = end >= left && start <= right;
		if (!taken.length) {
			// The heading row stands under its caption, across it.
			if (CAPTION.test(line.text) || caption.y - line.y > CAPTION_GAP || start > caption.x + 20 || end < caption.x) continue;
			taken.push(line);
			[left, right] = [start, end];
			continue;
		}
		if (taken.at(-1).y - line.y > ROW_GAP) break;
		if (!across) continue;
		// Another table's caption ends it. Among its notes, only the caption of a table printed here does: a line opening
		// "Table 4.62:" there is a note's words that wrap, naming a table printed elsewhere (p272, p273).
		if (noted ? own.has(line) : CAPTION.test(line.text)) break;
		// Prose under the rows, one run of words from the table's left edge into its last column, is a note without a
		// mark (Table 2.41's legend, p155): a row's words stand in columns, and a wide first column's wrap short of the
		// next (Table 2.19, p115).
		if (!noted && taken.length > 1 && line.cells.length === 1 && start - left < 5 && end > taken[0].cells.at(-1).x) prose.add(line);
		noted ||= NOTE.test(line.text) || prose.has(line);
		taken.push(line);
		[left, right] = [Math.min(left, start), Math.max(right, end)];
	}
	if (taken.length < 2) return null;
	// The heading may run to two lines, set larger than the rows under it.
	const headSize = tenth(taken[0].size);
	const rowCounts = new Map();
	for (const line of taken) countTenth(rowCounts, line.size);
	const rowSize = mostCommon(rowCounts);
	const headLines = headSize > rowSize ? taken.filter((line, index) => tenth(line.size) === headSize && taken.slice(0, index).every((before) => tenth(before.size) === headSize)) : [taken[0]];
	const columns = headLines[0].cells.map((cell) => ({ ...cell }));
	if (columns.length < 2) return null;
	const middles = columns.map((cell) => (cell.x + cell.end) / 2);
	const head = columns.map((cell) => cell.text);
	for (const line of headLines.slice(1)) {
		for (const cell of line.cells) {
			const column = columnOf(cell, middles);
			head[column] = head[column] ? `${head[column]} ${cell.text}` : cell.text;
		}
	}
	const rows = [];
	const notes = [];
	for (const line of taken.slice(headLines.length)) {
		// The notes come last; a note's words that wrap go on in the lines after it.
		if (NOTE.test(line.text) || prose.has(line)) notes.push(line.text);
		else if (notes.length) notes[notes.length - 1] += ` ${line.text}`;
		if (notes.length) continue;
		const cells = line.cells.map((cell) => ({ column: columnOf(cell, middles), text: cell.text }));
		// A row's words that wrap go on under their own column, with nothing in the first.
		const target = cells[0].column > 0 && rows.length ? rows.at(-1) : null;
		const row = target ?? Array(columns.length).fill("");
		for (const { column, text } of cells) row[column] = row[column] ? `${row[column]} ${text}` : text;
		if (!target) rows.push(row);
	}
	return rows.length ? { head, rows, notes } : null;
}

/**
 * Every table in the book that's printed on one page, by number.
 * @param {Map<number, import("./book-text.js").Line[]>} pages Lines by page number (pageLines).
 * @returns {Map<string, BookTable>}
 */
export function readBookTables(pages) {
	// The book's text size, by its letters: a page that's mostly a table is set mostly in the table's.
	const sizes = new Map();
	for (const lines of pages.values()) for (const line of lines) countTenth(sizes, line.size, Math.ceil(line.text.length / 20));
	const bodySize = mostCommon(sizes) ?? 0;
	const captions = [];
	for (const [page, lines] of pages) {
		for (const line of lines) {
			const match = CAPTION.exec(line.text);
			// A caption is set smaller than the page's text; "Table 7.12" in a sentence is the text's size.
			if (match && line.size < bodySize - SMALLER) captions.push({ page, line, lines, bodySize, number: match[1], name: match[2] });
		}
	}
	// The pages each caption is printed on: a table on more than one runs over the page. A caption printed twice on one
	// page is one table (Table 1.36, p86).
	const pagesOf = new Map();
	for (const { number, page } of captions) pagesOf.set(number, (pagesOf.get(number) ?? new Set()).add(page));
	const own = new Set(captions.filter(({ number, name }) => pagesOf.get(number).size === 1 && !CONTINUED.test(name)).map(({ line }) => line));
	const tables = new Map();
	for (const { page, line, lines, bodySize, number, name } of captions) {
		if (pagesOf.get(number).size > 1 || CONTINUED.test(name) || tables.has(number)) continue;
		const table = tableUnder(lines, line, bodySize, own);
		if (table) tables.set(number, { number, caption: name.trim().toLowerCase(), ...table, page });
	}
	return tables;
}

/**
 * A table as a paragraph of saved text.
 * @param {BookTable} table
 * @returns {string}
 */
export function tableText(table) {
	const row = (cells) => cells.map((cell) => cell.replace(/\s+/g, " ").trim()).join("\t");
	return [`Table ${table.number}: ${table.caption}`, row(table.head), ...table.rows.map(row), ...table.notes].join("\n");
}

/** Where a text names tables: "Table 7.12", "Tables 4.67 and 4.68", "Tables 4.67–4.69". */
const NAMED = /\bTables? (\d+\.\d+(?:(?:,\s*|,?\s+(?:and|or)\s+|\s*[–-]\s*)\d+\.\d+)*)/g;

/** Two table numbers with a dash between them: a range. */
const RANGE = /(\d+)\.(\d+)\s*[–-]\s*(\d+)\.(\d+)/g;

/** The most tables a range is read as naming: a longer one is a misreading. */
const MAX_RANGE = 20;

/**
 * The tables a text names, in the order it first names them. A range names every table in it, when both ends are in
 * one chapter.
 * @param {string} text
 * @returns {string[]}
 */
export function namedTables(text) {
	const found = [];
	const add = (number) => {
		if (!found.includes(number)) found.push(number);
	};
	for (const match of String(text ?? "").matchAll(NAMED)) {
		const list = match[1].replace(RANGE, (whole, chapter, from, toChapter, to) => {
			if (chapter !== toChapter || Number(to) <= Number(from) || Number(to) - Number(from) >= MAX_RANGE) return whole;
			return Array.from({ length: Number(to) - Number(from) + 1 }, (_, i) => `${chapter}.${Number(from) + i}`).join(", ");
		});
		for (const number of list.match(/\d+\.\d+/g)) add(number);
	}
	return found;
}

/**
 * A text with the tables it names after it, and any others given, each as a paragraph of its own (tableText).
 * @param {string} text
 * @param {Map<string, BookTable>} tables
 * @param {string[]} [own] Tables it carries whether or not it names them (a class's level table).
 * @returns {string}
 */
export function withTables(text, tables, own = []) {
	if (!text) return text;
	const numbers = [...new Set([...own, ...namedTables(text)])].filter((number) => tables.has(number));
	return numbers.length ? [text, ...numbers.map((number) => tableText(tables.get(number)))].join("\n\n") : text;
}

/**
 * A saved text's paragraphs, each prose or a table, for a sheet to draw.
 * @param {string} text
 * @returns {({text: string}|{table: {caption: string, head: string[], rows: string[][], notes: string[]}})[]}
 */
export function bookBlocks(text) {
	return String(text ?? "").split(/\n\n+/).filter((part) => part.trim()).map((part) => {
		if (!part.includes("\t")) return { text: part };
		const lines = part.split("\n");
		const caption = lines[0].includes("\t") ? "" : lines.shift();
		const rows = lines.filter((line) => line.includes("\t")).map((line) => line.split("\t"));
		return { table: { caption, head: rows[0] ?? [], rows: rows.slice(1), notes: lines.filter((line) => !line.includes("\t")) } };
	});
}

/**
 * A saved text without its tables, for a hover hint: a tooltip can't hold one.
 * @param {string} text
 * @returns {string}
 */
export function withoutTables(text) {
	return String(text ?? "").split(/\n\n+/).filter((part) => !part.includes("\t")).join("\n\n");
}

/**
 * Which table is a class's own level table: its caption is the class's name ("The Intruder").
 * @param {Map<string, BookTable>} tables
 * @param {string} name The class's name.
 * @param {(text: string) => string} normalize normalizeName.
 * @returns {string|null}
 */
export function classTable(tables, name, normalize) {
	const key = normalize(name);
	// By its caption's end: one is misprinted ("Thae Triggerman", Table 1.35, p86).
	for (const [number, table] of tables) {
		if (number.startsWith("1.") && key && normalize(table.caption).endsWith(key)) return number;
	}
	return null;
}

/**
 * Found entries with their tables after their text: each the tables its text names, and a class its own level table.
 * A class ability's stage, the same. Changes the entries in place.
 * @param {Record<string, {text: string, abilities?: Record<string, {name: string, text: string}[]>}>} found By key.
 * @param {Map<string, BookTable>} tables readBookTables.
 * @param {Map<string, string>} classes Each class entry's name, by its key.
 * @param {(text: string) => string} normalize normalizeName.
 */
export function addTables(found, tables, classes, normalize) {
	for (const [key, entry] of Object.entries(found)) {
		const own = classes.has(key) ? classTable(tables, classes.get(key), normalize) : null;
		entry.text = withTables(entry.text, tables, own ? [own] : []);
		for (const stages of Object.values(entry.abilities ?? {})) {
			for (const stage of stages) stage.text = withTables(stage.text, tables);
		}
	}
}

/**
 * A table read whole (the campaign or NPC qualities' descriptions, by key) with the tables each text names after it.
 * @param {Record<string, string>} texts
 * @param {Map<string, BookTable>} tables
 * @returns {Record<string, string>}
 */
export const textsWithTables = (texts, tables) => Object.fromEntries(Object.entries(texts ?? {}).map(([key, text]) => [key, withTables(text, tables)]));
