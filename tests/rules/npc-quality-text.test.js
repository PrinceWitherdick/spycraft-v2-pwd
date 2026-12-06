import { describe, expect, it } from "vitest";
import { NPC_QUALITY_TEXT_PAGES, readNpcQualityText } from "../../module/rules/npc-quality-text.js";
import { pageRange } from "../../module/rules/book-text.js";

// Invented wording in the book's shape, never the book's own (docs/LEGAL.md).
let y = 700;
const line = (text, x = 50, size = 8.5) => ({ text, x, y: (y -= 11), size, heading: false, lead: null, bold: false, bullet: false });

// p448–453: each quality a lead-in, "Name (cost): text", in two columns.
describe("readNpcQualityText", () => {
	it("splits the pages at each quality's name and brackets, by its key", () => {
		y = 700;
		const found = readNpcQualityText([
			line("Some words about qualities before the list starts."),
			line("Achilles Heel (–3 XP per damage type): The crea-"),
			line("ture hates one thing."),
			line("Low-Light Vision (+2 XP): It sees in the gloom."),
			line("Alternate Identity/Form (+4 XP): It wears a mask."),
			line("Removable Quality (linked cost –1 — no animals): One"),
			line("quality goes with an item."),
			line("Not A Quality (+5 XP): This one isn't on the list.")
		]);
		expect(found).toEqual({
			achillesHeel: "The creature hates one thing.",
			lowLightVision: "It sees in the gloom.",
			alternateIdentity: "It wears a mask.",
			// An unknown name runs on in the one before, as a line of its text.
			removableQuality: "One quality goes with an item. Not A Quality (+5 XP): This one isn't on the list."
		});
	});

	it("reads a name whose bracket wraps to the next line", () => {
		y = 700;
		const found = readNpcQualityText([
			line("Seek on Command (+2 XP per target — animals only,", 60),
			line("‘trained’): The animal sniffs things out.", 51),
			line("Swarm (+3 XP — animals only): Many at once.", 60)
		]);
		expect(found).toEqual({ seekOnCommand: "The animal sniffs things out.", swarm: "Many at once." });
	});

	it("skips a table set smaller among the descriptions and goes on after it", () => {
		y = 700;
		const found = readNpcQualityText([
			line("Natural Attack (+2 XP per Caliber, per attack): It bites"),
			line("(see the table)."),
			line("Table 9.9: Made-Up Bites", 60, 7),
			line("Caliber Attack Damage", 60, 8),
			line("I Nibble 1d2", 60, 7),
			line("* A made-up note.", 60, 7),
			line("And it chews.", 60),
			line("Nocturnal (–1 XP — animals only): It hunts at night.")
		]);
		expect(found).toEqual({
			naturalAttack: "It bites (see the table).\n\nAnd it chews.",
			nocturnal: "It hunts at night."
		});
	});

	it("reads p448–453", () => {
		expect(NPC_QUALITY_TEXT_PAGES).toEqual({ first: 448, last: 453 });
		expect(pageRange(NPC_QUALITY_TEXT_PAGES)).toHaveLength(6);
	});
});
