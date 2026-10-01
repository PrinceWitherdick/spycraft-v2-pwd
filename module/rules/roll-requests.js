/**
 * Rolls the GC asks agents for: one check, save or Knowledge check, with
 * the GC's DC, threat and error range adjustments and discretionary modifier
 * (p94), sent to one or more agents. Pure functions with no Foundry
 * dependency. A request card holds what was asked; each roll is an ordinary
 * check card linked to it, and this module sums them up. Page numbers are PDF
 * page indexes (printed page + 2).
 */

import { clamp, MODIFIER_TYPES } from "./modifiers.js";

/**
 * Modes the GC may force on a requested skill check (p91); "" leaves it to
 * the check and the player. A save is always active, and a Knowledge check
 * always passive.
 */
export const REQUEST_MODES = Object.freeze(["", "active", "secret", "passive"]);

/**
 * How far the request window moves the threat and error ranges. The book sets
 * no limit on the GC's own adjustments; this keeps a slip of the keyboard from
 * making every roll threaten or err. The modifier is a discretionary one,
 * so it keeps that type's range (p94, p98).
 */
export const REQUEST_LIMITS = Object.freeze({
	threat: { min: -5, max: 5 },
	error: { min: -5, max: 5 },
	modifier: MODIFIER_TYPES.discretionary
});

/**
 * @param {unknown} value
 * @param {{min: number, max: number}} range
 * @returns {number}
 */
const clampWhole = (value, range) => clamp(Math.trunc(Number(value) || 0), range);

/**
 * The GC's adjustments as whole numbers within REQUEST_LIMITS. A save can't
 * threaten or err (p349), so a save request drops those.
 * @param {{kind?: string, threat?: unknown, error?: unknown, modifier?: unknown}} input
 * @returns {{threat: number, error: number, modifier: number}}
 */
export function clampRequest({ kind = "skill", threat, error, modifier } = {}) {
	const ranges = kind !== "save";
	return {
		threat: ranges ? clampWhole(threat, REQUEST_LIMITS.threat) : 0,
		error: ranges ? clampWhole(error, REQUEST_LIMITS.error) : 0,
		modifier: clampWhole(modifier, REQUEST_LIMITS.modifier)
	};
}

/**
 * The mode a requested roll must use, or null to leave it to the check and
 * the player.
 * @param {string} kind
 * @param {string} [mode]
 * @returns {"active"|"secret"|"passive"|null}
 */
export function requestMode(kind, mode) {
	if (kind === "save") return "active";
	if (kind === "knowledge") return "passive";
	return REQUEST_MODES.includes(mode) && mode ? mode : null;
}

/**
 * @typedef {object} RequestRow
 * @property {string} id      The agent's UUID.
 * @property {string} name
 * @property {"waiting"|"rolled"|"hidden"} status  "hidden" for a secret or passive roll, which stays the GC's (p91).
 * @property {number|null} result
 * @property {boolean|null} success  Null until the card has a DC.
 */

/**
 * Where each agent stands.
 * @param {{actor: string, name: string}[]} participants
 * @param {Map<string, {mode: string, result: number, success: boolean|null}>} outcomes By agent UUID, once rolled.
 * @returns {RequestRow[]}
 */
export function requestRows(participants, outcomes) {
	return participants.map(({ actor, name }) => {
		const outcome = outcomes.get(actor);
		if (!outcome) return { id: actor, name, status: "waiting", result: null, success: null };
		if (outcome.mode !== "active") return { id: actor, name, status: "hidden", result: null, success: null };
		return { id: actor, name, status: "rolled", result: outcome.result, success: outcome.success ?? null };
	});
}

/**
 * Whether an agent is asked for this roll and hasn't made it yet.
 * @param {{actor: string}[]} participants
 * @param {Set<string>} rolled UUIDs of the agents who have rolled.
 * @param {string} uuid
 * @returns {boolean}
 */
export function mayRollRequest(participants, rolled, uuid) {
	return participants.some((entry) => entry.actor === uuid) && !rolled.has(uuid);
}
