/**
 * Reading the GM's own copy of the rulebook inside Foundry, after
 * mythic-bastionland-pwd/module/rules/rulebook.js.
 *
 * Nothing of the book ships with the system, and nothing here draws a page.
 * Foundry bundles the whole pdf.js viewer and serves it at
 * `scripts/pdfjs/web/viewer.html`, which is what core's own PDF journal pages
 * point an iframe at. That viewer already has the outline, full-text search,
 * thumbnails and the book's own links, so this file only works out the URL
 * that hands it a file. Pages are PDF page indexes (printed page + 2), which
 * is what the viewer counts in.
 */
import { EXPECTED_PAGES, WATERMARK } from "./book-text.js";

/** Foundry's bundled pdf.js viewer, relative to the game route. */
export const VIEWER_PATH = "scripts/pdfjs/web/viewer.html";

/**
 * Resolve a Data-relative path against this server's route prefix. Left alone
 * when it's already a URL, so a book served from elsewhere still opens.
 * @param {string} path
 * @returns {string}
 */
export function routed(path) {
	const clean = String(path ?? "").replace(/^\/+/, "");
	if (/^[a-z]+:\/\//i.test(clean)) return clean;
	return globalThis.foundry?.utils?.getRoute?.(clean) ?? `/${clean}`;
}

/**
 * Whether a path looks like a PDF. Only the extension can be checked without
 * fetching the file, so callers warn rather than refuse.
 * @param {string} path
 * @returns {boolean}
 */
export const isPdfPath = (path) => /\.pdf(\?|#|$)/i.test(String(path ?? ""));

/**
 * A page number fit to ask the viewer for, or null.
 * @param {unknown} page
 * @returns {number|null}
 */
export function readerPage(page) {
	const number = Number(page);
	return Number.isFinite(number) && number >= 1 ? Math.trunc(number) : null;
}

/**
 * Whether the PDF that opened is the second printing, which this system's
 * page numbers come from. Another printing reads fine; only a jump to a page
 * lands in the wrong place.
 * @param {number} pageCount
 * @returns {boolean}
 */
export const looksLikeTheRulebook = (pageCount) => Number(pageCount) === EXPECTED_PAGES;

/** The book's own page numbers run this far behind the PDF's: printed page 1 is PDF page 3. */
export const PRINTED_PAGE_OFFSET = 2;

/** A printed page number, whole: "3rd" or "2d6" isn't one. */
const PAGE_NUMBER = String.raw`\d{1,3}(?!\w)`;

/** Between the pages of a range or a pair: "211–212", "211 and 215", "97 or 330", "226 to 275". */
const PAGE_JOIN = String.raw`\s*(?:[–—-]|,?\s*(?:and|or|to|through)\s)\s*`;

/**
 * A bare comma joins pages only in a list that ends in "and" or "or", as in
 * "pages 333, 349, and 400". Anywhere else the number after it is something
 * else: "see page 28, 5 ranks".
 */
const LIST_COMMA = String.raw`,\s*(?=${PAGE_NUMBER}(?:,\s*${PAGE_NUMBER})*,?\s+(?:and|or)\s)`;

/**
 * How the book points at its own pages: "(see page 415)", "(See Page 211)",
 * "pages 211 and 215", "pages 211–212", "pages 333, 349, and 400". A line
 * break may fall between "page" and the number.
 */
const CROSS_REFERENCE = new RegExp(String.raw`\bpages?\s*${PAGE_NUMBER}(?:(?:${PAGE_JOIN}|${LIST_COMMA})${PAGE_NUMBER})*`, "gi");

/**
 * The book's references to its own pages in a run of its text, one for each
 * page number, in order. Only the number is marked, so each page of a pair or
 * range goes to its own page.
 * @param {string} text
 * @returns {{index: number, length: number, printed: number, page: number}[]}
 *   `index` and `length` place the number in `text`; `page` is the PDF page.
 */
export function crossReferences(text) {
	// Skip "page" itself, whose "s" can't be a digit.
	return [...String(text ?? "").matchAll(CROSS_REFERENCE)].flatMap((match) => pageNumbers(match[0].slice(4), match.index + 4));
}

/**
 * Each page number in a run of text that names pages, placed by its offset
 * in the whole text. Numbers that can't be a page of the book are left out.
 * @param {string} run
 * @param {number} offset Where the run starts in the whole text.
 * @returns {{index: number, length: number, printed: number, page: number}[]}
 */
function pageNumbers(run, offset) {
	const found = [];
	for (const number of run.matchAll(/\d+/g)) {
		const printed = Number(number[0]);
		const page = printed + PRINTED_PAGE_OFFSET;
		if (printed >= 1 && page <= EXPECTED_PAGES) found.push({ index: offset + number.index, length: number[0].length, printed, page });
	}
	return found;
}

/** The second printing's index, as PDF pages (printed 470–475). */
export const INDEX_PAGES = Object.freeze({ first: 472, last: 477 });

/**
 * Whether a PDF page is the index. Only in the second printing, since another
 * one puts it elsewhere.
 * @param {number} page
 * @param {number} pageCount The open PDF's.
 * @returns {boolean}
 */
export const isIndexPage = (page, pageCount) => looksLikeTheRulebook(pageCount) && page >= INDEX_PAGES.first && page <= INDEX_PAGES.last;

/** One page or range in an index entry's list: "64", "354–355". */
const INDEX_PAGE = String.raw`\d{1,3}(?:\s*[–-]\s*\d{1,3})?`;

/**
 * The page list that ends an index line: after the leader dots in
 * "Armor Basics feat . . . 172, 282", or the whole of a line the list runs on
 * to. A line ends on a comma or dash when its list runs on, as in "360–".
 */
const INDEX_LIST = new RegExp(String.raw`(?<![\w,–-])(?:${INDEX_PAGE}\s*,\s*)*${INDEX_PAGE}\s*[,–-]?\s*$`);

/**
 * The purchase watermark, and the buyer's name in front of it, which run on
 * from the last entry of each page without a break: "…feat . . 174Name (Order
 * #…)". Blanked back to that entry's last page number.
 */
const PAGE_WATERMARK = new RegExp(String.raw`(?:(?<=\d)[^\d\n]*)?${WATERMARK.source}`, "g");

/** The footer, "PAGE" over the printed page number, which leads the index's text. */
const FOOTER_LABEL = /^\s*PAGE\s*$/;

/**
 * The page numbers of the index's entries in one of its pages' text, in the
 * same shape as `crossReferences`. Numbers in an entry's name, as in "100
 * moves ahead ability" or "— taking 10 . . 61", come before its leader dots
 * and aren't read, nor is "See Chapter 6" or the footer's page number.
 * @param {string} text An index page's text, a line to a line.
 * @returns {{index: number, length: number, printed: number, page: number}[]}
 */
export function indexReferences(text) {
	const source = String(text ?? "").replace(PAGE_WATERMARK, (mark) => " ".repeat(mark.length));
	const found = [];
	let at = 0;
	let previous = "";
	for (const line of source.split("\n")) {
		const list = FOOTER_LABEL.test(previous) ? null : line.match(INDEX_LIST);
		if (list && !/\bChapters?\s*$/i.test(line.slice(0, list.index))) found.push(...pageNumbers(list[0], at + list.index));
		at += line.length + 1;
		previous = line;
	}
	return found;
}

/**
 * The URL that opens a PDF in Foundry's viewer.
 *
 * The query says what to load and the hash what to do once it has loaded.
 * `file` goes through URLSearchParams because a PDF saved under its shop name
 * often holds spaces or an ampersand, and an unescaped one cuts the parameter
 * short and shows an empty viewer.
 * @param {string} path Under Foundry's Data folder, or an absolute URL.
 * @param {object} [options]
 * @param {number} [options.page] PDF page to open at.
 * @returns {string} Empty when there's no path.
 */
export function rulebookViewerUrl(path, { page } = {}) {
	const source = String(path ?? "").trim();
	if (!source) return "";
	const params = new URLSearchParams();
	params.append("file", routed(source));
	const number = readerPage(page);
	return `${routed(VIEWER_PATH)}?${params}${number ? `#page=${number}` : ""}`;
}
