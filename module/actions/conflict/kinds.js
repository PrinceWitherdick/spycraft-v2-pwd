/**
 * What each conflict type adds to the shared conflict code (p365–388): a type registers its own hooks, so the shared
 * steps and the tracker don't branch on `conflict.type` for it. Every hook is optional; a type with none runs only the
 * shared rules.
 *
 * - `endRound(conflict)`: as a round ends, before the next is set up (the nextRound action). It may change the
 *   conflict, and return lines for a card posted once the next round is saved.
 * - `newRound(conflict)`: as a round starts afresh, from the next round or a conflict an ending opens again.
 * - `infoLines(conflict)`: the tracker's lines about the type's state of play, shown before the shared ones.
 * - `patch(conflict, path, value)`: after the GC changes a value in the tracker (the patch action), before it's saved.
 */

/**
 * @typedef {object} ConflictKind
 * @property {(conflict: object) => Promise<{text: string}[]|void>|{text: string}[]|void} [endRound]
 * @property {(conflict: object) => void} [newRound]
 * @property {(conflict: object) => string[]} [infoLines]
 * @property {(conflict: object, path: string, value: unknown) => void} [patch]
 */

/** @type {Record<string, ConflictKind>} */
const KINDS = {};

/**
 * Add hooks for a conflict type; later ones for the same hook replace earlier.
 * @param {string} type A key of CONFLICT_TYPES.
 * @param {ConflictKind} hooks
 */
export function registerConflictKind(type, hooks) {
	KINDS[type] = { ...KINDS[type], ...hooks };
}

/**
 * A conflict type's hooks.
 * @param {string} type
 * @returns {ConflictKind}
 */
export const conflictKind = (type) => KINDS[type] ?? {};
