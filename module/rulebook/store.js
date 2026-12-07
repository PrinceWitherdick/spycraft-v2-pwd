import { t } from "../i18n.js";
import { RULEBOOK, bookOf } from "../rules/books.js";
import { SETTINGS, safeSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Where the world keeps its pointers to the GM's own copies of the books,
 * after mythic-bastionland-pwd/module/rulebook/store.js: the rulebook, and the
 * Bag Full of Guns supplements (module/rules/books.js).
 *
 * The reader fetches by URL, so a file has to be somewhere this Foundry
 * serves, which means the Data folder. Anyone signed in can fetch a file from
 * there if they know the path: that's the GM's call to make about their own
 * table, so the setup window and the importer say so. Only the paths are
 * stored in the world, and nothing of a book is part of the system
 * (docs/LEGAL.md).
 */

/**
 * Folder under Data that everything read from the GM's copies goes to: the
 * importer's text and pictures, and the copies themselves. It's outside
 * `systems/`, so an update or reinstall can't take it.
 */
export const BOOK_DIR = `${SYSTEM_ID}-book`;

/**
 * The world's pointers to the books' files, of one kind: the rulebook's in a setting of its own, as it always had; the
 * supplements' in one setting, by key.
 */
const POINTERS = Object.freeze({
	pdf: { rulebook: SETTINGS.rulebookPdf, supplements: SETTINGS.bookPdfs },
	text: { rulebook: SETTINGS.bookText, supplements: SETTINGS.bookTexts }
});

/**
 * @param {"pdf"|"text"} kind
 * @param {string} key A book's key.
 * @returns {string} The path the world keeps for a book's file, or "".
 */
function pointer(kind, key) {
	const { rulebook, supplements } = POINTERS[kind];
	const value = key === RULEBOOK ? safeSetting(rulebook, "") : (safeSetting(supplements, {}) ?? {})[key];
	return String(value ?? "").trim();
}

/**
 * Point the world at a book's file, or forget it when given nothing.
 * @param {"pdf"|"text"} kind
 * @param {string} key A book's key.
 * @param {string} path
 * @returns {Promise<unknown>}
 */
function setPointer(kind, key, path) {
	const { rulebook, supplements } = POINTERS[kind];
	const clean = String(path ?? "").trim();
	if (key === RULEBOOK) return setSetting(rulebook, clean);
	bookOf(key);
	const paths = { ...(safeSetting(supplements, {}) ?? {}) };
	if (clean) paths[key] = clean;
	else delete paths[key];
	return setSetting(supplements, paths);
}

/**
 * @param {string} [key=RULEBOOK] A book's key.
 * @returns {string} Where this world's copy of a book is, or "" if it has none.
 */
export const bookPdfPath = (key = RULEBOOK) => pointer("pdf", key);

/**
 * @param {string} [key=RULEBOOK] A book's key.
 * @returns {string} Where the text the importer read from a book was saved, or "" if it wasn't.
 */
export const bookTextPath = (key = RULEBOOK) => pointer("text", key);

/**
 * Record where a book's imported text is, or forget it when given nothing.
 * @param {string} path
 * @param {string} [key=RULEBOOK] A book's key.
 * @returns {Promise<unknown>}
 */
export const saveBookTextPath = (path, key = RULEBOOK) => setPointer("text", key, path);

/**
 * A path without the version keepRulebook adds, for showing and browsing.
 * @param {string} path
 * @returns {string}
 */
export const withoutVersion = (path) => String(path ?? "").split("?")[0];

/**
 * A path with a cache-busting version on it, so a file saved again under the same name is fetched afresh.
 * @param {string} path A path with no query.
 * @returns {string}
 */
export const versioned = (path) => `${path}?v=${Date.now()}`;

/**
 * @param {string} [key=RULEBOOK] A book's key.
 * @returns {boolean} Whether the world has been pointed at a copy of the book.
 */
export const hasRulebook = (key = RULEBOOK) => Boolean(bookPdfPath(key));

/**
 * @param {string} [key=RULEBOOK] A book's key.
 * @returns {boolean} Whether this user can open the book at a page: a GC, with a kept copy of it.
 */
export const canOpenPage = (key = RULEBOOK) => game.user.isGM && hasRulebook(key);

/**
 * @param {string} [key=RULEBOOK] A book's key.
 * @returns {boolean} Whether the world's copy of the book is the one keepRulebook makes, named for the book, rather
 *   than a file the GM chose on the server, which only the GM replaces.
 */
export const isOwnCopy = (key = RULEBOOK) => withoutVersion(bookPdfPath(key)) === `${BOOK_DIR}/${bookOf(key).pdfFile}`;

/**
 * Record where a book is, or forget it when given nothing.
 * @param {string} path
 * @param {string} [key=RULEBOOK] A book's key.
 * @returns {Promise<unknown>}
 */
export const saveRulebookPath = (path, key = RULEBOOK) => setPointer("pdf", key, path);

/**
 * @returns {boolean} Whether this user can keep a copy: both halves of it,
 *   since a file copied in without the setting pointing at it is a large file
 *   nothing uses.
 */
export const canKeepRulebook = () => game.user.isGM || (game.user.can("FILES_UPLOAD") && game.user.can("SETTINGS_MODIFY"));

/** @returns {boolean} Whether this user can pick a copy already on the server. */
export const canBrowseRulebooks = () => game.user.isGM || (game.user.can("FILES_BROWSE") && game.user.can("SETTINGS_MODIFY"));

/**
 * Make a folder under Data, if it isn't there.
 * @param {string} path
 */
export async function makeDataFolder(path) {
	try {
		await foundry.applications.apps.FilePicker.implementation.createDirectory("data", path, {});
	} catch {
		// Already there, or the upload that follows fails and says so.
	}
}

/**
 * Upload a file to a folder under Data, quietly: callers say what failed.
 * @param {string} dir
 * @param {File} file
 * @returns {Promise<string|null>} The stored path, or null if the server refused it.
 */
export async function uploadToData(dir, file) {
	const result = await foundry.applications.apps.FilePicker.implementation.upload("data", dir, file, {}, { notify: false });
	return result?.path ?? null;
}

/**
 * Copy a PDF the user picked into the Data folder, then point the world at it.
 * The copy is named for its book, not for whatever the GM's file is called, so
 * keeping another overwrites it instead of leaving the old one behind.
 * Nothing is recorded until the copy is there: a refused upload answers null
 * rather than throwing, and a path to a file nobody wrote opens an empty reader.
 * @param {File} file
 * @param {string} [key=RULEBOOK] The book's key.
 * @returns {Promise<string|null>} The stored path, or null if nothing was kept.
 */
export async function keepRulebook(file, key = RULEBOOK) {
	if (!(file instanceof File) || !canKeepRulebook()) return null;
	const book = bookOf(key);
	const progress = ui.notifications.info(t("spycraft.rulebook.copying", { title: book.title }), { progress: true });
	let path = null;
	try {
		await makeDataFolder(BOOK_DIR);
		path = await uploadToData(BOOK_DIR, new File([file], book.pdfFile, { type: "application/pdf" }));
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't copy ${book.title} into the Data folder`, error);
	} finally {
		progress.update({ pct: 1 });
	}
	if (!path) {
		ui.notifications.error(t("spycraft.rulebook.copyFailed", { title: book.title }));
		return null;
	}
	// The copy keeps its name, so a version on the path changes the setting, which every GM's
	// reader follows (BookReader), and gets past the old file in anyone's browser cache.
	const kept = versioned(withoutVersion(path));
	await saveRulebookPath(kept, key);
	ui.notifications.info(t("spycraft.rulebook.copied", { title: book.title }));
	return kept;
}
