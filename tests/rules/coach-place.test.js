import { describe, expect, it } from "vitest";
import { COACH_GAP, COACH_MARGIN, clearSpot, homeOf, homeSpot, onScreen, showing } from "../../module/rules/coach-place.js";

const SCREEN = { width: 1000, height: 700 };
const PANEL = { width: 300, height: 200 };
const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });
const at = ({ left, top }) => box(left, top, PANEL.width, PANEL.height);
/** How far apart two boxes stand, along whichever side parts them; below 0 when they overlap. */
const apart = (a, b) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);

describe("what shows of a thing", () => {
	const screen = box(0, 0, 1000, 700);

	it("is all of it, in sight", () => {
		expect(showing(box(10, 10, 50, 20), [screen])).toEqual(box(10, 10, 50, 20));
	});

	it("is cut to each box it scrolls in", () => {
		expect(showing(box(10, 90, 50, 40), [screen, box(0, 0, 200, 110)])).toEqual(box(10, 90, 50, 20));
	});

	it("is nothing once it's scrolled away, or off the screen, or all but", () => {
		expect(showing(box(10, 300, 50, 20), [screen, box(0, 0, 200, 110)])).toBeNull();
		expect(showing(box(-60, 10, 50, 20), [screen])).toBeNull();
		expect(showing(box(10, 107, 50, 20), [screen, box(0, 0, 200, 110)])).toBeNull();
	});

	it("counts a thing smaller than the least, when it shows whole", () => {
		expect(showing(box(10, 10, 4, 4), [screen])).toEqual(box(10, 10, 4, 4));
		expect(showing(box(-2, 10, 4, 4), [screen])).toBeNull();
	});
});

describe("the panel's home", () => {
	it("is the bottom left until it's dragged", () => {
		for (const home of [null, undefined, {}]) expect(homeSpot(home, PANEL, SCREEN)).toEqual({ left: COACH_MARGIN, top: 700 - 200 - COACH_MARGIN });
	});

	it("comes back to where it was dropped, and grows upward from there", () => {
		const home = homeOf({ left: 420, top: 300 }, PANEL, SCREEN);
		expect(homeSpot(home, PANEL, SCREEN)).toEqual({ left: 420, top: 300 });
		expect(homeSpot(home, { width: 300, height: 260 }, SCREEN)).toEqual({ left: 420, top: 240 });
	});

	it("stays on a screen smaller than the one it was dragged on", () => {
		const home = homeOf({ left: 690, top: 10 }, PANEL, SCREEN);
		expect(homeSpot(home, PANEL, { width: 500, height: 400 })).toEqual({ left: 200, top: 0 });
	});

	it("shows its top left on a screen too small for it", () => {
		expect(onScreen({ left: 50, top: 50 }, PANEL, { width: 200, height: 100 })).toEqual({ left: 0, top: 0 });
	});
});

describe("keeping clear of what's ringed", () => {
	it("doesn't move with nothing ringed, or when it's clear already", () => {
		const spot = { left: 16, top: 484 };
		expect(clearSpot(spot, PANEL, null, SCREEN)).toEqual(spot);
		expect(clearSpot(spot, PANEL, box(600, 100, 80, 30), SCREEN)).toEqual(spot);
	});

	it("moves the shortest way clear, gap and all, on the screen", () => {
		for (const ringed of [box(280, 500, 80, 30), box(20, 490, 200, 30), box(20, 600, 90, 30), box(0, 450, 400, 250), box(100, 560, 20, 20)]) {
			const spot = clearSpot({ left: 16, top: 484 }, PANEL, ringed, SCREEN);
			expect(apart(at(spot), ringed), JSON.stringify(ringed)).toBeGreaterThanOrEqual(COACH_GAP);
			expect(onScreen(spot, PANEL, SCREEN)).toEqual(spot);
		}
		expect(clearSpot({ left: 16, top: 484 }, PANEL, box(280, 500, 80, 30), SCREEN), "left of it there's no room").toEqual({ left: 16, top: 286 });
	});

	it("stays put once it's clear, so it doesn't hop about as a window is dragged", () => {
		const ringed = box(20, 490, 200, 30);
		const spot = clearSpot({ left: 16, top: 484 }, PANEL, ringed, SCREEN);
		expect(clearSpot(spot, PANEL, ringed, SCREEN)).toEqual(spot);
	});

	it("stays where it is when the thing fills the screen", () => {
		expect(clearSpot({ left: 16, top: 484 }, PANEL, box(10, 10, 980, 680), SCREEN)).toEqual({ left: 16, top: 484 });
	});
});
