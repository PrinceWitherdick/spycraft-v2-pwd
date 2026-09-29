import { t } from "../i18n.js";
import { SETTINGS, safeSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Where the world keeps its pointer to the GM's own copy of the rulebook,
 * after mythic-bastionland-pwd/module/rulebook/store.js.
 *
 * The reader fetches by URL, so the file has to be somewhere this Foundry
 * serves, which means the Data folder. Anyone signed in can fetch a file from
 * there if they know the path: that's the GM's call to make about their own
 * table, so the setup window and the importer say so. Only the path is stored
 * in the world, and nothing of the book is part of the system (docs/LEGAL.md).
 */

/**
 * Folder under Data that everything read from the GM's copy goes to: the
 * importer's text and pictures, and the copy itself. It's outside `systems/`,
 * so an update or reinstall can't take it.
 */
export const BOOK_DIR = `${SYSTEM_ID}-book`;

/**
 * The copy is named for the system, not for whatever the GM's file is called,
 * so keeping another overwrites it instead of leaving the old one behind.
 */
const RULEBOOK_FILE = "spycraft-2.0-rulebook.pdf";

/** @returns {string} Where this world's copy is, or "" if it has none. */
export const rulebookPath = () => String(safeSetting(SETTINGS.rulebookPdf, "") ?? "").trim();

/**
 * A path without the version keepRulebook adds, for showing and browsing.
 * @param {string} path
 * @returns {string}
 */
export const withoutVersion = (path) => String(path ?? "").split("?")[0];

/** @returns {boolean} Whether the world has been pointed at a copy. */
export const hasRulebook = () => Boolean(rulebookPath());

/**
 * @returns {boolean} Whether the world's book is the copy keepRulebook makes,
 *   rather than a file the GM chose on the server, which only the GM replaces.
 */
export const isOwnCopy = () => withoutVersion(rulebookPath()) === `${BOOK_DIR}/${RULEBOOK_FILE}`;

/**
 * Record where the book is, or forget it when given nothing.
 * @param {string} path
 * @returns {Promise<unknown>}
 */
export const saveRulebookPath = (path) => setSetting(SETTINGS.rulebookPdf, String(path ?? "").trim());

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
 * Nothing is recorded until the copy is there: a refused upload answers null
 * rather than throwing, and a path to a file nobody wrote opens an empty reader.
 * @param {File} file
 * @returns {Promise<string|null>} The stored path, or null if nothing was kept.
 */
export async function keepRulebook(file) {
	if (!(file instanceof File) || !canKeepRulebook()) return null;
	const progress = ui.notifications.info(t("spycraft.rulebook.copying"), { progress: true });
	let path = null;
	try {
		await makeDataFolder(BOOK_DIR);
		path = await uploadToData(BOOK_DIR, new File([file], RULEBOOK_FILE, { type: "application/pdf" }));
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't copy the rulebook into the Data folder`, error);
	} finally {
		progress.update({ pct: 1 });
	}
	if (!path) {
		ui.notifications.error(t("spycraft.rulebook.copyFailed"));
		return null;
	}
	// The copy keeps its name, so a version on the path changes the setting, which every GM's
	// reader follows (BookReader), and gets past the old file in anyone's browser cache.
	const versioned = `${withoutVersion(path)}?v=${Date.now()}`;
	await saveRulebookPath(versioned);
	ui.notifications.info(t("spycraft.rulebook.copied"));
	return versioned;
}
