import { wholeNumber } from "./modifiers.js";
/**
 * Interests in play (p55). When the GC agrees an Interest relates to what a
 * character is doing, it gives +1 with a Knowledge check, +1 with each action
 * die boosting a skill check, or, shared with an NPC, +1 with checks to
 * improve that NPC's disposition. No check gains more than +2 from Interests,
 * and a character gets no more Interest bonuses a session than their starting
 * action dice. Indulging one for an hour or more heals stress at twice the
 * rate. Pure functions with no Foundry dependency; page numbers are PDF page
 * indexes (printed page + 2).
 */

/** Each related Interest's bonus (p55). */
export const INTEREST_BONUS = 1;

/** The most Interests can add to any one check (p55). */
export const INTEREST_CHECK_LIMIT = 2;

/** Stress heals this many times faster while indulging an Interest for an hour or more (p55). */
export const INTEREST_STRESS_RATE = 2;

/**
 * The Interests a check may take, and what they add (p55). Each Interest
 * applied is one of the session's bonuses, which run to the character's
 * starting action dice.
 * @param {object} input
 * @param {number} input.count  Related Interests the player claims.
 * @param {number} input.used   Interest bonuses already taken this session.
 * @param {number} input.limit  The character's starting action dice.
 * @returns {{count: number, bonus: number, used: number, short: boolean}} The Interests that apply, their bonus
 *   (per die when boosting), the session's new tally, and whether the limits cut the claim down.
 */
export function applyInterests({ count, used, limit }) {
	const claimed = wholeNumber(count);
	const left = Math.max(0, limit - used);
	const applied = Math.min(claimed, INTEREST_CHECK_LIMIT / INTEREST_BONUS, left);
	return { count: applied, bonus: applied * INTEREST_BONUS, used: used + applied, short: applied < claimed };
}

/**
 * @param {number} used
 * @param {number} limit
 * @returns {number} Interest bonuses left this session.
 */
export const interestsLeft = (used, limit) => Math.max(0, limit - used);

/**
 * The Interests two characters share, matched without regard to case or
 * spacing (p55): an agent's check to win over an NPC gains from these.
 * @param {Iterable<string>} own
 * @param {Iterable<string>} theirs
 * @returns {string[]} The roller's own wording of each shared one.
 */
export function sharedInterests(own, theirs) {
	const key = (entry) => String(entry).trim().toLowerCase().replace(/\s+/g, " ");
	const other = new Set([...(theirs ?? [])].map(key));
	return [...(own ?? [])].filter((entry) => other.has(key(entry)));
}

/**
 * How many Interests a check to win over an NPC may claim for the check itself
 * (p55): only on Disposition-tagged checks, and no more than the two share.
 * @param {object} input
 * @param {number} input.count  Claimed.
 * @param {number} input.shared Interests the roller and the NPC share.
 * @param {string[]} [input.tags] The check's tags.
 * @returns {number}
 */
export function sharedClaim({ count, shared, tags = [] }) {
	if (!tags.includes("DSP")) return 0;
	return Math.max(0, Math.min(Math.trunc(count) || 0, shared));
}
