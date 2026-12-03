import { describe, expect, it } from "vitest";
import {
	BOOK_ART, CONFLICT_CARD_RATIO, CONFLICT_CROPS, DIAGRAM_KEYS, MATCH_OVERLAP, PAGE_HEIGHT, PAGE_WIDTH, WATERMARK_TOP, WEAPON_ART,
	bookPicture, conflictCrop, drawBox, opaqueBounds, overlap, pictureAt, topLeftBox, weaponArtKey
} from "../../module/rules/book-art.js";
import { EXPECTED_PAGES } from "../../module/rules/book-text.js";
import { CONFLICT_KEYS } from "../../module/rules/conflicts.js";
import { WEAPON_CATEGORIES } from "../../module/rules/weapons.js";

/** A PaintedImage landing on a top-left [left, top, width, height] box. */
const painted = (key, [left, top, width, height]) => ({
	key, width: 10, height: 10, box: [left, PAGE_HEIGHT - top - height, left + width, PAGE_HEIGHT - top]
});

describe("CONFLICT_CROPS", () => {
	it("crops every conflict's picture to a card's shape, inside the picture", () => {
		expect(Object.keys(CONFLICT_CROPS).sort()).toEqual([...CONFLICT_KEYS].sort());
		for (const [type, { size: [width, height], crop: [x, y, w, h] }] of Object.entries(CONFLICT_CROPS)) {
			expect(Math.min(x, y, w, h), type).toBeGreaterThanOrEqual(0);
			expect(x + w, type).toBeLessThanOrEqual(1.0001);
			expect(y + h, type).toBeLessThanOrEqual(1.0001);
			expect((w * width) / (h * height), `${type}'s shape`).toBeCloseTo(CONFLICT_CARD_RATIO, 2);
		}
	});

	it("places a picture of the cropped size so the frame shows its crop, and leaves any other size whole", () => {
		// Chase: [0.1191, 0, 0.4813, 1] of 455 × 292.
		expect(conflictCrop("chase", [455, 292])).toEqual({ width: 207.77, left: -24.75, top: 0 });
		// Hacking's crop starts 45.55% down a picture that's 54.45% tall in the frame.
		expect(conflictCrop("hacking", [395, 837]).top).toBe(-83.65);
		// The squashed infiltration picture an import made before pictures were saved as the page shows them.
		expect(conflictCrop("infiltration", [513, 451])).toBeNull();
		expect(conflictCrop("chase", null)).toBeNull();
		expect(conflictCrop("nonesuch", [455, 292])).toBeNull();
	});
});

describe("BOOK_ART", () => {
	it("has unique, well-formed keys on the book's pages", () => {
		const keys = BOOK_ART.map((entry) => entry.key);
		expect(new Set(keys).size).toBe(keys.length);
		for (const entry of BOOK_ART) {
			expect(entry.key).toMatch(/^(conflict|diagram|weapon)\.[A-Za-z]+$/);
			expect(entry.page).toBeGreaterThanOrEqual(1);
			expect(entry.page).toBeLessThanOrEqual(EXPECTED_PAGES);
			expect(entry.box).toHaveLength(4);
			expect(entry.box[2]).toBeGreaterThan(0);
			expect(entry.box[3]).toBeGreaterThan(0);
			expect(["lift", "draw"]).toContain(entry.mode);
			expect(entry.mode === "draw").toBe(entry.key.startsWith("diagram."));
		}
	});

	it("has a picture for every Dramatic Conflict", () => {
		for (const key of CONFLICT_KEYS) expect(bookPicture(`conflict.${key}`), key).not.toBeNull();
	});

	it("holds 7 conflicts, 9 diagrams and 10 weapons", () => {
		const count = (group) => BOOK_ART.filter((entry) => entry.key.startsWith(`${group}.`)).length;
		expect([count("conflict"), count("diagram"), count("weapon")]).toEqual([7, 9, 10]);
		expect(DIAGRAM_KEYS).toHaveLength(9);
	});
});

describe("WEAPON_ART", () => {
	it("maps weapon categories to weapon pictures", () => {
		const keys = new Set(BOOK_ART.map((entry) => entry.key));
		for (const [category, key] of Object.entries(WEAPON_ART)) {
			expect(Object.keys(WEAPON_CATEGORIES), category).toContain(category);
			expect(keys.has(key), key).toBe(true);
			expect(key.startsWith("weapon.")).toBe(true);
		}
	});

	it("uses every weapon picture", () => {
		const used = new Set(Object.values(WEAPON_ART));
		for (const entry of BOOK_ART.filter((row) => row.key.startsWith("weapon."))) expect(used.has(entry.key), entry.key).toBe(true);
	});

	it("gives a picture by category, or null", () => {
		expect(weaponArtKey("servicePistol")).toBe("weapon.pistol");
		expect(weaponArtKey("hmg")).toBe("weapon.machineGun");
		expect(weaponArtKey("serviceRevolver")).toBeNull();
		expect(weaponArtKey("flamethrower")).toBeNull();
		expect(weaponArtKey(undefined)).toBeNull();
		expect(weaponArtKey("toString")).toBeNull();
	});
});

