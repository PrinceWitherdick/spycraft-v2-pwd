/**
 * Initiative and fluid Initiative (p325–327, Table 5.2), with the Press,
 * Delay, Ready and Regroup actions (p358–361) and the static variant
 * (p327). Pure functions with no Foundry dependency. Page numbers are PDF
 * page indexes (printed page + 2).
 *
 * A character's Initiative Count sets when they act this round. Most things
 * they do or suffer add a modifier (Table 5.2) that waits for the end of the
 * round, when the total is applied, held to ±10. Press, Delay and a Ready
 * action change the count on the spot instead: Press is the book's one
 * exception to the limit, and its Delay example moves a count by 12 (p358).
 */

/** The most a count may rise or fall in one round (p326). */
export const FLUID_LIMIT = 10;

/** At 50 or more, a character's first action next round must be Press (p326). */
export const PRESS_AT = 50;

/** At 0 or less a character reels and is flat-footed, and the count rises by 20 or to 1 (p326). */
export const REELING_AT = 0;
export const REELING_RECOVERY = 20;

/** Press: a count of 25 or more may drop by 20 for an extra half action, once a round (p360). */
export const PRESS_MINIMUM = 25;
export const PRESS_COST = 20;

/** Delay may not take a count below 5, nor happen more than Initiative bonus + 10 times a round (p358). */
export const DELAY_FLOOR = 5;
export const DELAY_ALLOWANCE = 10;

/** The static variant keeps counts between 1 and 20 + the Initiative bonus (p327). */
export const STATIC_FLOOR = 1;
export const STATIC_CEILING = 20;

/** Initiative modes: the book's fluid Initiative, or the static variant (p327). */
export const INITIATIVE_MODES = Object.freeze(["fluid", "static"]);

/**
 * Table 5.2: Fluid Initiative Modifiers (p326), with the actions and weapon
 * qualities that also change a count (p303–304, p356–363). A `value` is the
 * modifier; where it depends on the moment, the event notes `per` (each
 * attack or die) or `variable` and the caller works it out.
 * `oncePerWeapon`: counted once per weapon each round. `wounds`: the two
 * injury rows don't stack for one injury.
 */
export const FLUID_EVENTS = Object.freeze({
	aim: { value: 1 },
	brace: { value: 1 },
	calledShot: { value: -5 },
	kick: { value: -2 },
	regroup: { variable: true },
	standOff: { value: -5 },
	terrain: { value: -2 },
	twoHands: { value: -2 },
	tactical: { value: -2 },
	untrained: { value: -4, oncePerWeapon: true },
	finalAttack: { value: -2, per: "attack" },
	criticalMiss: { value: -2, per: "die" },
	triumph: { value: 10 },
	criticalInjury: { value: -10 },
	loseWounds: { value: -2, wounds: true },
	criticalWounds: { value: -5, wounds: true },
	electrical: { variable: true },
	diversion: { variable: true },
	failedSave: { value: -2 },
	failedStressSave: { value: -5 },
	failedExplosiveSave: { value: -5 },
	// Weapon qualities (p304) and the shaken II count penalty (p344).
	slowAttack: { value: -4 },
	manualAction: { variable: true },
	massive: { variable: true },
	shaken: { value: -4 },
	other: { variable: true }
});

/**
 * The count modifier an injury costs (Table 5.2): −2 for losing wounds, −5
 * instead when a critical hit did it; the two don't stack for one injury.
 * @param {number} lostWounds
 * @param {boolean} critical
 * @returns {{event: string, value: number}|null}
 */
export function woundFluid(lostWounds, critical) {
	if (lostWounds <= 0) return null;
	return critical ? { event: "criticalWounds", value: FLUID_EVENTS.criticalWounds.value }
		: { event: "loseWounds", value: FLUID_EVENTS.loseWounds.value };
}

/**
 * Regroup's gain: 5 + the Int bonus, if any (p361).
 * @param {number} intMod
 * @returns {number}
 */
export function regroupGain(intMod) {
	return 5 + Math.max(0, intMod);
}

/**
 * The massive quality's count cost for each attack: 4 − the Str modifier, at least 0 (p304).
 * @param {number} strMod
 * @returns {number}
 */
export function massiveFluid(strMod) {
	return Math.min(0, strMod - 4);
}

/**
 * Electrical damage lowers the count by half the damage when its Fortitude
 * save fails (p337). Table 5.2 lists the whole damage instead; the damage
 * type's description wins.
 * @param {number} damage
 * @returns {number}
 */
export function electricalFluid(damage) {
	return -Math.floor(Math.max(0, damage) / 2);
}

/**
 * The sum of a round's pending modifiers, held to ±10 (p326).
 * @param {number[]} values
 * @returns {number}
 */
export function limitFluid(values) {
	const total = values.reduce((sum, value) => sum + value, 0);
	return Math.max(-FLUID_LIMIT, Math.min(FLUID_LIMIT, total));
}

