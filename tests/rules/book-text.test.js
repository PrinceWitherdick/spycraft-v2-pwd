import { describe, expect, it } from "vitest";
import {
	abilityLayout,
	clearPaper,
	RECORD_LOGO,
	findEntries,
	linesIn,
	linesToText,
	missingLandmarks,
	nameAliases,
	nameWords,
	normalizeName,
	paintedImages,
	placedDrawing,
	pageLines,
	pageRange,
	pageStarts,
	portraitFor,
	rgbaPixels,
	slashModels,
	sourcePage,
	startKeys,
	wordDistance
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

/** A bullet as the book sets it: smaller, in a font of its own. */
const bullet = (x, y) => ["• ", { x, y, h: 6, font: "symbol" }];

// Gear described by kind, in lists and under category headings, well after its table.
const PICKS = page([
	["Gizmo Bits:", { x: 60, y: 700, font: "bold" }],
	[" These come in two kinds.", { x: 110, y: 700, eol: true }],
	bullet(51, 689),
	["Cog, Tiny:", { x: 60, y: 688, font: "bold" }],
	[" A cog you can barely see.", { x: 100, y: 688, eol: true }],
	["It still turns.", { x: 60, y: 677, eol: true }],
	bullet(51, 666),
	["Sprocket:", { x: 60, y: 665, font: "bold" }],
	[" A sprocket.", { x: 100, y: 665, eol: true }],
	["Whirligigs:", { x: 60, y: 650, font: "bold" }],
	[" They spin.", { x: 110, y: 650, eol: true }],
	["Poison:", { x: 60, y: 635, font: "bold" }],
	[" Three doses of it.", { x: 100, y: 635, eol: true }],
	["Blue Frob Sight:", { x: 60, y: 620, font: "bold" }],
	[" It sees blue frobs.", { x: 130, y: 620, eol: true }],
	["Turbo Boost I–III:", { x: 60, y: 605, font: "bold" }],
	[" Each stage goes faster.", { x: 130, y: 605, eol: true }],
	["Fizzy Explosive Bang (FEB):", { x: 60, y: 590, font: "bold" }],
	[" This round goes fizz.", { x: 170, y: 590, eol: true }],
	["Zapper, Melee:", { x: 60, y: 575, font: "bold" }],
	[" Touch to zap.", { x: 130, y: 575, eol: true }],
	["DOODADS", { x: 60, y: 555, h: 12, font: "display" }],
	["Every doodad has a size.", { x: 60, y: 543, eol: true }],
	["Big Doodad:", { x: 60, y: 530, font: "bold" }],
	[" Very large.", { x: 110, y: 530, eol: true }]
]);

// Firearms by maker and model, one set around a picture with its name wrapped.
const GUNS = page([
	["Acme Zapper 7/7X (Freedonia):", { x: 60, y: 700, font: "bold" }],
	[" A zapper.", { x: 190, y: 700, eol: true }],
	["Acme Longarm No. 4 Mark II (Freedonia):", { x: 60, y: 685, font: "bold" }],
	[" A longarm.", { x: 220, y: 685, eol: true }],
	["Acme Blaster/Acme", { x: 250, y: 670, font: "bold", eol: true }],
	["Blaster Mini (Ruritania):", { x: 232, y: 659, font: "bold" }],
	[" Blasts, smaller.", { x: 330, y: 659, eol: true }],
	["Test Dummy:", { x: 60, y: 640, font: "bold" }],
	[" ", { x: 110, y: 640, h: 0, font: "bold" }],
	["Things", { x: 114, y: 640, font: "body-kerned" }],
	[" happen to it.", { x: 140, y: 640, eol: true }],
	["More body text, so that the page's body font is the plain one and not the", { x: 60, y: 620, eol: true }],
	["bold one the names are set in, as on any real page of prose about gear.", { x: 60, y: 609, eol: true }]
]);

// A bulleted item with a common name in a far chapter.
const CAMPAIGNS = page([
	["Campaign types:", { x: 60, y: 700, font: "bold" }],
	[" Several.", { x: 150, y: 700, eol: true }],
	bullet(51, 689),
	["Sprocket:", { x: 60, y: 688, font: "bold" }],
	[" A campaign about gears.", { x: 100, y: 688, eol: true }]
]);

describe("finding gear by kind", () => {
	const pages = new Map([[280, pageLines(PICKS)], [310, pageLines(GUNS)], [420, pageLines(CAMPAIGNS)]]);
	const find = (name, page = 230, type = undefined) => findEntries(pages, [{ key: "k", name, page, type }]).found.k ?? null;

	it("reads bulleted lead-ins as list items inside their parent's text", () => {
		const lines = pageLines(PICKS);
		expect(lines[1].lead).toBe("Cog, Tiny");
		expect(lines[1].bullet).toBe(true);
		expect(find("Gizmo bits").text).toBe("These come in two kinds.\n\n• Cog, Tiny: A cog you can barely see. It still turns.\n\n• Sprocket: A sprocket.");
		expect(find("Gizmo bits, tiny cog (×2)").text).toBe("A cog you can barely see. It still turns.");
	});

	it("takes a list item by its name only near the cited page", () => {
		expect(find("Sprocket", 230).page).toBe(280);
		expect(find("Sprocket", 100)).toBeNull();
	});

	it("finds a kind named in the plural, a head noun, a stage range or an abbreviation", () => {
		expect(find("Whirligig, large").text).toBe("They spin.");
		expect(find("Basic poison, sleepy").text).toBe("Three doses of it.");
		expect(find("Turbo boost II").text).toBe("Each stage goes faster.");
		expect(find("40mm FEB", 230, "ammunition").text).toBe("This round goes fizz.");
		expect(find("FEB ammo (Cannon, 90mm)", 230, "ammunition").text).toBe("This round goes fizz.");
	});

	it("matches words in another order, but not another variant of the base item", () => {
		expect(find("Sight, blue frob (2×–4×)").text).toBe("It sees blue frobs.");
		expect(find("Zapper, ranged")).toBeNull();
	});

	it("reads only a category heading's opening words", () => {
		expect(find("Doodad, small").text).toBe("Every doodad has a size.");
	});

	it("matches makers' models across slashes and spellings, and a wrapped name", () => {
		expect(find("Acme Zapper 7X, 9mm Fake", 260).text).toBe("A zapper.");
		expect(find("Acme Longarm No. 4 Mk. 2, .22 Fake", 260).text).toBe("A longarm.");
		expect(find("Acme Blaster Mini, .40 Fake", 260).text).toBe("Blasts, smaller.");
	});

	it("ends a lead-in where its font changes", () => {
		expect(pageLines(GUNS)[4].lead).toBe("Test Dummy");
	});
});

describe("name matching", () => {
	it("spells names one way and splits models", () => {
		expect(nameWords("Acme Longarm No. 4 Mk. I (Freedonia)")).toEqual(["acme", "longarm", "number", "4", "mark", "1"]);
		expect(nameWords("H&K Widgets Model 7")).toEqual(["hk", "widget", "7"]);
		expect(slashModels("Acme Zapper 7/7X (Freedonia)")).toEqual(["Acme Zapper 7", "Acme Zapper 7X"]);
		expect(slashModels("Acme Zapper")).toEqual([]);
	});

	it("measures how far names are apart", () => {
		expect(wordDistance(["red", "dot", "sight"], ["sight", "red", "dot"])).toBe(0.25);
		expect(wordDistance(["acme", "zapper"], ["acme", "zapper", "7"])).toBe(1);
		expect(wordDistance(["grenade", "flash", "bang"], ["flash", "bang"])).toBeNull();
		expect(wordDistance(["long", "gun", "sniper"], ["long", "gun"])).toBe(1);
		expect(wordDistance(["basic", "poison"], ["poison"], true)).toBe(1.5);
		expect(wordDistance(["airship", "standard"], ["standard"])).toBeNull();
	});

	it("finds a start by its abbreviation or without its stage range", () => {
		expect(startKeys({ name: "Fizzy Explosive Bang (FEB)" })).toEqual(["fizzyexplosivebang", "feb"]);
		expect(startKeys({ name: "WB (Whizz Bang)" })).toEqual(["wb", "whizzbang"]);
		expect(startKeys({ name: "Turbo Boost I–III" })).toEqual(["turboboostiiii", "turboboost"]);
		expect(nameAliases("40mm fizzy bang", "ammunition")).toEqual(["fizzy bang", "bang"]);
		expect(nameAliases("Turbo boost II")).toEqual(["Turbo boost"]);
	});
});

describe("pictures", () => {
	// pdf.js's operator codes, made up: only the names matter.
	const OPS = { save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5, paintImageXObject: 6, paintInlineImageXObject: 7 };
	const image = (key, width, height, box) => ({ key, width, height, box });

	it("places each painted picture on the page", () => {
		const images = paintedImages(
			[OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore, OPS.save, OPS.paintFormXObjectBegin, OPS.transform, OPS.paintImageXObject, OPS.paintFormXObjectEnd, OPS.restore],
			[null, [200, 0, 0, 300, 50, 60], ["img_1", 400, 600], null, null, [[1, 0, 0, 1, 10, 10]], [100, 0, 0, 50, 0, 0], ["g_frame", 700, 350], null, null],
			OPS
		);
		expect(images).toEqual([
			{ ...image("img_1", 400, 600, [50, 60, 250, 360]), matrix: [200, 0, 0, 300, 50, 60] },
			{ ...image("g_frame", 700, 350, [10, 10, 110, 60]), matrix: [100, 0, 0, 50, 10, 10] }
		]);
	});

	describe("placedDrawing", () => {
		const placed = (width, height, matrix) => {
			const [img] = paintedImages([OPS.transform, OPS.paintImageXObject], [matrix, ["img", width, height]], OPS);
			return placedDrawing(img);
		};
		// Where a stored pixel lands on the drawn canvas.
		const at = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f].map((n) => Math.round(n * 1000) / 1000 + 0);

		it("leaves a picture placed upright at its own shape as stored", () => {
			expect(placed(400, 600, [200, 0, 0, 300, 50, 60])).toBeNull();
			expect(placed(400, 600, [201, 0, 0, 300, 50, 60])).toBeNull();
		});

		it("mirrors and unsquashes a picture stored wide and flipped (infiltration's, p380)", () => {
			const drawing = placed(702, 494, [-302.4, 0, 0, 594, 307.7, 34.8]);
			// The finer axis (across) keeps its 702 pixels; the page's shape (302.4 × 594) sets the other.
			expect(drawing.width).toBe(702);
			expect(drawing.height).toBe(Math.round(594 / (302.4 / 702)));
			// Stored left edge lands on the right; the top row stays on top.
			expect(at(drawing.transform, 0, 0)).toEqual([702, 0]);
			const [x, y] = at(drawing.transform, 702, 494);
			expect(x).toBe(0);
			expect(y).toBeCloseTo(594 / (302.4 / 702), 2);
		});

		it("flips a picture stored upside down", () => {
			const drawing = placed(100, 50, [100, 0, 0, -50, 0, 50]);
			expect([drawing.width, drawing.height]).toEqual([100, 50]);
			expect(at(drawing.transform, 0, 0)).toEqual([0, 50]);
			expect(at(drawing.transform, 100, 50)).toEqual([100, 0]);
		});

		it("keeps a picture upright that the page only tilts (the pistol's, p256)", () => {
			expect(placed(203, 120, [112.6, 92.62, -54.89, 66.73, 300, 400])).toBeNull();
		});

		it("takes the tilt out of a mirrored picture but keeps the mirror", () => {
			const t = Math.PI / 9;
			const drawing = placed(100, 50, [-100 * Math.cos(t), -100 * Math.sin(t), -50 * Math.sin(t), 50 * Math.cos(t), 0, 0]);
			expect([drawing.width, drawing.height]).toEqual([100, 50]);
			expect(at(drawing.transform, 0, 0)).toEqual([100, 0]);
			expect(at(drawing.transform, 100, 50)).toEqual([0, 50]);
		});

		it("turns a picture painted a quarter turn", () => {
			// Its stored top edge runs up the page's left side.
			const drawing = placed(200, 100, [0, 200, -100, 0, 100, 0]);
			expect([drawing.width, drawing.height]).toEqual([100, 200]);
			expect(at(drawing.transform, 0, 0)).toEqual([0, 200]);
			expect(at(drawing.transform, 200, 0)).toEqual([0, 0]);
			expect(at(drawing.transform, 0, 100)).toEqual([100, 200]);
		});
	});

	it("finds a class's portrait on its page or the next, not a frame or a flat box", () => {
		const pages = new Map([
			[30, [image("g_frame", 344, 500, [0, 0, 250, 360]), image("img_box", 180, 113, [0, 0, 86, 53])]],
			[31, [image("img_small", 150, 170, [0, 0, 108, 122]), image("img_card", 340, 590, [0, 0, 245, 425])]],
			[40, [image("img_scene", 490, 272, [0, 0, 350, 195])]]
		]);
		const on = (page) => pages.get(page) ?? [];
		expect(portraitFor(on, 30)).toEqual({ page: 31, image: pages.get(31)[1] });
		expect(portraitFor(on, 40)).toBeNull();
	});

	it("reads RGB and RGBA pixels", () => {
		expect([...rgbaPixels({ width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3]) })]).toEqual([1, 2, 3, 255]);
		expect([...rgbaPixels({ width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3, 4]) })]).toEqual([1, 2, 3, 4]);
		expect(rgbaPixels({ width: 2, height: 1, data: new Uint8ClampedArray([1]) })).toBeNull();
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

	it("lists a range's pages and gathers their lines", () => {
		expect(pageRange({ first: 7, last: 9 })).toEqual([7, 8, 9]);
		expect(pageRange({ first: 7, last: 7 })).toEqual([7]);
		const pages = new Map([[7, [{ text: "a" }]], [9, [{ text: "b" }, { text: "c" }]]]);
		expect(linesIn(pages, { first: 7, last: 9 }).map((line) => line.text)).toEqual(["a", "b", "c"]);
		expect(linesIn(pages, [9, 7]).map((line) => line.text)).toEqual(["b", "c", "a"]);
		expect(linesIn(pages, [8])).toEqual([]);
	});
});

