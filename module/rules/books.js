/**
 * The books this system reads: the Spycraft 2.0 Rulebook, and the Bag Full of
 * Guns supplements (Crafty Games, 2006–2008), each an OGL product whose gear
 * tables the packs carry and whose text the importer reads from the GC's own
 * PDF (docs/LEGAL.md, docs/extraction.md).
 *
 * Every compendium entry's `system.source` names its book and PDF page:
 * "Spycraft 2.0 Rulebook p174", "Bag Full of Guns: Red Heat p6". Page numbers
 * are PDF pages, not printed ones (the rulebook's printed page 1 is PDF page 3).
 *
 * Pure: no Foundry globals.
 */
import { EXPECTED_PAGES, LANDMARKS } from "./book-text.js";

/** The rulebook's key: the book every source without another book's name cites. */
export const RULEBOOK = "rulebook";

/**
 * @typedef {object} Book
 * @property {string} key          Short id, used in file names and settings.
 * @property {string} title        The book's name, as its `source` strings open.
 * @property {string} short        A short name for buttons and folders.
 * @property {number} pages        How many pages the PDF the system was written against has.
 * @property {{page: number, text: string}[]} landmarks Text found on a page of that PDF, to tell it from another file.
 * @property {string} pdfFile      The name the importer keeps the GC's copy under in the Data folder.
 * @property {string} textFile     The file the importer saves the book's text to.
 * @property {{first: number, last: number}|null} qualityPages Where the book defines weapon qualities, if it does.
 * @property {boolean} [core]      The rulebook: read for art, Strategy cards and the rest besides entries.
 */

/** @type {Readonly<Record<string, Book>>} */
export const BOOKS = Object.freeze({
	[RULEBOOK]: Object.freeze({
		key: RULEBOOK,
		title: "Spycraft 2.0 Rulebook",
		short: "Rulebook",
		pages: EXPECTED_PAGES,
		landmarks: LANDMARKS,
		pdfFile: "spycraft-2.0-rulebook.pdf",
		textFile: "book-text.json",
		qualityPages: null,
		core: true
	}),
	"bfog-rifle": Object.freeze({
		key: "bfog-rifle",
		title: "Bag Full of Guns: This Is My Rifle",
		short: "This Is My Rifle",
		pages: 7,
		landmarks: Object.freeze([{ page: 3, text: "the first of the Bag Full of Guns" }]),
		pdfFile: "bag-full-of-guns-this-is-my-rifle.pdf",
		textFile: "book-text-bfog-rifle.json",
		qualityPages: Object.freeze({ first: 4, last: 4 })
	}),
	"bfog-red-heat": Object.freeze({
		key: "bfog-red-heat",
		title: "Bag Full of Guns: Red Heat",
		short: "Red Heat",
		pages: 8,
		landmarks: Object.freeze([{ page: 3, text: "the second volume" }]),
		pdfFile: "bag-full-of-guns-red-heat.pdf",
		textFile: "book-text-bfog-red-heat.json",
		qualityPages: Object.freeze({ first: 3, last: 3 })
	}),
	"bfog-gun": Object.freeze({
		key: "bfog-gun",
		title: "Bag Full of Guns: This Is My Gun",
		short: "This Is My Gun",
		pages: 12,
		landmarks: Object.freeze([{ page: 3, text: "the third volume" }]),
		pdfFile: "bag-full-of-guns-this-is-my-gun.pdf",
		textFile: "book-text-bfog-gun.json",
		qualityPages: Object.freeze({ first: 3, last: 3 })
	}),
	"bfog-dragons-fury": Object.freeze({
		key: "bfog-dragons-fury",
		title: "Bag Full of Guns: Dragon's Fury",
		short: "Dragon's Fury",
		pages: 11,
		landmarks: Object.freeze([{ page: 3, text: "the fourth volume" }]),
		pdfFile: "bag-full-of-guns-dragons-fury.pdf",
		textFile: "book-text-bfog-dragons-fury.json",
		qualityPages: Object.freeze({ first: 3, last: 3 })
	})
});

/** Packs whose entries have text worth reading from a book. The NPCs' stat blocks are already in their sheets. */
export const TEXT_PACKS = Object.freeze(["classes", "talents", "specialties", "feats", "gear", "gadgets", "armor", "weapons", "vehicles", "upgrades", "strategies"]);

/** Every book, the rulebook first. */
export const BOOK_LIST = Object.freeze(Object.values(BOOKS));

/** The supplements: every book but the rulebook. */
export const EXPANSIONS = Object.freeze(BOOK_LIST.filter((book) => !book.core));

/**
 * A book by key.
 * @param {string} key
 * @returns {Book}
 */
export function bookOf(key) {
	const book = BOOKS[key];
	if (!book) throw new Error(`No book "${key}".`);
	return book;
}

/**
 * The book a `system.source` cites: the one whose title it opens with, or
 * the rulebook when it names none ("p174" alone is the rulebook's too).
 * @param {string} source
 * @returns {Book}
 */
export function sourceBook(source) {
	const text = String(source ?? "").trim();
	return BOOK_LIST.find((book) => !book.core && text.startsWith(book.title)) ?? BOOKS[RULEBOOK];
}

/**
 * A `system.source` for a page of a book.
 * @param {number} page PDF page.
 * @param {string} [key=RULEBOOK]
 * @returns {string}
 */
export function sourceFor(page, key = RULEBOOK) {
	return `${bookOf(key).title} p${page}`;
}

/**
 * Where the pages a book's text is extracted to sit under `.extract/`: the
 * rulebook's at its root, as they always were; a supplement's under
 * `books/<key>/`.
 * @param {string} [key=RULEBOOK]
 * @returns {string[]} Path parts.
 */
export const extractParts = (key = RULEBOOK) => (bookOf(key).core ? [] : ["books", key]);

/**
 * @typedef {object} BookFile What the importer saved for one book.
 * @property {Map<string, object>} entries By "<pack>.<id>".
 * @property {object} tables The tables it read whole, by name.
 * @property {Record<string, string>} art Named pictures, by key (an import from before the bookArt setting).
 */

/** @returns {BookFile} A book with nothing read. */
export const emptyBookFile = () => ({ entries: new Map(), tables: {}, art: {} });

/**
 * Every imported book's text as one: the entries of all of them, the
 * rulebook's tables with the supplements' weapon qualities added where the
 * rulebook defines none, and the rulebook's pictures.
 * @param {Map<string, BookFile>} files By book key.
 * @returns {{entries: Map<string, object>, tables: object, art: Record<string, string>, books: Map<string, BookFile>}}
 */
export function mergeBookTexts(files) {
	const core = files.get(RULEBOOK) ?? emptyBookFile();
	// The rulebook's own map serves when no supplement adds to it.
	const entries = files.size > (files.has(RULEBOOK) ? 1 : 0) ? new Map(core.entries) : core.entries;
	const weapons = { ...(core.tables.gearQualities?.weapons ?? {}) };
	let more = false;
	for (const [key, file] of files) {
		if (key === RULEBOOK) continue;
		for (const [id, entry] of file.entries) entries.set(id, entry);
		for (const [code, text] of Object.entries(file.tables.gearQualities?.weapons ?? {})) {
			if (weapons[code] || !text) continue;
			weapons[code] = text;
			more = true;
		}
	}
	const tables = { ...core.tables };
	if (more) tables.gearQualities = { ...(core.tables.gearQualities ?? {}), weapons };
	return { entries, tables, art: core.art ?? {}, books: files };
}
