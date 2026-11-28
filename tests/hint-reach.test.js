/**
 * Hover hints over their words (module/apps/hint-reach.js): the hit test on the words' boxes. The rest needs a
 * browser and core's tooltips, and is in tests/foundry/hints.smoke.js.
 */
import { describe, expect, it } from "vitest";
import { SLACK, withinRects } from "../module/apps/hint-reach.js";

const word = { left: 100, right: 140, top: 10, bottom: 26 };

describe("withinRects", () => {
	it("is on a word's box, and within the slack of its edge", () => {
		expect(withinRects([word], 120, 18)).toBe(true);
		expect(withinRects([word], 140 + SLACK, 18)).toBe(true);
		expect(withinRects([word], 100 - SLACK, 10 - SLACK)).toBe(true);
	});

	it("is off it past the slack, as over a cell's empty width", () => {
		expect(withinRects([word], 140 + SLACK + 0.5, 18)).toBe(false);
		expect(withinRects([word], 300, 18)).toBe(false);
		expect(withinRects([word], 120, 40)).toBe(false);
	});

	it("takes any of a title's boxes: a word on each line, an icon beside them", () => {
		const icon = { left: 80, right: 94, top: 12, bottom: 24 };
		const second = { left: 100, right: 130, top: 28, bottom: 44 };
		expect(withinRects([word, icon, second], 86, 18)).toBe(true);
		expect(withinRects([word, icon, second], 110, 36)).toBe(true);
		expect(withinRects([word, icon, second], 135, 36)).toBe(false);
		expect(withinRects([], 120, 18)).toBe(false);
	});
});
