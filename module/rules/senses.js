/**
 * M75: sight, hearing and the senses. Pure parts; module/actions/senses.js is the Foundry side. Page numbers are PDF
 * pages (printed page + 2).
 * - Who can see or hear whom (p352): no wall that stops sight or sound between them, and within 10 range increments
 *   of the sense. Teammates "who can see or hear you" for Stratagem, Ten Against Ten Thousand, Generous and Tempo
 *   (p41, p83–84).
 * - What an opponent in a holder's line of sight suffers while the holder's side has a 2-to-1 advantage: half Speed,
 *   rounded up to 5 ft. (Containment Supremacy, p176), and half of each rise in their Initiative Count, rounded down
 *   (Horde Supremacy, p176).
 * - Senses the feats sharpen: the light's visual range penalty at dawn, dusk and night (Night Training, p209) and
 *   smoke's (Firefighter Training, p208) at half; Notice's visual range penalty at half (Wind Rider, p195); never
 *   blinded against a target within 10 ft. unless deafened (Night Training); fire's stress at half (Firefighter
 *   Training).
 * - M100: the sense of smell (p352). Everyone's scent range is Wis × 1 ft.; an option that raises it (Night Training's
 *   3 × Wis, p209; Keen Senses' 20 ft. more, p45, p48; an NPC's improved scent, Wis × 10, p450) lets the character use
 *   it as their eyes and ears, to detect someone by smell alone.
 */

import { SENSE_INCREMENTS, halvedPenalty } from "./map-reading.js";

/** Table 5.14's ambient light rows for dawn and dusk (dim) and night (faint), p353. */
export const NIGHT_LIGHTS = Object.freeze(["dim", "faint"]);

/** What a `senseHalved` effect may name (module/rules/feat-rules.js): which penalties fall to half. */
export const HALVED_SENSES = Object.freeze(["nightLight", "smoke", "noticeRange"]);

/**
 * Whether a sense reaches a point some way off: within 10 of its range increments (p352). An unknown distance or
 * increment doesn't stop it; a sense shrunk to nothing (0) reaches only someone right there.
 * @param {number|null|undefined} feet
 * @param {number|null|undefined} increment
 * @returns {boolean}
 */
export function senseReaches(feet, increment) {
	if (feet === null || feet === undefined || increment === null || increment === undefined) return true;
	if (!(feet > 0)) return true;
	return increment > 0 && feet <= increment * SENSE_INCREMENTS;
}

/**
 * Whether one character can see or hear another (p352): seeing needs eyes that work (not blinded), no wall that blocks
 * sight between them and the other within the visual range; hearing the same with ears, sound and the hearing range.
 * @param {object} input
 * @param {boolean} [input.blind=false]      The viewer is blinded.
 * @param {boolean} [input.deaf=false]       The viewer is deafened.
 * @param {boolean} [input.unseen=false]     The other can't be seen by the viewer at all (invisible, or hidden from them).
 * @param {boolean} [input.sightWalled=false] A wall blocks sight between them.
 * @param {boolean} [input.soundWalled=false] A wall blocks sound between them.
 * @param {number|null} [input.feet=null]    How far apart they are.
 * @param {number|null} [input.visual=null]  The viewer's visual range increment in feet; null when not measured.
 * @param {number|null} [input.hearing=null] Their hearing range increment.
 * @param {number} [input.scent=0]           Their keen scent range in feet, 0 for none (smells; M100).
 * @param {{feet: number|null, walled: boolean}|null} [input.heardFrom=null] Hearing measured from somewhere else: a laser
 *   microphone's listening point, how far it is from the other and whether a wall blocks sound between (p279; M145).
 * @returns {boolean}
 */
export function perceives({
	blind = false, deaf = false, unseen = false, sightWalled = false, soundWalled = false, feet = null, visual = null, hearing = null, scent = 0,
	heardFrom = null
} = {}) {
	const sees = !blind && !unseen && !sightWalled && senseReaches(feet, visual);
	const hears = !deaf && !(heardFrom ? heardFrom.walled : soundWalled) && senseReaches(heardFrom ? heardFrom.feet : feet, hearing);
	return sees || hears || smells({ scent, walled: soundWalled, feet });
}

/** Everyone's scent range is their Wisdom score × this many feet (p352). */
export const SCENT_PER_WIS = 1;

