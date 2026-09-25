/**
 * Reading the book's own words for compendium entries out of the user's PDF
 * (module/importer/). pdf.js hands over each page as text items in reading
 * order; these pure functions turn them into lines, find where each entry
 * starts (a heading, or a bold "Name:" lead-in), and cut its text off at the
 * next start. Nothing here knows about Foundry, so tests/rules/book-text.test.js
 * holds it to hand-made pages. None of the text it reads is ever committed.
 * Page numbers are PDF page indexes (printed page + 2).
 */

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

/** Longest text kept for one entry, in characters. */
export const MAX_ENTRY_CHARS = 6000;

/** Pages an entry's text may run on to past the page it starts on. */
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
 * The most common value, weighted.
 * @param {Map<*, number>} counts
 * @returns {*}
 */
function mostCommon(counts) {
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
 * A page's text items as lines, in reading order, without the watermark or
 * the footer.
 * @param {TextItem[]} items
 * @returns {Line[]}
 */
export function pageLines(items) {
	const kept = withoutWatermark(items.filter((item) => typeof item.str === "string" && (item.transform?.[5] ?? 0) >= FOOTER_Y));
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

	return groups.map(({ y, items: pieces }) => {
		const visible = pieces.filter((item) => item.str.trim());
		const size = Math.max(0, ...visible.map((item) => item.height));
		const heading = visible.length > 0 && bodySize > 0 && visible.every((item) => item.height >= bodySize * HEADING_SCALE);
		return { text: joinPieces(pieces), x: visible[0]?.transform[4] ?? 0, y, heading, size, lead: heading ? null : leadIn(pieces, body, bodySize) };
	}).filter((line) => line.text.trim());
}

/**
 * Items without the watermark. pdf.js may split it over several items (the
 * buyer's name in one, "(Order #…)" in another), so it's matched in the page's
 * text as a whole, and every item on the baseline of a matched piece goes too.
 * @param {TextItem[]} items
 * @returns {TextItem[]}
 */
function withoutWatermark(items) {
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
	for (const item of pieces) {
		if (!item.str.trim()) {
			if (run.length) run.push(item);
			continue;
		}
		if (item.fontName === body || Math.abs(item.height - bodySize) > 1) break;
		run.push(item);
	}
	const text = joinPieces(run);
	return text.endsWith(":") && text.length > 1 ? text.slice(0, -1).trim() : null;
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
 */

/**
 * Every heading and lead-in on a page. Consecutive heading lines of one size
 * are one heading that wrapped.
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
			starts.push({ page, line: index, lines: 1, kind: "lead", size: line.size, name: line.lead, key: normalizeName(line.lead) });
		}
	}
	return starts;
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
	for (const line of lines) {
		const newParagraph = !previous || line.lead || line.heading || previous.heading || line.x > previous.x + 4 || line.y > previous.y + 30;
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
 * @property {string[]} [aliases] Other names it may be printed under.
 */

/**
 * Other names a variant may be described under: without its bracketed notes,
 * and the base item before the comma ("Acid, corrosive" is described as "Acid").
 * @param {string} name
 * @returns {string[]}
 */
export function nameAliases(name) {
	const plain = String(name ?? "").replace(/\s*\([^)]*\)/g, "").trim();
	const base = plain.split(",")[0].trim();
	return [...new Set([plain, base])].filter((alias) => alias && alias !== name);
}

/**
 * Whether a start ends the text of an entry that began at another: a lead-in's
 * runs to the next start of any kind, a heading's to the next heading at
 * least as large.
 * @param {Start} from
 * @param {Start} next
 * @returns {boolean}
 */
const ends = (from, next) => (from.kind === "lead" ? true : next.kind === "heading" && next.size >= from.size - 0.5);

/**
 * Find each entry's text in the book. An entry matches a start whose name is
 * its own; the one nearest the page it cites wins, pages after it before
 * pages before. Its text runs to the next start that ends it, across at most
 * two more pages.
 * @param {Map<number, Line[]>} pages Lines by page number.
 * @param {EntryWanted[]} entries
 * @returns {{found: Record<string, {page: number, text: string}>, missing: string[]}}
 */
export function findEntries(pages, entries) {
	const numbers = [...pages.keys()].sort((a, b) => a - b);
	const starts = numbers.flatMap((page) => pageStarts(page, pages.get(page)));
	const byKey = new Map();
	for (const [index, start] of starts.entries()) {
		if (!start.key) continue;
		if (!byKey.has(start.key)) byKey.set(start.key, []);
		byKey.get(start.key).push(index);
	}

	const found = {};
	const missing = [];
	for (const entry of entries) {
		// The first name printed anywhere wins, so a variant falls back on its base item only when it has no text of its own.
		const keys = [entry.name, ...(entry.aliases ?? nameAliases(entry.name))].map(normalizeName).filter(Boolean);
		const candidates = byKey.get(keys.find((key) => byKey.has(key))) ?? [];
		if (!candidates.length) {
			missing.push(entry.key);
			continue;
		}
		const distance = (index) => {
			const gap = starts[index].page - entry.page;
			return gap >= 0 ? gap : -gap + 0.5;
		};
		const best = candidates.reduce((a, b) => (distance(b) < distance(a) ? b : a));
		const text = entryText(pages, starts, best);
		if (text) found[entry.key] = { page: starts[best].page, text };
		else missing.push(entry.key);
	}
	return { found, missing };
}

/**
 * The text from one start to whatever ends it.
 * @param {Map<number, Line[]>} pages
 * @param {Start[]} starts In page and line order.
 * @param {number} index
 * @returns {string}
 */
function entryText(pages, starts, index) {
	const from = starts[index];
	const stop = starts.slice(index + 1).find((next) => ends(from, next) && next.page <= from.page + MAX_EXTRA_PAGES);
	const lines = [];
	for (let page = from.page; page <= from.page + MAX_EXTRA_PAGES; page++) {
		const onPage = pages.get(page);
		if (!onPage) break;
		// A heading's text starts on the line after it; a lead-in's own line carries its first words.
		const first = page === from.page ? from.line + (from.kind === "heading" ? from.lines : 0) : 0;
		const last = stop && stop.page === page ? stop.line : onPage.length;
		lines.push(...onPage.slice(first, last));
		if (stop && stop.page === page) break;
	}
	if (from.kind === "lead" && lines.length) {
		lines[0] = { ...lines[0], text: lines[0].text.slice(lines[0].text.indexOf(":") + 1).trim(), lead: null };
	}
	const text = linesToText(lines.filter((line) => line.text));
	return text.length > MAX_ENTRY_CHARS ? `${text.slice(0, MAX_ENTRY_CHARS).replace(/\s+\S*$/, "")} …` : text;
}

/**
 * Whether the landmark captions are where they should be.
 * @param {Map<number, Line[]>} pages At least the LANDMARKS pages.
 * @returns {number[]} The landmark pages that don't match.
 */
export function missingLandmarks(pages) {
	return LANDMARKS.filter(({ page, text }) => !(pages.get(page) ?? []).some((line) => line.text.includes(text))).map(({ page }) => page);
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
