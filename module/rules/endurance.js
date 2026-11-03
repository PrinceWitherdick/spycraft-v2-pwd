import { ATTRIBUTES } from "../config.js";
import { permanentLoss, temporaryLoss } from "./attribute-damage.js";
import { CONDITIONS } from "./conditions.js";
import { healthConditions, woundConditions } from "./damage.js";

/**
 * M73: rage, fatigue and pushing through. What follows a rage or a Mental Leap (p81, p185–186), Guts' Table of Ouch and
 * return (p176), the checks that shrug off fatigue, attribute damage and stress (Hard-Wired, Tunnel Vision; p39,
 * p82), and the toll a Death Ride puts off (p194). Pure rules; the Foundry side is module/actions/endurance.js.
 */

/**
 * What a status set by an action leaves when it ends, and how many rounds of it each round held gives: a berserker
 * rage's exhaustion, a minute for each round enraged (p185), or fatigue with Berserker Supremacy (p186); Mental
 * Leap's exhaustion, twice the rounds it lasted (p81).
 * @typedef {{status: "exhausted"|"fatigued", per: number}} Aftermath
 */

/** The statuses an aftermath may leave. */
export const AFTERMATH_STATUSES = Object.freeze(["exhausted", "fatigued"]);

/**
 * Whether an action's `after` field is a valid Aftermath.
 * @param {unknown} after
 * @returns {boolean}
 */
export const validAftermath = (after) => Boolean(after) && AFTERMATH_STATUSES.includes(after.status)
	&& Number.isInteger(after.per) && after.per > 0;

/**
 * How many rounds a status was held, from where it started to now: by the combat's rounds when it started in the
 * combat still running, else by the clock. A status that ends in the round it began was held 1.
 * @param {object} input
 * @param {{round?: number|null, time?: number|null, combat?: string|null}|null} input.start The effect's start.
 * @param {{id: string, round: number}|null} [input.combat] The combat running now, if any.
 * @param {number} input.worldTime The clock now, in seconds.
 * @param {number} [input.roundTime=6] Seconds in a round.
 * @returns {number}
 */
export function roundsHeld({ start, combat = null, worldTime, roundTime = 6 }) {
	if (combat && start?.combat === combat.id && Number.isFinite(start.round)) return Math.max(1, combat.round - start.round);
	const seconds = Math.max(0, (Number(worldTime) || 0) - (Number(start?.time) || 0));
	return Math.max(1, Math.round(seconds / Math.max(1, roundTime)));
}

/**
 * The rounds an aftermath lasts, for the rounds its status was held.
 * @param {Aftermath} after
 * @param {number} held
 * @returns {number}
 */
export const aftermathRounds = (after, held) => Math.max(1, Math.trunc(held)) * after.per;

/* -------------------------------------------- */
/*  Fatigue, attribute damage and stress          */
/* -------------------------------------------- */

/**
 * What fatigue and attribute damage take off each score (p19, p343), to add back for a roll that ignores them
 * (Hard-Wired's checks, Tunnel Vision's attacks; p39, p82). Exhaustion, injuries and the rest still count.
 * @param {import("./conditions.js").ConditionModifiers} conditions
 * @param {Record<string, {temporary?: number, permanent?: number}>} [damage] The attribute damage held.
 * @param {object} [options]
 * @param {boolean} [options.shrugFatigue=false] Guts has taken fatigue's numbers off already (p176).
 * @returns {{temporary: Record<string, number>, permanent: Record<string, number>}} Points to add back: `permanent`
 *   off the lasting score, `temporary` off the rest.
 */
export function strainOf(conditions, damage = {}, { shrugFatigue = false } = {}) {
	const fatigued = !shrugFatigue && conditions?.active?.includes("fatigued") ? CONDITIONS.fatigued.effects.attributes : {};
	const lost = temporaryLoss(damage);
	const lasting = permanentLoss(damage);
	return {
		temporary: Object.fromEntries(ATTRIBUTES.map((key) => [key, (lost[key] ?? 0) - (fatigued[key] ?? 0)])),
		permanent: Object.fromEntries(ATTRIBUTES.map((key) => [key, lasting[key] ?? 0]))
	};
}

/* -------------------------------------------- */
/*  Guts (p176)                                  */
/* -------------------------------------------- */

/**
 * The Table of Ouch roll (p332): 1d20 + the damage, or with Guts 1d10 + the damage.
 * @param {number} injury The damage that sends the character there.
 * @param {number} [die=20]
 * @returns {string}
 */
export const ouchFormula = (injury, die = 20) => `1d${[10, 20].includes(die) ? die : 20} + ${Math.trunc(Number(injury) || 0)}`;

/** When a dead character with Guts returns under revolving door: rounds after the next dramatic scene starts. */
export const GUTS_RETURN = "2d10";

/**
 * The clock time a Guts return comes due.
 * @param {number} worldTime The clock as the dramatic scene starts.
 * @param {number} rounds Rolled on GUTS_RETURN.
 * @param {number} [roundTime=6]
 * @returns {number}
 */
export const returnTime = (worldTime, rounds, roundTime = 6) => (Number(worldTime) || 0) + Math.max(0, rounds) * Math.max(1, roundTime);

/* -------------------------------------------- */
/*  Death Ride (p194)                            */
/* -------------------------------------------- */

/**
 * The toll a Death Ride put off, once the vehicle or mount stops or is destroyed or killed: the conditions the wounds
 * bring as usual (unconscious, dying, dead or destroyed), which the ride kept away. Must Complete the Mission still keeps
 * the driver conscious (p69; module/rules/damage.js woundConditions).
 * @param {object} input As healthConditions takes it (module/rules/damage.js).
 * @param {Iterable<string>} held The statuses the character holds.
 * @param {{consciousAtZero?: boolean}} [options] The driver's feat effects.
 * @returns {string[]} What's to be added; empty when the wounds bring nothing worse than what's held.
 */
export function deathRideToll(input, held, { consciousAtZero = false } = {}) {
	const have = new Set(held ?? []);
	const worst = woundConditions(healthConditions(input), { held: have, consciousAtZero }).filter((id) => ["unconscious", "dying", "dead", "destroyed"].includes(id));
	return worst.filter((id) => !have.has(id));
}
