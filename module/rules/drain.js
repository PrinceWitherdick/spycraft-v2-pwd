/**
 * The drained condition (p342–343). Each drain takes a career level: the
 * latest level's benefits are forfeit, the level before it next. A character
 * is never drained below Level 1. At each mission's end a drained character
 * may make a Resolve (Wis) check at DC 15 + 5 per drained level, and success
 * recovers the latest drained level. A standard character instead loses one
 * quality of the GC's choice each time, and each of its Roman numeral grades
 * drops by 1 (never below I). Pure functions with no Foundry globals.
 */

/** The recovery check's DC: 15, and 5 more per level drained (p343). */
export const DRAIN_RECOVERY = Object.freeze({ skill: "resolve", attribute: "wis", base: 15, perLevel: 5 });

/**
 * The recovery check's DC at the end of a mission (p343).
 * @param {number} levels Levels drained.
 * @returns {number}
 */
export const drainRecoveryDc = (levels) => DRAIN_RECOVERY.base + DRAIN_RECOVERY.perLevel * Math.max(1, Math.trunc(levels) || 1);

/**
 * How many of a character's levels a drain can hold: never below Level 1 (p343).
 * @param {number} level The character's level undrained.
 * @param {number} [drained=0] Levels drained, as recorded.
 * @returns {number} The levels drained that count.
 */
export function drainedLevels(level, drained = 0) {
	return Math.max(0, Math.min(Math.trunc(drained) || 0, Math.trunc(level) - 1));
}

/**
 * How many more levels a drain may take: never below Level 1, nor a standard character's grades below I (p343).
 * @param {number} top The level undrained, or the highest grade for a standard character.
 * @param {number} drained Levels already drained from it.
 * @returns {number}
 */
export const drainRoom = (top, drained) => Math.max(0, Math.trunc(top) - 1 - (Math.trunc(drained) || 0));

/**
 * A Roman numeral grade after a standard character's drains (p343): 1 lower
 * each, never below I. A grade of 0 ("None", as NPC Wealth may be) stays.
 * @param {number} grade
 * @param {number} levels Levels drained.
 * @returns {number}
 */
export function drainedGrade(grade, levels) {
	const value = Math.trunc(grade) || 0;
	if (value <= 0 || !(levels > 0)) return value;
	return Math.max(1, value - Math.trunc(levels));
}

/**
 * The feats a drain takes with the levels that gave them (p342): when an agent
 * holds more chosen feats than the levels left allow, the latest taken go.
 * @param {{id: string, created?: number}[]} chosen The feats that count as choices, in the order they're held.
 * @param {number} allowed Feat choices at the drained level.
 * @returns {Set<string>} The ids forfeit.
 */
export function forfeitFeats(chosen, allowed) {
	const excess = chosen.length - Math.max(0, allowed);
	if (excess <= 0) return new Set();
	const latest = chosen.map((feat, index) => ({ feat, index }))
		.sort((a, b) => (b.feat.created ?? 0) - (a.feat.created ?? 0) || b.index - a.index);
	return new Set(latest.slice(0, excess).map(({ feat }) => feat.id));
}

/**
 * The quality entries once a recovery leaves this many levels drained: those the later drains took come back.
 * @param {{drained?: number}[]} entries
 * @param {number} drained The levels still drained.
 * @returns {{drained?: number}[]} The same entries, or a copy for each that came back.
 */
export function restoredQualities(entries, drained) {
	return entries.map((entry) => ((entry.drained ?? 0) > drained ? { ...entry, drained: 0 } : entry));
}
