import { t, warn } from "../i18n.js";
import {
	ART_PACKS, EXPECTED_PAGES, LANDMARKS, RECORD_LOGO, findEntries, linesIn, missingLandmarks, normalizeName, pageLines, portraitFor, sourcePage
} from "../rules/book-text.js";
import { STRATEGY_CARD_PAGES, matchStrategyCards, readStrategyCards } from "../rules/strategy-cards.js";
import { POSSESSION_PAGES, readPossessionText } from "../rules/possessions.js";
import { QUALITY_TEXT_PAGES, readQualityText } from "../rules/quality-text.js";
import { GENRE_TEXT_PAGES, readGenreText } from "../rules/genre-text.js";
import { NPC_QUALITY_TEXT_PAGES, readNpcQualityText } from "../rules/npc-quality-text.js";
import { GEAR_QUALITY_TEXT_PAGES, readGearQualityText } from "../rules/gear-quality-text.js";
import { VEHICLE_QUALITIES, WEAPON_QUALITIES } from "../rules/weapons.js";
import { addTables, readBookTables, textsWithTables } from "../rules/book-tables.js";
import { BOOK_DIR, hasRulebook, isOwnCopy, keepRulebook, makeDataFolder, uploadToData } from "../rulebook/store.js";
import { BOOK_TEXT_HOOK, SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, packId, templatePath } from "../system-id.js";
import { drawnBlob, openPdf, pageItems, pagePictures, pictureBlob } from "./pdf.js";
import { saveBookArt } from "./book-art.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * The optional importer (docs/LEGAL.md): the GM picks their own copy of the
 * rulebook, it's read in their browser, and the book's own text for each
 * compendium entry, each class's portrait and the record sheet's logo, are saved in the Data folder,
 * outside `systems/`, where an update can't touch them. Item sheets then show
 * them under "From the book". A copy of the PDF itself is kept there too, for
 * the GM Toolkit to open (module/rulebook/). Nothing it produces is
 * part of the system or its repository.
 */

/** The saved file's name. */
export const BOOK_FILE = "book-text.json";

/** Folder under BOOK_DIR the pictures go to. */
export const ART_DIR = `${BOOK_DIR}/art`;

/** Packs whose entries have text worth reading. The NPCs' stat blocks are already in their sheets. */
export const TEXT_PACKS = Object.freeze(["classes", "talents", "specialties", "feats", "gear", "gadgets", "armor", "weapons", "vehicles", "upgrades", "strategies"]);

/**
 * How some TEXT_PACKS are read beyond finding each entry's name on its page.
 * `fields` are index fields besides the source, and `entry` copies them onto
 * the entry looked for. A pack with `read` is read from its own `pages`' text
 * items, and its entries are found among what that read with `match`.
 */
const PACK_READING = Object.freeze({
	// A class's abilities are found one by one too.
	classes: {
		fields: ["system.abilities"],
		entry: (system) => {
			const abilities = (system.abilities ?? []).map((ability) => ability.name).filter(Boolean);
			return abilities.length ? { abilities } : {};
		}
	},
	// The Strategy cards sit side by side in a grid, so they're read card by card (module/rules/strategy-cards.js).
	strategies: {
		fields: ["system.conflict"],
		entry: (system) => ({ conflict: system.conflict }),
		pages: STRATEGY_CARD_PAGES,
		read: readStrategyCards,
		match: matchStrategyCards
	}
});

/** The packs with a reader of their own. */
const PACK_READERS = Object.entries(PACK_READING).filter(([, reading]) => reading.read);

/** @param {{key: string}} entry @returns {string} The pack an entry looked for is in. */
const packOf = (entry) => entry.key.split(".")[0];

/** How long a redraw on new book text waits: an import sets the text and the logo, so it's done once. */
const BOOK_TEXT_REDRAW_MS = 250;

/**
 * Called during init: when the world's text or logo changes, every client
 * forgets the old text, and its open agent, NPC, vehicle and weapon sheets and Strategies draw the new.
 * The windows that draw the book's text (the conflict windows, the Campaign
 * Qualities window) follow it themselves (followBookText).
 */
