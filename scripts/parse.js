/**
 * `npm run parse`: the parse stage of the data pipeline (docs/extraction.md).
 * Reads your extracted pages in .extract/ and brings the compendiums in
 * packs/src up to date:
 *
 *   classes      30 classes (Chapter 1, p32–87)
 *   talents      28 Talents (p20–23)
 *   specialties  40 Specialties (p23–28)
 *   feats        314 feats in 13 trees (Chapter 3, p174–211)
 *   gear         Electronic, Resource, Security and Tradecraft picks and the kits (Tables 4.9, 4.11, 4.12, 4.15; p215–217),
 *                and the sample Common Items with rules (p214)
 *   gadgets      gadget Mechanisms (Table 4.10)
 *   armor        armor and protective gear (Table 4.13)
 *   weapons      melee, hurled, firearm and heavy weapons (Tables 4.30–4.59)
 *   vehicles     vehicles (Tables 4.16–4.27)
 *   upgrades     armor, vehicle and weapon upgrades, vehicle weapons, detonators and ammunition (Tables 4.14, 4.28, 4.29, 4.60–4.62)
 *   (the gear packs also take the Bag Full of Guns supplements' tables, from .extract/books/<key>/table/ where a
 *   book was extracted with `npm run extract -- --book <key> --table`; a book not extracted keeps its entries as
 *   they are; module/rules/books.js)
 *   npcs         the sample NPCs and animals (p455–458), the security drone (p285) and the vehicle crew
 *                member (p291), with their feats and origins from the packs above
 *   strategies   the 137 Dramatic Conflict Strategy cards (p478–493), built from
 *                module/rules/conflict-strategies.js; it needs no extracted pages
 *
 * Parsed fields (names, numbers, tables, prerequisites, sources) are
 * rewritten every run. Written fields (descriptions, ability descriptions,
 * origin grants) are kept. Gear descriptions are the exception: they're
 * assembled every run from the text written in packs/text, and so are the
 * Strategies' summaries, from the rules table and languages/en.json. Drafts
 * carrying the book's text for authors to summarize go to .extract/drafts/, which
 * never leaves this machine.
 *
 * Extract first:
 *   npm run extract -- --pages 20-92
 *   npm run extract -- --pages 172-211
 *   npm run extract -- --pages 32-87 --table
 *   npm run extract -- --pages 213-323
 *   npm run extract -- --pages 213-323 --table
 *   npm run extract -- --pages 455-458
 *   npm run extract -- --pages 285-285
 *   npm run extract -- --pages 291-291
 *
 * Options:
 *   --check        report what would change without writing packs/src
 *   --only <pack>  sync one pack: "strategies", "classes", "talents", "specialties", "feats", "npcs" (which reads only
 *                  its own pages and the item packs), or "gear" (the gear packs alone, from p215–217 and the gear
 *                  tables)
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { FEAT_TREES } from "../module/config.js";
import { EXPANSIONS, sourceBook } from "../module/rules/books.js";
import { abilityKey, classAbilityLevels, maxClassLevel } from "../module/rules/classes.js";
import { unknownQualities } from "../module/rules/gear-codes.js";
import { GEAR_RULE_FIELDS } from "../module/rules/gear-rules.js";
import { VEHICLE_QUALITIES, WEAPON_QUALITIES } from "../module/rules/weapons.js";
import { EXTRACT, PACKS_SRC, ROOT, folderChain, pagePath, readPack, readText } from "./files.js";
import { CLASS_OVERRIDES, CLASS_PAGES, classSection, fixTableCells, parseClassProse, parseClassTables, tableAbilities } from "./parse/classes.js";
import { classDocument, featDocument, fileName, folderDocument, originDocument } from "./parse/documents.js";
import { bookFeats } from "./parse/feats.js";
import { npcDocument, splitStatBlocks } from "./parse/npcs.js";
import { BOOK_TABLES, CELL_FIXES, COMMON_ITEMS, GEAR_TABLES, buildGearEntries, commonItemEntry, gearDocuments, kitEntry, parseKits, readGearTables } from "./parse/gear.js";
import { describe, textIndex } from "./parse/gear-text.js";
import { parseOrigins } from "./parse/origins.js";
import { normalizePrerequisites } from "./parse/prerequisites.js";
import { STRATEGY_PACK, strategyDocuments } from "./parse/strategies.js";

/** The English strings, for folder names and written summaries. */
const LANG = JSON.parse(readFileSync(join(ROOT, "languages", "en.json"), "utf8"));

/** English names of the feat trees, for the feat pack's folders (p173). */
const TREE_NAMES = LANG.spycraft.featTrees;

