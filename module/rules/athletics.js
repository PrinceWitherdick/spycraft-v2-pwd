/**
 * What Athletics and Acrobatics checks of the body do (p108–119): Bind's
 * knots and the Escape checks against them (Table 2.20), the Speed Push,
 * Power Lifting and Forced March boosts with the subdual they cost (Table
 * 2.21), Jump distances (Table 2.11) and overland travel rates (Table 2.22).
 * Pure functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 */

import { succeeded } from "./check-card.js";
import { TIME_UNITS } from "./contagions.js";
import { wholeNumber } from "./modifiers.js";

/* -------------------------------------------- */
/*  Bind and Escape (p115–116)                   */
/* -------------------------------------------- */

/** A Bind result + 10 is the DC to escape the knots (p115). */
export const BIND_DC_BONUS = 10;

/** A critical success's knot adds 2 to the error range of every Escape check against it (p115). */
export const EXPERT_KNOT_ERROR = 2;

/** What a Bind may tie, and the status each gives (p115). */
export const BINDINGS = Object.freeze({ blindfold: "blinded", gag: "mute", hands: "entangled", handsAndFeet: "bound" });

/**
 * The binding a Bind check leaves (p115). Its result + 10 is the Escape DC;
 * a critical success's expert knot adds 2 to each Escape check's error range.
 * On an error the target only looks bound, and a critical failure also blinds
 * the binder to their escape.
 * @param {string} tier resultTier's (module/rules/medicine.js).
 * @param {number} result
 * @returns {{dc: number, error: number, loose: boolean, unwatched: boolean}}
 */
export function bindingFrom(tier, result) {
	return {
		dc: result + BIND_DC_BONUS,
		error: tier === "criticalSuccess" ? EXPERT_KNOT_ERROR : 0,
		loose: tier === "error" || tier === "criticalFailure",
		unwatched: tier === "criticalFailure"
	};
}

/**
 * Table 2.20: Escape Checks (p116). Each restraint's time (in rounds, or a
 * full action for a net), its DC (a Bind's knots use the Bind result + 10)
 * and its error range increase. A starred time loses a round per point the
 * result beat the DC by, to at least 1.
 */
export const RESTRAINTS = Object.freeze({
	knots: { rounds: 10, dc: null, error: 0, shortens: true },
	net: { rounds: 0, dc: 20, error: 1, shortens: false },
	zipTies: { rounds: 5, dc: 25, error: 2, shortens: true },
	handcuffs: { rounds: 10, dc: 30, error: 2, shortens: true }
});

/** An Escape error adds 2 to the error range against the same restraint until the scene ends or an escape (p116). */
export const ESCAPE_ERROR_GROWTH = 2;

/**
 * How long an Escape takes (p116): the restraint's time less a round per
 * point the result beat the DC by (at least 1 round), half that on a threat
 * (rounded up, at least a half action), and a free action on a critical
 * success. A net takes a full action.
 * @param {string} restraint A key of RESTRAINTS.
 * @param {string} tier
 * @param {number} margin Result − DC.
 * @returns {{count: number, unit: "round"|"full"|"half"|"free"}|null} Null when the escape failed.
 */
export function escapeTime(restraint, tier, margin) {
	if (!succeeded(tier)) return null;
	if (tier === "criticalSuccess") return { count: 1, unit: "free" };
	const row = RESTRAINTS[restraint] ?? RESTRAINTS.knots;
	if (!row.rounds) return tier === "threat" ? { count: 1, unit: "half" } : { count: 1, unit: "full" };
	const rounds = row.shortens ? Math.max(1, row.rounds - Math.max(0, margin)) : row.rounds;
	return tier === "threat" ? { count: Math.max(1, Math.ceil(rounds / 2)), unit: "round" } : { count: rounds, unit: "round" };
}

/* -------------------------------------------- */
/*  Speed Push, Power Lifting, Forced March      */
/* -------------------------------------------- */

/** The three checks that push the body for a while (p116–119), each against DC 20. */
export const EXERTION_DC = 20;

/** Past the DC, each 10 the result reaches (counting no more than 50) buys one more step or one more period. */
export const EXERTION_PICK = Object.freeze({ per: 10, maxResult: 50 });

