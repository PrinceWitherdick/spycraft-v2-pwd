import { describe, expect, it } from "vitest";
import { QUALITY_TEXT_PAGES, readQualityText } from "../../module/rules/quality-text.js";
import { pageRange } from "../../module/rules/book-text.js";

// Invented wording in the book's shape, never the book's own (docs/LEGAL.md).
let y = 700;
const line = (text, x = 50) => ({ text, x, y: (y -= 12), size: 9, heading: false, lead: null, bold: false, bullet: false });

describe("readQualityText", () => {
	it("splits the pages at each quality's name and brackets, by its key", () => {
		y = 700;
		const found = readQualityText([
			line("Some words about qualities before the list starts."),
			line("Quality Descriptions"),
			line("Big Budget (Seasons Only: +0 XP): Money is no ob-"),
			line("ject for anyone here."),
			line("Black & White (+0 XP): Heroes and villains"),
			line("wear their colours."),
			line("•", 60),
			line("A first point in a list.", 70),
			line("Wire Fu (–25 XP, 1 GC Action Die): People float."),
			line("Not A Quality (+5 XP): This one isn't on the list.")
		]);
		expect(Object.keys(found)).toEqual(["bigBudget", "blackAndWhite", "wireFu"]);
		expect(found.bigBudget).toBe("Money is no object for anyone here.");
		expect(found.blackAndWhite).toMatch(/^Heroes and villains wear their colours\./);
		// An unknown name runs on in the one before, as a line of its text.
		expect(found.wireFu).toBe("People float. Not A Quality (+5 XP): This one isn't on the list.");
	});

	// p408: Table 7.4 is set by Historical, its caption read after its rows.
	it("skips a table's caption inside a description and goes on after it", () => {
		y = 700;
		const found = readQualityText([
			line("Historical (Seasons Only: +0 XP): Pick a year,"),
			line("and money changes (see below)."),
			line("Table 7.4: Money by Year"),
			line("The rest of the rule"),
			line("comes after it.")
		]);
		expect(found).toEqual({ historical: "Pick a year, and money changes (see below). The rest of the rule comes after it." });
	});

	it("skips a table's smaller rows and footnote and goes on after them", () => {
		y = 700;
		const found = readQualityText([
			line("Historical (Seasons Only: +0 XP): Pick a year."),
			{ ...line("Year Modifier*", 60), size: 8 },
			{ ...line("1900–1950 × 0.5", 60), size: 7.5 },
			{ ...line("* Multiply money by this.", 60), size: 7.5 },
			// A new paragraph after the table, indented, as linesToText reads one.
			line("The rest of the rule.", 60),
			line("Hybrid (Seasons Only: +0 XP): Both at once.")
		]);
		expect(found).toEqual({ historical: "Pick a year.\n\nThe rest of the rule.", hybrid: "Both at once." });
	});

	it("reads p408–410", () => {
		expect(QUALITY_TEXT_PAGES).toEqual({ first: 408, last: 410 });
		expect(pageRange(QUALITY_TEXT_PAGES)).toEqual([408, 409, 410]);
	});
});
