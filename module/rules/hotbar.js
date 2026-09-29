/**
 * Where the system puts its macros on a user's hotbar. Slots are numbered as
 * Foundry stores them: 1 to 10 on the first page, the tenth being the one it
 * labels 0, then on through the later pages.
 */

/** The first page's last slot, the one Foundry labels 0, kept for Import Book (module/importer/macro.js). */
export const LAST_SLOT = 10;

/** The most slots a user's hotbar has, over all its pages. */
export const HOTBAR_SLOTS = 50;

/**
 * A hotbar with a macro moved into a slot. A macro already there moves to the
 * first empty slot not kept for another, rather than being dropped; with
 * nowhere to go it stays, and the hotbar is left as it was.
 * @param {Record<number, string>} hotbar Macro ids by slot.
 * @param {string} macroId
 * @param {number} slot
 * @param {number[]} [kept=[]] Slots kept for other macros, such as LAST_SLOT for Import Book.
 * @returns {Record<number, string>} The new hotbar.
 */
export function placeInSlot(hotbar, macroId, slot, kept = []) {
	const placed = {};
	// The macro leaves wherever else it was, and empty slots aren't kept.
	for (const [key, id] of Object.entries(hotbar ?? {})) if (id && id !== macroId) placed[key] = id;
	const occupant = placed[slot];
	if (occupant) {
		const free = Array.from({ length: HOTBAR_SLOTS }, (_, index) => index + 1)
			.find((key) => key !== slot && !kept.includes(key) && !placed[key]);
		if (!free) return { ...hotbar };
		placed[free] = occupant;
	}
	placed[slot] = macroId;
	return placed;
}
