/**
 * `npm run parse`: the parse stage of the data pipeline (docs/extraction.md).
 * Reads your extracted pages in .extract/ and brings the character
 * compendiums in packs/src up to date:
 *
 *   classes      30 classes (Chapter 1, p32–87)
 *   talents      28 Talents (p20–23)
 *   specialties  40 Specialties (p23–28)
 *   feats        314 feats in 13 trees (Chapter 3, p174–211)
 *
 * Parsed fields (names, numbers, tables, prerequisites, sources) are
 * rewritten every run. Written fields (descriptions, ability descriptions,
 * origin grants) are kept. Drafts carrying the book's text for authors to
 * summarize go to .extract/drafts/, which never leaves this machine.
 *
 * Extract first:
 *   npm run extract -- --pages 20-92
 *   npm run extract -- --pages 172-211
 *   npm run extract -- --pages 32-87 --table
 *
 * Options:
 *   --check   report what would change without writing packs/src
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { FEAT_TREES } from "../module/config.js";
import { maxClassLevel } from "../module/rules/classes.js";
import { EXTRACT, PACKS_SRC, ROOT, pagePath, readPack } from "./files.js";
import { CLASS_OVERRIDES, CLASS_PAGES, classSection, parseClassProse, parseClassTables, tableAbilities } from "./parse/classes.js";
import { classDocument, featDocument, fileName, folderDocument, originDocument } from "./parse/documents.js";
import { parseFeats } from "./parse/feats.js";
import { parseOrigins } from "./parse/origins.js";
import { normalizePrerequisites } from "./parse/prerequisites.js";

/** English names of the feat trees, for the feat pack's folders (p173). */
const TREE_NAMES = JSON.parse(readFileSync(join(ROOT, "languages", "en.json"), "utf8")).spycraft.featTrees;

function readPage(mode, page) {
	const path = pagePath(mode, page);
	if (!existsSync(path)) {
		const flag = mode === "table" ? " --table" : mode === "layout" ? " --layout" : "";
		throw new Error(`Missing ${path}. Run: npm run extract -- --pages ${page}-${page}${flag}`);
	}
	return readFileSync(path, "utf8");
}

const pages = (mode, first, last) => Array.from({ length: last - first + 1 }, (_, index) => ({
	page: first + index,
	text: readPage(mode, first + index)
}));

/** Every class, with its prose mechanics, table and ability names. */
function parseClasses() {
	const tablesByPage = new Map();
	return CLASS_PAGES.map((entry, index) => {
		if (!tablesByPage.has(entry.tablePage)) tablesByPage.set(entry.tablePage, parseClassTables(readPage("table", entry.tablePage)));
		const rows = tablesByPage.get(entry.tablePage).shift() ?? [];
		const expected = maxClassLevel(entry.tier);
		if (rows.length !== expected) throw new Error(`${entry.name}: found ${rows.length} table rows on p${entry.tablePage}, expected ${expected}.`);

		const text = pages("pages", entry.page, Math.min(entry.page + 4, 92)).map(({ text }) => text).join("\n");
		const section = classSection(text, entry.name, CLASS_PAGES[index + 1]?.name ?? null);
		const prose = parseClassProse(section, entry.name);
		return {
			...entry,
			...prose,
			...CLASS_OVERRIDES[entry.name],
			rows,
			abilities: tableAbilities(rows, section),
			section
		};
	});
}

/**
 * Write a pack's documents, reporting what changed. Files for entries the
 * parser no longer produces are removed.
 */
function writePack(pack, documents, { check }) {
	const dir = join(PACKS_SRC, pack);
	const before = readPack(pack);
	const after = new Map(documents.map((doc) => [fileName(doc.name), doc]));
	const changes = { added: [], changed: [], removed: [] };
	for (const [file, doc] of after) {
		const text = `${JSON.stringify(doc, null, "\t")}\n`;
		if (!before.has(file)) changes.added.push(file);
		else if (`${JSON.stringify(before.get(file), null, "\t")}\n` !== text) changes.changed.push(file);
		if (!check) {
			mkdirSync(dir, { recursive: true });
			writeFileSync(join(dir, file), text);
		}
	}
	for (const file of before.keys()) {
		if (after.has(file)) continue;
		changes.removed.push(file);
		if (!check) rmSync(join(dir, file));
	}
	const summary = Object.entries(changes).filter(([, files]) => files.length).map(([kind, files]) => `${files.length} ${kind}`);
	console.log(`${pack}: ${documents.length} documents${summary.length ? ` (${summary.join(", ")})` : ", unchanged"}`);
}

/** Entries still waiting for a description in our own words. */
function unwritten(documents) {
	return documents.filter((doc) => doc._key.startsWith("!items!") && !doc.system.description).map((doc) => doc.name);
}

function main() {
	const { values } = parseArgs({ options: { check: { type: "boolean", default: false } } });
	const current = Object.fromEntries(["classes", "talents", "specialties", "feats"].map((pack) => [pack, readPack(pack)]));
	const existing = (pack, name) => current[pack].get(fileName(name)) ?? null;

	// Feats, foldered by tree.
	const feats = parseFeats(pages("pages", 174, 211)).map((feat) => ({ ...feat, prerequisites: normalizePrerequisites(feat.prerequisites) }));
	const treeFolders = FEAT_TREES.map((tree, index) => folderDocument("feats", TREE_NAMES[tree], (index + 1) * 100000));
	const featDocs = [
		...treeFolders,
		...feats.map((feat, index) => featDocument(feat, existing("feats", feat.name), {
			folder: treeFolders[FEAT_TREES.indexOf(feat.tree)]._id,
			sort: (index + 1) * 100
		}))
	];

	// Classes, foldered by tier.
	const classes = parseClasses();
	const tierFolders = { base: folderDocument("classes", "Base Classes", 100000), expert: folderDocument("classes", "Expert Classes", 200000) };
	const classDocs = [
		...Object.values(tierFolders),
		...classes.map((cls, index) => classDocument(cls, existing("classes", cls.name), { folder: tierFolders[cls.tier]._id, sort: (index + 1) * 100 }))
	];

	// Origins.
	const origins = parseOrigins(pages("pages", 20, 28));
	const talentDocs = origins.filter(({ kind }) => kind === "talent")
		.map((origin, index) => originDocument(origin, existing("talents", origin.name), { sort: (index + 1) * 100 }));
	const specialtyDocs = origins.filter(({ kind }) => kind === "specialty")
		.map((origin, index) => originDocument(origin, existing("specialties", origin.name), { sort: (index + 1) * 100 }));

	// Drafts for authors, with the book's text. Local only.
	const drafts = join(EXTRACT, "drafts");
	mkdirSync(drafts, { recursive: true });
	writeFileSync(join(drafts, "feats.json"), JSON.stringify(feats, null, "\t"));
	writeFileSync(join(drafts, "classes.json"), JSON.stringify(classes, null, "\t"));
	writeFileSync(join(drafts, "origins.json"), JSON.stringify(origins, null, "\t"));

	writePack("classes", classDocs, values);
	writePack("talents", talentDocs, values);
	writePack("specialties", specialtyDocs, values);
	writePack("feats", featDocs, values);

	const missing = [classDocs, talentDocs, specialtyDocs, featDocs].flatMap(unwritten);
	if (missing.length) console.log(`${missing.length} entries have no description yet.`);
	console.log(`Drafts for authors are in ${drafts}.`);
}

main();
