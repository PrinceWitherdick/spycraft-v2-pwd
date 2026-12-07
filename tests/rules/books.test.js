import { describe, expect, it } from "vitest";
import { BOOKS, BOOK_LIST, EXPANSIONS, RULEBOOK, bookOf, emptyBookFile, extractParts, mergeBookTexts, sourceBook, sourceFor } from "../../module/rules/books.js";
import { bookAliases } from "../../module/rules/book-aliases.js";
import { EXPECTED_PAGES, sourcePage } from "../../module/rules/book-text.js";

describe("the books", () => {
	it("are the rulebook and four supplements, each named once", () => {
		expect(BOOK_LIST[0].key).toBe(RULEBOOK);
		expect(BOOK_LIST[0].core).toBe(true);
		expect(EXPANSIONS.map((book) => book.key)).toEqual(["bfog-rifle", "bfog-red-heat", "bfog-gun", "bfog-dragons-fury"]);
		for (const field of ["key", "title", "short", "pdfFile", "textFile"]) {
			const values = BOOK_LIST.map((book) => book[field]);
			expect(new Set(values).size, field).toBe(values.length);
		}
		for (const [key, book] of Object.entries(BOOKS)) expect(book.key).toBe(key);
	});

	it("know their page counts and landmarks", () => {
		expect(BOOKS[RULEBOOK].pages).toBe(EXPECTED_PAGES);
		for (const book of BOOK_LIST) {
			expect(book.pages, book.key).toBeGreaterThan(0);
			expect(book.landmarks.length, book.key).toBeGreaterThan(0);
			for (const landmark of book.landmarks) expect(landmark.page, book.key).toBeLessThanOrEqual(book.pages);
			if (book.qualityPages) expect(book.qualityPages.last, book.key).toBeLessThanOrEqual(book.pages);
		}
	});

	it("are cited by title and page", () => {
		expect(sourceFor(174)).toBe("Spycraft 2.0 Rulebook p174");
		expect(sourceFor(6, "bfog-red-heat")).toBe("Bag Full of Guns: Red Heat p6");
		expect(sourceBook("Spycraft 2.0 Rulebook p174").key).toBe(RULEBOOK);
		expect(sourceBook("Bag Full of Guns: Red Heat p6").key).toBe("bfog-red-heat");
		expect(sourceBook("Bag Full of Guns: Dragon's Fury p9").key).toBe("bfog-dragons-fury");
		expect(sourceBook("").key).toBe(RULEBOOK);
		expect(sourceBook(undefined).key).toBe(RULEBOOK);
		expect(sourcePage(sourceFor(9, "bfog-dragons-fury"))).toBe(9);
		for (const book of BOOK_LIST) expect(sourceBook(sourceFor(1, book.key)).key).toBe(book.key);
	});

	it("keep a supplement's extracted pages in a folder of their own", () => {
		expect(extractParts()).toEqual([]);
		expect(extractParts("bfog-gun")).toEqual(["books", "bfog-gun"]);
		expect(() => bookOf("bfog-nope")).toThrow(/No book/);
	});
});

describe("the imported texts of several books", () => {
	const file = (entries, weapons = {}) => ({ ...emptyBookFile(), entries: new Map(Object.entries(entries)), tables: weapons ? { gearQualities: { weapons } } : {} });

	it("merge into one map, the rulebook's qualities winning and the supplements' filling in", () => {
		const files = new Map([
			[RULEBOOK, { ...file({ "weapons.a": { page: 250, text: "a" } }, { ACC: "rulebook", SUB: "" }), art: { logo: "x.webp" } }],
			["bfog-red-heat", file({ "weapons.b": { page: 6, text: "b" } }, { SUB: "under water", ACC: "again" })],
			["bfog-gun", file({ "weapons.c": { page: 9, text: "c" } }, { "2RB": "two" })]
		]);
		const merged = mergeBookTexts(files);
		expect([...merged.entries.keys()]).toEqual(["weapons.a", "weapons.b", "weapons.c"]);
		expect(merged.tables.gearQualities.weapons).toEqual({ ACC: "rulebook", SUB: "under water", "2RB": "two" });
		expect(merged.art).toEqual({ logo: "x.webp" });
		expect(merged.books).toBe(files);
	});

	it("stand without the rulebook", () => {
		const merged = mergeBookTexts(new Map([["bfog-gun", file({ "weapons.c": { page: 9, text: "c" } }, { MIN: "close" })]]));
		expect(merged.entries.size).toBe(1);
		expect(merged.tables).toEqual({ gearQualities: { weapons: { MIN: "close" } } });
		expect(merged.art).toEqual({});
		expect(mergeBookTexts(new Map()).entries.size).toBe(0);
	});
});

describe("the supplements' aliases", () => {
	it("give an entry the headings its book writes it up under", () => {
		expect(bookAliases("bfog-gun", "KAC M110 Semi Automatic Sniper System, 7.62×51mm NATO")).toEqual(["Knights Armament Co. M110 Semi-Automatic Sniper Rifle System"]);
		expect(bookAliases("bfog-dragons-fury", "NORINCO QSW06, 5.8×21mm DCV05")).toEqual(["QSW06", "NORINCO QSZ-92 Pistol System"]);
		expect(bookAliases("bfog-red-heat", "Makarov PMM, 9×18mm Improved")).toEqual([]);
		expect(bookAliases("rulebook", "Glock 17, 9mm P")).toEqual([]);
	});
});