// Two made-up classes, set as the book sets its classes: abilities as bold lead-ins under a
// "Core Ability" heading, the class's name in a box read after them, a table and an aside
// among the columns, and the first class's last ability read after the second's heading.
const TINKERER = page([
	["CORE ABILITY", { x: 60, y: 700, h: 12, font: "display", eol: true }],
	["Handy:", { x: 60, y: 688, font: "bold" }],
	[" You like tools. At Level 1, you gain a +1 bonus", { x: 90, y: 688, eol: true }],
	["with repair checks.", { x: 51, y: 677, eol: true }],
	["CLASS ABILITIES", { x: 60, y: 660, h: 12, font: "display", eol: true }],
	["Gadgeteer I:", { x: 60, y: 648, font: "bold" }],
	[" You build odd things. At Level 2, you build 1", { x: 115, y: 648, eol: true }],
	["gadget each mission, and", { x: 51, y: 637, eol: true }],
	["Table 9.1: The Tinkerer", { x: 60, y: 600, h: 7, font: "caption", eol: true }],
	["1 +1 +0 Handy", { x: 60, y: 590, h: 7.5, eol: true }],
	["each one breaks after 1 use.", { x: 291, y: 500, eol: true }],
	["Gadgeteer II:", { x: 300, y: 489, font: "bold" }],
	[" At Level 5, you build 2 gadgets each mission.", { x: 360, y: 489, eol: true }],
	["A MADE-UP ASIDE", { x: 60, y: 560, h: 8, font: "side", eol: true }],
	["Asides sit in boxes of their own beside the columns.", { x: 60, y: 549, eol: true }],
	["TINKERER", { x: 300, y: 300, h: 19, font: "display", eol: true }],
	["A class that builds gadgets.", { x: 300, y: 280, eol: true }]
]);

