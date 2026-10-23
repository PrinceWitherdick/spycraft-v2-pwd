/**
 * Reading the map (M22), the parts that need no canvas: cover from the
 * corners a wall hides, the light a scene's darkness makes, a side's
 * numerical advantage and whether a frightened character is cornered. The
 * canvas work is in module/actions/map-reading.js, each part behind a world
 * setting the GC may turn off; the dialogs start from what the map says and
 * the player or GC may change it.
 */

/**
 * Cover from the corners a wall hides (p347): from the attacker's corner that
 * sees the most of the target, 1 hidden corner of 4 is ¼ cover, 2 is ½, 3 is
 * ¾ and all 4 is total cover.
 * @param {number[]} hidden For each of the attacker's corners, how many of the target's 4 corners a wall hides.
 * @returns {number} A cover step: 0 none, 1 ¼, 2 ½, 3 ¾, 4 total.
 */
export function coverFromCorners(hidden) {
	if (!hidden?.length) return 0;
	return Math.max(0, Math.min(4, Math.min(...hidden)));
}

/**
 * Table 5.14's ambient light (p353): what it does to Vision-tagged checks and
 * to the Defense of a target standing in it, and to the visual range
 * increment. None blinds those who see by light alone.
 */
export const AMBIENT_LIGHT = Object.freeze({
	none: Object.freeze({ check: -8, defense: 8, visual: null }),
	faint: Object.freeze({ check: -4, defense: 4, visual: -60 }),
	dim: Object.freeze({ check: -2, defense: 2, visual: -30 }),
	moderate: Object.freeze({ check: 0, defense: 0, visual: 0 }),
	bright: Object.freeze({ check: 1, defense: -2, visual: 30 })
});

/**
 * The ambient light at a point (Table 5.14): inside a light source's bright
 * radius it's bright, inside its dim radius moderate; elsewhere the scene's
 * darkness sets it, 0 being day and 1 pitch black.
 * @param {object} input
 * @param {number} input.darkness The scene's darkness level, 0–1.
 * @param {"bright"|"dim"|null} [input.lit] Whether a light source reaches the point, and how.
 * @returns {keyof AMBIENT_LIGHT}
 */
export function ambientLight({ darkness = 0, lit = null }) {
	if (lit === "bright") return "bright";
	if (lit === "dim") return "moderate";
	if (darkness >= 0.95) return "none";
	if (darkness >= 0.65) return "faint";
	if (darkness >= 0.35) return "dim";
	return "moderate";
}

/**
 * What light leaves a character who sees in the dark: low-light vision ignores
 * every light penalty but None's (p450).
 * @param {keyof AMBIENT_LIGHT} light
 * @param {boolean} lowLight
 * @returns {{check: number, defense: number, visual: number|null}}
 */
export function lightFor(light, lowLight = false) {
	const entry = AMBIENT_LIGHT[light] ?? AMBIENT_LIGHT.moderate;
	if (!lowLight || light === "none") return entry;
	return { check: Math.max(0, entry.check), defense: Math.min(0, entry.defense), visual: Math.max(0, entry.visual ?? 0) };
}

/**
 * A side's numerical advantage: how many of its able characters there are for
 * each able opponent (2 is 2 to 1). With no able opponents, it's as large as
 * it gets.
 * @param {number} own
 * @param {number} opposed
 * @returns {number}
 */
export function oddsRatio(own, opposed) {
	if (!(own > 0)) return 0;
	return opposed > 0 ? own / opposed : Infinity;
}

/**
 * A side's numerical advantage as feats change the count: a side with Tactical Advantage counts each member as 2
 * characters, once however many hold it (p177); against a side that can't be outnumbered (Ten Against Ten Thousand,
 * p84), no advantage passes 1 to 1.
 * @param {object} input
 * @param {number} input.own
 * @param {number} input.opposed
 * @param {boolean} [input.ownDouble=false]
 * @param {boolean} [input.opposedDouble=false]
 * @param {boolean} [input.opposedUnoutnumbered=false]
 * @returns {number}
 */
export function sideOdds({ own, opposed, ownDouble = false, opposedDouble = false, opposedUnoutnumbered = false }) {
	const ratio = oddsRatio(own * (ownDouble ? 2 : 1), opposed * (opposedDouble ? 2 : 1));
	return opposedUnoutnumbered && opposed > 0 ? Math.min(ratio, 1) : ratio;
}

/**
 * Whether a character is cornered, with nowhere to flee: every square around
 * them is walled off or taken (p344).
 * @param {boolean[]} open For each neighbouring square, whether the character could step into it.
 * @returns {boolean}
 */
export function cornered(open) {
	return open.length > 0 && !open.some(Boolean);
}
