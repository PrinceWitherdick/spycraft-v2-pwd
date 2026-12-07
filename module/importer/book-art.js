import { t } from "../i18n.js";
import { BOOK_ART, bookPicture, drawBox, pictureAt, weaponArtKey } from "../rules/book-art.js";
import { hasRulebook, versioned } from "../rulebook/store.js";
import { SYSTEM_ID } from "../system-id.js";
import { bookArtPaths, saveArtBlob, setBookArtForTests } from "./book-text.js";
import { drawnBlob, pagePictures, pictureBlob } from "./pdf.js";

/**
 * The book's named pictures (module/rules/book-art.js): the GC's import saves
 * them to ART_DIR, and the world's bookArt setting lists their paths. Every use
 * draws nothing when a picture wasn't imported. Nothing here is part of the
 * system or its repository (docs/LEGAL.md).
 */

export { setBookArtForTests };

/**
 * Save every BOOK_ART picture the book has to ART_DIR, which the import has
 * made. A picture not found or not saved is skipped and logged. Each upload
 * runs while the next picture is drawn.
 * @param {object} pdf The pdf.js document.
 * @returns {Promise<Record<string, string>>} Saved paths, with a cache-busting query, by key.
 */
export async function saveBookArt(pdf) {
	const byPage = Map.groupBy(BOOK_ART.filter((entry) => entry.page <= pdf.numPages), (entry) => entry.page);
	if (!byPage.size) return {};
	const total = BOOK_ART.length;
	const progress = ui.notifications.info(t("spycraft.importer.pictures", { done: 0, total }), { progress: true });
	const saved = {};
	let done = 0;
	const uploads = [];
	const save = (entry, blob) => {
		if (!blob) {
			console.warn(`${SYSTEM_ID} | Couldn't draw the book's picture ${entry.key}`);
			return;
		}
		uploads.push(Promise.all([saveArtBlob(entry.key, blob), blobSize(blob)]).then(([path, size]) => {
			// A cache-busting query shows a new import's picture where an old one was cached; its size goes with it, so a
			// crop or a gallery's cell needn't load the picture to learn its shape (pictureSize).
			if (path) saved[entry.key] = `${versioned(path)}${size ? `&size=${size[0]}x${size[1]}` : ""}`;
			else console.warn(`${SYSTEM_ID} | Couldn't save the book's picture ${entry.key}`);
		}, (error) => console.warn(`${SYSTEM_ID} | Couldn't save the book's picture ${entry.key}`, error)));
	};
	try {
		for (const [number, entries] of byPage) {
			const lifts = entries.filter((entry) => entry.mode === "lift");
			if (lifts.length) {
				let opened = null;
				try {
					opened = await pagePictures(pdf, number);
					const [, bottom, , top] = opened.page.view;
					for (const entry of lifts) {
						const image = pictureAt(opened.images, entry.box, top - bottom);
						if (!image) {
							console.warn(`${SYSTEM_ID} | The book's picture ${entry.key} isn't on page ${number}`);
							continue;
						}
						save(entry, await pictureBlob(opened.page, image, { clear: entry.clear ?? false, trim: true }));
					}
				} catch (error) {
					console.warn(`${SYSTEM_ID} | Couldn't read the pictures on page ${number}`, error);
				} finally {
					opened?.page.cleanup();
				}
			}
			for (const entry of entries.filter((row) => row.mode === "draw")) {
				try {
					save(entry, await drawnBlob(pdf, number, drawBox(entry.box), entry.scale ?? 2, { clear: true }));
				} catch (error) {
					console.warn(`${SYSTEM_ID} | Couldn't draw the book's picture ${entry.key}`, error);
				}
			}
			done += entries.length;
			progress.update({ pct: done / total, message: t("spycraft.importer.pictures", { done, total }) });
		}
		await Promise.all(uploads);
	} finally {
		progress.update({ pct: 1 });
	}
	return saved;
}

/**
 * A named picture's path, or null when the GC hasn't imported it.
 * @param {string|null} [key] A BOOK_ART key.
 * @returns {Promise<string|null>}
 */
export async function bookArt(key) {
	if (!key) return null;
	return (await bookArtPaths())[key] ?? null;
}

/**
 * A conflict card's or board's picture of its type, when the GC imported it, and the words that name it.
 * @param {string} type A conflict type's key.
 * @returns {Promise<{art: string|null, artName: string}>}
 */
export async function conflictArt(type) {
	return { art: await bookArt(`conflict.${type}`), artName: t("spycraft.bookArt.conflictArt", { type: t(`spycraft.conflict.types.${type}`) }) };
}

/**
 * The book's picture of a weapon's kind (WEAPON_ART), captioned as a kind and not as that weapon. Never written to an
 * item's `img`.
 * @param {string} [category] A WEAPON_CATEGORIES key.
 * @returns {Promise<{src: string, caption: string}|null>}
 */
export async function weaponKindArt(category) {
	const src = await bookArt(weaponArtKey(category));
	if (!src) return null;
	return { src, caption: t("spycraft.bookArt.kind", { category: t(`spycraft.weaponCategories.${category}`) }) };
}

/**
 * A saved picture's size, read at the import.
 * @param {Blob} blob
 * @returns {Promise<number[]|null>} [width, height], or null when it can't be read.
 */