const JUGGLER = page([
	["CORE ABILITY", { x: 60, y: 700, h: 12, font: "display", eol: true }],
	["Toss:", { x: 60, y: 688, font: "bold" }],
	[" At Level 1, you may keep 3 things in the air at once.", { x: 85, y: 688, eol: true }],
	["Bonus Feat:", { x: 60, y: 677, font: "bold" }],
	[" At Level 2, you gain 1 more feat of your choice.", { x: 115, y: 677, eol: true }],
	["“", { x: 60, y: 666 }],
	["Catch Me!”:", { x: 64, y: 666, font: "bold" }],
	[" You never drop anything. At Level 3, you catch", { x: 115, y: 666, eol: true }],
	["whatever falls near you.", { x: 51, y: 655, eol: true }],
	["See the made-up rules on catching.", { x: 60, y: 644, font: "italic", eol: true }],
	["Tinker's Luck:", { x: 60, y: 633, font: "bold" }],
	[" Luck favors you. At Level 9, you may reroll 1 die.", { x: 130, y: 633, eol: true }],
	["JUGGLER", { x: 300, y: 300, h: 19, font: "display", eol: true }],
	["A class that keeps things aloft.", { x: 300, y: 280, eol: true }]
]);

describe("class abilities", () => {
	const pages = new Map([[60, pageLines(TINKERER)], [61, pageLines(JUGGLER)]]);
	const { found } = findEntries(pages, [
		{ key: "classes.t", name: "Tinkerer", page: 60, abilities: ["Handy", "Gadgeteer", "Bonus Feat", "Tinker's Luck"] },
		{ key: "classes.j", name: "Juggler", page: 61, abilities: ["Toss", "Bonus Feat", "\"Catch Me!\""] }
	]);

	it("finds each ability's stages under its class's core ability, past a table and short of an aside", () => {
		expect(found["classes.t"].abilities).toEqual({
			Handy: [{ name: "Handy", text: "You like tools. At Level 1, you gain a +1 bonus with repair checks." }],
			Gadgeteer: [
				{ name: "Gadgeteer I", text: "You build odd things. At Level 2, you build 1 gadget each mission, and each one breaks after 1 use." },
				{ name: "Gadgeteer II", text: "At Level 5, you build 2 gadgets each mission." }
			],
			"Tinker's Luck": [{ name: "Tinker's Luck", text: "Luck favors you. At Level 9, you may reroll 1 die." }]
		});
	});

	it("leaves an ability another class names where it's printed", () => {
		expect(found["classes.j"].abilities).toEqual({
			Toss: [{ name: "Toss", text: "At Level 1, you may keep 3 things in the air at once." }],
			"Bonus Feat": [{ name: "Bonus Feat", text: "At Level 2, you gain 1 more feat of your choice." }],
			"\"Catch Me!\"": [{ name: "“Catch Me!”", text: "You never drop anything. At Level 3, you catch whatever falls near you.\n\nSee the made-up rules on catching." }]
		});
	});

	it("takes nothing from another class's section when none is near a class's page", () => {
		const loner = page([
			["LONER", { x: 300, y: 300, h: 19, font: "display", eol: true }],
			["A class whose abilities weren't found.", { x: 300, y: 280, eol: true }]
		]);
		const { found: far } = findEntries(new Map([...pages, [90, pageLines(loner)]]), [
			{ key: "classes.l", name: "Loner", page: 90, abilities: ["Tinker's Luck"] }
		]);
		expect(far["classes.l"].abilities).toEqual({});
	});

	it("sets an opening sentence with no number in it apart as flavor", () => {
		expect(abilityLayout(found["classes.t"].abilities.Gadgeteer)).toEqual({
			flavor: "You build odd things.",
			paragraphs: [
				{ label: "", text: "At Level 2, you build 1 gadget each mission, and each one breaks after 1 use." },
				{ label: "Gadgeteer II", text: "At Level 5, you build 2 gadgets each mission." }
			]
		});
		expect(abilityLayout([{ name: "Toss", text: "At Level 1, you toss. You catch too." }]).flavor).toBe("");
		expect(abilityLayout([{ name: "Lucky", text: "You're lucky." }])).toEqual({ flavor: "", paragraphs: [{ label: "", text: "You're lucky." }] });
		expect(abilityLayout([{ name: "Lucky", text: "You're lucky.\n\nAt Level 9, you reroll." }])).toEqual({
			flavor: "You're lucky.", paragraphs: [{ label: "", text: "At Level 9, you reroll." }]
		});
	});

	it("sets a paragraph's lead-in apart as its label, and takes no flavor from one", () => {
		expect(abilityLayout([{ name: "", text: "You blend in.\n\nPrerequisites: Level 6+.\n\nBenefit: You hide.\n\nSpecial Note: Once a scene." }])).toEqual({
			flavor: "You blend in.",
			paragraphs: [
				{ label: "Prerequisites", text: "Level 6+." },
				{ label: "Benefit", text: "You hide." },
				{ label: "Special Note", text: "Once a scene." }
			]
		});
		expect(abilityLayout([{ name: "", text: "Prerequisites: Quick Draw.\n\nBenefit: You draw." }])).toEqual({
			flavor: "",
			paragraphs: [{ label: "Prerequisites", text: "Quick Draw." }, { label: "Benefit", text: "You draw." }]
		});
		// A stage's own name stays its first paragraph's label; a sentence with a colon in it isn't a lead-in.
		expect(abilityLayout([{ name: "Toss", text: "At Level 1, you toss." }, { name: "Toss II", text: "Example: a ball." }]).paragraphs[1])
			.toEqual({ label: "Toss II", text: "Example: a ball." });
		expect(abilityLayout([{ name: "", text: "At Level 1, you gain this: a bonus." }]).paragraphs[0].label).toBe("");
	});

	it("carries a sentence on across a column, and starts an indented paragraph there", () => {
		expect(linesToText([
			{ text: "A sentence broken", x: 51, y: 100 },
			{ text: "across columns.", x: 291, y: 700 },
			{ text: "More.", x: 291, y: 689 }
		])).toBe("A sentence broken across columns. More.");
		expect(linesToText([
			{ text: "One paragraph ends.", x: 51, y: 100 },
			{ text: "Another starts", x: 300, y: 700 },
			{ text: "and goes on.", x: 291, y: 689 }
		])).toBe("One paragraph ends.\n\nAnother starts and goes on.");
	});
});