/**
 * Each boost: what it raises, its base and critical base, the step each
 * pick adds, the period it lasts and the subdual it costs at the end of each
 * one (1d6 per step, 1d4 on a threat).
 */
export const EXERTION = Object.freeze({
	speedPush: { stat: "speed", base: 5, criticalBase: 10, step: 5, unit: "minute", page: 119 },
	powerLifting: { stat: "strength", base: 2, criticalBase: 4, step: 2, unit: "minute", page: 118 },
	forcedMarch: { stat: "overland", base: 5, criticalBase: 10, step: 5, unit: "hour", page: 116 }
});

/**
 * How many extra picks a boost's result buys (p116–119): one per 10 past
 * the DC, counting no result above 50.
 * @param {number} result
 * @param {number} dc
 * @returns {number}
 */
export const exertionPicks = (result, dc) => Math.max(0, Math.floor((Math.min(result, EXERTION_PICK.maxResult) - dc) / EXERTION_PICK.per));

/**
 * @typedef {object} ExertionBoost
 * @property {string} kind      A key of EXERTION.
 * @property {number} amount    Feet of Speed or overland Speed, or points of encumbrance Strength.
 * @property {number} periods   Minutes or hours it lasts.
 * @property {number} dice      Subdual dice at the end of each period.
 * @property {string} die       "d6", or "d4" on a threat.
 */

/**
 * The boost a Speed Push, Power Lifting or Forced March check gives
 * (p116–119), or the damage a failure brings. Success gives the base boost
 * for 1 period; each extra pick adds a step (the `steps` the roller puts
 * there) or a period. A threat makes each period's subdual 1d4s; a critical
 * success raises the base, which then costs no subdual. An error deals 1d6
 * subdual with no boost, a critical failure 1d6 subdual and 1d6 lethal.
 * @param {string} kind A key of EXERTION.
 * @param {string} tier
 * @param {object} input
 * @param {number} input.result
 * @param {number} input.dc
 * @param {number} [input.steps=0] Picks spent on more boost; the rest go to time.
 * @returns {{boost?: ExertionBoost, harm?: Record<string, string>}}
 */
export function exertionEffect(kind, tier, { result, dc, steps = 0 }) {
	const row = EXERTION[kind];
	if (!row) return {};
	if (tier === "error") return { harm: { subdual: "1d6" } };
	if (tier === "criticalFailure") return { harm: { subdual: "1d6", lethal: "1d6" } };
	if (!succeeded(tier)) return {};
	const picks = exertionPicks(result, dc);
	const more = Math.min(picks, wholeNumber(steps));
	const critical = tier === "criticalSuccess";
	const base = critical ? row.criticalBase : row.base;
	// The critical base costs nothing; every other step costs a die each period.
	const counted = (critical ? 0 : 1) + more;
	return {
		boost: {
			kind, amount: base + row.step * more, periods: 1 + picks - more, dice: counted, die: tier === "threat" ? "d4" : "d6"
		}
	};
}


/**
 * The subdual a boost's periods have cost by a time (p116–119): its dice at
 * the end of each period passed since it began, and at the end of the last,
 * when it wears off.
 * @param {{kind: string, periods: number, start: number, paid?: number}} boost
 * @param {number} now World time.
 * @returns {{due: number, ended: boolean}} Periods ended and not yet paid, and whether the boost is over.
 */
export function exertionDue(boost, now) {
	const seconds = TIME_UNITS[EXERTION[boost.kind]?.unit] ?? TIME_UNITS.minute;
	const passed = Math.min(boost.periods, Math.floor(Math.max(0, now - boost.start) / seconds));
	return { due: Math.max(0, passed - (boost.paid ?? 0)), ended: passed >= boost.periods };
}

/**
 * What the boosts in force add to Speed and encumbrance Strength. A boost
 * is in force from its start until its last period ends.
 * @param {Record<string, {kind: string, amount: number, periods: number, start: number}>|null} boosts
 * @param {number} now
 * @returns {{speed: number, strength: number, overland: number}}
 */
