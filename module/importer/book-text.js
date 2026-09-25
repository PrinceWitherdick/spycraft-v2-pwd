import { t, warn } from "../i18n.js";
import { EXPECTED_PAGES, LANDMARKS, findEntries, missingLandmarks, pageLines, sourcePage } from "../rules/book-text.js";
import { BOOK_TEXT_HOOK, SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, packId, templatePath } from "../system-id.js";
import { openPdf, pageItems } from "./pdf.js";

/**
 * The optional importer (docs/LEGAL.md): the GM picks their own copy of the
 * rulebook, it's read in their browser, and the book's own text for each
 * compendium entry is saved to a file in the Data folder, outside `systems/`,
 * where an update can't touch it. Item sheets then show it under "From the
 * book". Nothing it produces is part of the system or its repository.
 */

/** Folder under Data the text goes to. Foundry serves Data, so anyone signed in could fetch it; the dialog says so. */
export const BOOK_DIR = `${SYSTEM_ID}-book`;

/** The saved file's name. */
export const BOOK_FILE = "book-text.json";

/** Packs whose entries have text worth reading. The NPCs' stat blocks are already in their sheets. */
export const TEXT_PACKS = Object.freeze(["classes", "talents", "specialties", "feats", "gear", "gadgets", "armor", "weapons", "vehicles", "upgrades"]);

/** Called during init: every client forgets the old text when the world's changes. */
export function registerBookText() {
	Hooks.on(BOOK_TEXT_HOOK, forgetBookText);
}

/** Stops a second import starting while one runs. */
let running = false;

/** The loaded text, by "<pack>.<id>". @type {Promise<Map<string, {page: number, text: string}>>|null} */
let loaded = null;

/**
 * The saved text, fetched once per client. An empty map when there's none.
 * @returns {Promise<Map<string, {page: number, text: string}>>}
 */
export function bookText() {
	loaded ??= (async () => {
		const path = getSetting(SETTINGS.bookText);
		if (!path) return new Map();
		try {
			const response = await fetch(foundry.utils.getRoute(path), { cache: "no-cache" });
			if (!response.ok) return new Map();
			const data = await response.json();
			return new Map(Object.entries(data.entries ?? {}));
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't read the book text at ${path}`, error);
			return new Map();
		}
	})();
	return loaded;
}

/** Forget the loaded text, so the next read fetches it again. */
export function forgetBookText() {
	loaded = null;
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
 * @returns {Promise<{page: number, text: string}|null>}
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
	return foundry.applications.api.DialogV2.prompt({
		window: { title: t("spycraft.importer.title"), icon: "fa-solid fa-book-open" },
		classes: ["spycraft", "spycraft-dialog"],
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
	const entries = [];
	for (const name of TEXT_PACKS) {
		const pack = game.packs.get(packId(name));
		if (!pack) continue;
		const index = await pack.getIndex({ fields: ["system.source"] });
		for (const entry of index) {
			const page = sourcePage(entry.system?.source);
			if (page) entries.push({ key: `${name}.${entry._id}`, name: entry.name, page });
		}
	}
	return entries;
}

/**
 * Confirm going on with a PDF that doesn't look like the second printing.
 * @param {string} message
 * @returns {Promise<boolean>}
 */
function confirmMismatch(message) {
	return foundry.applications.api.DialogV2.confirm({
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
		for (let number = 1; number <= pdf.numPages; number++) {
			if (number % 20 === 0) progress.update({ pct: number / pdf.numPages, message: t("spycraft.importer.reading", { page: number, last: pdf.numPages }) });
			try {
				pages.set(number, pageLines(await pageItems(pdf, number)));
			} catch (error) {
				console.error(`${SYSTEM_ID} | Couldn't read page ${number}`, error);
			}
		}
		progress.update({ pct: 1 });
		const missing = missingLandmarks(pages);
		if (missing.length && !(await confirmMismatch(t("spycraft.importer.landmarkMismatch", { count: missing.length, total: LANDMARKS.length })))) return null;

		const entries = await wantedEntries();
		const { found } = findEntries(pages, entries);
		const count = Object.keys(found).length;
		const saved = await saveText({ entries: found, pages: pdf.numPages, importedAt: new Date().toISOString(), systemVersion: game.system.version });
		if (!saved) {
			ui.notifications.error(t("spycraft.importer.saveFailed"));
			return null;
		}
		ui.notifications.info(t("spycraft.importer.done", { found: count, total: entries.length }));
		return { found: count, total: entries.length };
	} finally {
		running = false;
		await pdf?.destroy();
	}
}

/**
 * Save the text and point the world at it.
 * @param {object} data
 * @returns {Promise<string|null>} The saved path.
 */
async function saveText(data) {
	const FilePicker = foundry.applications.apps.FilePicker.implementation;
	try {
		await FilePicker.createDirectory("data", BOOK_DIR, {});
	} catch {
		// Already there, or the upload will fail and say so.
	}
	let path = null;
	try {
		const result = await FilePicker.upload("data", BOOK_DIR, new File([JSON.stringify(data)], BOOK_FILE, { type: "application/json" }), {}, { notify: false });
		path = result?.path ?? null;
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't save the book text`, error);
	}
	if (!path) return null;
	// A cache-busting query makes every client fetch the new file.
	// The setting's hook makes every client, this one too, forget the old text.
	await setSetting(SETTINGS.bookText, `${path}?v=${Date.now()}`);
	return path;
}

/** Forget the saved text. The file stays in the Data folder for the GM to delete. */
export async function forgetImportedText() {
	await setSetting(SETTINGS.bookText, "");
}
