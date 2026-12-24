/**
 * Concentration (p103, p149): a check with the Concentration tag holds its
 * maker flat-footed for its whole time, and losing 5 or more vitality or any
 * wounds interrupts it. A Resolve/Concentration check (Table 2.37) then
 * decides whether the work goes on. Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */
import { CHECK_DAY_HOURS, CHECK_UNIT_SECONDS } from "./check-time.js";
import { TIME_UNITS } from "./time.js";

/** Losing this much vitality, or any wounds, interrupts a Concentration check (p103). */
export const INTERRUPTION = Object.freeze({ vitality: 5, wounds: 1 });

/**
 * Whether damage interrupts a Concentration check (p103).
 * @param {{vitality: number, wounds: number}} lost
 * @returns {boolean}
 */
export const interrupts = (lost) => (lost?.vitality ?? 0) >= INTERRUPTION.vitality || (lost?.wounds ?? 0) >= INTERRUPTION.wounds;

/**
 * Checks that hold the character they're made on to the Concentration rules along with their maker: Medicine/Therapy
 * needs its target to concentrate as well (p145), so for the session the patient too is flat-footed, may make no other
 * Concentration check, and is interrupted by 5 vitality or any wounds lost (p103).
 */
export const SHARED_CONCENTRATION = Object.freeze(["medicine.therapy"]);

/**
 * Whether a check's target must concentrate too (SHARED_CONCENTRATION).
 * @param {string} skill
 * @param {string|null|undefined} check
 * @returns {boolean}
 */
export const sharesConcentration = (skill, check) => SHARED_CONCENTRATION.includes(`${skill}.${check}`);

/**
 * Whether a character can give such a check their attention (p103, p145): not while unable to act, nor while
 * concentrating on something else, since no one makes more than one Concentration check at a time.
 * @param {{noActions?: boolean, concentrating?: boolean}} state
 * @returns {{allowed: boolean, reason: "noActions"|"busy"|null}}
 */
export function canShareConcentration({ noActions = false, concentrating = false } = {}) {
	if (noActions) return { allowed: false, reason: "noActions" };
	if (concentrating) return { allowed: false, reason: "busy" };
	return { allowed: true, reason: null };
}

/**
 * Table 2.37's combat conditions (p149): the DC and error range each adds. "Several DC and error range modifiers may
 * apply", so they add up, one row from each family (CONCENTRATION_CONDITION_FAMILIES; M141).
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
 * The conditions that can't stack with each other, so one row of each counts (p149; M141): shaken is one condition at
 * one level, and exhausted supersedes fatigued. Bleeding and drunk are rows of their own.
 */
