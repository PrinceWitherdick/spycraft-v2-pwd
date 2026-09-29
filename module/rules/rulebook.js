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
import { EXPECTED_PAGES } from "./book-text.js";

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
