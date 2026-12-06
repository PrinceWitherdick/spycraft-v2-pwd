import { describe, expect, it } from "vitest";
import { GENRES } from "../../module/rules/campaign-qualities.js";
import { GENRE_PAGES, GENRE_TEXT_PAGES, readGenreText } from "../../module/rules/genre-text.js";
import { pageRange } from "../../module/rules/book-text.js";

// Invented wording in the book's shape, never the book's own (docs/LEGAL.md).
let y = 700;
const line = (text, x = 50) => ({ text, x, y: (y -= 12), size: 8.5, heading: false, lead: null, bold: false, bullet: false });
const heading = (text) => ({ ...line(text), size: 12, heading: true });
const lead = (text) => ({ ...line(text, 60), lead: text.split(":")[0] });

describe("readGenreText", () => {
	// p411–424: a genre's heading, its paragraphs, then its "Campaign Qualities:" lead-in.
	it("keeps each genre's whole opening, from its heading to its lead-in, by its key", () => {
		y = 700;
		const found = readGenreText([
			line("The end of the last genre's text."),
			heading("LIGhT-hEARTED (COMEDy)"),
			line("Spies slip on ba-"),
			line("nanas, and everyone laughs."),
			line("A second paragraph, indented.", 60),
			line("Its second line."),
			lead("Campaign Qualities: The following may apply."),
			line("• Soap: Lots of subplots.", 50),
			heading("NEAR FUTURE"),
			line("Chrome and neon everywhere."),
			heading("SIDEBAR TITLE"),
			line("Words in a box.")
		]);
		expect(found).toEqual({
			lightHearted: "Spies slip on bananas, and everyone laughs.\n\nA second paragraph, indented. Its second line.",
			nearFuture: "Chrome and neon everywhere."
		});
	});

	it("keeps every paragraph and bulleted line before the lead-in, and stops at a sidebar's heading", () => {
		y = 700;
		const found = readGenreText([
			heading("WESTERN"),
			line("Dust and long shadows."),
			line("A second paragraph, indented.", 60),
			line("It runs on."),
			line("A third, with a list after it.", 60),
			{ ...line("• Horses everywhere."), bullet: true },
			lead("Campaign Qualities: These suit it."),
			heading("APOCALYPTIC"),
			line("Ash on everything."),
			line("Then more ash.", 60),
			heading("A SIDEBAR'S TITLE"),
			line("Words in a box that aren't the genre's.")
		]);
		expect(found.western).toBe("Dust and long shadows.\n\nA second paragraph, indented. It runs on.\n\nA third, with a list after it.\n\n• Horses everywhere.");
		expect(found.apocalyptic).toBe("Ash on everything.\n\nThen more ash.");
	});

	it("reads p411–424, and links each genre to a page in them", () => {
		expect(GENRE_TEXT_PAGES).toEqual({ first: 411, last: 424 });
		expect(pageRange(GENRE_TEXT_PAGES)).toHaveLength(14);
		expect(Object.keys(GENRE_PAGES).sort()).toEqual(Object.keys(GENRES).sort());
		for (const page of Object.values(GENRE_PAGES)) {
			expect(page).toBeGreaterThanOrEqual(GENRE_TEXT_PAGES.first);
			expect(page).toBeLessThanOrEqual(GENRE_TEXT_PAGES.last);
		}
	});
});
