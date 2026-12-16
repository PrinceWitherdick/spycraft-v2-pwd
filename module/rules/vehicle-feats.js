/**
 * Vehicles, mounts and chases in the feats and class abilities (M44): the Chase feats (p194–195), and the Hacker's,
 * Intruder's, Wheelman's, Con Artist's and Stuntman's abilities about vehicles and Dramatic Conflicts (p39, p41, p54,
 * p70, p83). Pure functions with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { movementOf } from "./vehicles.js";

/** The actor flag holding the vehicles a character has got the feel of this mission (It's All Relative, p83). */
export const FAMILIAR_FLAG = "familiar";

/** The vehicle flag holding a Wheelman's improvements, with whose they are (Soup Her Up, p54). */
export const SOUPED_FLAG = "soupedUp";

// ---------- What the character operates ----------

/**
 * What a character operates, as the `driving` condition reads it (module/rules/feat-conditions.js): the vehicle's
 * category, how it moves and whether it's moving, and when known whether the character picked it as familiar (Vehicle
 * Familiarity, p53; module/rules/drivers.js). A mount is a vehicle of the "mount" category. Null on foot.
 * @param {{vehicleType?: string, moving?: boolean}|null|undefined} vehicle The driven vehicle's system data.
 * @param {object} [options]
 * @param {boolean} [options.familiar] Left out when it isn't known.
 * @returns {{type: string, movement: string, moving: boolean, familiar?: boolean}|null}
 */
export function drivingFacts(vehicle, { familiar } = {}) {
	if (!vehicle) return null;
	const type = vehicle.vehicleType ?? "";
	return { type, movement: movementOf(type), moving: Boolean(vehicle.moving), ...(familiar === undefined ? {} : { familiar: Boolean(familiar) }) };
}

// ---------- Maneuvering Room (p194–195, p366) ----------

/** Maneuvering Room as some Chase feats let their holder treat it: tight as close, close as open. */
export const EASED_ROOM = Object.freeze({ tight: "close", close: "open" });

/**
 * A Maneuvering Room grade as an eased holder treats it (Dash, Lane Dancer, Mount Up, Wave Runner, Wind Rider).
 * Crowded and open stay as they are.
 * @param {string} room
 * @returns {string}
 */
export const easedRoom = (room) => EASED_ROOM[room] ?? room;

// ---------- The vehicle a character operates or rides in (p194) ----------

/**
 * What the feats of those aboard do to a vehicle: the driver's Damage save bonus (Demolition Derby's +2) plus the best
 * one anyone aboard gives (Duct Tape and Bubblegum: a vehicle benefits from 1 only), and the driver's cuts to the damage
 * it takes: points off each die of collision damage (Demolition Derby), and falling damage halved (Get Radical!). A
 * vehicle someone picked as familiar adds their Vehicle Familiarity bonus, wherever they are (p53).
 * @param {object|null|undefined} driver The driver's featEffects.
 * @param {(object|null|undefined)[]} [aboard] Everyone else's.
 * @param {object} [options]
 * @param {number} [options.familiar=0] The vehicle's Vehicle Familiarity bonus (module/rules/drivers.js familiarBonus).
 * @returns {{save: number, cuts: import("./hits.js").DamageCuts}}
 */
export function crewEffects(driver, aboard = [], { familiar = 0 } = {}) {
	const best = Math.max(0, ...[driver, ...aboard].filter(Boolean).map((effects) => Number(effects.aboardSave) || 0));
	return {
		save: (Number(driver?.drivenSave) || 0) + best + Math.max(0, Number(familiar) || 0),
		cuts: {
			collision: { perDie: Math.max(0, Number(driver?.drivenCollisionCut) || 0) },
			falling: { half: Boolean(driver?.drivenFallingHalf) }
		}
	};
}

/**
 * The conditions wounds bring a character on Death Ride (p194): at 0 wounds or below they stay conscious and alive,
 * until their wounds reach −Con, which kills them.
 * @param {string[]} conditions healthConditions' (module/rules/damage.js).
 * @param {number} wounds
 * @param {number} con The Constitution score.
 * @returns {string[]}
 */
