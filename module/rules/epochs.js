/**
 * Marks that last the rest of a mission, kept as `{mission}` with the mission's count when they were made (Total
 * Control's pledge, p211; a favored item set aside, p199; a pick under test, p77; the security details summoned, p79). Pure: the
 * current count is module/actions/feat-rules.js epochs().mission.
 */

/**
 * Whether a mark was made in the mission given, so it still holds.
 * @param {{mission?: string|number}|null|undefined} mark
 * @param {string|number} mission The current mission's count.
 * @returns {boolean}
 */
export const markedIn = (mark, mission) => mark?.mission != null && mark.mission !== "" && String(mark.mission) === String(mission);
