/**
 * Where the tutorial coach's panel and ring stand on the screen (M212, module/apps/CoachPanel.js): the ring round what
 * shows of the thing being talked about, and the panel clear of it. Screen geometry, not the book's rules, so nothing
 * here cites a page. Pure: boxes in, boxes out, in CSS pixels.
 */

/**
 * @typedef {{left: number, top: number, right: number, bottom: number}} Box
 * @typedef {{left: number, top: number}} Spot A box's top left corner.
 * @typedef {{width: number, height: number}} Size
 * @typedef {{left: number, bottom: number}} Home Where the reader keeps the panel, from the screen's left and bottom
 *   edges, so a longer step grows upward from where it stands.
 */

/** The gap the panel keeps from the screen's edges. */
export const COACH_MARGIN = 16;

/** The gap the panel keeps from what the ring goes round, clear of the ring itself. */
export const COACH_GAP = 14;

/** The least of a thing that can show and still be worth a ring. */
const LEAST_SHOWING = 6;

/**
 * What shows of a box inside everything that clips it.
 * @param {Box} box
 * @param {Box[]} clips The screen, and each scrolling box it's in.
 * @returns {Box|null} Null when it's out of sight, or all but.
 */
export function showing(box, clips) {
	const shown = clips.reduce((left, clip) => ({
		left: Math.max(left.left, clip.left), top: Math.max(left.top, clip.top),
		right: Math.min(left.right, clip.right), bottom: Math.min(left.bottom, clip.bottom)
	}), { left: box.left, top: box.top, right: box.right, bottom: box.bottom });
	// A thing smaller than that to begin with, like a tick, only has to show whole.
	const enough = (low, high, size) => high - low >= Math.min(LEAST_SHOWING, size) && high > low;
	return enough(shown.left, shown.right, box.right - box.left) && enough(shown.top, shown.bottom, box.bottom - box.top) ? shown : null;
}

/** A number held between two, the lower winning on a screen too small for both. */
const held = (value, low, high) => Math.max(low, Math.min(value, high));

/**
 * A panel's corner moved to keep it on the screen.
 * @param {Spot} spot
 * @param {Size} size
 * @param {Size} screen
 * @returns {Spot}
 */
export const onScreen = ({ left, top }, size, screen) => ({
	left: held(left, 0, screen.width - size.width), top: held(top, 0, screen.height - size.height)
});

/**
 * The corner of a panel at its reader's home.
 * @param {Partial<Home>|null|undefined} home The bottom left, until it's dragged somewhere.
 * @param {Size} size
 * @param {Size} screen
 * @returns {Spot}
 */
export function homeSpot(home, size, screen) {
	const { left = COACH_MARGIN, bottom = COACH_MARGIN } = home ?? {};
	return onScreen({ left, top: screen.height - bottom - size.height }, size, screen);
}

/** @type {(spot: Spot, size: Size, screen: Size) => Home} A spot as a home to keep: homeSpot's other way round. */
export const homeOf = ({ left, top }, size, screen) => ({ left: Math.round(left), bottom: Math.round(screen.height - top - size.height) });

/** Whether a panel at a spot would touch a box, or stand nearer it than the gap. */
const covers = ({ left, top }, size, box) => left < box.right + COACH_GAP && left + size.width > box.left - COACH_GAP
	&& top < box.bottom + COACH_GAP && top + size.height > box.top - COACH_GAP;

/**
 * The spot nearest where a panel would stand that doesn't cover a box: where it is, if that's clear, else beside, over
 * or under the box, whichever is the shortest way. With no clear spot (the box is most of the screen) it stays.
 * @param {Spot} spot
 * @param {Size} size
 * @param {Box|null} box What to keep clear of, if anything.
 * @param {Size} screen
 * @returns {Spot}
 */
export function clearSpot(spot, size, box, screen) {
	const here = onScreen(spot, size, screen);
	if (!box || !covers(here, size, box)) return here;
	const beside = [
		{ left: box.right + COACH_GAP, top: here.top }, { left: box.left - COACH_GAP - size.width, top: here.top },
		{ left: here.left, top: box.top - COACH_GAP - size.height }, { left: here.left, top: box.bottom + COACH_GAP }
	].map((each) => onScreen(each, size, screen)).filter((each) => !covers(each, size, box));
	const away = (each) => Math.hypot(each.left - here.left, each.top - here.top);
	return beside.reduce((best, each) => (!best || away(each) < away(best) ? each : best), null) ?? here;
}
