import { describe, expect, it } from "vitest";
import { EXPECTED_PAGES } from "../../module/rules/book-text.js";
import { VIEWER_PATH, isPdfPath, looksLikeTheRulebook, readerPage, routed, rulebookViewerUrl } from "../../module/rules/rulebook.js";

describe("rulebookViewerUrl", () => {
	it("hands the file to Foundry's viewer", () => {
		expect(rulebookViewerUrl("spycraft-v2-pwd-book/spycraft-2.0-rulebook.pdf"))
			.toBe(`/${VIEWER_PATH}?file=%2Fspycraft-v2-pwd-book%2Fspycraft-2.0-rulebook.pdf`);
	});

	it("escapes a file name with spaces and an ampersand", () => {
		const url = rulebookViewerUrl("books/Spy & Craft 2.0.pdf");
		expect(new URLSearchParams(url.split("?")[1]).get("file")).toBe("/books/Spy & Craft 2.0.pdf");
	});

	it("opens at a page when one is asked for", () => {
		expect(rulebookViewerUrl("book.pdf", { page: 176 })).toMatch(/#page=176$/);
		expect(rulebookViewerUrl("book.pdf", { page: 0 })).not.toContain("#");
	});

	it("is empty with no path", () => {
		expect(rulebookViewerUrl("")).toBe("");
		expect(rulebookViewerUrl("   ")).toBe("");
	});

	it("leaves a URL from elsewhere alone", () => {
		expect(routed("https://example.com/book.pdf")).toBe("https://example.com/book.pdf");
		expect(routed("/already/rooted.pdf")).toBe("/already/rooted.pdf");
	});
});

describe("rulebook helpers", () => {
	it("tells a PDF by its extension", () => {
		expect(isPdfPath("a/b.PDF")).toBe(true);
		expect(isPdfPath("a/b.pdf?v=2")).toBe(true);
		expect(isPdfPath("a/b.json")).toBe(false);
	});

	it("takes only whole page numbers from 1", () => {
		expect(readerPage("12")).toBe(12);
		expect(readerPage(12.7)).toBe(12);
		expect(readerPage(0)).toBeNull();
		expect(readerPage("x")).toBeNull();
	});

	it("knows the second printing by its page count", () => {
		expect(looksLikeTheRulebook(EXPECTED_PAGES)).toBe(true);
		expect(looksLikeTheRulebook(EXPECTED_PAGES - 1)).toBe(false);
	});
});