export const CONCENTRATION_CONDITION_FAMILIES = Object.freeze({
	bleeding: Object.freeze(["bleeding"]),
	drunk: Object.freeze(["drunk"]),
	shaken: Object.freeze(["shaken1", "shaken2", "shaken3", "shaken4"]),
	fatigue: Object.freeze(["fatigued", "exhausted"])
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

/**
 * Table 2.37's three kinds of situation, one row of each (p149; M141): motion or weather, shouting within 20 ft., and a
 * nearby blast or fire.
 */
export const CONCENTRATION_SITUATION_KINDS = Object.freeze({
	motion: Object.freeze(["mild", "moderate", "extreme", "violent"]),
	shouting: Object.freeze(["oneShouting", "crowdShouting"]),
	blast: Object.freeze(["minorBlast", "moderateBlast", "majorBlast"])
});

/**
 * The Motion/Weather row a scene's weather reads as (Table 2.37, p149; M141), where the table's examples name it:
 * moderate rain is mild, heavy rain moderate, a storm extreme, a hurricane or tornado violent. Other weather leaves it
 * to the GC.
 * @param {Partial<Record<string, string>>} [weather] sceneWeather's groups and levels.
 * @returns {"none"|"mild"|"moderate"|"extreme"|"violent"}
 */
export function weatherDistraction(weather = {}) {
	const rows = [];
	if (weather.precipitation === "moderate") rows.push("mild");
	if (weather.precipitation === "heavy") rows.push("moderate");
	if (weather.storm) rows.push(weather.storm === "hurricane" ? "violent" : "extreme");
	if (weather.wind === "tornado") rows.push("violent");
	const order = CONCENTRATION_SITUATION_KINDS.motion;
	return rows.sort((a, b) => order.indexOf(b) - order.indexOf(a))[0] ?? "none";
}

/** A Concentration check is DC 10, +5 for each consecutive round interrupted before (p149). */
export const CONCENTRATION_DC = Object.freeze({ base: 10, perRound: 5 });

/** A Concentration error adds 2 to the error range of later ones, until a success or the scene's end (p149). */
export const CONCENTRATION_ERROR_GROWTH = 2;

/**
 * The worst row held of each family (or kind), by DC.
 * @param {Readonly<Record<string, readonly string[]>>} families
 * @param {Set<string>} keys
 * @param {Readonly<Record<string, {dc: number, error: number}>>} rows
 * @returns {{dc: number, error: number}[]}
 */
const worstOfEach = (families, keys, rows) => Object.values(families).map((family) => family.filter((key) => keys.has(key)).map((key) => rows[key])
	.reduce((best, row) => (row.dc > best.dc ? row : best), { dc: 0, error: 0 }));

/**
 * A Concentration check's DC and error range increase (p149, Table 2.37): 10, +5 per consecutive round interrupted
 * before this one, +1 per point of damage in the last minute, and the table's modifiers, which add up (M141): the worst
 * row held of each condition family (bleeding, drunk, shaken, fatigued or exhausted), and one row of each kind of
 * situation the GC names (motion or weather, shouting, a blast or fire).
 * @param {object} input
 * @param {number} [input.rounds=0]   Consecutive rounds interrupted before this one.
 * @param {number} [input.damage=0]   Damage suffered in the last minute.
 * @param {Iterable<string>} [input.statuses]
 * @param {Iterable<string>|string} [input.situations] Keys of CONCENTRATION_SITUATIONS; the worst of each kind counts.
 * @returns {{dc: number, error: number}}
 */
export function concentrationDc({ rounds = 0, damage = 0, statuses = [], situations = [] }) {
	const parts = [
		...worstOfEach(CONCENTRATION_CONDITION_FAMILIES, new Set(statuses), CONCENTRATION_CONDITIONS),
		...worstOfEach(CONCENTRATION_SITUATION_KINDS, new Set([situations].flat()), CONCENTRATION_SITUATIONS)
	];
	const sum = (name) => parts.reduce((total, row) => total + row[name], 0);
	return {
		dc: CONCENTRATION_DC.base + CONCENTRATION_DC.perRound * Math.max(0, rounds) + Math.max(0, damage) + sum("dc"),
		error: sum("error")
	};
}

/** The longest a character is held to a long check in a day: its 8 hours (p103, p104). */
export const CONCENTRATION_SITTING = CHECK_DAY_HOURS * TIME_UNITS.hour;

/**
 * How long a check with the Concentration tag holds its maker (p103): "the entire time required to make the check".
 *
 * - A check that takes one action (a free, half or full action: a round or less) is over as it's made, so nothing
 *   stands after it.
 * - A time the GC sets (one that varies, or none listed) has no end the table can give: `open`.
 * - In a fight, a time told in actions or minutes is counted in rounds, a minute being 10 (p149's example).
 * - Any other time is measured on the game clock, in a fight or out of one, so it carries from one into the other. A
 *   check of more than 8 hours holds its maker for a day's 8 hours of it (p103's last bullet); `left` is what remains
 *   for later days.
 * @param {{count: number|null, unit: string}|null|undefined} time The check's time (Table 2.9, or the card's own).
 * @param {{fight?: boolean}} [options] Whether its maker is in a started fight.
 * @returns {{kind: "rounds", rounds: number}|{kind: "clock", seconds: number, left: number}|{kind: "open"}|null} Null
 *   for a check that holds no one.
 */
export function concentrationSpan(time, { fight = false } = {}) {
	if (!time || time.count == null || !(time.unit in CHECK_UNIT_SECONDS)) return { kind: "open" };
	const seconds = time.count * CHECK_UNIT_SECONDS[time.unit];
	if (seconds <= TIME_UNITS.round) return null;
	if (fight && seconds < TIME_UNITS.hour) return { kind: "rounds", rounds: Math.ceil(seconds / TIME_UNITS.round) };
	const held = Math.min(seconds, CONCENTRATION_SITTING);
	return { kind: "clock", seconds: held, left: seconds - held };
}

/**
 * Whether work begun one way ends with the fight it's in: only work held to that fight, in rounds or with no end
 * set. Work measured on the clock goes on past the fight's end, as it came into it; nothing on p103 ends it there.
 * @param {{clock?: boolean}|null|undefined} record The status's record.
 * @returns {boolean}
 */
export const endsWithFight = (record) => !record?.clock;

/**
 * The round an interruption falls in, for counting consecutive ones (p149): the fight's round, or outside a fight the
 * round of the game clock, 6 seconds each.
 * @param {{fight?: string|null, round?: number|null, worldTime?: number}} now
 * @returns {{fight: string|null, round: number|null}}
 */
export function interruptionRound({ fight = null, round = null, worldTime = 0 } = {}) {
	if (fight) return { fight, round };
	return { fight: null, round: Math.floor((Number(worldTime) || 0) / TIME_UNITS.round) };
}

/** Whether two interruptions' rounds are counted on the same scale: the same fight, or the clock for both. */
const sameCount = (last, at) => (last.fight ?? null) === (at.fight ?? null) && last.round != null && at.round != null;

/**
 * How many consecutive rounds of interruption came before this one (p149): a second interruption in the same round
 * adds none, one in the round after adds 1, and a round's pause (or a change between the fight's rounds and the
 * clock's) starts the count again.
 * @param {{fight?: string|null, round: number|null, count: number}|null|undefined} last The interruption before.
 * @param {{fight: string|null, round: number|null}} at This one's round (interruptionRound).
 * @returns {number}
 */
export function interruptionCount(last, at) {
	if (!last || !sameCount(last, at)) return 0;
	if (last.round === at.round) return last.count ?? 0;
	return last.round === at.round - 1 ? (last.count ?? 0) + 1 : 0;
}

/**
 * Whether an interruption costs the work a round (p103): the round of an interruption doesn't count toward the
 * check's time, so each round interrupted makes it a round longer (p149's example: 10 rounds, then 11, then 12). A
 * second interruption in one round costs no more.
 * @param {{fight?: string|null, round: number|null}|null|undefined} last
 * @param {{fight: string|null, round: number|null}} at
 * @returns {boolean}
 */
export const interruptionCostsRound = (last, at) => !(last && sameCount(last, at) && last.round === at.round);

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