describe("drawBox", () => {
	const draws = BOOK_ART.filter((entry) => entry.mode === "draw");

	it("keeps every drawn diagram inside the page and above the watermark", () => {
		for (const entry of draws) {
			const [left, top, width, height] = drawBox(entry.box);
			expect(left, entry.key).toBeGreaterThanOrEqual(0);
			expect(top, entry.key).toBeGreaterThanOrEqual(0);
			expect(left + width, entry.key).toBeLessThanOrEqual(PAGE_WIDTH);
			expect(top + height, entry.key).toBeLessThanOrEqual(WATERMARK_TOP);
		}
	});

	it("has rows boxed to the diagram alone, so none needs shortening", () => {
		for (const entry of draws) expect(drawBox(entry.box), entry.key).toEqual(entry.box);
	});

	it("shortens a box that runs to the page's foot", () => {
		// The size chart's picture as placed, before its row was boxed to the chart alone.
		expect(drawBox([5, 55, 604, 728])).toEqual([5, 55, 604, 710]);
	});

	it("never reaches the watermark's text, whatever the box", () => {
		const [, top, , height] = drawBox([0, 700, 100, 200]);
		expect(top + height).toBe(WATERMARK_TOP);
		expect(drawBox([0, 770, 100, 10])[3]).toBe(0);
		expect(drawBox([-20, -5, 50, 50])).toEqual([0, 0, 30, 45]);
	});
});

describe("topLeftBox", () => {
	it("turns pdf.js's bottom-origin box into a top-left one", () => {
		const box = topLeftBox({ box: [99, 326.36, 459, 650.36] }, PAGE_HEIGHT);
		expect(box.map((value) => Math.round(value * 100) / 100)).toEqual([99, 132, 360, 324]);
	});
});

describe("overlap", () => {
	it("is 1 for the same box, 0 apart, and between for partial", () => {
		expect(overlap([0, 0, 10, 10], [0, 0, 10, 10])).toBe(1);
		expect(overlap([0, 0, 10, 10], [20, 20, 10, 10])).toBe(0);
		expect(overlap([0, 0, 10, 10], [5, 0, 10, 10])).toBeCloseTo(50 / 150);
	});
});

describe("pictureAt", () => {
	const art = [337, 309, 214, 314];

	it("picks the exact picture among several", () => {
		const images = [painted("img_a", [0, 0, 100, 100]), painted("img_art", art), painted("img_c", [400, 600, 50, 50])];
		expect(pictureAt(images, art, PAGE_HEIGHT)?.key).toBe("img_art");
	});

	it("picks the art, not a frame around it", () => {
		const frame = painted("img_frame", [328, 296, 233, 337]);
		expect(overlap(topLeftBox(frame, PAGE_HEIGHT), art)).toBeLessThan(MATCH_OVERLAP);
		expect(overlap(topLeftBox(frame, PAGE_HEIGHT), art)).toBeGreaterThan(0.8);
		expect(pictureAt([frame, painted("img_art", art)], art, PAGE_HEIGHT)?.key).toBe("img_art");
	});

	it("returns null when only the frame is there", () => {
		expect(pictureAt([painted("img_frame", [328, 296, 233, 337])], art, PAGE_HEIGHT)).toBeNull();
		expect(pictureAt([], art, PAGE_HEIGHT)).toBeNull();
	});

	it("goes by place alone, whatever the picture's id", () => {
		expect(pictureAt([painted("g_shared", art)], art, PAGE_HEIGHT)?.key).toBe("g_shared");
		expect(pictureAt([painted(null, art)], art, PAGE_HEIGHT)).not.toBeNull();
	});
});

describe("opaqueBounds", () => {
	/** RGBA pixels, opaque where `filled(x, y)`. */
	const pixels = (width, height, filled) => {
		const data = new Uint8ClampedArray(width * height * 4);
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[(y * width + x) * 4 + 3] = filled(x, y) ? 255 : 0;
		return data;
	};

	it("cuts a clear border", () => {
		expect(opaqueBounds(pixels(10, 8, (x, y) => x >= 2 && x <= 6 && y >= 3 && y <= 4), 10, 8)).toEqual([2, 3, 5, 2]);
	});

	it("gives null for a wholly clear picture", () => {
		expect(opaqueBounds(pixels(4, 4, () => false), 4, 4)).toBeNull();
	});

	it("gives the whole of an opaque picture", () => {
		expect(opaqueBounds(pixels(4, 3, () => true), 4, 3)).toEqual([0, 0, 4, 3]);
	});

	it("counts a nearly clear pixel as clear", () => {
		const data = pixels(3, 3, (x, y) => x === 1 && y === 1);
		data[3] = 8;
		expect(opaqueBounds(data, 3, 3)).toEqual([1, 1, 1, 1]);
	});
});
