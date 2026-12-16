/**
 * A round's and a fight's bookends (M156): what a player hears of their own character's harm as a round ends, the
 * round's public line, the wrap-up card's summary as a fight ends, and an attack card's outcome when players aren't
 * shown Defense. Pure.
 */

/**
 * Statuses that mean a character has fallen, for the round's headline and the wrap-up: dead, dying (p343) or
 * unconscious. Not module/rules/hit-triggers.js DOWN_STATUSES, which counts a destroyed item too.
 */
export const FALLEN_STATUSES = Object.freeze(["dead", "dying", "unconscious"]);

/**
 * Whether a character's statuses say they've fallen.
 * @param {Iterable<string>} statuses
 * @returns {boolean}
 */
export const isDown = (statuses) => [...(statuses ?? [])].some((id) => FALLEN_STATUSES.includes(id));

/**
 * A player's own line for the round's end: what bled them and how their dying roll went (p342–343), with the d% shown
 * in those lines, then their count's change (p326).
 * @param {object} input
 * @param {string[]} [input.harm] The harm lines, in the order the round dealt them.
 * @param {string} [input.count] The count's line, or "".
 * @returns {string} "" when there's nothing to tell.
 */
export function ownRoundLine({ harm = [], count = "" } = {}) {
	return [...harm, count].map((line) => String(line ?? "").trim()).filter(Boolean).join(" ");
}

/**
 * Those who fell since the last look: down now and not before.
 * @param {string[]} before Ids down at the last look.
 * @param {string[]} now Ids down now.
 * @returns {string[]}
 */
export function newlyDown(before, now) {
	const earlier = new Set(before ?? []);
	return [...new Set(now ?? [])].filter((id) => !earlier.has(id));
}

/**
 * The round's public line (the round headline setting): who's reeling and who fell. Names only, nothing of counts.
 * @param {object} input
 * @param {string[]} [input.reeling] Names sent reeling by the round's end (p326).
 * @param {string[]} [input.fell] Names that fell during the round.
 * @returns {{key: string, names: string}[]} Empty when neither happened.
 */
export function roundHeadline({ reeling = [], fell = [] } = {}) {
	const parts = [];
	const list = (names) => [...new Set(names.filter(Boolean))].join(", ");
	if (fell.length) parts.push({ key: "fell", names: list(fell) });
	if (reeling.length) parts.push({ key: "reeling", names: list(reeling) });
	return parts.filter((part) => part.names);
}

/**
 * The wrap-up card's summary as a fight ends: the rounds fought, who fell, and the hazards still burning on the scene.
 * Hidden combatants are the GC's own, and the card is the GC's, so they're named too.
 * @param {object} input
 * @param {number} input.round The round the fight reached.
 * @param {{name: string, down: boolean, defeated?: boolean}[]} [input.combatants] Each actor once.
 * @param {{name: string}[]} [input.hazards]
 * @returns {{rounds: number, fell: string[], burning: string[]}}
 */
export function wrapUpSummary({ round, combatants = [], hazards = [] }) {
	return {
		rounds: Math.max(0, Math.trunc(Number(round)) || 0),
		fell: [...new Set(combatants.filter((entry) => entry.down || entry.defeated).map((entry) => entry.name))],
		burning: [...new Set(hazards.map((entry) => entry.name).filter(Boolean))]
	};
}

/**
 * An attack's outcome line for someone not shown the target's Defense (the targetReadoutDefense setting): hit or miss,
 * and whether the result beat, met or fell short of it, with no number.
 * @param {object} input
 * @param {boolean|null} input.success Null while it can't be told.
 * @param {number|null} input.margin The result less the Defense.
 * @param {boolean} [input.criticalFailure=false] An error activated as a critical failure (p98).
 * @returns {"beat"|"met"|"short"|"critical"|"turned"|null} A key under spycraft.bookends.veiled, or null for nothing to
 *   show. A miss whose result reached the Defense says why: a critical failure, or something that turned it into a miss
 *   (Lucky Break, Peculiar Dodge; F-133).
 */
export function veiledOutcome({ success, margin, criticalFailure = false }) {
	if (success === null || success === undefined) return null;
	if (!success && criticalFailure) return "critical";
	if (!success) return Number(margin) >= 0 ? "turned" : "short";
	return Number(margin) > 0 ? "beat" : "met";
}
