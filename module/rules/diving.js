/**
 * Depth (p351–352; M115): pressure damage at 100 ft. or deeper, euphoria after a long dive below 50 ft., and the bends
 * after a long dive below 100 ft. A dive is kept as `{depth, since, deepest, pressure}`: the depth now (ft.), when the
 * dive began (world time, seconds), the deepest it has gone, and the pressure saves since the diver last rose past
 * 60 ft. Pure functions with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { TIME_UNITS } from "./time.js";

/**
 * The numbers (p351–352):
 * - `pressure`: at `from` ft. or deeper, a Fortitude save each minute at DC 15 + 1 per earlier save, the count
 *   starting over once the diver rises past `resetAbove` ft.; failing, 1d6 subdual + 1d6 per 50 ft. submerged;
 * - `euphoria`: after more than an hour underwater, a diver who has gone below 50 ft. takes −4 with Int- and Wis-based
 *   skill checks for 30 minutes per 50 ft. submerged;
 * - `bends`: after more than an hour underwater, a diver who has gone below 100 ft. must take 30 minutes per 50 ft.
 *   submerged to surface; rising faster leaves them stunned, taking 1d6 lethal a round until decompressed in a
 *   pressure tank over as long.
 */
export const DEPTH = Object.freeze({
	pressure: Object.freeze({ from: 100, resetAbove: 60, dc: 15, every: TIME_UNITS.minute, per: 50 }),
	euphoria: Object.freeze({ below: 50, after: TIME_UNITS.hour, penalty: -4, per: 50, lasts: 30 * TIME_UNITS.minute }),
	bends: Object.freeze({ below: 100, after: TIME_UNITS.hour, per: 50, takes: 30 * TIME_UNITS.minute, damage: "1d6" })
});

/**
 * @typedef {object} Dive
 * @property {number} depth   Feet below the surface now.
 * @property {number} since   World time the dive began.
 * @property {number} deepest The deepest it has gone, in feet.
 * @property {{since: number|null, saves: number, counted: number}|null} pressure The pressure saves: when the diver last
 *   came down to 100 ft. (null while above it), the saves made since they were last above 60 ft., and those made since
 *   `since`; null above 60 ft.
 * @property {boolean} [euphoric] Euphoria has come on this dive.
 */

/** @param {unknown} feet @returns {number} Whole feet, 0 or more. */
const feetOf = (feet) => Math.max(0, Math.trunc(Number(feet) || 0));

/**
 * A dive starting, or going on at a new depth at a moment. The pressure saves' count keeps going while the diver stays
 * below 60 ft., and starts over (with the first save a minute after reaching 100 ft.) once they rise past it.
 * @param {Dive|null} dive The dive so far, or null for a new one.
 * @param {number} depth
 * @param {number} now
 * @returns {Dive}
 */
export function diveAt(dive, depth, now) {
	const feet = feetOf(depth);
	const base = dive ?? { depth: 0, since: now, deepest: 0, pressure: null };
	let pressure = base.pressure ?? null;
	if (feet < DEPTH.pressure.resetAbove) pressure = null;
	// Back down to 100 ft., the minutes count afresh but the DC keeps climbing from the saves already made.
	else if (feet >= DEPTH.pressure.from && pressure?.since == null) pressure = { since: now, saves: pressure?.saves ?? 0, counted: 0 };
	else if (feet < DEPTH.pressure.from && pressure) pressure = { ...pressure, since: null, counted: 0 };
	return { ...base, depth: feet, deepest: Math.max(base.deepest ?? 0, feet), pressure };
}

/**
 * The pressure saves come due by now (p352): one each minute at 100 ft. or deeper.
 * @param {Dive} dive
 * @param {number} now
 * @returns {{dc: number, damage: string, at: number}[]} Oldest first.
 */
export function pressureSavesDue(dive, now) {
	const pressure = dive?.pressure;
	if (!pressure || pressure.since == null || feetOf(dive.depth) < DEPTH.pressure.from) return [];
	const minutes = Math.floor(Math.max(0, now - pressure.since) / DEPTH.pressure.every);
	const due = [];
	const counted = pressure.counted ?? 0;
	for (let made = counted; made < minutes; made++) {
		due.push({ dc: DEPTH.pressure.dc + (pressure.saves ?? 0) + made - counted, damage: pressureDamage(dive.depth), at: pressure.since + (made + 1) * DEPTH.pressure.every });
	}
	return due;
}

/**
 * A failed pressure save's subdual (p352): 1d6, +1d6 per 50 ft. submerged.
 * @param {number} depth
 * @returns {string} A roll formula.
 */
export const pressureDamage = (depth) => `${1 + Math.floor(feetOf(depth) / DEPTH.pressure.per)}d6`;

/**
 * Whether euphoria comes on now (p352): an hour or more underwater, after going below 50 ft.
 * @param {Dive} dive
 * @param {number} now
 * @returns {boolean}
 */
export const euphoriaDue = (dive, now) => Boolean(dive) && !dive.euphoric && feetOf(dive.deepest) > DEPTH.euphoria.below
	&& now - dive.since > DEPTH.euphoria.after;

/**
 * How long euphoria lasts (p352): 30 minutes per 50 ft. submerged, at the deepest.
 * @param {number} deepest
 * @returns {number} Seconds.
 */
export const euphoriaSeconds = (deepest) => Math.floor(feetOf(deepest) / DEPTH.euphoria.per) * DEPTH.euphoria.lasts;

/**
 * How long a diver must take to surface without the bends (p351), or 0 when they may come up as they like: an hour or
 * more underwater after going below 100 ft. calls for 30 minutes per 50 ft. submerged, at the deepest.
 * @param {Dive} dive
 * @param {number} now
 * @returns {number} Seconds.
 */
export function ascentSeconds(dive, now) {
	if (!dive || feetOf(dive.deepest) <= DEPTH.bends.below || now - dive.since <= DEPTH.bends.after) return 0;
	return Math.floor(feetOf(dive.deepest) / DEPTH.bends.per) * DEPTH.bends.takes;
}

/**
 * Whether what a diver wears shields them from the dive's depth (p286; M148): a diving hardsuit lets its wearer ignore
 * every effect of depth down to 2,000 ft., so pressure, euphoria and the bends pass them by while the dive has gone no
 * deeper than that.
 * @param {Dive|null} dive
 * @param {number|null|undefined} limit The feet the worn gear holds out to (`depthImmune`), or none.
 * @returns {boolean}
 */
export const depthShielded = (dive, limit) => Boolean(dive) && Number(limit) > 0
	&& Math.max(feetOf(dive.depth), feetOf(dive.deepest)) <= Number(limit);

/**
 * Whether an ascent brings on the bends (p351): it took less time than the dive calls for.
 * @param {Dive} dive
 * @param {number} now When the ascent began.
 * @param {number} seconds How long it took.
 * @returns {boolean}
 */
export const bendsFrom = (dive, now, seconds) => Math.max(0, Number(seconds) || 0) < ascentSeconds(dive, now);
