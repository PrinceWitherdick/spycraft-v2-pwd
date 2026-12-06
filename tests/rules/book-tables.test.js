import { describe, expect, it } from "vitest";
import {
	addTables, bookBlocks, classTable, namedTables, readBookTables, tableText, textsWithTables, withTables, withoutTables
} from "../../module/rules/book-tables.js";
import { abilityLayout, normalizeName, pageLines } from "../../module/rules/book-text.js";

// Invented tables in the book's shape, never the book's own (docs/LEGAL.md).

/** A line of prose at the book's text size. */
const prose = (text, y, x = 60) => ({ text, x, y, size: 8.5, heading: false, lead: null, cells: [{ x, end: x + text.length * 4, text }] });

/**
 * A line of a table: cells at their x, each as wide as its words.
 * @param {[number, string][]} cells
 * @param {number} y
 * @param {number} [size]
 */
const row = (cells, y, size = 7.5) => ({
	text: cells.map(([, text]) => text).join(" "), x: cells[0][0], y, size, heading: false, lead: null,
	cells: cells.map(([x, text]) => ({ x, end: x + text.length * 3.5, text }))
});

// p40's shape: a class's table, its caption above, its last column's words wrapping under it.
const CLASS_PAGE = [
	...Array.from({ length: 12 }, (_, index) => prose(`Words of the page, line ${index}, set at the book's size.`, 700 - index * 11)),
	row([[100, "Table 1.99: The Widgeteer"]], 297, 7),
	row([[98, "Level"], [128, "BAB"], [160, "Gear"], [220, "Abilities"]], 278, 8),
	row([[98, "1"], [128, "+0"], [160, "1G"], [220, "Spin up"]], 262),
	row([[98, "2"], [128, "+1"], [160, "1G, 1S"], [220, "Wind the"]], 252),
	row([[220, "spring tight"]], 242),
	row([[98, "3"], [128, "+2"], [160, "2G"], [220, "Bonus feat"]], 232),
	row([[98, "* A note on the table, set under it,"]], 222),
	row([[98, "that runs to a second line."]], 212)
];

// p451's shape: columns centred under their headings, a row for a group's label.
const CENTRED_PAGE = [
	...Array.from({ length: 12 }, (_, index) => prose(`More of the page's words, line ${index}.`, 300 - index * 11)),
	row([[228, "Table 7.99: wObbly THingS"]], 694, 7),
	row([[66, "Thing"], [192, "Wobble"], [311, "Damage"]], 669, 8),
	row([[66, "Kind I"]], 654, 7),
	row([[66, "Cog"], [180, "Lots of wobble"], [320, "1d6"]], 641, 7),
	row([[66, "Sprocket"], [196, "None"], [318, "1d4"]], 632, 7)
];

