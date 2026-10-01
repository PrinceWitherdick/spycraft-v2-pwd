import { describe, expect, it } from "vitest";
import { EXPECTED_PAGES } from "../../module/rules/book-text.js";
import {
	INDEX_PAGES, VIEWER_PATH, crossReferences, indexReferences, isIndexPage, isPdfPath, looksLikeTheRulebook, readerPage, routed, rulebookViewerUrl
} from "../../module/rules/rulebook.js";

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

describe("crossReferences", () => {
	/** Each reference as the words it marks and the PDF page it turns to. */
	const refs = (text) => crossReferences(text).map(({ index, length, page }) => [text.slice(index, index + length), page]);

	it("marks the number of a page reference, two pages on", () => {
		expect(refs("Cover helps (see page 415).")).toEqual([["415", 417]]);
		expect(refs("(See Page 211)")).toEqual([["211", 213]]);
		expect(refs("as shown on page 13.")).toEqual([["13", 15]]);
	});

	it("reads across a line break", () => {
		expect(refs("reduction (see page\n101)")).toEqual([["101", 103]]);
	});

	it("marks each page of a pair, range or list", () => {
		expect(refs("(see pages 211 and 215)")).toEqual([["211", 213], ["215", 217]]);
		expect(refs("(see pages 211–212)")).toEqual([["211", 213], ["212", 214]]);
		expect(refs("page 97 or 330")).toEqual([["97", 99], ["330", 332]]);
		expect(refs("from pages 226 to 275")).toEqual([["226", 228], ["275", 277]]);
		expect(refs("pages 333, 349, and 400")).toEqual([["333", 335], ["349", 351], ["400", 402]]);
	});

	it("leaves what follows a reference alone", () => {
		expect(refs("see page 28, 5 ranks")).toEqual([["28", 30]]);
		expect(refs("(page 53 — Optional)")).toEqual([["53", 55]]);
		expect(refs("page 12 or more")).toEqual([["12", 14]]);
	});

	it("needs a whole word and a whole number", () => {
		expect(refs("on the same page")).toEqual([]);
		expect(refs("homepage 3")).toEqual([]);
		expect(refs("page 3rd")).toEqual([]);
		expect(refs("page 1234")).toEqual([]);
	});

	it("skips pages the book doesn't have", () => {
		expect(refs("page 0")).toEqual([]);
		expect(refs(`page ${EXPECTED_PAGES}`)).toEqual([]);
	});
});

describe("indexReferences", () => {
	/** Each page number as the words it marks and the PDF page it turns to. */
	const refs = (text) => indexReferences(text).map(({ index, length, page }) => [text.slice(index, index + length), page]);
	const numbers = (text) => refs(text).map(([words]) => words);

	it("marks each page after an entry's leader dots, two pages on", () => {
		expect(refs("Lockpick feat . . . . 40, 212")).toEqual([["40", 42], ["212", 214]]);
		expect(numbers("tripwire condition .113, 114")).toEqual(["113", "114"]);
		expect(numbers("Jumping check . . 88, 301–302")).toEqual(["88", "301", "302"]);
	});

	it("follows a list onto the lines after", () => {
		const text = "Swimming skill . . . 16, 103,\n325, 326, 360–\n361\nnext entry . . . 9";
		expect(numbers(text)).toEqual(["16", "103", "325", "326", "360", "361", "9"]);
		expect(numbers("Pick check\n. . . . 104, 146")).toEqual(["104", "146"]);
	});

	it("reads a list with no leader dots", () => {
		expect(numbers("— stress 10, 17, 59")).toEqual(["10", "17", "59"]);
	});

	it("leaves the numbers in an entry's name alone", () => {
		expect(numbers("20-minute plan ability . . . 43")).toEqual(["43"]);
		expect(numbers("3,000 masks ability . . . 34")).toEqual(["34"]);
		expect(numbers("— rolling 10 . . 61, 89")).toEqual(["61", "89"]);
		expect(numbers("Edition 1.0 . . . . 8")).toEqual(["8"]);
	});

	it("reads no page in a See, a chapter or the footer", () => {
		expect(numbers("fire . . . . See damage")).toEqual([]);
		expect(numbers("Conflicts . . See Chapter 6")).toEqual([]);
		expect(numbers("PAGE\n470\nArmor feat . . . 172")).toEqual(["172"]);
	});

	it("reads past the watermark run on from a page's last entry", () => {
		// Joined here, as the other fixtures do, so no file holds a watermark (tests/legal).
		const text = ["Last feat . . . 196, 282Jane Q. Buyer (Order #", "12345678)"].join("");
		expect(numbers(text)).toEqual(["196", "282"]);
		expect(refs(text)[1]).toEqual(["282", 284]);
	});
});

describe("isIndexPage", () => {
	it("is the second printing's index pages only", () => {
		expect(isIndexPage(INDEX_PAGES.first, EXPECTED_PAGES)).toBe(true);
		expect(isIndexPage(INDEX_PAGES.last, EXPECTED_PAGES)).toBe(true);
		expect(isIndexPage(INDEX_PAGES.first - 1, EXPECTED_PAGES)).toBe(false);
		expect(isIndexPage(INDEX_PAGES.last + 1, EXPECTED_PAGES)).toBe(false);
		expect(isIndexPage(INDEX_PAGES.first, EXPECTED_PAGES - 1)).toBe(false);
	});
});