export function exertionBonuses(boosts, now) {
	const bonuses = { speed: 0, strength: 0, overland: 0 };
	for (const boost of Object.values(boosts ?? {})) {
		const row = EXERTION[boost?.kind];
		if (!row || exertionDue(boost, now).ended || now < boost.start) continue;
		bonuses[row.stat] += boost.amount;
	}
	return bonuses;
}

/**
 * Table 2.21: Forced Marches (p117). The DC and error range a load adds; an
 * extreme load or more makes a forced march impossible.
 */
export const FORCED_MARCH_LOADS = Object.freeze({
	light: { dc: 0, error: 0 },
	medium: { dc: 10, error: 2 },
	heavy: { dc: 20, error: 4 },
	extreme: null,
	overloaded: null
});

/**
 * Table 2.22: Overland Travel (p117). Miles per hour and miles per day for
 * each 5 ft. of Speed: at the base rate, over plains or desert, in arctic or
 * forest, and in jungle, swamp or mountains.
 */
export const TERRAIN_TRAVEL = Object.freeze({
	base: { mph: 0.5, perDay: 4 },
	plains: { mph: 0.4, perDay: 3 },
	arctic: { mph: 0.3, perDay: 2 },
	jungle: { mph: 0.2, perDay: 1 }
});

/**
 * Overland travel rates at a Speed (Table 2.22).
 * @param {number} speed Feet.
 * @returns {Record<string, {mph: number, perDay: number}>} By terrain.
 */
export function overlandRates(speed) {
	const steps = Math.max(0, Math.floor(speed / 5));
	const round = (value) => Math.round(value * 10) / 10;
	return Object.fromEntries(Object.entries(TERRAIN_TRAVEL).map(([terrain, rate]) => [terrain, {
		mph: round(steps * rate.mph), perDay: steps * rate.perDay
	}]));
}

/* -------------------------------------------- */
/*  Jump (p109)                                  */
/* -------------------------------------------- */

/** A Jump check is DC 10 (p109), and leaping between two moving surfaces is at −4. */
export const JUMP_DC = 10;

/**
 * Table 2.11: Jump Checks (p109). Each jump's least distance, the points
 * past the DC each extra foot takes, its most as a multiple of the jumper's
 * height (a running high jump's rounded up), and its error range increase.
 * Running jumps need a 20-ft. run up and can't be made under a heavy load
 * or in heavy armor.
 */
export const JUMPS = Object.freeze({
	running: { min: 5, interval: 1, maxHeight: 6, error: 0, runUp: true },
	standing: { min: 3, interval: 2, maxHeight: 2, error: 0, runUp: false },
	runningHigh: { min: 2, interval: 4, maxHeight: 1.5, error: 0, runUp: true },
	standingHigh: { min: 2, interval: 8, maxHeight: 1, error: 0, runUp: false },
	backward: { min: 1, interval: 8, maxHeight: 1, error: 1, runUp: false }
});

/** Table 2.11 assumes a Speed of 30 ft. (p109). */
export const JUMP_SPEED = 30;

/**
 * How far a Jump check carries (p109): the least distance plus the points
 * past the DC over the jump's interval (rounded down), scaled by Speed over
 * 30 ft. (rounded down), and no more than the jump's multiple of height
 * when the height is known.
 * @param {string} jump A key of JUMPS.
 * @param {object} input
 * @param {number} input.result
 * @param {number} [input.dc=JUMP_DC]
 * @param {number} [input.speed=JUMP_SPEED]
 * @param {number|null} [input.height=null] The jumper's height in feet.
 * @returns {{feet: number, max: number|null}|null} Null when the check failed.
 */
export function jumpDistance(jump, { result, dc = JUMP_DC, speed = JUMP_SPEED, height = null }) {
	const row = JUMPS[jump];
	if (!row || result < dc) return null;
	const base = row.min + Math.floor((result - dc) / row.interval);
	const scaled = Math.floor((base * Math.max(0, speed)) / JUMP_SPEED);
	const max = height > 0 ? Math.ceil(height * row.maxHeight) : null;
	return { feet: max === null ? scaled : Math.min(scaled, max), max };
}
