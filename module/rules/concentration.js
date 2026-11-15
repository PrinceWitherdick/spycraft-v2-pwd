/**
 * Concentration (p103, p149): a check with the Concentration tag holds its
 * maker flat-footed for its whole time, and losing 5 or more vitality or any
 * wounds interrupts it. A Resolve/Concentration check (Table 2.37) then
 * decides whether the work goes on. Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/** Losing this much vitality, or any wounds, interrupts a Concentration check (p103). */
export const INTERRUPTION = Object.freeze({ vitality: 5, wounds: 1 });

/**
 * Whether damage interrupts a Concentration check (p103).
 * @param {{vitality: number, wounds: number}} lost
 * @returns {boolean}
 */
export const interrupts = (lost) => (lost?.vitality ?? 0) >= INTERRUPTION.vitality || (lost?.wounds ?? 0) >= INTERRUPTION.wounds;

/**
 * Table 2.37's combat conditions (p149): the DC and error range each adds.
 * Only the worst one held counts.
 */
export const CONCENTRATION_CONDITIONS = Object.freeze({
	bleeding: { dc: 5, error: 0 },
	drunk: { dc: 5, error: 0 },
	shaken1: { dc: 5, error: 0 },
	fatigued: { dc: 10, error: 1 },
	shaken2: { dc: 10, error: 1 },
	exhausted: { dc: 15, error: 2 },
	shaken3: { dc: 15, error: 2 },
	shaken4: { dc: 20, error: 3 }
});

/**
 * Table 2.37's motion, weather and distractions (p149), for the GC to pick:
 * mild, moderate, extreme and violent each add 5, 10, 15 or 20 to the DC and
 * 0, 1, 2 or 3 to the error range; shouting within 20 ft. and nearby blasts
 * and fires likewise.
 */
export const CONCENTRATION_SITUATIONS = Object.freeze({
	none: { dc: 0, error: 0 },
	mild: { dc: 5, error: 0 },
	moderate: { dc: 10, error: 1 },
	extreme: { dc: 15, error: 2 },
	violent: { dc: 20, error: 3 },
	oneShouting: { dc: 5, error: 0 },
	crowdShouting: { dc: 10, error: 1 },
	minorBlast: { dc: 5, error: 0 },
	moderateBlast: { dc: 10, error: 1 },
	majorBlast: { dc: 20, error: 3 }
});

/** A Concentration check is DC 10, +5 for each consecutive round interrupted before (p149). */
export const CONCENTRATION_DC = Object.freeze({ base: 10, perRound: 5 });

/** A Concentration error adds 2 to the error range of later ones, until a success or the scene's end (p149). */
export const CONCENTRATION_ERROR_GROWTH = 2;

/**
 * A Concentration check's DC and error range increase (p149, Table 2.37): 10,
 * +5 per consecutive round interrupted before this one, +1 per point of
 * damage in the last minute, and the worst combat condition held, plus the
 * situation the GC names.
 * @param {object} input
 * @param {number} [input.rounds=0]   Consecutive rounds interrupted before this one.
 * @param {number} [input.damage=0]   Damage suffered in the last minute.
 * @param {Iterable<string>} [input.statuses]
 * @param {string} [input.situation="none"] A key of CONCENTRATION_SITUATIONS.
 * @returns {{dc: number, error: number}}
 */
export function concentrationDc({ rounds = 0, damage = 0, statuses = [], situation = "none" }) {
	const held = [...statuses].map((id) => CONCENTRATION_CONDITIONS[id]).filter(Boolean);
	const worst = held.reduce((best, row) => (row.dc > best.dc ? row : best), { dc: 0, error: 0 });
	const extra = CONCENTRATION_SITUATIONS[situation] ?? CONCENTRATION_SITUATIONS.none;
	return {
		dc: CONCENTRATION_DC.base + CONCENTRATION_DC.perRound * Math.max(0, rounds) + Math.max(0, damage) + worst.dc + extra.dc,
		error: worst.error + extra.error
	};
}

/**
 * How many rounds a check with the Concentration tag holds its maker (p103),
 * from its time: a minute is 10 rounds; a single action ends within its round.
 * @param {{count: number|null, unit: string}|null} time
 * @returns {number|null} Rounds, 0 for none, null when the time varies or runs past a fight.
 */
export function concentrationRounds(time) {
	if (!time || time.count == null) return null;
	if (["free", "half", "full"].includes(time.unit)) return 0;
	if (time.unit === "minute") return time.count * 10;
	return null;
}

/**
 * Whether a check takes a full round or more, so that another may be made alongside it by multi-tasking (p100; M116):
 * a full action or longer, or a time that varies (the GC's to judge).
 * @param {{count: number|null, unit: string}|null|undefined} time A Table 2.9 row's time.
 * @returns {boolean}
 */
export function multitaskLong(time) {
	if (!time) return true;
	return !["free", "half"].includes(time.unit);
}

/**
 * The damage counted from a list of recent hits: what fell in the last
 * minute, or only the latest after a threat put blinders on (p149).
 * @param {{time: number, amount: number}[]} hits Oldest first.
 * @param {number} now World time.
 * @param {boolean} [latestOnly=false]
 * @returns {number}
 */
export function recentDamage(hits, now, latestOnly = false) {
	const recent = (hits ?? []).filter((hit) => now - hit.time <= 60);
	if (latestOnly) return recent.at(-1)?.amount ?? 0;
	return recent.reduce((sum, hit) => sum + hit.amount, 0);
}