export function rideOnConditions(conditions, wounds, con) {
	const kept = conditions.filter((id) => !["unconscious", "dying", "dead"].includes(id));
	return wounds <= -Math.max(0, con) && !kept.includes("destroyed") ? [...kept, "dead"] : kept;
}

// ---------- It's All Relative (p83) ----------

/** The full actions getting a feel for a vehicle takes. */
export const FAMILIAR_ACTIONS = 3;

/**
 * A penalty halved, rounded down: −6 becomes −3, −5 becomes −2 (It's All Relative's untrained Maneuver penalty).
 * @param {number} penalty
 * @returns {number}
 */
export const halvedPenalty = (penalty) => (penalty < 0 ? -Math.floor(-penalty / 2) : penalty);

/**
 * @typedef {object} Familiarity The full actions spent with one vehicle's controls this mission.
 * @property {string} vehicle Its UUID.
 * @property {string} mission The mission's count.
 * @property {number} count
 */

/**
 * The records after another full action with a vehicle's controls. Earlier missions' records are dropped.
 * @param {Familiarity[]} records
 * @param {string} vehicle
 * @param {string} mission
 * @returns {{records: Familiarity[], count: number}}
 */
export function familiarize(records, vehicle, mission) {
	const current = (records ?? []).filter((record) => record.mission === mission);
	const count = Math.min(FAMILIAR_ACTIONS, (current.find((record) => record.vehicle === vehicle)?.count ?? 0) + 1);
	return { records: [...current.filter((record) => record.vehicle !== vehicle), { vehicle, mission, count }], count };
}

/**
 * Whether a character has got the feel of a vehicle this mission.
 * @param {Familiarity[]} records
 * @param {string} vehicle
 * @param {string} mission
 * @returns {boolean}
 */
export const familiarWith = (records, vehicle, mission) => (records ?? [])
	.some((record) => record.vehicle === vehicle && record.mission === mission && record.count >= FAMILIAR_ACTIONS);

// ---------- Soup Her Up (p54) ----------

/** What an improvement may raise. */
export const SOUP_STATS = Object.freeze(["acceleration", "turning", "defense", "save", "top"]);

/**
 * Improvements as whole numbers, 0 or more, by statistic.
 * @param {object} [raw]
 * @returns {Record<string, number>}
 */
export const soupCounts = (raw = {}) => Object.fromEntries(SOUP_STATS.map((key) => [key, Math.max(0, Math.trunc(Number(raw?.[key]) || 0))]));

/**
 * @param {Record<string, number>} counts
 * @returns {number}
 */
export const soupTotal = (counts) => SOUP_STATS.reduce((sum, key) => sum + (counts?.[key] ?? 0), 0);

/** Minutes each improvement takes to make, or to change (p54). */
export const SOUP_MINUTES = 30;

/**
 * How long a Wheelman's work on a vehicle's improvements takes (p54; F-219): 30 minutes for each improvement made or
 * changed, not for those left as they were. One moved from a statistic to another is one change; one taken off is one.
 * @param {Record<string, number>} before The vehicle's improvements by this Wheelman until now.
 * @param {Record<string, number>} after
 * @returns {number} Minutes.
 */
export function soupMinutes(before, after) {
	let added = 0;
	let removed = 0;
	for (const key of SOUP_STATS) {
		const change = (after?.[key] ?? 0) - (before?.[key] ?? 0);
		if (change > 0) added += change;
		else removed -= change;
	}
	return Math.max(added, removed) * SOUP_MINUTES;
}

/**
 * What's wrong with one vehicle's improvements: more in all, with those on the character's other vehicles, than their
 * class level, or more on one statistic than half the vehicle's improvements (rounded down).
 * @param {Record<string, number>} counts
 * @param {object} limits
 * @param {number} limits.classLevel
 * @param {number} [limits.elsewhere=0] Improvements on the character's other vehicles.
 * @returns {("tooMany"|"lopsided")[]}
 */
