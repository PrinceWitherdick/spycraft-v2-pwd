/**
 * Gun-Fu's pick-up (Triggerman, p85; F-224): any firearm within 5 ft. may be picked up and readied as a free action.
 * Pure parts; the Foundry side is module/actions/gun-fu.js. Page numbers are PDF page indexes (printed page + 2).
 */

/** How far away a firearm may lie, in feet (p85). */
export const GUN_FU_REACH = 5;

/**
 * Why a Gun-Fu pick-up can't be made, or "" when it can (p85): the item must be a dropped firearm, within 5 ft. of the
 * Triggerman as the map measures it. The GC's client asks this again of what a player sent, since a request may name any
 * item; with no distance to read (no shared scene), it's refused.
 * @param {object} input
 * @param {string} input.kind The item's attack kind (module/rules/combat.js attackKindOf).
 * @param {boolean} input.dropped It lies dropped.
 * @param {number|null|undefined} input.feet Feet between the Triggerman and the one who dropped it; null when unknown.
 * @returns {""|"notFirearm"|"notDropped"|"tooFar"}
 */
export function pickUpRefusal({ kind, dropped, feet }) {
	if (kind !== "firearm") return "notFirearm";
	if (!dropped) return "notDropped";
	if (!Number.isFinite(feet) || feet > GUN_FU_REACH) return "tooFar";
	return "";
}
