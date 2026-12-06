/**
 * M147: class abilities M126 left as counters, worked out from what the Foundry side gathers
 * (module/actions/class-extras.js). Pure functions, no Foundry globals.
 * - The Switcheroo (Transporter, p85): once a session, cargo taken or destroyed was a decoy all along. An Analysis (Wis)
 *   check (DC 15) exposes the decoy, but not until 1 minute after it's revealed; fetching the real cargo takes 1 hour.
 * - Doppelganger (Faceman, p37): once a mission, the Faceman plays a 1,000 Faces persona with that character's own sheet.
 *   Implanted gear and permanent modifications don't come with it, nor (by the milestone's brief) gadgets. The level cap,
 *   species, special powers and another character's Doppelganger stay the GC's to apply.
 */

/** The Switcheroo's Analysis (Wis) DC to expose the decoy (p85). */
export const SWITCHEROO_DC = 15;

/** How long after the Switcheroo is used before the decoy may be exposed, in seconds (p85: 1 minute). */
export const SWITCHEROO_WAIT = 60;

/** How long fetching the real cargo takes, in seconds (p85: 1 hour). */
export const SWITCHEROO_FETCH = 3600;

/**
 * How long until a Switcheroo's decoy may be exposed (p85): 0 once a minute of the game clock has passed since it was
 * revealed.
 * @param {number} at When it was revealed, on the game clock in seconds.
 * @param {number} now The game clock now.
 * @returns {number} Seconds still to wait.
 */
export const switcherooWait = (at, now) => Math.max(0, SWITCHEROO_WAIT - ((Number(now) || 0) - (Number(at) || 0)));

/** The flag on a Doppelganger's copy of a persona: {holder, from, persona, mission}. */
export const DOPPELGANGER_FLAG = "doppelganger";

/**
 * Whether a held item stays off a Doppelganger's copy (p37): implanted gear (an augmented character's built-in item) and,
 * as the milestone's brief has it, gadgets: a gadget pick, its mechanisms and the weapons they make.
 * @param {{type: string, pickCategory?: string, fitted?: boolean, gadgetWeapon?: boolean}} item
 * @returns {boolean}
 */
export const doppelgangerLeaves = (item) => Boolean(item?.fitted || item?.gadgetWeapon || item?.type === "mechanism" || item?.pickCategory === "G");

/**
 * The level a Doppelganger's persona plays at (p37): when the target's career level is above the Faceman's own, their
 * class level; otherwise none, and the persona plays at its own.
 * @param {{career: number, own: number, classLevel: number}} levels The target's career level, the Faceman's, and the
 *   Faceman's class level.
 * @returns {number} The capped level, or 0 when uncapped.
 */
export function doppelgangerCap({ career, own, classLevel }) {
	const level = Math.max(0, Math.trunc(Number(classLevel)) || 0);
	return level && (Number(career) || 0) > (Number(own) || 0) ? level : 0;
}

/**
 * Whether a Doppelganger may play this persona (p37): a 1,000 Faces persona made from a character whose sheet is still
 * there to copy, not blown.
 * @param {{from?: string|null, blown?: boolean, sheet?: boolean}} persona
 * @returns {boolean}
 */
export const doppelgangerPlayable = (persona) => Boolean(persona?.from && persona.sheet && !persona.blown);