describe("readBookTables", () => {
	const tables = readBookTables(new Map([[40, CLASS_PAGE], [451, CENTRED_PAGE]]));

	it("reads a table's caption, heading row and rows into columns", () => {
		const table = tables.get("1.99");
		expect(table).toMatchObject({ number: "1.99", caption: "the widgeteer", page: 40, head: ["Level", "BAB", "Gear", "Abilities"] });
		expect(table.rows).toEqual([
			["1", "+0", "1G", "Spin up"],
			// The last column's words that wrap join their row.
			["2", "+1", "1G, 1S", "Wind the spring tight"],
			["3", "+2", "2G", "Bonus feat"]
		]);
		expect(table.notes).toEqual(["* A note on the table, set under it, that runs to a second line."]);
	});

	it("puts a centred cell under its own heading, and keeps a group's label as a row", () => {
		const table = tables.get("7.99");
		expect(table.caption).toBe("wobbly things");
		expect(table.rows).toEqual([["Kind I", "", ""], ["Cog", "Lots of wobble", "1d6"], ["Sprocket", "None", "1d4"]]);
	});

	it("leaves out a table printed over more than one page, and a caption in a sentence", () => {
		const first = [...CLASS_PAGE.slice(0, 12), row([[100, "Table 4.99: Big List"]], 297, 7), row([[98, "A"], [160, "B"]], 278, 8), row([[98, "1"], [160, "2"]], 262)];
		const again = [...CLASS_PAGE.slice(0, 12), row([[100, "Table 4.99: Big List Continued"]], 297, 7), row([[98, "A"], [160, "B"]], 278, 8), row([[98, "3"], [160, "4"]], 262)];
		const named = [...CLASS_PAGE.slice(0, 12), prose("Table 5.99: as the sentence goes on, it names a table.", 200), row([[98, "A"], [160, "B"]], 180, 8), row([[98, "1"], [160, "2"]], 170)];
		const read = readBookTables(new Map([[228, first], [229, again], [300, named]]));
		expect(read.has("4.99")).toBe(false);
		expect(read.has("5.99")).toBe(false);
	});

	it("reads a table printed twice on one page once", () => {
		const page = [...CLASS_PAGE, row([[100, "Table 1.99: The Widgeteer"]], 297, 7)];
		expect(readBookTables(new Map([[40, page]])).get("1.99").rows).toHaveLength(3);
	});

	it("reads a table whose rows pdf.js sizes with noise in them, as large as its heading", () => {
		const noisy = CLASS_PAGE.map((line) => (line.size < 8.5 && !line.text.startsWith("Table") ? { ...line, size: 8.0001 } : line));
		const table = readBookTables(new Map([[40, noisy]])).get("1.99");
		expect(table.head).toEqual(["Level", "BAB", "Gear", "Abilities"]);
		expect(table.rows).toHaveLength(3);
	});

	it("ends a table at another table's caption, and takes prose under its rows as a note", () => {
		const page = [
			...CLASS_PAGE.slice(0, 12),
			row([[100, "Table 2.98: Gadgets"]], 297, 7),
			row([[98, "Name"], [200, "Cost"]], 278, 8),
			row([[98, "Gizmo"], [200, "1"]], 262),
			row([[98, "Sprocket"], [200, "2"]], 252),
			// A run of words from the table's left edge into its last column: a legend, not a row.
			row([[98, "Gadgets cost more in a hurry, and less when bought by the box."]], 242),
			row([[98, "Ask the GC."]], 232),
			row([[100, "Table 2.99: Spares"]], 222, 7),
			row([[98, "Part"], [200, "Cost"]], 212, 8),
			row([[98, "Cog"], [200, "1"]], 202)
		];
		const read = readBookTables(new Map([[115, page]]));
		expect(read.get("2.98").rows).toEqual([["Gizmo", "1"], ["Sprocket", "2"]]);
		expect(read.get("2.98").notes).toEqual(["Gadgets cost more in a hurry, and less when bought by the box. Ask the GC."]);
		expect(read.get("2.99").rows).toEqual([["Cog", "1"]]);
	});

	it("keeps a wide first column's words that wrap in their row", () => {
		const page = [
			...CLASS_PAGE.slice(0, 12),
			row([[100, "Table 2.97: Moves"]], 297, 7),
			row([[66, "Move"], [300, "Bonus"]], 278, 8),
			row([[66, "A long move's name that wraps under"], [300, "+1"]], 262),
			row([[66, "itself, short of the next column"]], 252),
			row([[66, "Hop"], [300, "+2"]], 242)
		];
		expect(readBookTables(new Map([[115, page]])).get("2.97").rows).toEqual([
			["A long move's name that wraps under", "+1"], ["itself, short of the next column", ""], ["Hop", "+2"]
		]);
	});
});

