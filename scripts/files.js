/**
 * Where the data pipeline keeps its files, shared by the scripts and the
 * tests: the compendium sources in packs/src and the extracted pages in
 * .extract/ (docs/extraction.md).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..");
export const PACKS_SRC = join(ROOT, "packs", "src");
/** Written descriptions that several compendium entries share, by the book's heading. */
export const PACKS_TEXT = join(ROOT, "packs", "text");
export const EXTRACT = join(ROOT, ".extract");

/**
 * The file an extracted page is kept in.
 * @param {"pages"|"layout"|"table"} mode
 * @param {number} page A PDF page.
 * @returns {string}
 */
export const pagePath = (mode, page) => join(EXTRACT, mode, `${String(page).padStart(3, "0")}.txt`);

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
