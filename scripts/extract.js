/**
 * `npm run extract`: turn your own copy of the rulebook into plain text, one
 * file per page, in the gitignored `.extract/` folder. This is the first stage
 * of the data pipeline (docs/extraction.md); later stages read these pages and
 * write reviewed, OGC-only JSON to packs/src.
 *
 * The output is copyrighted book text carrying the buyer's watermark. It stays
 * local: `.extract/` is gitignored and tests/legal/no-book-leaks.test.js fails
 * if any of it is committed.
 *
 * Needs `pdftotext` on the PATH. `--table` needs the xpdf build (4.x), whose
 * table mode poppler lacks. Options:
 *   --pdf <path>      the rulebook (default: $SPYCRAFT_PDF, then DEFAULT_PDF)
 *   --pages <a-b>     PDF page range (default: every page)
 *   --layout          keep column layout; the default reading order suits
 *                     two-column prose. Writes to .extract/layout/.
 *   --table           xpdf's table mode, which keeps each table row on one
 *                     line with its cells in order. Writes to .extract/table/.
 *                     The parse stage reads class tables from here.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { EXTRACT, pagePath } from "./files.js";

/** Where the rulebook is kept on the development machine: outside Foundry's Data folder, which Foundry serves to players. */
const DEFAULT_PDF = "Z:/Foundry/Books/Spycraft_2.0_Rulebook_Second_Printing.pdf";

/**
 * The purchase watermark on every page. It holds the buyer's name and order
 * number, so it is dropped wherever it lands.
 */
// Table mode can print it with extra spaces, e.g. "( Order  # 123 )".
export const WATERMARK = /\(\s*Order\s*#\s*\d+\s*\)/;

/** The footer: a line reading PAGE, then the printed page number. */
const FOOTER_LABEL = /^\s*PAGE\s*$/;
const FOOTER_NUMBER = /^\s*\d{1,3}\s*$/;

/**
 * @param {string} text One page from pdftotext.
 * @returns {string} The page without watermark or footer. Other lines of bare
 * numbers are kept: outside layout mode, table cells land one to a line.
 */
export function cleanPage(text) {
	const lines = text.split(/\r?\n/);
	const kept = [];
	for (let i = 0; i < lines.length; i++) {
		if (WATERMARK.test(lines[i])) continue;
		if (FOOTER_LABEL.test(lines[i])) {
			// Skip blank lines between the label and its number, then the number.
			let next = i + 1;
			while (next < lines.length && !lines[next].trim()) next++;
			if (FOOTER_NUMBER.test(lines[next] ?? "")) i = next;
			continue;
		}
		kept.push(lines[i]);
	}
	return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function pageCount(pdf) {
	const info = execFileSync("pdfinfo", [pdf], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
	return Number(/^Pages:\s+(\d+)/m.exec(info)?.[1] ?? 0);
}

function main() {
	const { values } = parseArgs({
		options: {
			pdf: { type: "string" },
			pages: { type: "string" },
			layout: { type: "boolean", default: false },
			table: { type: "boolean", default: false }
		}
	});
	const pdf = values.pdf ?? process.env.SPYCRAFT_PDF ?? DEFAULT_PDF;
	if (!existsSync(pdf)) {
		console.error(`Rulebook not found at ${pdf}. Pass --pdf <path> or set SPYCRAFT_PDF.`);
		process.exit(1);
	}

	const total = pageCount(pdf);
	const [first, last = first] = values.pages
		? values.pages.split("-").map(Number)
		: [1, total];

	const mode = values.table ? "table" : values.layout ? "layout" : "pages";
	mkdirSync(join(EXTRACT, mode), { recursive: true });
	for (let page = first; page <= last; page++) {
		const args = ["-enc", "UTF-8", "-f", String(page), "-l", String(page)];
		if (mode !== "pages") args.push(`-${mode}`);
		const text = execFileSync("pdftotext", [...args, pdf, "-"], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
			maxBuffer: 16 * 1024 * 1024
		});
		writeFileSync(pagePath(mode, page), cleanPage(text));
	}
	console.log(`Wrote pages ${first}–${last} of ${total} to .extract/${mode}/.`);
}

// Run only from the command line, so tests can import cleanPage.
if (import.meta.filename === process.argv[1]) main();
