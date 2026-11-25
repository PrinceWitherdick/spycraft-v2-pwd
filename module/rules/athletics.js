/**
 * What Athletics and Acrobatics checks of the body do (p108–119): Bind's
 * knots and the Escape checks against them (Table 2.20), the Speed Push,
 * Power Lifting and Forced March boosts with the subdual they cost (Table
 * 2.21), Jump distances (Table 2.11) and overland travel rates (Table 2.22).
 * Pure functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 */

import { succeeded } from "./check-card.js";
import { DC_TABLES } from "./dc-tables.js";
import { TIME_UNITS } from "./time.js";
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

/**
 * Table 2.22's column for each terrain a scene or Region may name (p117), from the easiest to the most rugged. Urban
 * and aquatic terrain have no column.
 */
export const TRAVEL_COLUMNS = Object.freeze({ plains: "plains", desert: "plains", arctic: "arctic", forest: "arctic", jungle: "jungle", swamp: "jungle", mountain: "jungle" });

/** The columns, each with the one a grade less rugged (Overland Shortcut, p75): plains or desert travel at the base rate. */
const EASED_COLUMN = Object.freeze({ jungle: "arctic", arctic: "plains", plains: "base" });

/**
 * A character's overland travel in each terrain their feats name (p75, p117, p208–209): the Terrain feats count the
 * Speed 10 ft. higher in their own terrains, and Overland Shortcut reads every terrain a grade less rugged.
 * @param {number} speed Feet, any Forced March boost included.
 * @param {object} [input]
 * @param {string[]} [input.terrains=[]] Terrains whose travel counts the Speed 10 ft. higher.
 * @param {boolean} [input.ease=false] Each terrain a grade less rugged.
 * @returns {{terrain: string, column: string, speed: number, mph: number, perDay: number}[]} One entry for each named
 *   terrain that has a column, in TRAVEL_COLUMNS' order; every terrain when easing.
 */
export function overlandTravel(speed, { terrains = [], ease = false } = {}) {
	const named = new Set(terrains);
	return Object.entries(TRAVEL_COLUMNS).filter(([terrain]) => ease || named.has(terrain)).map(([terrain, own]) => {
		const column = ease ? EASED_COLUMN[own] : own;
		const feet = speed + (named.has(terrain) ? OVERLAND_TERRAIN_SPEED : 0);
		return { terrain, column, speed: feet, ...overlandRates(feet)[column] };
	});
}

/** The Speed a Terrain feat adds to overland travel in its terrain (p208–209). */
export const OVERLAND_TERRAIN_SPEED = 10;

/* -------------------------------------------- */
/*  Jump (p109)                                  */
/* -------------------------------------------- */

/** A Jump check is DC 10 (p109), and leaping between two moving surfaces is at −4. */
export const JUMP_DC = 10;

/**
 * Table 2.11: Jump Checks (p109–110). Each jump's least distance, the points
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

/** A running jump's run up, in feet (Table 2.11, p109). */
export const RUN_UP_FEET = 20;

/** The loads too heavy for a running jump (Table 2.11, p109): a heavy load or worse (Table 4.3's order). */
const RUN_BARRING_LOADS = Object.freeze(["heavy", "extreme", "overloaded"]);

/**
 * Whether a character may make a running jump or running high jump (Table 2.11, p109; M141): not with a heavy load,
 * nor in heavy armor. The armor chapter names no "heavy" class (p286), so the heaviest, full armor, is read as it.
 * @param {{load?: string|null, armor?: string|null}} input The load carried (Table 4.3's key) and the heaviest armor
 *   type worn ("P", "M", "F" or "").
 * @returns {{allowed: boolean, reason: "load"|"armor"|null}}
 */
