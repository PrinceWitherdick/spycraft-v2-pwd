import { describe, expect, it } from "vitest";
import { fitPreview, MAX_HEIGHT, MAX_UPSCALE, MAX_WIDTH, placePreview, worthPreviewing } from "../../module/apps/image-preview.js";

describe("fitPreview", () => {
	it("keeps a tall picture's shape inside the box", () => {
		expect(fitPreview(600, 1200)).toEqual({ width: MAX_HEIGHT / 2, height: MAX_HEIGHT });
	});

	it("keeps a wide picture's shape inside the box", () => {
		expect(fitPreview(1400, 700)).toEqual({ width: MAX_WIDTH, height: MAX_WIDTH / 2 });
	});

	it("grows a small icon, but only so far", () => {
		expect(fitPreview(40, 40)).toEqual({ width: 40 * MAX_UPSCALE, height: 40 * MAX_UPSCALE });
	});

	it("waits for a picture whose size isn't known", () => {
		expect(fitPreview(0, 0)).toBe(null);
		expect(fitPreview(undefined, 100)).toBe(null);
	});
});

describe("worthPreviewing", () => {
	it("shows a class card's picture, drawn small", () => {
		expect(worthPreviewing({ width: 120, height: 160 }, fitPreview(600, 900))).toBe(true);
	});

	it("skips a picture already drawn about as large as the card", () => {
		expect(worthPreviewing({ width: 260, height: 380 }, fitPreview(600, 900))).toBe(false);
	});

	it("skips a picture with no size", () => {
		expect(worthPreviewing({ width: 40, height: 40 }, null)).toBe(false);
	});
});

describe("placePreview", () => {
	const view = { width: 1000, height: 800 };
	const anchor = (left, top, size = 40) => ({ left, top, right: left + size, bottom: top + size, height: size });

	it("goes to the picture's right, centred on it", () => {
		expect(placePreview(anchor(100, 300), 200, 240, view)).toEqual({ top: 200, left: 148 });
	});

	it("goes to the left when the right runs off the screen", () => {
		expect(placePreview(anchor(900, 300), 200, 240, view)).toEqual({ top: 200, left: 692 });
	});

	it("stays on the screen at its top and foot", () => {
		expect(placePreview(anchor(100, 0), 200, 240, view).top).toBe(8);
		expect(placePreview(anchor(100, 780), 200, 240, view).top).toBe(800 - 240 - 8);
	});
});
