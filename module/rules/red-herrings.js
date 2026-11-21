/**
 * Red Herrings (the Cleaner, p69; M126): a square spoiled for a full round makes every check that examines it or looks
 * for physical clues there 15 harder, and the Cleaner may spend action dice to activate those checks' critical
 * failures, even when they aren't there.
 */

/** What spoiling a square adds to the DC of the checks that examine it (p69). */
export const RED_HERRING_DC = 15;

/**
 * The checks that examine an area or look for physical clues in it: Forensics pieces together events at a location
 * (p114), Detect Search looks for clues in searched squares (p139), and Search/Perception searches an area (p158).
 */
export const EXAMINE_CHECKS = Object.freeze(["analysis.forensics", "investigation.detectSearch", "search.perception"]);

/** How far from a spoiled square a check is taken to examine it: a Perception check's 30-ft. area (p158). */
export const SPOIL_REACH = 30;

/**
 * The spoiled square a check most likely examines: the nearest within reach.
 * @param {{by: string, distance: number}[]} spoils Each spoiled square's Cleaner and distance in feet from the roller.
 * @param {number} [reach=SPOIL_REACH]
 * @returns {{by: string, distance: number}|null}
 */
export function nearestSpoil(spoils, reach = SPOIL_REACH) {
	const near = (spoils ?? []).filter((entry) => Number.isFinite(entry.distance) && entry.distance <= reach);
	return near.sort((a, b) => a.distance - b.distance)[0] ?? null;
}