export function registerBookText() {
	Hooks.on(BOOK_TEXT_HOOK, forgetBookText);
	Hooks.on(BOOK_TEXT_HOOK, foundry.utils.debounce(() => {
		for (const app of foundry.applications.instances.values()) {
			if (["agent", "npc", "strategy", "vehicle", "weapon"].includes(app.document?.type) && app.rendered) app.render();
		}
	}, BOOK_TEXT_REDRAW_MS));
}

/**
 * Redraw a window that draws the book's text when the world's text or logo changes, while it's open. For its first
 * render; registerBookText's listener, made at init, forgets the old text first.
 * @param {foundry.applications.api.ApplicationV2} app
 * @returns {() => void} Stops following, for the window's close.
 */
export function followBookText(app) {
	const id = Hooks.on(BOOK_TEXT_HOOK, foundry.utils.debounce(() => {
		if (app.rendered) app.render();
	}, BOOK_TEXT_REDRAW_MS));
	return () => Hooks.off(BOOK_TEXT_HOOK, id);
}

/** Stops a second import starting while one runs. */
let running = false;

/**
 * The loaded file: its entries by "<pack>.<id>", the tables read whole (Table 7.16's rows, module/rules/possessions.js;
 * the campaign qualities', genres' and NPC qualities' descriptions by key, the weapon and vehicle qualities' by code),
 * and, from an import before the bookArt setting, the named pictures' paths by BOOK_ART key (module/rules/book-art.js).
 * @type {Promise<{entries: Map<string, {page: number, text: string, art?: string, abilities?: object}>, tables: object, art: Record<string, string>}>|null}
 */
let loaded = null;

/**
 * The saved file, fetched once per client. Empty when there's none.
 * @returns {Promise<{entries: Map<string, object>, tables: object, art: Record<string, string>}>}
 */
function bookData() {
	loaded ??= (async () => {
		const empty = { entries: new Map(), tables: {}, art: {} };
		const path = getSetting(SETTINGS.bookText);
		if (!path) return empty;
		try {
			const response = await fetch(foundry.utils.getRoute(path), { cache: "no-cache" });
			if (!response.ok) return empty;
			const data = await response.json();
			return { entries: new Map(Object.entries(data.entries ?? {})), tables: data.tables ?? {}, art: data.art ?? {} };
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't read the book text at ${path}`, error);
			return empty;
		}
	})();
	return loaded;
}

/**
 * The saved text, by "<pack>.<id>". An empty map when there's none.
 * @returns {Promise<Map<string, {page: number, text: string, art?: string, abilities?: object}>>}
 */
export async function bookText() {
	return (await bookData()).entries;
}

/**
 * A table the importer read whole, such as "possessions" (Table 7.16), or null when it wasn't imported.
 * @param {string} name
 * @returns {Promise<object|null>}
 */
export async function bookTable(name) {
	return (await bookData()).tables[name] ?? null;
}

/** The smoke tests' pictures (setBookArtForTests), until forgetBookText. */
let testArt = null;

/**
 * The named pictures the import saved (module/importer/book-art.js), by BOOK_ART key: the world's bookArt setting, so
 * no picture waits on the text file. An import from before the setting kept them in the file. Empty when there are none.
 * @returns {Promise<Record<string, string>>}
 */
export async function bookArtPaths() {
	if (testArt) return testArt;
	const saved = getSetting(SETTINGS.bookArt) ?? {};
	if (Object.keys(saved).length) return saved;
	return (await bookData()).art;
}

/**
 * Forget the world's imported text and record logo. The files stay in the
 * Data folder for the GC to delete.
 */
export async function forgetImportedText() {
	await setSetting(SETTINGS.bookText, "");
	await setSetting(SETTINGS.recordLogo, "");
	await setSetting(SETTINGS.bookArt, {});
}

/** Forget the loaded text, so the next read fetches it again. */
export function forgetBookText() {
	loaded = null;
	testArt = null;
}

/**
 * Stand in for an import, for the smoke tests: these entries are what bookText() gives until forgetBookText().
 * Nothing is written.
 * @param {Record<string, {page: number, text: string, art?: string}>} entries By "<pack>.<id>".
 * @param {Record<string, object>} [tables={}] What bookTable() gives, by name, such as "qualities".
 */
export function setBookTextForTests(entries, tables = {}) {
	loaded = Promise.resolve({ entries: new Map(Object.entries(entries)), tables, art: {} });
}