describe("clearPaper", () => {
	// A 5x5 drawing: white paper, a black ring, and white inside it.
	const WHITE = [255, 255, 255, 255];
	const INK = [0, 0, 0, 255];
	const drawing = () => {
		const pixels = new Uint8ClampedArray(5 * 5 * 4);
		for (let y = 0; y < 5; y++) {
			for (let x = 0; x < 5; x++) {
				const ring = x >= 1 && x <= 3 && y >= 1 && y <= 3 && !(x === 2 && y === 2);
				pixels.set(ring ? INK : WHITE, (y * 5 + x) * 4);
			}
		}
		return pixels;
	};
	const alpha = (pixels, x, y) => pixels[(y * 5 + x) * 4 + 3];

	it("clears the paper around the ink but keeps the white it encloses", () => {
		const pixels = clearPaper(drawing(), 5, 5);
		expect(alpha(pixels, 0, 0)).toBe(0);
		expect(alpha(pixels, 4, 2)).toBe(0);
		expect(alpha(pixels, 1, 1)).toBe(255);
		expect(alpha(pixels, 2, 2)).toBe(255);
	});

	it("fades the pale edge of the ink rather than cutting it off", () => {
		const pixels = drawing();
		pixels.set([220, 220, 220, 255], (2 * 5 + 0) * 4);
		clearPaper(pixels, 5, 5);
		expect(alpha(pixels, 0, 2)).toBeGreaterThan(0);
		expect(alpha(pixels, 0, 2)).toBeLessThan(255);
	});

	it("draws the logo from the record sheet's page, inside the page", () => {
		const [left, top, width, height] = RECORD_LOGO.box;
		expect(RECORD_LOGO.page).toBe(501);
		expect(left + width).toBeLessThanOrEqual(609);
		expect(top + height).toBeLessThanOrEqual(782);
	});
});
