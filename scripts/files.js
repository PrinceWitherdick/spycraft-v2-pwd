/**
 * Where the data pipeline keeps its files, shared by the scripts and the
 * tests: the compendium sources in packs/src and the extracted pages in
 * .extract/ (docs/extraction.md).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RULEBOOK, extractParts } from "../module/rules/books.js";
import { SYSTEM_PATH } from "../module/system-id.js";

export const ROOT = join(import.meta.dirname, "..");

/**
 * The checkout's copy of a file Foundry serves from the system's folder.
 * @param {string} url A `systems/<id>/…` path.
 * @returns {string}
 */
export function systemFile(url) {
	const prefix = `${SYSTEM_PATH}/`;
	if (!url.startsWith(prefix)) throw new Error(`Not a path in the system's folder: ${url}`);
	return join(ROOT, url.slice(prefix.length));
}
/**
 * The system as a smoke sandbox holds it: what system.json loads, plus the suite itself and the GM's test macros, which
 * the world reads when it loads (module/test-macros.js). Packs are compiled rather than copied, since the built ones may
 * be locked by an open world.
 */
export const SYSTEM_FILES = Object.freeze(["system.json", "spycraft.js", "module", "templates", "styles", "languages", "assets", "tests/foundry", "tests/macros"]);
export const PACKS_SRC = join(ROOT, "packs", "src");
/** Written descriptions that several compendium entries share, by the book's heading. */
export const PACKS_TEXT = join(ROOT, "packs", "text");
export const EXTRACT = join(ROOT, ".extract");
/** Foundry's resources/app, which the sandbox runs and pdf.js is read from; FOUNDRY_APP overrides it. */
export const FOUNDRY_APP = process.env.FOUNDRY_APP ?? "Z:/Foundry/Foundry Virtual Tabletop/resources/app";

/**
 * A document's folders, the one it sits in first, then each folder above that.
 * @template T
 * @param {Map<string, T>} folders By id.
 * @param {string|null|undefined} id The folder the document sits in.
 * @param {(folder: T) => string|null|undefined} [parentOf] A folder's own folder; by default its `folder`.
 * @returns {T[]}
 */
export function folderChain(folders, id, parentOf = (folder) => folder.folder) {
	const chain = [];
	for (let folder = folders.get(id); folder && !chain.includes(folder); folder = folders.get(parentOf(folder))) chain.push(folder);
	return chain;
}

/**
 * Where a book's extracted pages go: the rulebook's straight under `.extract/`, a supplement's under
 * `.extract/books/<key>/` (module/rules/books.js).
 * @param {string} [book=RULEBOOK] A book's key.
 * @returns {string}
 */
export const extractDir = (book = RULEBOOK) => join(EXTRACT, ...extractParts(book));

/**
 * The file an extracted page is kept in.
 * @param {"pages"|"layout"|"table"} mode
 * @param {number} page A PDF page.
 * @param {string} [book=RULEBOOK] A book's key.
 * @returns {string}
 */
export const pagePath = (mode, page, book = RULEBOOK) => join(extractDir(book), mode, `${String(page).padStart(3, "0")}.txt`);

/**
 * Every written-text map in packs/text: `{ "<book heading>": "<p>…</p>" }`.
 * @returns {Map<string, Record<string, string>>} By file name, without ".json".
 */
export function readText() {
	if (!existsSync(PACKS_TEXT)) return new Map();
	return new Map(readdirSync(PACKS_TEXT).filter((file) => file.endsWith(".json"))
		.map((file) => [file.replace(/\.json$/, ""), JSON.parse(readFileSync(join(PACKS_TEXT, file), "utf8"))]));
}

/**
 * Every JSON document in a pack's sources, by file name.
 * @param {string} pack
 * @returns {Map<string, object>} Empty if the pack has no folder yet.
 */
export function readPack(pack) {
	const dir = join(PACKS_SRC, pack);
	if (!existsSync(dir)) return new Map();
	return new Map(readdirSync(dir).filter((file) => file.endsWith(".json"))
		.map((file) => [file, JSON.parse(readFileSync(join(dir, file), "utf8"))]));
}