async function blobSize(blob) {
	try {
		const bitmap = await createImageBitmap(blob);
		const size = [bitmap.width, bitmap.height];
		bitmap.close();
		return size;
	} catch {
		return null;
	}
}

/** How long a picture's size is waited for before it's taken as unknown, so a picture that never answers holds nothing. */
const SIZE_WAIT = 5000;

/** Each picture's size, by path, once it's been read. A picture that couldn't be read isn't kept, so it's tried again. */
const sizes = new Map();

/**
 * A picture's size in pixels: for a conflict's crop, which fits only the picture it was made on (conflictCrop), and
 * Game Control's diagrams. The import writes it into the path (`&size=WxH`); a picture imported before then is loaded.
 * @param {string|null} src
 * @returns {Promise<number[]|null>} [width, height], or null when there's no picture or it couldn't be read.
 */
export async function pictureSize(src) {
	if (!src) return null;
	const written = /[?&]size=(\d+)x(\d+)/.exec(src);
	if (written) return [Number(written[1]), Number(written[2])];
	if (!sizes.has(src)) {
		sizes.set(src, (async () => {
			// Its size is known once it's loaded: there's no need to decode it.
			const image = new Image();
			let timer;
			try {
				await new Promise((resolve, reject) => {
					image.onload = resolve;
					image.onerror = reject;
					timer = setTimeout(reject, SIZE_WAIT);
					image.src = src;
				});
				if (image.naturalHeight) return [image.naturalWidth, image.naturalHeight];
			} catch {
				// Not read: tried again next time.
			} finally {
				clearTimeout(timer);
			}
			sizes.delete(src);
			return null;
		})());
	}
	return sizes.get(src);
}

/**
 * A picture's width over its height, so a gallery can show it whole at its own shape (Game Control's diagrams).
 * @param {string|null} src
 * @returns {Promise<number|null>} Null when there's no picture or it couldn't be read.
 */
export async function pictureRatio(src) {
	const size = await pictureSize(src);
	return size ? size[0] / size[1] : null;
}

/** @param {string} key A diagram's BOOK_ART key. @returns {string} Our name for it. */
const diagramLabel = (key) => t(`spycraft.bookArt.diagrams.${key.replace(/^diagram\./, "")}`);

/** @returns {boolean} Whether this user can open the rulebook at a page: a GC, with a kept copy (module/rulebook/). */
export const canOpenPage = () => hasRulebook() && game.user.isGM;

/**
 * What a diagram button shows: the picture, or failing that (for a GC with a kept rulebook) the page it's on.
 * @param {string} key A diagram's BOOK_ART key.
 * @returns {Promise<{key: string, label: string, tooltip: string, art: string|null}|null>} Null when it can show
 *   neither. `art` is the picture's path, or null when the book opens at its page.
 */
export async function diagramLink(key) {
	const picture = bookPicture(key);
	if (!picture) return null;
	const art = await bookArt(key);
	if (!art && !canOpenPage()) return null;
	const button = bookArtButton(key);
	return { ...button, art, tooltip: art ? button.tooltip : t("spycraft.bookArt.pageButton", { label: button.label, page: picture.page }) };
}

/**
 * Open a named picture large; failing that, a GC with a kept rulebook gets the page it's on.
 * @param {string} key A BOOK_ART key.
 * @param {object} [options]
 * @param {string} [options.title] The window's title.
 * @returns {Promise<boolean>} Whether anything opened.
 */
export async function showBookArt(key, { title } = {}) {
	const path = await bookArt(key);
	if (path) {
		const { ImagePopout } = foundry.applications.apps;
		await new ImagePopout({ src: path, window: { title: title ?? (key.startsWith("diagram.") ? diagramLabel(key) : "") } }).render({ force: true });
		return true;
	}
	const at = bookPicture(key)?.page;
	if (!at || !canOpenPage()) return false;
	// Loaded when wanted: the reader is a window class, and this module is also read where Foundry's classes aren't.
	const { openRulebook } = await import("../rulebook/BookReader.js");
	return Boolean(openRulebook({ page: at }));
}

/**
 * What a diagram button draws, whatever this user can open: for a chat card, which every user sees and which is kept
 * as HTML, so what it shows is decided on the click.
 * @param {string} key A diagram's BOOK_ART key.
 * @returns {{key: string, label: string, tooltip: string}}
 */
export function bookArtButton(key) {
	const label = diagramLabel(key);
	return { key, label, tooltip: t("spycraft.bookArt.diagramButton", { label }) };
}

/**
 * Every diagram button (`button[data-book-art]`, the spycraft-book-art-button partial and Game Control's), wherever
 * it's drawn: one listener on the document, registered once at init, so a chat card, a dialog or a sheet needs no
 * wiring of its own. When it can show nothing, it says the GC hasn't imported the book's pictures.
 */
export function registerBookArtButtons() {
	document.addEventListener("click", async (event) => {
		const key = event.target.closest?.("button[data-book-art]")?.dataset.bookArt;
		if (!key) return;
		event.preventDefault();
		if (!(await showBookArt(key))) ui.notifications.info(t("spycraft.bookArt.notImported"));
	});
}
