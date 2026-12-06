import { describe, expect, it } from "vitest";
import { GEAR_QUALITY_TEXT_PAGES, readGearQualityText } from "../../module/rules/gear-quality-text.js";
import { pageRange } from "../../module/rules/book-text.js";

// Invented wording in the book's shape, never the book's own (docs/LEGAL.md).
let y = 700;
const line = (text, { x = 50, size = 9, heading = false } = {}) => ({ text, x, y: (y -= 12), size, heading, lead: null, bold: false, bullet: false });

describe("readGearQualityText", () => {
	it("splits the list at each quality's name and code, by its code", () => {
		y = 700;
		const found = readGearQualityText([
			line("Words about the list before it starts."),
			line("Wobbly (WOB): This widget leans to one side"),
			line("when nobody is looking."),
			line("Shiny (SHN): It glints."),
			line("Unknown Thing (UNK): Not one of the codes asked for.")
		], ["WOB", "SHN"]);
		expect(Object.keys(found)).toEqual(["WOB", "SHN"]);
		expect(found.WOB).toBe("This widget leans to one side when nobody is looking.");
		// A code not asked for runs on in the one before, as a line of its text.
		expect(found.SHN).toBe("It glints. Unknown Thing (UNK): Not one of the codes asked for.");
	});

	// p303: Gatling's description runs to several paragraphs.
	it("keeps a description's paragraphs, and skips smaller type set among them", () => {
		y = 700;
		const found = readGearQualityText([
			line("Spinny (SPN): The barrels spin."),
			line("A boxed note set smaller.", { size: 8 }),
			line("Each spin counts.", { x: 60 })
		], ["SPN"]);
		expect(found.SPN).toBe("The barrels spin.\n\nEach spin counts.");
	});

	// p297: the vehicle descriptions' heading ends the last quality's text.
	it("ends the last description at a heading", () => {
		y = 700;
		const found = readGearQualityText([
			line("Windy (WND): It goes where the wind goes."),
			line("Widget Descriptions", { size: 12, heading: true }),
			line("Big Widget: A large one.")
		], ["WND"]);
		expect(found).toEqual({ WND: "It goes where the wind goes." });
	});

	it("reads the weapon and vehicle lists' pages", () => {
		expect(pageRange(GEAR_QUALITY_TEXT_PAGES.weapons)).toEqual([303, 304]);
		expect(pageRange(GEAR_QUALITY_TEXT_PAGES.vehicles)).toEqual([294, 295, 296, 297]);
	});
});
