import { SingletonApp } from "../apps/SingletonApp.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { BOOK_DIR, bookTextPath, withoutVersion } from "../rulebook/store.js";
import { EXPANSIONS, RULEBOOK } from "../rules/books.js";
import { bookArtPaths, canImportBook, forgetImportedText, importBookText, importedBooks } from "./book-text.js";
import { BOOK_ART, bookPicture } from "../rules/book-art.js";

/**
 * The importer's window, from the settings menu: whether this world has the
 * rulebook's text, how much, and buttons to read it in or forget it; then
 * the same for each Bag Full of Guns supplement (module/rules/books.js).
 */
export class BookImportApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-book-import`,
		classes: ["spycraft", "spycraft-book-import"],
		window: { title: "spycraft.importer.title", icon: "fa-solid fa-book-open", resizable: true },
		position: { width: 480, height: "auto" },
		actions: { import: BookImportApp.#onImport, forget: BookImportApp.#onForget }
	};

	static PARTS = {
		main: { template: templatePath("apps/book-import.hbs") }
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const path = withoutVersion(bookTextPath());
		const books = await importedBooks();
		const pictures = path ? Object.keys(await bookArtPaths()).filter((key) => bookPicture(key)).length : 0;
		return Object.assign(context, {
			path,
			count: books.get(RULEBOOK)?.entries.size ?? 0,
			pictures,
			picturesTotal: BOOK_ART.length,
			picturesMissing: Boolean(path) && pictures < BOOK_ART.length,
			folder: BOOK_DIR,
			canImport: canImportBook(),
			supplements: EXPANSIONS.map((book) => ({
				key: book.key,
				title: book.title,
				pages: book.pages,
				path: withoutVersion(bookTextPath(book.key)),
				count: books.get(book.key)?.entries.size ?? 0
			}))
		});
	}

	/** @this {BookImportApp} */
	static async #onImport(event, target) {
		await importBookText(target.dataset.book);
		this.render();
	}

	/** @this {BookImportApp} */
	static async #onForget(event, target) {
		await forgetImportedText(target.dataset.book);
		this.render();
	}
}