/**
 * @typedef {object} RoundEnd
 * @property {number} count       The count for next round.
 * @property {number} change      What the round's modifiers came to, after the limit.
 * @property {boolean} reeling    Sent reeling and made flat-footed (p326).
 * @property {boolean} mustPress  Next round's first action must be Press.
 */

/**
 * A count at the end of a round (p326).
 * Fluid: add the round's modifiers, held to ±10. A count of 0 or less reels
 * the character, makes them flat-footed and rises by 20, or to 1. A count of
 * 50 or more means Press next round.
 * Static: only Regroup and character options move the count, it stays
 * between 1 and 20 + the Initiative bonus, and there's no Press or reeling (p327).
 * @param {object} input
 * @param {number} input.count
 * @param {number[]} [input.modifiers=[]] The round's pending modifiers.
 * @param {number} [input.bonus=0]        The Initiative bonus, for the static ceiling.
 * @param {"fluid"|"static"} [input.mode="fluid"]
 * @returns {RoundEnd}
 */
export function endRound({ count, modifiers = [], bonus = 0, mode = "fluid" }) {
	const change = limitFluid(modifiers);
	if (mode === "static") {
		const next = staticCount(count + change, bonus);
		return { count: next, change: next - count, reeling: false, mustPress: false };
	}
	let next = count + change;
	const reeling = next <= REELING_AT;
	if (reeling) next = Math.max(next + REELING_RECOVERY, 1);
	return { count: next, change, reeling, mustPress: next >= PRESS_AT };
}

/**
 * A count held to the static variant's range (p327).
 * @param {number} count
 * @param {number} bonus
 * @returns {number}
 */
export function staticCount(count, bonus) {
	return Math.max(STATIC_FLOOR, Math.min(STATIC_CEILING + bonus, count));
}

/**
 * Whether a character may Press now, and the count it leaves (p360).
 * @param {object} input
 * @param {number} input.count
 * @param {boolean} [input.pressed=false] Already pressed this round.
 * @param {"fluid"|"static"} [input.mode="fluid"]
 * @returns {{allowed: boolean, count: number, reason: string|null}} `reason`: "static", "pressed" or "count".
 */
export function press({ count, pressed = false, mode = "fluid" }) {
	if (mode === "static") return { allowed: false, count, reason: "static" };
	if (pressed) return { allowed: false, count, reason: "pressed" };
	if (count < PRESS_MINIMUM) return { allowed: false, count, reason: "count" };
	return { allowed: true, count: count - PRESS_COST, reason: null };
}

/**
 * The count a Delay can reach: at most Initiative bonus + 10 steps down this
 * round, and never below 5 (p358).
 * @param {object} input
 * @param {number} input.count    The count now.
 * @param {number} input.bonus    The Initiative bonus.
 * @param {number} [input.delayed=0] Steps already delayed this round.
 * @returns {number}
 */
export function delayFloor({ count, bonus, delayed = 0 }) {
	const steps = Math.max(0, bonus + DELAY_ALLOWANCE - delayed);
	return Math.min(count, Math.max(DELAY_FLOOR, count - steps));
}

/**
 * Delay to a lower count (p358).
 * @param {object} input As for delayFloor, plus `to`.
 * @param {number} input.to
 * @returns {{allowed: boolean, count: number, steps: number}}
 */
export function delay({ count, bonus, delayed = 0, to }) {
	const floor = delayFloor({ count, bonus, delayed });
	const target = Math.trunc(to);
	if (!Number.isFinite(target) || target >= count || target < floor) return { allowed: false, count, steps: 0 };
	return { allowed: true, count: target, steps: count - target };
}

/**
 * A Ready action's trigger at a lower count drops the character's count to
 * it; a higher one leaves the count alone (p361).
 * @param {number} count
 * @param {number} triggerCount
 * @returns {number}
 */
export function readyCount(count, triggerCount) {
	return Math.min(count, triggerCount);
}

/**
 * Initiative order (p325): the higher count first, then the higher
 * Initiative bonus, then a d20 roll-off. Characters who delayed to the same
 * count act first among it, in the usual order (p358).
 * @param {{count: number|null, bonus?: number, rollOff?: number, delayed?: boolean}} a
 * @param {{count: number|null, bonus?: number, rollOff?: number, delayed?: boolean}} b
 * @returns {number} Negative when `a` acts first.
 */
export function compareInitiative(a, b) {
	const count = (entry) => (Number.isFinite(entry.count) ? entry.count : -Infinity);
	return (count(b) - count(a))
		|| (Number(Boolean(b.delayed)) - Number(Boolean(a.delayed)))
		|| ((b.bonus ?? 0) - (a.bonus ?? 0))
		|| ((b.rollOff ?? 0) - (a.rollOff ?? 0));
}
