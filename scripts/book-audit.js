/**
 * `node scripts/book-audit.js [--book <key>] [--show <pack>.<id>]`: the importer's read of a book, in plain node, on the
 * text items `node scripts/book-items.js` saved (module/importer/book-text.js does the same in Foundry: pageLines, then
 * findEntries over every compendium entry citing the book, and the book's weapon qualities). Prints the entries it
 * misses, those whose text looks cut short, and the qualities it found. Development only: what it prints is the book's
 * text and stays on this machine.
 *
 *   --book <key>  which book (module/rules/books.js; default the rulebook, whose read is the fuller one in Foundry)
 *   --show <key>  print one entry's text: weapons.<id>
 */
import { parseArgs } from "node:util";
import { WEAPON_QUALITIES } from "../module/rules/weapons.js";
import { RULEBOOK, TEXT_PACKS, bookOf } from "../module/rules/books.js";
import { findEntries, linesIn, missingLandmarks, pageLines } from "../module/rules/book-text.js";
import { wantedEntry } from "../module/rules/book-aliases.js";
import { readGearQualityText } from "../module/rules/gear-quality-text.js";
import { readItems } from "./book-items.js";
import { readPack } from "./files.js";

const { values } = parseArgs({ options: { book: { type: "string", default: RULEBOOK }, show: { type: "string" } } });
const book = bookOf(values.book);
const items = readItems(book.key);
if (!items.size) throw new Error(`No text items for ${book.title}: run node scripts/book-items.js --book ${book.key} first.`);
const pages = new Map([...items].map(([number, page]) => [number, pageLines(page)]));

/**
 * Every compendium entry citing the book, as the importer looks for them (without the classes' abilities, and without
 * the Strategy cards, which the importer reads with a reader of their own).
 */
const entries = [];
for (const pack of TEXT_PACKS.filter((name) => name !== "strategies")) {
	for (const doc of readPack(pack).values()) {
		const entry = doc._key.startsWith("!items!") && wantedEntry(book, pack, doc);
		if (entry) entries.push(entry);
	}
}
const { found, missing } = findEntries(pages, entries);

if (values.show) {
	console.log(JSON.stringify(found[values.show] ?? null, null, 1));
	process.exit(0);
}

console.log(`${book.title}: ${items.size} pages (expected ${book.pages}); landmarks missing on pages: ${missingLandmarks(pages, book.landmarks).join(", ") || "none"}.`);
console.log(`Entries: ${Object.keys(found).length} of ${entries.length} found.`);
console.log(`Missing: ${missing.map((key) => entries.find((entry) => entry.key === key)?.name ?? key).join("; ") || "none"}`);
const short = Object.entries(found).filter(([, { text }]) => text.replace(/<[^>]+>/g, "").length < 80);
console.log(`Shorter than 80 letters: ${short.map(([key]) => entries.find((entry) => entry.key === key)?.name ?? key).join("; ") || "none"}`);
if (book.qualityPages) {
	const qualities = readGearQualityText(linesIn(pages, book.qualityPages), Object.keys(WEAPON_QUALITIES));
	console.log(`Weapon qualities read: ${Object.keys(qualities).join(", ") || "none"}`);
}
