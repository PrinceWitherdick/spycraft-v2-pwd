import { SingletonApp } from "../apps/SingletonApp.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { BOOK_DIR } from "../rulebook/store.js";
import { bookText, canImportBook, forgetImportedText, importBookText } from "./book-text.js";

/**
 * The importer's window, from the settings menu: whether this world has the
 * book's text, how much, and buttons to read it in or forget it.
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
		const path = getSetting(SETTINGS.bookText);
		return Object.assign(context, {
			path: path ? path.replace(/\?.*$/, "") : "",
			count: path ? (await bookText()).size : 0,
			folder: BOOK_DIR,
			canImport: canImportBook()
		});
	}

	static async #onImport() {
		await importBookText();
		this.render();
	}

	static async #onForget() {
		await forgetImportedText();
		this.render();
	}
}