/**
 * A character's scent range (p352): Wis × 1 ft., or × the most an option gives (Night Training's 3, p209; improved
 * scent's 10, p450), plus feet added to every sense (Keen Senses' 20, p45, p48). Unlike sight and hearing it's a plain
 * reach, with no range increments. `keen` once an option has raised it past everyone's: only then may the character use
 * smell as their eyes and ears.
 * @param {object} input
 * @param {number} input.wis The Wisdom score.
 * @param {number} [input.perWis=0] Feet per point of Wisdom an option gives; below 1 counts as 1.
 * @param {number} [input.extra=0] Feet added.
 * @returns {{feet: number, keen: boolean}}
 */
export function scentRange({ wis, perWis = 0, extra = 0 }) {
	const score = Math.max(0, Number(wis) || 0);
	const feet = score * Math.max(SCENT_PER_WIS, Number(perWis) || 0) + Math.max(0, Number(extra) || 0);
	return { feet, keen: feet > score * SCENT_PER_WIS };
}

/**
 * A scent range as a character's derived senses hold it: `scent` in feet, and `keenScent`.
 * @param {{feet: number, keen: boolean}} range scentRange's.
 * @returns {{scent: number, keenScent: boolean}}
 */
export const scentSenses = ({ feet, keen }) => ({ scent: feet, keenScent: keen });

/**
 * Whether a keen nose detects someone by smell alone (p352, p45): within its scent range, and no wall that stops sound
 * (a closed door, say) between them. Light, invisibility and hiding don't stop it. An unknown distance never reaches.
 * @param {object} input
 * @param {number} [input.scent=0] The keen scent range in feet; 0 when the character's nose isn't keen.
 * @param {boolean} [input.walled=false]
 * @param {number|null} [input.feet=null]
 * @returns {boolean}
 */
export function smells({ scent = 0, walled = false, feet = null } = {}) {
	return scent > 0 && !walled && feet !== null && feet !== undefined && feet <= scent;
}

/**
 * Speed at half, rounded up to the nearest 5 ft. (Containment Supremacy, p176).
 * @param {number} speed In feet.
 * @returns {number}
 */
export function slowedSpeed(speed) {
	const feet = Math.max(0, Number(speed) || 0);
	return Math.ceil(feet / 2 / 5) * 5;
}

/**
 * A rise in an Initiative Count at half, rounded down; a fall stays whole (Horde Supremacy, p176).
 * @param {number} change The count's change.
 * @returns {number}
 */
export function halvedRise(change) {
	const value = Math.trunc(Number(change) || 0);
	return value > 0 ? Math.floor(value / 2) : value;
}

/**
 * The light's change to a character's visual range increment (Table 5.14): at dawn, dusk and night (dim and faint
 * light) only half of it with Night Training (p209).
 * @param {number|null} visual The light's change, in feet; null where none is left (pitch black).
 * @param {string|null} light The light where they stand (an AMBIENT_LIGHT key).
 * @param {boolean} halved The character's penalties for the night's light fall to half.
 * @returns {number|null}
 */
export function nightVisual(visual, light, halved) {
	if (!halved || visual === null || visual === undefined || !NIGHT_LIGHTS.includes(light)) return visual;
	return halvedPenalty(visual);
}

/**
 * Whether a character who can't see still targets someone as though they could (Night Training, p209): not deafened,
 * and the target within the feat's reach (10 ft.).
 * @param {object} input
 * @param {number} input.within The reach, in feet; 0 for none.
 * @param {number|null} input.feet How far the target is; null when not known.
 * @param {boolean} [input.deafened=false]
 * @returns {boolean}
 */
export function closeSight({ within, feet, deafened = false }) {
	return within > 0 && !deafened && feet !== null && feet !== undefined && feet <= within;
}

/**
 * The stress a damage type brings, at half (rounded down) when the character's feat halves that type's (Firefighter
 * Training's fire, p208).
 * @param {number} stress
 * @param {string} type The damage type.
 * @param {string[]} [halvedTypes=[]]
 * @returns {number}
 */
export function typeStress(stress, type, halvedTypes = []) {
	const amount = Math.max(0, Number(stress) || 0);
	return halvedTypes.includes(type) ? Math.floor(amount / 2) : amount;
}