/**
 * Stand in for the import's named pictures, for the smoke tests: these paths are what bookArt() gives until
 * forgetBookText(). Whatever entries are loaded stay. Nothing is written.
 * @param {Record<string, string>} art Paths by BOOK_ART key.
 * @returns {Promise<void>}
 */
export async function setBookArtForTests(art) {
	testArt = { ...art };
}

/** @returns {boolean} Whether this user may import the book: GMs, or users who may upload files and change settings. */
export const canImportBook = () => game.user.isGM || (game.user.can("FILES_UPLOAD") && game.user.can("SETTINGS_MODIFY"));

/**
 * The key an item's text is filed under: its compendium entry, or the entry
 * it was copied from.
 * @param {Item} item
 * @returns {string|null}
 */
export function bookKey(item) {
	const prefix = packId("");
	if (item.pack?.startsWith(prefix)) return `${item.pack.slice(prefix.length)}.${item.id}`;
	const source = item._stats?.compendiumSource ?? item.flags?.core?.sourceId ?? "";
	const match = String(source).match(new RegExp(`^Compendium\\.${SYSTEM_ID.replace(/[-.]/g, "\\$&")}\\.([^.]+)\\.Item\\.([^.]+)$`));
	return match ? `${match[1]}.${match[2]}` : null;
}

/**
 * The book's text for an item, if the importer found it.
 * @param {Item} item
 * @returns {Promise<{page: number, text: string, art?: string, abilities?: object}|null>}
 */
export async function bookTextFor(item) {
	const key = bookKey(item);
	if (!key) return null;
	return (await bookText()).get(key) ?? null;
}

/**
 * Ask for the PDF, in a dialog that says what's read and where it goes.
 * @returns {Promise<File|null>}
 */
async function choosePdf() {
	const content = document.createElement("div");
	content.innerHTML = await foundry.applications.handlebars.renderTemplate(templatePath("dialogs/book-import.hbs"), {
		pages: EXPECTED_PAGES,
		folder: BOOK_DIR
	});
	return spycraftDialog.prompt({
		window: { title: t("spycraft.importer.title"), icon: "fa-solid fa-book-open" },
		content,
		ok: {
			label: t("spycraft.importer.start"),
			icon: "fa-solid fa-file-import",
			callback: (_event, button) => button.form.elements.pdf.files?.[0] ?? null
		},
		rejectClose: false
	});
}

/**
 * The entries to look for: every compendium entry in TEXT_PACKS that cites a page.
 * @returns {Promise<import("../rules/book-text.js").EntryWanted[]>}
 */
async function wantedEntries() {
	const indexes = await Promise.all(TEXT_PACKS.map((name) =>
		game.packs.get(packId(name))?.getIndex({ fields: ["system.source", ...(PACK_READING[name]?.fields ?? [])] })));
	const entries = [];
	TEXT_PACKS.forEach((name, i) => {
		for (const entry of indexes[i] ?? []) {
			const page = sourcePage(entry.system?.source);
			if (!page) continue;
			entries.push({
				key: `${name}.${entry._id}`, name: entry.name, page, type: entry.type,
				...PACK_READING[name]?.entry(entry.system ?? {})
			});
		}
	});
	return entries;
}

/**
 * Confirm going on with a PDF that doesn't look like the second printing.
 * @param {string} message
 * @returns {Promise<boolean>}
 */
function confirmMismatch(message) {
	return spycraftDialog.confirm({
		window: { title: t("spycraft.importer.mismatchTitle"), icon: "fa-solid fa-triangle-exclamation" },
		content: `<p>${message}</p>`
	});
}

/**
 * Read the book and save its text. GMs, or users who may upload files and
 * change settings.
 * @returns {Promise<{found: number, total: number}|null>}
 */
