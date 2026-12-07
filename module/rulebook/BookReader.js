import { SingletonApp } from "../apps/SingletonApp.js";
import { t } from "../i18n.js";
import { canOpenPage } from "../importer/book-art.js";
import { RULEBOOK, bookOf } from "../rules/books.js";
import { readerPage, rulebookViewerUrl } from "../rules/rulebook.js";
import { RULEBOOK_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { CROSS_REFERENCE_CSS, followedPage, linkCrossReferences } from "./cross-references.js";
import { bookPdfPath, canKeepRulebook, hasRulebook } from "./store.js";

/**
 * pdf.js's LinkTarget.BLANK. Without it a link out of the book navigates the
 * frame away, leaving the window on a web page with no way back.
 */
const LINK_TARGET_BLANK = 2;

/** What the reader adds to the viewer's own styles. */
const FRAME_STYLE = "spycraft-reader-style";

/**
 * A rulebook has an outline and thumbnails but no attachments or layers, and
 * sidebar tabs that answer nothing read as broken. Hidden only while the
 * viewer itself disables them, so a PDF that has some keeps them.
 */
const EMPTY_TABS_CSS = "#viewAttachments[disabled], #viewLayers[disabled] { display: none; }";

/**
 * The GM's copy of the rulebook, or of a supplement (module/rules/books.js),
 * open in Foundry's own PDF viewer, after mythic-bastionland-pwd's BookReader.
 *
 * Thin on purpose: the outline, search, thumbnails and the book's own links
 * all belong to the viewer in the frame. It must never re-render, since that
 * replaces the frame and loses the page being read, so anything that changes
 * drives the viewer instead of calling `render`.
 */
export class BookReader extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-rulebook`,
		classes: ["spycraft", "spycraft-rulebook-window"],
		position: { width: 900, height: 820 },
		window: {
			title: "spycraft.rulebook.title",
			icon: "fa-solid fa-book",
			resizable: true,
			controls: [
				{ action: "openTab", icon: "fa-solid fa-arrow-up-right-from-square", label: "spycraft.rulebook.openTab" },
				{ action: "setup", icon: "fa-solid fa-folder-open", label: "spycraft.rulebook.setup.title", visible: canKeepRulebook }
			]
		},
		actions: {
			openTab: BookReader.#onOpenTab,
			setup: BookReader.#onSetup
		}
	};

	static PARTS = {
		reader: { template: templatePath("apps/book-reader.hbs") }
	};

	/** @type {object|null} The viewer inside the frame, once it has loaded. */
	#viewer = null;

	/** @type {HTMLIFrameElement|null} */
	#frame = null;

	/** @type {number|null} The page asked for when the reader was opened. */
	#openedAt = null;

	/** @type {string} The key of the book being read (module/rules/books.js). */
	#book = RULEBOOK;

	/** @returns {string} The key of the book being read. */
	get book() {
		return this.#book;
	}

	/** @override The book's own name. */
	get title() {
		return bookOf(this.#book).title;
	}

	/** Set once the edition has been checked, so it's said once per file. */
	#editionChecked = false;

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		return Object.assign(context, {
			src: rulebookViewerUrl(bookPdfPath(this.#book), { page: this.#openedAt }),
			frameTitle: this.title
		});
	}

	/** @override */
	_onRender(context, options) {
		super._onRender(context, options);
		this.#frame = this.element.querySelector("iframe");
		this.#frame?.addEventListener("load", () => this.#onFrameLoad());
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#viewer = null;
		this.#frame = null;
	}

	/**
	 * Reach into the loaded viewer for what a URL can't say. Each step is
	 * wrapped on its own: the viewer's shape belongs to whichever pdf.js core
	 * bundles, and one step failing shouldn't cost the reader the others.
	 */
	#onFrameLoad() {
		this.#try("style the PDF viewer", () => {
			const doc = this.#frame?.contentDocument;
			if (!doc?.head || doc.getElementById(FRAME_STYLE)) return;
			const style = doc.createElement("style");
			style.id = FRAME_STYLE;
			style.textContent = `${EMPTY_TABS_CSS}\n${CROSS_REFERENCE_CSS}`;
			doc.head.append(style);
		});
		const viewer = this.#frame?.contentWindow?.PDFViewerApplication;
		if (!viewer) return;
		this.#viewer = viewer;
		// Only Firefox holds the frame's load for the viewer to finish setting
		// up, and until then it has no event bus or link service.
		Promise.resolve(viewer.initializedPromise).then(() => {
			if (this.#viewer !== viewer) return;
			this.#try("set up the PDF viewer", () => {
				if (viewer.pdfLinkService) viewer.pdfLinkService.externalLinkTarget = LINK_TARGET_BLANK;
				// The page count is only known once the document itself has loaded.
				viewer.eventBus?.on("pagesinit", () => this.#try("check the rulebook's edition", () => this.#checkEdition(viewer)));
			});
			// The rulebook's "(see page 415)" are its own pages; a supplement's point at the rulebook, so they're left alone.
			if (bookOf(this.#book).core) this.#try("link the book's page references", () => this.#linkCrossReferences(viewer));
		});
	}

	/**
	 * Make the book's "(see page 415)" turn to that page. pdf.js draws each
	 * page's text layer as it scrolls into view, and a search rewrites the runs
	 * it highlights, so both are linked again afterwards. A search's own
	 * listener runs after this one, hence the wait.
	 * @param {object} viewer
	 */
	#linkCrossReferences(viewer) {
		const doc = this.#frame?.contentDocument;
		if (!doc || !viewer.eventBus) return;
		const link = (layer) => {
			if (!layer) return;
			this.#try("link the book's page references", () => linkCrossReferences(layer, {
				pages: Number(viewer.pagesCount) || 0,
				title: (page) => t("spycraft.rulebook.turnToPage", { page })
			}));
		};
		viewer.eventBus.on("textlayerrendered", ({ source }) => link(source?.div?.querySelector(".textLayer")));
		const linkAll = () => doc.querySelectorAll(".textLayer").forEach(link);
		// One page's matches changed, or every page's when pageIndex is -1.
		viewer.eventBus.on("updatetextlayermatches", ({ pageIndex }) => setTimeout(() => {
			if (pageIndex === -1) linkAll();
			else link(doc.querySelector(`.page[data-page-number="${pageIndex + 1}"] .textLayer`));
		}));
		linkAll();
		doc.addEventListener("click", (event) => {
			const page = followedPage(event);
			if (!page) return;
			event.preventDefault();
			this.goToPage(page);
		});
	}

	/**
	 * @param {string} what Finishes "Couldn't ..." in the console.
	 * @param {() => void} work
	 */
	#try(what, work) {
		try {
			work();
		} catch (error) {
			console.warn(`${SYSTEM_ID} | Couldn't ${what}`, error);
		}
	}

	/**
	 * Say when the file isn't the second printing, whose pages this system
	 * cites. Only a jump to a page goes astray, so it's said out loud only when
	 * a page was asked for.
	 * @param {object} viewer
	 */
	#checkEdition(viewer) {
		const pages = Number(viewer?.pagesCount);
		if (this.#editionChecked || !pages) return;
		this.#editionChecked = true;
		const book = bookOf(this.#book);
		if (pages === book.pages) return;
		const message = t("spycraft.rulebook.otherEdition", { pages, expected: book.pages, title: book.title });
		console.info(`${SYSTEM_ID} | ${message}`);
		if (this.#openedAt) ui.notifications.warn(message);
	}

	/** @returns {number|null} The page being read, or null while the book is still opening. */
	get page() {
		if (!(Number(this.#viewer?.pagesCount) > 0)) return null;
		return readerPage(this.#viewer.page);
	}

	/**
	 * Turn an open book to a page by driving the viewer, never by re-rendering.
	 * @param {number} [page] PDF page.
	 */
	goToPage(page) {
		const number = readerPage(page);
		if (!number) return;
		this.#openedAt = number;
		if (this.#viewer) this.#try("turn the book to that page", () => { this.#viewer.page = number; });
	}

	/** @returns {string} The viewer's URL for the book at the page being read, or the one asked for. */
	#currentUrl() {
		return rulebookViewerUrl(bookPdfPath(this.#book), { page: this.page ?? this.#openedAt });
	}

	/**
	 * Turn to another book, at a page: the frame is pointed at its file, and the window renamed, without a re-render.
	 * The same book only turns to the page.
	 * @param {string} key The book's key.
	 * @param {number} [page] PDF page.
	 */
	showBook(key, page) {
		bookOf(key);
		if (key === this.#book) {
			this.goToPage(page);
			return;
		}
		this.#book = key;
		this.#openedAt = readerPage(page);
		this.#editionChecked = false;
		if (this.window?.title) this.window.title.textContent = this.title;
		this.reload();
	}

	/** Open the book again from wherever it now is, after the world is pointed at another file. */
	reload() {
		const src = this.#currentUrl();
		if (!this.#frame || !src) return;
		this.#viewer = null;
		this.#editionChecked = false;
		this.#frame.src = src;
	}

	/**
	 * The same book in a browser tab of its own, for a second monitor. Always a
	 * new tab: sending the game's own tab to the PDF would end the session.
	 * @this {BookReader}
	 */
	static #onOpenTab() {
		const src = this.#currentUrl();
		if (src) window.open(src, "_blank", "noopener");
	}

	/**
	 * Open the book, or bring it forward without re-rendering it.
	 * @override
	 */
	static open() {
		return openRulebook();
	}

	static async #onSetup() {
		const { RulebookSetup } = await import("./RulebookSetup.js");
		RulebookSetup.open();
	}
}

/**
 * Open a book, the rulebook unless another is named, or bring the reader
 * already open forward without re-rendering it, turned to that book. GMs
 * only: the book is theirs.
 * @param {object} [options]
 * @param {number} [options.page] PDF page to turn to.
 * @param {string} [options.book=RULEBOOK] The book's key (module/rules/books.js).
 * @returns {BookReader|null} Null when there's no copy, or this user isn't a GM.
 */
export function openRulebook({ page, book = RULEBOOK } = {}) {
	if (!canOpenPage() || !hasRulebook(book)) return null;
	const open = openReader();
	if (open) {
		open.showBook(book, page);
		open.bringToFront();
		return open;
	}
	const reader = new BookReader();
	reader.showBook(book, page);
	reader.render({ force: true });
	return reader;
}

/** @returns {BookReader|null} The reader on screen, if any. */
export const openReader = () => (BookReader.instance?.rendered ? BookReader.instance : null);

/**
 * Keep an open reader on whatever file the world now reads, whichever GM's
 * browser changed it: a new copy or pick reloads it, and forgetting the book
 * closes it. Called during init.
 */
export function followRulebook() {
	Hooks.on(RULEBOOK_HOOK, () => {
		const reader = openReader();
		if (!reader) return;
		if (hasRulebook(reader.book)) reader.reload();
		else reader.close();
	});
}

/**
 * The reader to render when the book was open as the page last unloaded. No
 * page is asked for, so pdf.js puts the reader back where they were.
 * @returns {BookReader|null}
 */
export function reopenableReader() {
	if (!canOpenPage()) return null;
	return openReader() ?? new BookReader();
}