export function canRunJump({ load = "light", armor = "" } = {}) {
	if (RUN_BARRING_LOADS.includes(load)) return { allowed: false, reason: "load" };
	if (armor === "F") return { allowed: false, reason: "armor" };
	return { allowed: true, reason: null };
}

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
 * @param {string|null} [input.tier=null] A threat adds the jump's least distance over and above; a critical success
 *   leaps the most the jumper's height allows, or the result's distance past it (p110).
 * @param {number} [input.bonus=0] Percent farther every jump carries, rounded down (Wuxia's 50 or 100, p80).
 * @param {number} [input.running=0] Percent farther a running jump carries, rounded up (Dash's 25, p194).
 * @param {boolean} [input.unbounded=false] Height doesn't limit the jump (Wuxia, p80).
 * @returns {{feet: number, max: number|null}|null} Null when the check failed.
 */
export function jumpDistance(jump, { result, dc = JUMP_DC, speed = JUMP_SPEED, height = null, tier = null, bonus = 0, running = 0, unbounded = false }) {
	const row = JUMPS[jump];
	if (!row || result < dc) return null;
	const base = row.min + Math.floor((result - dc) / row.interval);
	const farther = Math.floor((base * Math.max(0, speed) * (100 + Math.max(0, bonus))) / (JUMP_SPEED * 100));
	const scaled = row.runUp && running > 0 ? Math.ceil((farther * (100 + running)) / 100) : farther;
	const max = height > 0 && !unbounded ? Math.ceil(height * row.maxHeight) : null;
	const capped = max === null ? scaled : Math.min(scaled, max);
	if (tier === "criticalSuccess") return { feet: Math.max(scaled, max ?? 0), max };
	return { feet: capped + (tier === "threat" ? row.min : 0), max };
}

/**
 * What a failed Jump does to the jumper (p110): a failure or an error skids to a halt for 1 subdual. A critical failure
 * falls into the gap, or over solid ground lands badly for 1d4+1 subdual. Being flat-footed after any of them, in a
 * fight, is the Flat-Footed tag's (p103, module/actions/check-tags.js).
 * @param {string} tier
 * @param {{gap?: boolean}} [input]
 * @returns {{subdual: string|number, falls: boolean}|null} Null for a success.
 */
export function jumpMishap(tier, { gap = false } = {}) {
	if (tier === "failure" || tier === "error") return { subdual: 1, falls: false };
	if (tier === "criticalFailure") return gap ? { subdual: 0, falls: true } : { subdual: "1d4+1", falls: false };
	return null;
}

/* -------------------------------------------- */
/*  Climb (p115–116)                             */
/* -------------------------------------------- */

/**
 * How far a successful Climb check carries (p115–116, p198): up, down or across at ¼ the Speed, rounded down, or ½
 * on a critical success. Spider Mastery climbs up at ½ the Speed and down at the full Speed, Spider Supremacy up at
 * the full Speed and down at twice it; the better of those and the check's own counts. Rappelling, with a climbing
 * kit, only goes down, at up to the full Speed (p115), or faster where a feat's own descent is.
 * @param {string|null} tier The check's result tier.
 * @param {number} speed
 * @param {{up?: number, down?: number, rappel?: boolean}} [feats] Multiples of the Speed going up and down (the
 *   climbUp and climbDown effects), and whether the check is a rappel (Table 2.19's `rappel` row).
 * @returns {{up: number, down: number, across: number}|null} Null when the check made no progress.
 */
export function climbFeet(tier, speed, { up = 0, down = 0, rappel = false } = {}) {
	if (!["success", "threat", "criticalSuccess"].includes(tier)) return null;
	const share = tier === "criticalSuccess" ? CLIMB_SPEED.critical : CLIMB_SPEED.success;
	const feet = (scale) => Math.floor(Math.max(0, speed) * Math.max(share, Number(scale) || 0));
	if (rappel) return { up: 0, down: feet(Math.max(CLIMB_SPEED.rappel, Number(down) || 0)), across: 0 };
	return { up: feet(up), down: feet(down), across: feet(0) };
}

/** A Climb check moves at this share of the Speed, or more on a critical success (p115–116). */
export const CLIMB_SPEED = Object.freeze({ success: 0.25, critical: 0.5, rappel: 1 });

/**
 * Lifting others on a climb (p116; M141): as a full action, people or cargo up to twice the maximum heavy load, raised
 * or lowered ¼ the Speed a round (rounded down), or ½ when the one lifted helps.
 * @param {number} speed
 * @param {number|null|undefined} heavy The lifter's maximum heavy load, in pounds.
 * @returns {{pounds: number|null, feet: number, helped: number}}
 */
export function liftOnClimb(speed, heavy) {
	const feet = (share) => Math.floor(Math.max(0, Number(speed) || 0) * share);
	return { pounds: twiceHeavy(heavy), feet: feet(CLIMB_SPEED.success), helped: feet(CLIMB_SPEED.critical) };
}

/**
 * Lifting on a climb or towing in the water takes up to twice the maximum heavy load (p116, p120).
 * @param {number|null|undefined} heavy In pounds.
 * @returns {number|null}
 */
const twiceHeavy = (heavy) => (Number.isFinite(heavy) ? heavy * 2 : null);

/* -------------------------------------------- */
/*  Swim (p119–120)                              */
/* -------------------------------------------- */

/** A Swim check moves at this share of the Speed, more on a critical success, and less towing others (p119–120). */
export const SWIM_SPEED = Object.freeze({ success: 0.25, critical: 0.5, towing: 0.125 });

/** The most people a swimmer tows (p120). */
export const TOW_MOST = 2;

/**
 * How far a successful Swim check carries, up, down or through the water (p119–120; M141): ¼ the Speed, rounded down,
 * or ½ on a critical success. Towing up to 2 people, it drags them ⅛ the Speed, the figure the page gives for towing
 * whatever the tier.
 * @param {string|null} tier
 * @param {number} speed
 * @param {{towing?: boolean}} [options]
 * @returns {number|null} Feet, or null when the check made no progress.
 */
export function swimFeet(tier, speed, { towing = false } = {}) {
	if (!succeeded(tier ?? "")) return null;
	const share = towing ? SWIM_SPEED.towing : tier === "criticalSuccess" ? SWIM_SPEED.critical : SWIM_SPEED.success;
	return Math.floor(Math.max(0, Number(speed) || 0) * share);
}

/**
 * A worn diving hardsuit's thrusters (p286): underwater, they replace the wearer's Speed with 15 ft. of underwater
 * movement, which carries the wearer without the Swim check a swimmer makes for each move (p119). Out of the water
 * they do nothing.
 * @param {number|undefined} underwaterSpeed The `underwaterSpeed` effect, in feet.
 * @param {Iterable<string>} statuses The character's statuses.
 * @returns {number|null} The Speed in feet, or null when the thrusters don't apply.
 */
export function thrusterSpeed(underwaterSpeed, statuses) {
	const feet = Math.max(0, Math.trunc(Number(underwaterSpeed) || 0));
	return feet > 0 && [...(statuses ?? [])].includes("underwater") ? feet : null;
}

/**
 * The most weight a swimmer tows, the people and their gear together (p120): twice the maximum heavy load.
 * @param {number|null|undefined} heavy In pounds.
 * @returns {number|null}
 */
export const towLimit = twiceHeavy;

/** A rappel down a vertical surface is a Climb check at DC 10, with a climbing kit (p115). */
export const RAPPEL_DC = 10;

/* -------------------------------------------- */
/*  Skydiving (p110–111)                         */
/* -------------------------------------------- */

/** Table 2.12's dive rows (module/rules/dc-tables.js `skydiving`), each with its base deviation in d20s of feet. */
const DIVES = DC_TABLES.skydiving.groups.find((group) => group.key === "dive").rows;

/**
 * The deviation dice a dive lands with: its row's, less those the diver gave up for +5 DC each, at least 1 (p110–111).
 * @param {string} dive
 * @param {number} [dropped=0]
 * @returns {number}
 */
export const skydiveDeviationDice = (dive, dropped = 0) => Math.max(1, (DIVES.find((row) => row.key === dive) ?? DIVES[0]).deviation - Math.max(0, dropped));

/**
 * Spotting a skydiver (Table 2.12, p111; M141): while the parachute is open, each person or group on the ground with
 * line of sight makes one Notice or Search check against the dive's DC (20 for a standard dive to 50 for the lowest
 * opening). It opens for 3d4 minutes past the fall on a standard dive, 3d4, 2d4 or 1d4 rounds on the lower ones, and
 * only to the end of the round on the lowest.
 * @param {string} dive A Table 2.12 row key.
 * @returns {{dc: number, open: {dice: string, unit: "minute"|"round"}|null}}
 */
export function skydiveSpotting(dive) {
	const row = DIVES.find((entry) => entry.key === dive) ?? DIVES[0];
	return { dc: row.spotDc, open: row.open ? { ...row.open } : null };
}

/**
 * The landing (p111). Success takes 1d6 subdual and 1 stress per 1,000 ft. fallen; a threat halves the deviation; a
 * critical success lands in the zone with no lethal or stress damage. Failure takes 1d6 lethal per 5 points short (or
 * fraction); an error doubles the deviation and sprawls; a critical failure triples it, sprawls, and takes 2d6 a 5.
 * A bad landing's stress is the standard 1 per 100 ft. the sentence on success sets it against.
 * @param {string} tier
 * @param {{result: number, dc: number, feet: number}} input
 * @returns {{subdual: string|null, lethal: string|null, stress: number, sprawled: boolean, deviation: number}}
 *   `deviation` multiplies the deviation rolled.
 */
export function skydiveLanding(tier, { result, dc, feet }) {
	const fives = Math.max(1, Math.ceil(Math.max(0, dc - result) / 5));
	const height = Math.max(0, feet);
	switch (tier) {
		case "criticalSuccess": return { subdual: "1d6", lethal: null, stress: 0, sprawled: false, deviation: 0 };
		case "threat": return { subdual: "1d6", lethal: null, stress: Math.floor(height / 1000), sprawled: false, deviation: 0.5 };
		case "success": return { subdual: "1d6", lethal: null, stress: Math.floor(height / 1000), sprawled: false, deviation: 1 };
		case "error": return { subdual: null, lethal: `${fives}d6`, stress: Math.floor(height / 100), sprawled: true, deviation: 2 };
		case "criticalFailure": return { subdual: null, lethal: `${fives * 2}d6`, stress: Math.floor(height / 100), sprawled: true, deviation: 3 };
		default: return { subdual: null, lethal: `${fives}d6`, stress: Math.floor(height / 100), sprawled: false, deviation: 1 };
	}
}

/* -------------------------------------------- */
/*  Tumble, Swim and Smash (p111, p118–120)      */
/* -------------------------------------------- */

/**
 * How far a Tumble carries (p111): Speed − 10 ft., Speed − 5 on a threat, the full Speed on a critical success. A
 * failure stops in the first empty square beside an enemy; an error is sprawled too; a critical failure also gives
 * each adjacent enemy a final attack.
 * @param {string} tier
 * @param {number} speed
 * @param {{full?: boolean}} [options] `full`: the success goes the full Speed (Equilibrium Mastery, p196).
 * @returns {{feet: number|null, sprawled: boolean, finalAttacks: boolean}}
 */
export function tumbleOutcome(tier, speed, { full = false } = {}) {
	// Equilibrium Mastery tumbles at the full Speed (p196).
	const feet = full && ["success", "threat", "criticalSuccess"].includes(tier) ? speed : { success: speed - 10, threat: speed - 5, criticalSuccess: speed }[tier];
	if (feet !== undefined) return { feet: Math.max(0, feet), sprawled: false, finalAttacks: false };
	return { feet: null, sprawled: tier === "error" || tier === "criticalFailure", finalAttacks: tier === "criticalFailure" };
}

/** Failing a Swim check by this much or more slips the swimmer 5 ft. under, holding their breath (p119). */
export const SWIM_SINK_MARGIN = 5;

/**
 * Whether a Swim check sinks the swimmer (p119–120). A flotation vest keeps its wearer up instead (p286). A critical
 * failure tangles them in something under the water, and they begin to drown (p120, p351), vest or not.
 * @param {{success: boolean|null, result: number, criticalFailure?: boolean}} outcome
 * @param {number|null} dc
 * @param {object} [options]
 * @param {boolean} [options.afloat=false] The swimmer wears a flotation vest.
 * @returns {"drowning"|"sinks"|"afloat"|null} "afloat" when the check would have sunk them; null when it doesn't.
 */
export function swimSinks(outcome, dc, { afloat = false } = {}) {
	if (outcome.criticalFailure) return "drowning";
	if (outcome.success !== false || dc == null || dc - outcome.result < SWIM_SINK_MARGIN) return null;
	return afloat ? "afloat" : "sinks";
}

/**
 * Treading water and long swims (p120): a character treads water safely for hours equal to their Con score, then makes
 * a Fortitude save at the start of each hour after (DC 10 + 5 per earlier save), and begins to drown on a failure.
 * After every 30 minutes swimming, or every hour treading water, a Swim check at DC 20 or 1d4 subdual that damage
 * reduction doesn't lessen and that heals only out of the water.
 */
export const LONG_SWIM = Object.freeze({
	treadDc: 10, treadStep: 5, checkDc: 20, subdual: "1d4",
	every: Object.freeze({ swim: 30 * TIME_UNITS.minute, tread: TIME_UNITS.hour })
});

/**
 * The Fortitude save's DC to keep treading water (p120).
 * @param {number} previous Saves already made.
 * @returns {number}
 */
export const treadSaveDc = (previous) => LONG_SWIM.treadDc + LONG_SWIM.treadStep * Math.max(0, Math.trunc(previous) || 0);

/**
 * The Fortitude saves treading water has called for by now (p120): one at the start of each hour after the first Con
 * score's worth of hours.
 * @param {{since: number|null, saves?: number}} state When the treading began (world time, seconds) and the saves made.
 * @param {number} con The Con score.
 * @param {number} now
 * @returns {{dc: number, at: number}[]} Each save due, oldest first.
 */
export function treadSavesDue(state, con, now) {
	if (state?.since == null) return [];
	const free = Math.max(0, Math.trunc(con) || 0);
	const hours = Math.floor(Math.max(0, now - state.since) / TIME_UNITS.hour);
	const due = [];
	for (let made = state.saves ?? 0; made < hours - free + 1 && hours >= free; made++) {
		due.push({ dc: treadSaveDc(made), at: state.since + (free + made) * TIME_UNITS.hour });
	}
	return due;
}

/**
 * The Swim checks a long swim has called for by now (p120): one each 30 minutes swimming or hour treading water.
 * @param {{since: number|null, checks?: number}} state When this stretch began and the checks it has called for.
 * @param {"swim"|"tread"} mode
 * @param {number} now
 * @returns {number} How many more are due.
 */
export function swimFatigueDue(state, mode, now) {
	if (state?.since == null) return 0;
	const every = LONG_SWIM.every[mode] ?? LONG_SWIM.every.swim;
	return Math.max(0, Math.floor(Math.max(0, now - state.since) / every) - (state.checks ?? 0));
}

/* -------------------------------------------- */
/*  Balance and freezing up (p108, p116, p120)   */
/* -------------------------------------------- */

/**
 * What a failed Balance check does (p108). Any failure costs the rest of the round regaining the balance. A critical
 * failure also leaves the character sprawled, and where they could fall 10 ft. or more, a second Balance check at the
 * same DC follows: failing it, they fall in a random direction of the Deviation Diagram.
 * @param {string|null} tier
 * @returns {{restOfRound: boolean, sprawled: boolean, secondCheck: boolean}|null} Null for a success.
 */
export function balanceFailure(tier) {
	if (!["failure", "error", "criticalFailure"].includes(tier)) return null;
	const critical = tier === "criticalFailure";
	return { restOfRound: true, sprawled: critical, secondCheck: critical };
}

/** A Balance critical failure risks a fall only from this many feet up or more (p108). */
export const BALANCE_FALL_FEET = 10;

/**
 * Freezing up (p108, p116, p120): on a critical failure of Balance, Climb or Swim, the GC may spend 2 action dice to
 * freeze the character in place of what the failure does. They take no action until someone moves beside them and
 * both make for safety, or they succeed at a Resolve/Concentration check. `safety` names where the pair make for:
 * the nearest square with no fall on any side, or for a swimmer the nearest solid ground.
 */
export const FREEZE_UP = Object.freeze({
	dice: 2,
	checks: Object.freeze({ "acrobatics.balance": "ledge", "athletics.climb": "ledge", "athletics.swim": "shore" }),
	concentrationDc: 10
});

/**
 * Whether the GC may freeze a character up on a card (FREEZE_UP): a critical failure of Balance, Climb or Swim.
 * @param {string} skill
 * @param {string|null} check
 * @param {{criticalFailure?: boolean}} outcome
 * @returns {"ledge"|"shore"|null} Where the pair make for once steadied, or null when it can't be done.
 */
export function freezeUpOn(skill, check, outcome) {
	return outcome?.criticalFailure ? FREEZE_UP.checks[`${skill}.${check}`] ?? null : null;
}

/**
 * The Initiative Counts after a frozen character is steadied (p108): both drop to the lower of the two. A count not
 * known (outside a fight) stays as it is.
 * @param {number|null} frozen
 * @param {number|null} helper
 * @returns {number|null} The count both take, or null when there's nothing to lower.
 */
export function steadiedCount(frozen, helper) {
	if (!Number.isFinite(frozen) || !Number.isFinite(helper)) return null;
	return Math.min(frozen, helper);
}

/**
 * What a Smash check does (p118–119). It has no DC: the result is the damage the item saves against, doubled on a
 * threat; a critical success fails the save outright. An error leaves the item alone for 1d4 subdual, and a critical
 * failure costs 1d4 subdual and 1d4 lethal and bars the smasher from that item.
 * @param {string} tier
 * @param {number} result
 * @returns {{damage: number|null, autoFail: boolean, harm: Record<string, string>|null, barred: boolean}}
 */
export function smashOutcome(tier, result) {
	if (tier === "error") return { damage: null, autoFail: false, harm: { subdual: "1d4" }, barred: false };
	if (tier === "criticalFailure") return { damage: null, autoFail: false, harm: { subdual: "1d4", lethal: "1d4" }, barred: true };
	return { damage: tier === "threat" ? result * 2 : result, autoFail: tier === "criticalSuccess", harm: null, barred: false };
}

/* -------------------------------------------- */
/*  Maneuver checks outside chases               */
/* -------------------------------------------- */

/**
 * What each Maneuver check controls: a personal vehicle (p110), one on foot (p117), a vehicle (p127–128), an animal
 * ridden (p168–169), or a crewed vehicle (p170).
 */
export const MANEUVER_CHECKS = Object.freeze({
	"acrobatics.maneuverPersonalVehicle": "vehicle",
	"athletics.maneuverFoot": "foot",
	"drive.maneuverVehicle": "vehicle",
	"survival.maneuverAnimal": "animal",
	"tactics.maneuverCrewedVehicle": "crewed"
});

/** The Deviation Diagram's d8 rolls opposite a vehicle's facing, which spin it in place instead (p110, p346). */
export const SPIN_ROLLS = Object.freeze([4, 5, 6]);

/** A critical failure's strain grows by 5 for each die spent on it, to +20 (p110). */
export const MANEUVER_STRAIN = Object.freeze({ errorLess: 10, perDie: 5, maxBonus: 20 });

/**
 * What a failed Maneuver check does (p110, p117, p127–128, p169–170). On foot, failing sprawls the character; a
 * vehicle or animal goes off in a random direction, or spins to a stop; a crewed vehicle carries straight on. An
 * error strains the vehicle or animal for the DC − 10 in damage, and a critical failure for the DC + 5 a die spent
 * (to +20), each against its Damage save; on foot it's a Fortitude save, failing which costs 1d6 subdual (an error) or
 * 1d6 subdual and 1d6 lethal (a critical failure).
 * @param {"vehicle"|"foot"|"animal"|"crewed"} kind
 * @param {string} tier
 * @param {{dc: number|null, errorDice?: number}} input
 * @returns {{sprawled: boolean, deviates: boolean, straight: boolean, strain: number|null, harm: Record<string, string>|null}|null}
 *   Null for a success.
 */
export function maneuverMishap(kind, tier, { dc, errorDice = 0 }) {
	if (!tier || succeeded(tier)) return null;
	const base = dc ?? 0;
	const strain = tier === "error" ? Math.max(0, base - MANEUVER_STRAIN.errorLess)
		: tier === "criticalFailure" ? base + Math.min(MANEUVER_STRAIN.maxBonus, MANEUVER_STRAIN.perDie * Math.max(0, errorDice)) : null;
	const harm = kind !== "foot" || strain === null ? null : tier === "error" ? { subdual: "1d6" } : { subdual: "1d6", lethal: "1d6" };
	return {
		sprawled: kind === "foot",
		deviates: kind === "vehicle" || kind === "animal",
		straight: kind === "crewed",
		strain,
		harm
	};
}

/**
 * Whether a failed Maneuver's deviation spins the vehicle or animal in place (p110).
 * @param {number} roll The Deviation Diagram's d8.
 * @returns {boolean}
 */
export const maneuverSpins = (roll) => SPIN_ROLLS.includes(Math.trunc(roll));

/**
 * Whether a character can smash an item at all: its Damage save bonus no higher than their Strength score (p118).
 * @param {number} saveBonus
 * @param {number} strength The Strength score.
 * @returns {boolean}
 */
export const smashable = (saveBonus, strength) => saveBonus <= strength;

/**
 * The restraints an escape may be hidden from watchers with Sleight of Hand/Conceal Action: tied bonds and static
 * restraints, not a net (p116; M116).
 */
export const WATCHED_ESCAPES = Object.freeze(["knots", "zipTies", "handcuffs"]);

/**
 * Whether an escape under observation earns its surprise round (p116; M116): a critical success while hiding the
 * attempt gives 1 half action before the observers.
 * @param {string|null} tier The Escape check's tier.
 * @param {boolean} watched The attempt was hidden with Conceal Action.
 * @returns {boolean}
 */
export const watchedEscapeSurprise = (tier, watched) => tier === "criticalSuccess" && Boolean(watched);