export async function importBookText() {
	if (running) {
		warn("spycraft.importer.running");
		return null;
	}
	if (!canImportBook()) {
		warn("spycraft.importer.noPermission");
		return null;
	}
	const file = await choosePdf();
	if (!(file instanceof File)) return null;

	running = true;
	let pdf = null;
	try {
		try {
			pdf = await openPdf(file);
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't open ${file.name}`, error);
			ui.notifications.error(t("spycraft.importer.unreadable", { name: file.name }));
			return null;
		}
		if (pdf.numPages !== EXPECTED_PAGES
			&& !(await confirmMismatch(t("spycraft.importer.pageMismatch", { pages: pdf.numPages, expected: EXPECTED_PAGES })))) return null;

		const progress = ui.notifications.info(t("spycraft.importer.reading", { page: 1, last: pdf.numPages }), { progress: true });
		const pages = new Map();
		/** What each pack with a reader of its own read from its pages. */
		const read = new Map(PACK_READERS.map(([name]) => [name, []]));
		for (let number = 1; number <= pdf.numPages; number++) {
			if (number % 20 === 0) progress.update({ pct: number / pdf.numPages, message: t("spycraft.importer.reading", { page: number, last: pdf.numPages }) });
			try {
				const items = await pageItems(pdf, number);
				pages.set(number, pageLines(items));
				for (const [name, { pages: range, read: reader }] of PACK_READERS) {
					if (number >= range.first && number <= range.last) read.get(name).push(...reader(number, items));
				}
			} catch (error) {
				console.error(`${SYSTEM_ID} | Couldn't read page ${number}`, error);
			}
		}
		progress.update({ pct: 1 });
		const missing = missingLandmarks(pages);
		if (missing.length && !(await confirmMismatch(t("spycraft.importer.landmarkMismatch", { count: missing.length, total: LANDMARKS.length })))) return null;

		const entries = await wantedEntries();
		const { found } = findEntries(pages, entries.filter((entry) => !read.has(packOf(entry))));
		// The book's tables, rows and columns, each after the text that names it and a class's own after its text
		// (module/rules/book-tables.js). Before the Strategy cards join, whose cards are drawn from their own reader.
		const tables = readBookTables(pages);
		addTables(found, tables, new Map(entries.filter((entry) => packOf(entry) === "classes").map((entry) => [entry.key, entry.name])), normalizeName);
		for (const [name, { match }] of PACK_READERS) Object.assign(found, match(read.get(name), entries.filter((entry) => packOf(entry) === name)).found);
		const count = Object.keys(found).length;
		// The pictures' folders, made once for the portraits, the logo and the named pictures.
		await makeDataFolder(BOOK_DIR);
		await makeDataFolder(ART_DIR);
		const art = await savePortraits(pdf, entries.filter((entry) => ART_PACKS.includes(packOf(entry))));
		for (const [key, picture] of Object.entries(art)) found[key] = { ...(found[key] ?? { page: picture.page, text: "" }), art: picture.art };
		const logo = await saveRecordLogo(pdf);
		// The conflicts', diagrams' and weapons' pictures (module/rules/book-art.js).
		const pictures = await saveBookArt(pdf);
		// Table 7.16's rows, the book's own text, for the Random Possessions roller (module/actions/possessions.js).
		const possessions = readPossessionText(linesIn(pages, POSSESSION_PAGES).map((line) => line.text));
		// The campaign qualities' descriptions, by key, for the Campaign Qualities window (module/rules/quality-text.js).
		const qualities = textsWithTables(readQualityText(linesIn(pages, QUALITY_TEXT_PAGES)), tables);
		// Each genre's opening, by key, for the same window's By genre tab (module/rules/genre-text.js).
		const genres = readGenreText(linesIn(pages, GENRE_TEXT_PAGES));
		// The NPC qualities' descriptions, by key, for the NPC sheets' hover hints (module/rules/npc-quality-text.js).
		const npcQualities = textsWithTables(readNpcQualityText(linesIn(pages, NPC_QUALITY_TEXT_PAGES)), tables);
		// The weapon and vehicle qualities' descriptions, by code, for the quality tags' hover hints (module/rules/gear-quality-text.js).
		const gearQualities = {
			weapons: readGearQualityText(linesIn(pages, GEAR_QUALITY_TEXT_PAGES.weapons), Object.keys(WEAPON_QUALITIES)),
			vehicles: readGearQualityText(linesIn(pages, GEAR_QUALITY_TEXT_PAGES.vehicles), Object.keys(VEHICLE_QUALITIES))
		};
		const saved = await saveText({
			entries: found, tables: { possessions, qualities, genres, npcQualities, gearQualities },
			pages: pdf.numPages, importedAt: new Date().toISOString(), systemVersion: game.system.version
		});
		if (!saved) {
			ui.notifications.error(t("spycraft.importer.saveFailed"));
			return null;
		}
		// The world takes the logo only with the text, so a failed import leaves both as they were.
		// A cache-busting query shows a new import's logo where an old one was cached.
		if (logo) await setSetting(SETTINGS.recordLogo, `${logo}?v=${Date.now()}`);
		await setSetting(SETTINGS.bookArt, pictures);
		// Most entries without text are only rows in the book's tables, so the notice says so rather than "X of Y".
		ui.notifications.info(t("spycraft.importer.done", { found: count, others: entries.length - count, pictures: Object.keys(pictures).length }));
		// A copy is kept for the GM Toolkit's book, last, so a book that turned out not to be the rulebook is never copied in.
		// A file the GM chose on the server stays theirs; only the importer's own copy, or none, is replaced.
		// The parsed book is let go first, rather than held through the upload. The reader follows the setting.
		await pdf.destroy();
		pdf = null;
		if (!hasRulebook() || isOwnCopy()) await keepRulebook(file);
		return { found: count, total: entries.length };
	} finally {
		running = false;
		await pdf?.destroy();
	}
}

