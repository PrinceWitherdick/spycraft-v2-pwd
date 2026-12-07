/**
 * `npm run overlap`: check that compendium text is in our own words
 * (docs/LEGAL.md). For every description and journal page in packs/src, and every wiki page in
 * wiki/, finds the longest run
 * of consecutive words it shares with your extracted pages, and lists those
 * at or over a threshold. Runs through name lists (a class's menu of other
 * classes' abilities, say) are expected; sentences shouldn't be.
 *
 * Reads .extract/pages, and the supplements' pages under .extract/books/<key>/pages where they were extracted
 * (module/rules/books.js), so it only runs where the rulebook was extracted. It prints matching runs to the terminal
 * and writes nothing.
 *
 * Options:
 *   --min <n>    list texts sharing n or more words in a row (default 12)
 *   --file <f>   check only packs/text/<f>.json
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { BOOK_LIST } from "../module/rules/books.js";
import { EXTRACT, PACKS_SRC, ROOT, extractDir, readPack, readText } from "./files.js";

const PAGES = join(EXTRACT, "pages");

/** Every extracted page of every book: the rulebook's, and each supplement's where it was extracted. */
function everyPage() {
	return BOOK_LIST.map((book) => join(extractDir(book.key), "pages")).filter((dir) => existsSync(dir))
		.flatMap((dir) => readdirSync(dir).map((file) => readFileSync(join(dir, file), "utf8")));
}
/** Runs shorter than this are stock phrases ("equal to your starting action dice"). */
const GRAM = 8;

/** Lower-case words, with markup and link syntax dropped. */
export function words(text) {
	return String(text ?? "")
		.replace(/<[^>]+>/g, " ")
		.replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, "$1")
		.toLowerCase()
		.replace(/[‘’]/g, "'")
		.replace(/[^a-z0-9' ]+/g, " ")
		.split(/\s+/)
		.filter(Boolean);
}

/**
 * The longest run of words `text` shares with the book.
 * @param {string} text
 * @param {Set<string>} grams Every run of GRAM words in the book.
 * @returns {{length: number, run: string}}
 */
export function longestShared(text, grams) {
	const list = words(text);
	let best = { length: 0, run: "" };
	let start = -1;
	for (let i = 0; i + GRAM <= list.length; i++) {
		if (!grams.has(list.slice(i, i + GRAM).join(" "))) {
			start = -1;
			continue;
		}
		if (start < 0) start = i;
		const length = i - start + GRAM;
		if (length > best.length) best = { length, run: list.slice(start, start + length).join(" ") };
	}
	return best;
}

function main() {
	const { values } = parseArgs({ options: { min: { type: "string", default: "12" }, file: { type: "string" } } });
	const min = Number(values.min);
	if (!existsSync(PAGES)) {
		console.error("No extracted pages. Run npm run extract first (docs/extraction.md).");
		process.exit(1);
	}
	const book = words(everyPage().join(" "));
	const grams = new Set();
	for (let i = 0; i + GRAM <= book.length; i++) grams.add(book.slice(i, i + GRAM).join(" "));

	const flagged = [];
	for (const pack of values.file ? [] : readdirSync(PACKS_SRC)) {
		for (const doc of readPack(pack).values()) {
			// A journal entry's text is in its pages (packs/src/journal).
			const texts = doc.pages ? doc.pages.map((page) => [`${doc.name} / ${page.name}`, page.text?.content])
				: doc.system ? [[doc.name, doc.system.description], ...(doc.system.abilities ?? []).map((ability) => [`${doc.name} / ${ability.name}`, ability.description])]
					: [];
			for (const [name, text] of texts) {
				const shared = longestShared(text, grams);
				if (shared.length >= min) flagged.push({ name: `${pack}: ${name}`, ...shared });
			}
		}
	}
	// Written text the parse stage shares between entries (docs/extraction.md).
	for (const [file, entries] of readText()) {
		if (values.file && file !== values.file) continue;
		for (const [name, text] of Object.entries(entries)) {
			const shared = longestShared(text, grams);
			if (shared.length >= min) flagged.push({ name: `text/${file}: ${name}`, ...shared });
		}
	}
	// Rules summaries in the localization, such as the weapon and vehicle qualities' tooltips.
	const strings = (node, path) => (typeof node === "string" ? [[path, node]]
		: Object.entries(node ?? {}).flatMap(([key, value]) => strings(value, path ? `${path}.${key}` : key)));
	for (const [key, text] of values.file ? [] : strings(JSON.parse(readFileSync(join(ROOT, "languages", "en.json"), "utf8")), "")) {
		const shared = longestShared(text, grams);
		if (shared.length >= min) flagged.push({ name: `en.json: ${key}`, ...shared });
	}
	// The wiki's hand-written pages (scripts/wiki.js); its other pages are the guides, checked above.
	const wiki = join(ROOT, "wiki");
	for (const file of values.file || !existsSync(wiki) ? [] : readdirSync(wiki).filter((name) => name.endsWith(".md"))) {
		const shared = longestShared(readFileSync(join(wiki, file), "utf8"), grams);
		if (shared.length >= min) flagged.push({ name: `wiki: ${file}`, ...shared });
	}
	flagged.sort((a, b) => b.length - a.length);
	for (const { name, length, run } of flagged) console.log(`${length}\t${name}\n\t${run}`);
	console.log(`${flagged.length} text(s) share ${min}+ consecutive words with the extracted pages.`);
}

if (import.meta.filename === process.argv[1]) main();