export function soupProblems(counts, { classLevel, elsewhere = 0 }) {
	const total = soupTotal(counts);
	const problems = [];
	if (total + Math.max(0, elsewhere) > classLevel) problems.push("tooMany");
	if (SOUP_STATS.some((key) => (counts[key] ?? 0) > Math.floor(total / 2))) problems.push("lopsided");
	return problems;
}

/**
 * A vehicle's numbers with improvements: 1 a time to Acceleration, Turning, Defense and Damage save, and 1/10 of its
 * top MPH (rounded up) a time to top MPH.
 * @param {{acceleration: number|null, turning: number|null, defense: number|null, save: number|null, top: number|null}} vehicle
 * @param {Record<string, number>} counts
 * @returns {{acceleration: number|null, turning: number|null, defense: number|null, save: number|null, top: number|null}}
 */
export function soupedNumbers(vehicle, counts) {
	const plus = (value, by) => (Number.isFinite(value) ? value + (by ?? 0) : value);
	const top = vehicle.top;
	return {
		acceleration: plus(vehicle.acceleration, counts.acceleration),
		turning: plus(vehicle.turning, counts.turning),
		defense: plus(vehicle.defense, counts.defense),
		save: plus(vehicle.save, counts.save),
		top: Number.isFinite(top) ? top + Math.ceil(top / 10) * (counts.top ?? 0) : top
	};
}

// ---------- Strategies (p39, p70, p194–195) ----------

/**
 * A side's Strategies under a lock: "same" leaves only the one it chose last round, open whatever its requirements
 * (Ghost in the Machine); "different" rules that one out (Shortest Way to the Heart). A Strategy no longer among the
 * side's (after a Swap) locks nothing. A card the lock rules out is marked `barred` with the lock, so it can say why
 * (F-209).
 * @param {{strategy: {key: string}, met: boolean|null}[]} options
 * @param {"same"|"different"|null|undefined} lock
 * @param {string} [previous] The Strategy the side chose last round.
 * @returns {{strategy: {key: string}, met: boolean|null, barred?: string}[]}
 */
export function lockedOptions(options, lock, previous) {
	if (!lock || !previous || !options.some((option) => option.strategy.key === previous)) return options;
	if (lock === "same") return options.map((option) => (option.strategy.key === previous ? { ...option, met: true } : { ...option, met: false, barred: lock }));
	return options.map((option) => (option.strategy.key === previous ? { ...option, met: false, barred: lock } : option));
}

/**
 * Whether a side could choose a Strategy other than last round's (Shortest Way to the Heart may not be used otherwise).
 * @param {{strategy: {key: string}, met: boolean|null}[]} options
 * @param {string} previous
 * @returns {boolean}
 */
export const otherStrategyOpen = (options, previous) => options.some((option) => option.strategy.key !== previous && option.met !== false);

/**
 * The penalty a called Strategy gives (Driving Instincts): the caller's Chase feats when the call was right.
 * @param {{strategy: string, value: number}|null|undefined} call
 * @param {string} chosen The Strategy revealed.
 * @returns {number} 0 or less.
 */
export const calledPenalty = (call, chosen) => (call?.strategy && call.strategy === chosen ? -Math.max(0, Number(call.value) || 0) : 0);

/** What Photo Finish takes off every chase participant's Acceleration and Turning (p195). */
export const PHOTO_FINISH = 2;

/**
 * A side's chase ratings after a Photo Finish.
 * @param {{acceleration: number|null, turning: number|null}} stats
 * @returns {object}
 */
export const photoFinished = (stats) => ({
	...stats,
	acceleration: Number.isFinite(stats?.acceleration) ? stats.acceleration - PHOTO_FINISH : stats?.acceleration ?? null,
	turning: Number.isFinite(stats?.turning) ? stats.turning - PHOTO_FINISH : stats?.turning ?? null
});

/**
 * Whether a chase's Prey who won the round got away (The Great Escape, p41): they won by at least the margin.
 * @param {number} margin
 * @param {number|undefined} needed The `preyEscape` effect's.
 * @returns {boolean}
 */
export const greatEscape = (margin, needed) => Number.isFinite(needed) && margin >= needed;