describe("tables in saved text", () => {
	const tables = readBookTables(new Map([[40, CLASS_PAGE], [451, CENTRED_PAGE]]));

	it("finds the tables a text names, in order", () => {
		expect(namedTables("Roll on Table 7.99, then see Tables 1.99 and 7.99.")).toEqual(["7.99", "1.99"]);
		expect(namedTables("Tables 4.1, 4.2 or 4.3")).toEqual(["4.1", "4.2", "4.3"]);
		// A range names every table in it, within a chapter.
		expect(namedTables("See Tables 4.67–4.69.")).toEqual(["4.67", "4.68", "4.69"]);
		expect(namedTables("See Tables 4.9-4.10 and 5.1.")).toEqual(["4.9", "4.10", "5.1"]);
		expect(namedTables("Tables 3.9–4.2")).toEqual(["3.9", "4.2"]);
	});

	it("puts the tables a text names after it, as paragraphs drawn back as tables", () => {
		const text = withTables("Wobble as Table 7.99 says.", tables);
		expect(text).toBe(`Wobble as Table 7.99 says.\n\n${tableText(tables.get("7.99"))}`);
		expect(bookBlocks(text)).toEqual([
			{ text: "Wobble as Table 7.99 says." },
			{ table: { caption: "Table 7.99: wobbly things", head: ["Thing", "Wobble", "Damage"], rows: [["Kind I", "", ""], ["Cog", "Lots of wobble", "1d6"], ["Sprocket", "None", "1d4"]], notes: [] } }
		]);
		expect(withoutTables(text)).toBe("Wobble as Table 7.99 says.");
		// A table not read stays a name in the text.
		expect(withTables("See Table 9.9.", tables)).toBe("See Table 9.9.");
	});

	it("gives a class its own table by its caption's name, a misprint before it", () => {
		expect(classTable(tables, "Widgeteer", normalizeName)).toBe("1.99");
		const misprinted = new Map([["1.99", { ...tables.get("1.99"), caption: "thae widgeteer" }]]);
		expect(classTable(misprinted, "Widgeteer", normalizeName)).toBe("1.99");
		expect(classTable(tables, "Gizmologist", normalizeName)).toBeNull();
	});

	it("adds tables to found entries and their abilities, and to a table of texts", () => {
		const found = {
			"classes.a": { text: "A widgeteer winds things.", abilities: { Spin: [{ name: "Spin", text: "Spin as Table 7.99 shows." }] } },
			"feats.b": { text: "Nothing named here." }
		};
		addTables(found, tables, new Map([["classes.a", "Widgeteer"]]), normalizeName);
		expect(found["classes.a"].text).toMatch(/^A widgeteer winds things\.\n\nTable 1\.99: the widgeteer\nLevel\tBAB/);
		expect(found["classes.a"].abilities.Spin[0].text).toMatch(/\n\nTable 7\.99: wobbly things\n/);
		expect(found["feats.b"].text).toBe("Nothing named here.");
		expect(textsWithTables({ wobbly: "See Table 7.99." }, tables).wobbly).toContain("Cog\tLots of wobble\t1d6");
	});

	it("keeps a table whole in an ability's layout, after its paragraphs", () => {
		const layout = abilityLayout([{ name: "", text: withTables("You wind things up. Then Table 7.99 tells you how far.", tables) }]);
		expect(layout.paragraphs.map((paragraph) => paragraph.text)).toEqual(["Then Table 7.99 tells you how far.", ""]);
		expect(layout.paragraphs[1].table.rows).toHaveLength(3);
	});
});

describe("a line's cells", () => {
	it("parts a line at gaps wider than a space, keeping a cell's words together", () => {
		const item = (str, x, width, height = 7.5) => ({ str, x, width, height, transform: [height, 0, 0, height, x, 300], fontName: "body" });
		const lines = pageLines([
			...Array.from({ length: 5 }, (_, index) => ({ ...item(`Body words on line ${index}.`, 60, 90, 8.5), transform: [8.5, 0, 0, 8.5, 60, 500 - index * 11], hasEOL: true })),
			item("Wildcard", 98, 30), item(" ", 128, 2, 0), item("gear", 130, 15), item(" ", 145, 3, 0), item("+7", 170, 9)
		].map((entry) => ({ str: entry.str, width: entry.width, height: entry.height, transform: entry.transform, fontName: entry.fontName, hasEOL: entry.hasEOL })));
		expect(lines.at(-1).cells.map((cell) => cell.text)).toEqual(["Wildcard gear", "+7"]);
	});
});
