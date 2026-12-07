/**
 * `node scripts/book-items.js [--book <key>] [--pdf <path>]`: a book's text items as pdf.js gives them to the importer,
 * one JSON file per PDF page, in the gitignored `.extract/[books/<key>/]items/`. Development only: it lets the reader in
 * module/rules/book-text.js run on the real book in plain node (scripts/book-audit.js), as the importer runs it in
 * Foundry. Uses Foundry's own copy of pdf.js and the importer's pageItems, so the items match what a GM's browser reads.
 *
 * The output is copyrighted book text: it stays in `.extract/` (docs/LEGAL.md).
 *
 * Options: --book <key> (module/rules/books.js; default the rulebook), --pdf <path> (default: the book's PDF in
 * scripts/extract.js BOOK_PDFS; SPYCRAFT_PDF for the rulebook); FOUNDRY_APP overrides Foundry's resources/app.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { pageItems } from "../module/importer/pdf.js";
import { RULEBOOK, bookOf } from "../module/rules/books.js";
import { bookPdf } from "./extract.js";
import { FOUNDRY_APP, extractDir } from "./files.js";

/**
 * @param {string} [book=RULEBOOK] A book's key.
 * @returns {string} Where its items go.
 */
export const itemsDir = (book = RULEBOOK) => join(extractDir(book), "items");

/**
 * @param {number} page
 * @param {string} [book=RULEBOOK] A book's key.
 * @returns {string} The file a page's items are saved in.
 */
export const itemsPath = (page, book = RULEBOOK) => join(itemsDir(book), `${String(page).padStart(3, "0")}.json`);

/**
 * Every saved page's items of a book, by PDF page.
 * @param {string} [book=RULEBOOK] A book's key.
 * @returns {Map<number, object[]>}
 */
export function readItems(book = RULEBOOK) {
	const pages = new Map();
	for (let page = 1; existsSync(itemsPath(page, book)); page++) pages.set(page, JSON.parse(readFileSync(itemsPath(page, book), "utf8")));
	return pages;
}

async function main() {
	const { values } = parseArgs({ options: { book: { type: "string", default: RULEBOOK }, pdf: { type: "string" } } });
	const book = bookOf(values.book);
	const pdfPath = bookPdf(book.key, values.pdf);
	if (!pdfPath || !existsSync(pdfPath)) throw new Error(`No PDF of ${book.title} at ${pdfPath}. Pass --pdf.`);
	const build = join(FOUNDRY_APP, "node_modules/@foundryvtt/pdfjs/build");
	const pdfjs = await import(pathToFileURL(join(build, "pdf.mjs")).href);
	pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(join(build, "pdf.worker.mjs")).href;
	const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(pdfPath)), isEvalSupported: false, verbosity: 0 }).promise;
	mkdirSync(itemsDir(book.key), { recursive: true });
	for (let number = 1; number <= pdf.numPages; number++) {
		const kept = (await pageItems(pdf, number)).map(({ str, hasEOL, transform, height, width, fontName }) => ({ str, hasEOL, transform, height, width, fontName }));
		writeFileSync(itemsPath(number, book.key), JSON.stringify(kept));
	}
	console.log(`Wrote the text items of ${pdf.numPages} pages of ${book.title} to ${itemsDir(book.key)}.`);
	await pdf.destroy();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