/**
 * Save each class's portrait (portraitFor) to ART_DIR. A picture that can't
 * be read or saved is skipped.
 * @param {object} pdf
 * @param {import("../rules/book-text.js").EntryWanted[]} entries
 * @returns {Promise<Record<string, {art: string, page: number}>>} Saved paths and the pages they're on, by entry key.
 */
async function savePortraits(pdf, entries) {
	if (!entries.length) return {};
	const opened = new Map();
	const open = async (number) => {
		if (number < 1 || number > pdf.numPages) return null;
		if (!opened.has(number)) opened.set(number, await pagePictures(pdf, number).catch(() => null));
		return opened.get(number);
	};
	const saved = {};
	try {
		for (const entry of entries) {
			await open(entry.page);
			await open(entry.page + 1);
			const portrait = portraitFor((number) => opened.get(number)?.images ?? [], entry.page);
			if (!portrait) continue;
			try {
				const blob = await pictureBlob(opened.get(portrait.page).page, portrait.image, { trim: false });
				if (!blob) continue;
				const path = await saveArtBlob(entry.key, blob);
				// A cache-busting query shows a new import's picture where an old one was cached.
				if (path) saved[entry.key] = { art: `${path}?v=${Date.now()}`, page: portrait.page };
			} catch (error) {
				console.error(`${SYSTEM_ID} | Couldn't save the picture for ${entry.name}`, error);
			}
		}
	} finally {
		for (const pictures of opened.values()) pictures?.page.cleanup();
	}
	return saved;
}

/**
 * Upload a drawn picture to ART_DIR (made by the import) as `<name>.<its type's extension>`.
 * @param {string} name
 * @param {Blob} blob What the browser drew, WebP or PNG.
 * @returns {Promise<string|null>} The saved path, without a cache-busting query.
 */
export async function saveArtBlob(name, blob) {
	const file = new File([blob], `${name}.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type });
	return (await uploadToData(ART_DIR, file)) || null;
}

/**
 * Draw the record sheet's logo (RECORD_LOGO) to ART_DIR, for the agent
 * sheet's header; the import points the world at it once the text is saved.
 * A book too short to have the record sheet, or a logo that can't be drawn or
 * saved, leaves the world's logo as it was.
 * @param {object} pdf
 * @returns {Promise<string|null>} The saved path.
 */
async function saveRecordLogo(pdf) {
	if (pdf.numPages < RECORD_LOGO.page) return null;
	try {
		const blob = await drawnBlob(pdf, RECORD_LOGO.page, RECORD_LOGO.box, RECORD_LOGO.scale);
		return blob ? await saveArtBlob("record-logo", blob) : null;
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't save the record sheet's logo`, error);
		return null;
	}
}

/**
 * Save the text and point the world at it.
 * @param {object} data
 * @returns {Promise<string|null>} The saved path.
 */
async function saveText(data) {
	await makeDataFolder(BOOK_DIR);
	let path = null;
	try {
		path = await uploadToData(BOOK_DIR, new File([JSON.stringify(data)], BOOK_FILE, { type: "application/json" }));
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't save the book text`, error);
	}
	if (!path) return null;
	// A cache-busting query makes every client fetch the new file.
	// The setting's hook makes every client, this one too, forget the old text.
	await setSetting(SETTINGS.bookText, `${path}?v=${Date.now()}`);
	return path;
}
