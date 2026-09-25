import { describe, expect, it } from "vitest";
import {
	findEntries,
	linesToText,
	missingLandmarks,
	nameAliases,
	normalizeName,
	pageLines,
	pageStarts,
	sourcePage
} from "../../module/rules/book-text.js";

/**
 * A made-up page in pdf.js's shape. Every word here is invented; none comes
 * from the book.
 * @param {[string, {x?: number, y: number, h?: number, font?: string, eol?: boolean}][]} rows
 */
const page = (rows) => rows.map(([str, { x = 80, y, h = 8.5, font = "body", eol = false }]) => ({
	str, hasEOL: eol, transform: [1, 0, 0, 1, x, y], height: h, fontName: font
}));

const FEATS = page([
	["WIDGET", { y: 700, h: 12, font: "display" }],
	[" ", { x: 130, y: 700, h: 0, font: "display" }],
	["WRANGLING", { x: 140, y: 700, h: 12, font: "display" }],
	["You handle widgets better than most folk", { x: 90, y: 688, eol: true }],
	["around here.", { y: 677 }],
	["Benefit:", { x: 90, y: 666, font: "bold" }],
	[" Widget checks gain a +2 bo-", { x: 125, y: 666, eol: true }],
	["nus.", { y: 655 }],
	// Assembled at runtime so this file doesn't trip the watermark scan in tests/legal.
	[["Some Buyer (Order #", "12345678)"].join(""), { x: 200, y: 640, eol: true }],
	["GIZMO", { y: 630, h: 12, font: "display" }],
	["Gizmos too.", { x: 90, y: 618 }],
	["PAGE", { y: 30 }]
]);

const GEAR = page([
	["Whatsit, large:", { x: 60, y: 700, font: "bold" }],
	[" A big whatsit that does", { x: 130, y: 700, eol: true }],
	["whatever whatsits do.", { x: 51, y: 689 }],
	["Doohickey:", { x: 60, y: 678, font: "bold" }],
	[" A doohickey.", { x: 110, y: 678 }]
]);

describe("normalizeName", () => {
	it("keeps letters and digits, dropping a trailing note", () => {
		expect(normalizeName("Turret, Hidden (Vehicle Housing Only):")).toBe("turrethidden");
		expect(normalizeName("s ubm I ss I on")).toBe("submission");
		expect(normalizeName("Café & Bar")).toBe("cafeandbar");
		expect(nameAliases("Bug, audio (×4)")).toEqual(["Bug, audio", "Bug"]);
		expect(nameAliases("Widget")).toEqual([]);
	});
});

describe("pageLines", () => {
	it("drops the watermark and footer and finds headings and lead-ins", () => {
		const lines = pageLines(FEATS);
		expect(lines.map((line) => line.text)).toEqual([
			"WIDGET WRANGLING",
			"You handle widgets better than most folk",
			"around here.",
			"Benefit: Widget checks gain a +2 bo-",
			"nus.",
			"GIZMO",
			"Gizmos too."
		]);
		expect(lines[0].heading).toBe(true);
		expect(lines[3].lead).toBe("Benefit");
		expect(pageStarts(190, lines).map((start) => [start.kind, start.key])).toEqual([
			["heading", "widgetwrangling"], ["lead", "benefit"], ["heading", "gizmo"]
		]);
	});

	it("drops a watermark pdf.js split over several items, name and all", () => {
		// Assembled at runtime so this file doesn't trip the watermark scan in tests/legal.
		const lines = pageLines(page([
			["Body text.", { y: 700, eol: true }],
			["Some Buyer ", { x: 200, y: 640, eol: true }],
			["(Order ", { x: 250, y: 640 }],
			[["#", "1234"].join(""), { x: 280, y: 640 }],
			["5678)", { x: 300, y: 640, eol: true }],
			["More text.", { y: 620 }]
		]));
		expect(lines.map((line) => line.text)).toEqual(["Body text.", "More text."]);
	});

	it("makes paragraphs and mends broken words", () => {
		const lines = pageLines(FEATS).slice(1, 5);
		expect(linesToText(lines)).toBe("You handle widgets better than most folk around here.\n\nBenefit: Widget checks gain a +2 bonus.");
	});
});

describe("findEntries", () => {
	const pages = new Map([[190, pageLines(FEATS)], [283, pageLines(GEAR)]]);

	it("reads a heading's entry to the next heading, past its lead-ins", () => {
		const { found } = findEntries(pages, [{ key: "feats.a", name: "Widget Wrangling", page: 190 }]);
		expect(found["feats.a"]).toEqual({
			page: 190,
			text: "You handle widgets better than most folk around here.\n\nBenefit: Widget checks gain a +2 bonus."
		});
	});

	it("reads a lead-in's entry to the next lead-in, far from its table page", () => {
		const { found, missing } = findEntries(pages, [
			{ key: "gear.a", name: "Whatsit, large", page: 233 },
			{ key: "gear.b", name: "Doohickey, small", page: 233 },
			{ key: "gear.c", name: "Thingamajig", page: 233 }
		]);
		expect(found["gear.a"].text).toBe("A big whatsit that does whatever whatsits do.");
		expect(found["gear.b"].text).toBe("A doohickey.");
		expect(missing).toEqual(["gear.c"]);
	});
});

describe("helpers", () => {
	it("reads the cited page", () => {
		expect(sourcePage("Spycraft 2.0 Rulebook p174")).toBe(174);
		expect(sourcePage("")).toBeNull();
	});

	it("checks the landmarks", () => {
		expect(missingLandmarks(new Map([[29, [{ text: "Table 1.3: made up" }]]]))).toEqual([442, 459]);
	});
});
