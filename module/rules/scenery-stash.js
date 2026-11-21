/**
 * Scenery stashes (Sneak/Stash Item, p163–164; M126): an item hidden in the scenery keeps its Stash Item result, which a
 * searcher's result must beat. Someone actively searching the square (Search/Perception, within its 30-ft. area,
 * p158) or merely noticing (Notice/Awareness, by line of sight, p148) compares one result against every stash there,
 * the lowest first.
 */

/** A Search/Perception check's area: a 30-ft. × 30-ft. area, read as 30 ft. from the searcher (p158, p163). */
export const STASH_SEARCH_REACH = 30;

/** The checks that may find a scenery stash: noticing it by sight, or searching for it (p163). */
export const STASH_FINDERS = Object.freeze({ "notice.awareness": "sight", "search.perception": "search" });

/**
 * The stashes a finder's check reaches: a search those within its area, a glance those in line of sight.
 * @param {"sight"|"search"} how
 * @param {{distance: number, seen: boolean}[]} stashes
 * @returns {object[]}
 */
export function stashesReached(how, stashes) {
	return (stashes ?? []).filter((stash) => (how === "search" ? stash.distance <= STASH_SEARCH_REACH : stash.seen));
}