function readPage(mode, page, book) {
	const path = pagePath(mode, page, book);
	if (!existsSync(path)) {
		const flag = mode === "table" ? " --table" : mode === "layout" ? " --layout" : "";
		throw new Error(`Missing ${path}. Run: npm run extract --${book ? ` --book ${book}` : ""} --pages ${page}-${page}${flag}`);
	}
	return readFileSync(path, "utf8");
}

const pages = (mode, first, last, book) => Array.from({ length: last - first + 1 }, (_, index) => ({
	page: first + index,
	text: readPage(mode, first + index, book)
}));

/** Every class, with its prose mechanics, table and ability names. */
function parseClasses() {
	const tablesByPage = new Map();
	return CLASS_PAGES.map((entry, index) => {
		if (!tablesByPage.has(entry.tablePage)) tablesByPage.set(entry.tablePage, parseClassTables(readPage("table", entry.tablePage)));
		// Where the printed table and the ability's own text disagree, the cell holds the text's value (TABLE_CELL_FIXES).
		const rows = fixTableCells(entry.name, tablesByPage.get(entry.tablePage).shift() ?? []);
		const expected = maxClassLevel(entry.tier);
		if (rows.length !== expected) throw new Error(`${entry.name}: found ${rows.length} table rows on p${entry.tablePage}, expected ${expected}.`);

		const text = pages("pages", entry.page, Math.min(entry.page + 4, 92)).map(({ text }) => text).join("\n");
		const section = classSection(text, entry.name, CLASS_PAGES[index + 1]?.name ?? null);
		const prose = parseClassProse(section, entry.name, text);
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

/** Documents kept in files named after them, as `npm run unpack` names new entries. */
const byName = (documents) => documents.map((document) => ({ file: fileName(document.name), document }));

/**
 * Write a pack's documents, reporting what changed. Files for entries the
 * parser no longer produces are removed.
 * @param {string} pack
 * @param {{file: string, document: object}[]} entries
 * @param {{check: boolean}} options
 */
function writePack(pack, entries, { check }) {
	const dir = join(PACKS_SRC, pack);
	const before = readPack(pack);
	const documents = entries.map(({ document }) => document);
	const after = new Map(entries.map(({ file, document }) => [file, document]));
	if (after.size !== entries.length) throw new Error(`${pack}: two documents share a file name.`);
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

/** The packs read from the rulebook's prose and class tables, in the order written. */
const PROSE_PACKS = Object.freeze(["classes", "talents", "specialties", "feats"]);

function main() {
	const { values } = parseArgs({ options: { check: { type: "boolean", default: false }, only: { type: "string" } } });
	const only = [STRATEGY_PACK, "npcs", "gear", ...PROSE_PACKS];
	if (values.only && !only.includes(values.only)) throw new Error(`--only supports ${only.map((pack) => `"${pack}"`).join(", ")}.`);
	if (values.only === "npcs") return void parseNpcs(values);
	const drafts = join(EXTRACT, "drafts");
	if (values.only === "gear") {
		mkdirSync(drafts, { recursive: true });
		return void parseGear(values, drafts);
	}
	if (PROSE_PACKS.includes(values.only)) {
		mkdirSync(drafts, { recursive: true });
		return void parseProse(values, drafts, [values.only]);
	}
	// The Strategies come from the rules table, not the pages, so they come first and need no .extract.
	writePack(STRATEGY_PACK, strategyDocuments(LANG), values);
	if (values.only) return;
	mkdirSync(drafts, { recursive: true });
	parseProse(values, drafts, PROSE_PACKS);
	parseGear(values, drafts);
	parseNpcs(values);
	console.log(`Drafts for authors are in ${drafts}.`);
}

/**
 * The packs read from the prose: classes (and their tables), Talents, Specialties and feats.
 * @param {{check: boolean}} values
 * @param {string} drafts Where the drafts for authors go.
 * @param {string[]} packs Which of PROSE_PACKS to sync.
 */
function parseProse(values, drafts, packs) {
	const existing = (pack) => {
		const current = readPack(pack);
		return (name) => current.get(fileName(name)) ?? null;
	};
	// The Talents and the Specialties are read from the same pages (p20–28), once for both.
	let origins = null;
	const originDocuments = (kind, pack) => {
		if (!origins) {
			origins = parseOrigins(pages("pages", 20, 28));
			writeFileSync(join(drafts, "origins.json"), JSON.stringify(origins, null, "\t"));
		}
		const written = existing(pack);
		return origins.filter((origin) => origin.kind === kind).map((origin, index) => originDocument(origin, written(origin.name), { sort: (index + 1) * 100 }));
	};
	const builders = {
		// Classes, foldered by tier.
		classes() {
			const classes = parseClasses();
			writeFileSync(join(drafts, "classes.json"), JSON.stringify(classes, null, "\t"));
			const written = existing("classes");
			const tierFolders = { base: folderDocument("classes", "Base Classes", 100000), expert: folderDocument("classes", "Expert Classes", 200000) };
			return [
				...Object.values(tierFolders),
				...classes.map((cls, index) => classDocument(cls, written(cls.name), { folder: tierFolders[cls.tier]._id, sort: (index + 1) * 100 }))
			];
		},
		talents: () => originDocuments("talent", "talents"),
		specialties: () => originDocuments("specialty", "specialties"),
		// Feats, foldered by tree.
		feats() {
			const feats = bookFeats(pages("pages", 174, 211)).map((feat) => ({ ...feat, prerequisites: normalizePrerequisites(feat.prerequisites, feat.name) }));
			writeFileSync(join(drafts, "feats.json"), JSON.stringify(feats, null, "\t"));
			const written = existing("feats");
			const treeFolders = FEAT_TREES.map((tree, index) => folderDocument("feats", TREE_NAMES[tree], (index + 1) * 100000));
			return [
				...treeFolders,
				...feats.map((feat, index) => featDocument(feat, written(feat.name), {
					folder: treeFolders[FEAT_TREES.indexOf(feat.tree)]._id,
					sort: (index + 1) * 100
				}))
			];
		}
	};
	// Every pack is read before any is written, so a page that doesn't parse leaves them all as they were.
	const built = PROSE_PACKS.filter((pack) => packs.includes(pack)).map((pack) => [pack, builders[pack]()]);
	for (const [pack, documents] of built) writePack(pack, byName(documents), values);
	const missing = built.flatMap(([, documents]) => unwritten(documents));
	if (missing.length) console.log(`${missing.length} entries have no description yet.`);
}

/**
 * The sample NPCs (p455–457) and animals (p458), and the NPCs that come with gear: the security drone (p285) and
 * the vehicle crew member (p291), foldered by type. Their feats, Specialties and Talents are copied from the item
 * packs as they stand, so this runs last.
 */
function parseNpcs(values) {
	const loose = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
	const itemsByName = (pack) => new Map([...readPack(pack).values()]
		.filter((doc) => doc._key.startsWith("!items!")).map((doc) => [loose(doc.name), doc]));
	const packs = { feat: itemsByName("feats"), specialty: itemsByName("specialties"), talent: itemsByName("talents") };
	const folders = {
		standard: folderDocument("npcs", "Standard NPCs", 100000, null, "Actor"),
		special: folderDocument("npcs", "Special NPCs", 200000, null, "Actor"),
		animal: folderDocument("npcs", "Animals", 300000, null, "Actor"),
		gear: folderDocument("npcs", "Crews and Drones", 400000, null, "Actor")
	};
	const levels = classAbilityLevels([...readPack("classes").values()].filter((doc) => doc._key.startsWith("!items!")));
	const problems = [];
	// The gear's NPCs are the only stat blocks on their pages.
	const gearBlocks = splitStatBlocks([...pages("pages", 285, 285), ...pages("pages", 291, 291)]).map((block) => ({ ...block, gear: true }));
	const folderOf = (block) => (block.gear ? folders.gear : /\(Special NPC/.test(block.text) ? folders.special
		: /\(Animal/.test(block.text) ? folders.animal : folders.standard)._id;
	const docs = [...splitStatBlocks(pages("pages", 455, 458)), ...gearBlocks].map((block, index) => {
		const { document, missing, unknown } = npcDocument(block, {
			lookup: (type, name) => packs[type].get(loose(name)) ?? null,
			abilityLevel: (ability) => levels.get(abilityKey(ability)) ?? null,
			folder: folderOf(block),
			sort: (index + 1) * 100
		});
		if (missing.length) problems.push(`${document.name}: not in the packs: ${missing.join("; ")}`);
		if (unknown.length) problems.push(`${document.name}: check by hand: ${unknown.join("; ")}`);
		return document;
	});
	writePack("npcs", byName([...Object.values(folders), ...docs]), values);
	for (const problem of problems) console.log(`  ${problem}`);
}

/** The gear packs (Chapter 4): tables, kits and descriptions from packs/text. */
function parseGear(values, drafts) {
	const read = readGearTables(pages("table", 228, 277));
	// The supplements' tables, for each book extracted here (scripts/parse/gear.js BOOK_TABLES).
	const unread = new Set();
	for (const book of EXPANSIONS) {
		const range = BOOK_TABLES[book.key]?.pages;
		if (!range || !existsSync(pagePath("table", range.first, book.key))) {
			console.log(`${book.title}: not extracted here, so its entries are kept as they are. To read it: npm run extract -- --book ${book.key} --table`);
			unread.add(book.key);
			continue;
		}
		const more = readGearTables(pages("table", range.first, range.last, book.key), book.key);
		for (const key of ["tables", "skipped", "orphans"]) read[key].push(...more[key]);
	}
	const { entries, report } = buildGearEntries(read);
	entries.push(...parseKits(pages("pages", 215, 217)).map(kitEntry));
	// The sample Common Items with rules of their own (p214; M120).
	entries.push(...COMMON_ITEMS.map(commonItemEntry));

	const index = textIndex(readText());
	const unmatched = [];
	for (const entry of entries) {
		const { html, heading } = describe(index, entry);
		entry.system.description = html;
		entry.heading = heading;
		if (!heading) unmatched.push(`${entry.table} ${entry.name}`);
	}

	writeFileSync(join(drafts, "gear.json"), JSON.stringify(entries.map(({ config: _config, row, system, ...entry }) => ({
		...entry,
		values: row?.values,
		subRows: row?.subRows?.map(({ text }) => text),
		system: { ...system, description: undefined }
	})), null, "\t"));

	const packs = gearDocuments(entries);
	for (const pack of new Set(GEAR_TABLES.map((table) => table.pack))) {
		// What an entry does, as data, is written by hand (module/rules/gear-rules.js), and so is the animation a weapon
		// names (module/rules/effect-catalogue.js); a re-parse keeps both.
		const before = readPack(pack);
		for (const { file, document } of packs.get(pack) ?? []) {
			const existing = before.get(file)?.system;
			if (!existing || !document.system) continue;
			for (const key of [...GEAR_RULE_FIELDS, "animation"]) if (existing[key] !== undefined) document.system[key] = existing[key];
		}
		writePack(pack, [...(packs.get(pack) ?? []), ...keptDocuments(before, unread)], values);
	}
	reportGear(read, entries, report, unmatched);
}

/**
 * A pack's documents from books not extracted here, kept as they are: their entries, and the folders those sit in.
 * @param {Map<string, object>} before The pack's files (readPack).
 * @param {Set<string>} unread Book keys.
 * @returns {{file: string, document: object}[]}
 */
function keptDocuments(before, unread) {
	if (!unread.size) return [];
	const docs = [...before].map(([file, document]) => ({ file, document }));
	const kept = docs.filter(({ document }) => document._key.startsWith("!items!") && unread.has(sourceBook(document.system?.source).key));
	const folders = new Map(docs.filter(({ document }) => document._key.startsWith("!folders!")).map((entry) => [entry.document._id, entry]));
	const wanted = new Map();
	for (const { document } of kept) {
		for (const folder of folderChain(folders, document.folder, (entry) => entry.document.folder)) wanted.set(folder.document._id, folder);
	}
	return [...wanted.values(), ...kept];
}

/** What the gear parse found that needs a person's eye. */
function reportGear(read, entries, report, unmatched) {
	const perTable = new Map();
	for (const entry of entries) perTable.set(entry.table, (perTable.get(entry.table) ?? 0) + 1);
	console.log(`gear tables: ${[...perTable].map(([table, count]) => `${table}: ${count}`).join(", ")}`);
	console.log(`${read.skipped.length} rows skipped as not items.`);
	if (read.orphans.length) console.log(`Unplaced lines:\n  ${read.orphans.map((line) => `${line.table} p${line.page}: ${line.text}`).join("\n  ")}`);
	const unknown = new Set();
	for (const entry of entries) {
		const catalog = entry.type === "vehicle" ? VEHICLE_QUALITIES : WEAPON_QUALITIES;
		for (const part of unknownQualities(entry.system.qualities, catalog)) unknown.add(`${entry.table} ${entry.name}: ${part}`);
	}
	if (unknown.size) console.log(`Qualities that don't parse to known codes:\n  ${[...unknown].join("\n  ")}`);
	if (unmatched.length) console.log(`${unmatched.length} gear entries have no written text; they got a generated sentence:\n  ${unmatched.join("\n  ")}`);
	if (report.merged.length) console.log(`Repeated rows merged: ${report.merged.join("; ")}`);
	const unusedFixes = CELL_FIXES.filter((fix) => !report.cellFixes.has(fix));
	if (unusedFixes.length) console.log(`Cell fixes that no longer match a row: ${unusedFixes.map((fix) => `${fix.table} ${fix.name}`).join("; ")}`);
	if (report.footnotes.length) console.log(`Footnotes not mapped to a field:\n  ${report.footnotes.join("\n  ")}`);
}

main();
