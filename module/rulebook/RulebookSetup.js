import { SingletonApp } from "../apps/SingletonApp.js";
import { t } from "../i18n.js";
import { isPdfPath } from "../rules/rulebook.js";
import { RULEBOOK_HOOK } from "../settings.js";
import { BOOK_LIST, RULEBOOK } from "../rules/books.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { openRulebook } from "./BookReader.js";
import {
	BOOK_DIR, bookPdfPath, canBrowseRulebooks, canKeepRulebook, keepRulebook, saveRulebookPath, withoutVersion
} from "./store.js";

/**
 * Where the GM says which file is the rulebook, and which each supplement
 * (module/rules/books.js), after mythic-bastionland-pwd's RulebookSetup. Two
 * ways in: a PDF on their own computer, copied into the Data folder so it's
 * still there next session, or a file already on the server, which is the
 * whole story on a hosted Foundry. The importer keeps a copy the same way
 * when asked to.
 */
export class RulebookSetup extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-rulebook-setup`,
		classes: ["spycraft", "spycraft-rulebook-setup"],
		position: { width: 520, height: "auto" },
		window: { title: "spycraft.rulebook.setup.title", icon: "fa-solid fa-book", resizable: true },
		actions: {
			choose: RulebookSetup.#onChoose,
			browse: RulebookSetup.#onBrowse,
			forget: RulebookSetup.#onForget,
			read: RulebookSetup.#onRead
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/rulebook-setup.hbs") }
	};

	/** @type {number|null} */
	#hook = null;

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		return Object.assign(context, {
			books: BOOK_LIST.map((book) => ({ key: book.key, title: book.title, core: Boolean(book.core), path: withoutVersion(bookPdfPath(book.key)) })),
			folder: BOOK_DIR,
			canKeep: canKeepRulebook(),
			canBrowse: canBrowseRulebooks()
		});
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// Redrawn when the path changes, here or on another GM's screen.
		this.#hook = Hooks.on(RULEBOOK_HOOK, () => this.rendered && this.render());
	}

	/** @override */
	_onRender(context, options) {
		super._onRender(context, options);
		// One file input per book. The open reader follows the setting (followRulebook).
		for (const input of this.element.querySelectorAll("input[type=file]")) {
			input.addEventListener("change", () => keepRulebook(input.files?.[0], input.dataset.book || RULEBOOK));
		}
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		if (this.#hook !== null) Hooks.off(RULEBOOK_HOOK, this.#hook);
		this.#hook = null;
	}

	/** @param {HTMLElement} [target] The button pressed. @returns {string} The key of the book its row is for. */
	static #bookOf(target) {
		return target?.closest("[data-book]")?.dataset.book || RULEBOOK;
	}

	/**
	 * Open the computer's own file dialog for a book. Cleared first, so choosing the same file again still counts.
	 * @this {RulebookSetup}
	 */
	static #onChoose(event, target) {
		const input = this.element.querySelector(`input[type=file][data-book="${RulebookSetup.#bookOf(target)}"]`);
		if (!input) return;
		input.value = "";
		input.click();
	}

	/** Pick a file already on the server. Foundry files PDFs under "text". */
	static #onBrowse(event, target) {
		const key = RulebookSetup.#bookOf(target);
		const FilePicker = foundry.applications.apps.FilePicker.implementation;
		new FilePicker({
			type: "text",
			current: withoutVersion(bookPdfPath(key)) || `${BOOK_DIR}/`,
			callback: async (path) => {
				if (!path) return;
				if (!isPdfPath(path)) ui.notifications.warn(t("spycraft.rulebook.notPdf"));
				await saveRulebookPath(path, key);
			}
		}).render({ force: true });
	}

	/** The copy stays on the server; only the world's pointer to it goes, and the reader closes (followRulebook). */
	static async #onForget(event, target) {
		await saveRulebookPath("", RulebookSetup.#bookOf(target));
	}

	static #onRead(event, target) {
		openRulebook({ book: RulebookSetup.#bookOf(target) });
	}
}

/**
 * Open the book if the world has one, or else the setup that points it at one.
 * What the GM Toolkit's book button does.
 */
export function openRulebookOrSetup() {
	if (openRulebook()) return;
	if (canKeepRulebook() || canBrowseRulebooks()) RulebookSetup.open();
}
