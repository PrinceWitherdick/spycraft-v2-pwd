/**
 * Dramatic Conflicts (Chapter 6, p365–390): the Lead, the seven conflict
 * types, their Strategies' requirements, the opposed check's winner and the
 * Advantages it earns, and each type's own numbers (Maneuvering Room, the
 * approaches, hack timing, the interrogation and manhunt modifiers,
 * publicity, profiling). Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 *
 * A conflict is a plain object (module/data-models/conflict.js keeps it):
 * two sides, keyed "a" and "b", with `predator` naming the side that hunts,
 * so a Swap only changes that key. `setup` holds the type's own state.
 */

import { DAY, HOUR, MINUTE, findStrategy, strategiesFor } from "./conflict-strategies.js";
import { stringAlongState } from "./conflict-endings.js";
import { wholeNumber } from "./modifiers.js";
import { easedRoom } from "./vehicle-feats.js";
import { fastestVehicle, pilotIndex, sideDrivers, sideVehicles } from "./chase-fleet.js";

/** The Lead runs from 0 (the Predator wins) to 10 (the Prey wins) (p365). */
export const LEAD_MIN = 0;
export const LEAD_MAX = 10;

/**
 * A Lead held where a conflict can run: 1 to 9.
 * @param {number} lead
 * @returns {number}
 */
export const holdLead = (lead) => Math.max(LEAD_MIN + 1, Math.min(LEAD_MAX - 1, lead));

/**
 * A Lead as it's written: a whole number from 0 to 10 (p365; M157). The ends decide the conflict, and nothing goes
 * past them, so a card can't say "9 → 11" and dice counted from the Lead stop at 10. Null for what isn't a number.
 * @param {unknown} lead
 * @returns {number|null}
 */
export function clampLead(lead) {
	const value = typeof lead === "string" && !lead.trim() ? NaN : Number(lead);
	return Number.isFinite(value) ? Math.max(LEAD_MIN, Math.min(LEAD_MAX, Math.trunc(value))) : null;
}

/** The two roles. */
export const ROLES = Object.freeze(["predator", "prey"]);

/** The two sides' keys. */
export const SIDES = Object.freeze(["a", "b"]);

/** Each 4 points the winner wins by earns 1 more Advantage (p365). */
export const MARGIN_PER_ADVANTAGE = 4;

/** A combat round, which a chase round matches (p367). */
export const ROUND_SECONDS = 6;

/** A half action, the shortest hack round (Table 6.6 *). */
const HALF_ACTION_SECONDS = 3;

/** Haste halves a round, but never below 5 minutes (p372, p379). */
const HASTE_FLOOR = 5 * MINUTE;

/**
 * The seven conflicts: their pages, each role's own check as `[skill,
 * attribute]` (a chase's comes from how each side travels), the skill tags
 * those checks carry (codes of CHECK_TAGS, module/rules/checks-table.js; a
 * chase's Maneuver checks carry their own), the Advantages their Strategies
 * offer, and the skills a Twist opens up.
 */
export const CONFLICT_TYPES = Object.freeze({
	chase: {
		page: 366,
		checks: null,
		tags: null,
		advantages: ["attack", "crisis", "defense", "impact", "lead", "pause", "room", "stress", "swap", "twist", "victory"],
		// p369. Intimidate (Cha) as printed.
		twist: [["blend", "dex"], ["bluff", "cha"], ["impress", "cha"], ["intimidate", "cha"], ["mechanics", "int"], ["senseMotive", "wis"], ["streetwise", "wis"]]
	},
	brainwashing: {
		page: 370,
		checks: { predator: ["manipulate", "wis"], prey: ["resolve", "wis"] },
		// p370: Concentration, Grasp, Hearing and Language; the Prey's check has none.
		tags: { predator: ["CNC", "GSP", "HER", "LNG"], prey: [] },
		advantages: ["alterMemory", "crisis", "haste", "lead", "newApproach", "pause", "revelation", "shred", "slip", "splinter", "stress", "twist", "victory"],
		// p372. Intimidate (Cha), Investigation (Cha) and Tactics (Int) as printed.
		twist: [["analysis", "wis"], ["cultures", "int"], ["falsify", "wis"], ["intimidate", "cha"], ["investigation", "cha"], ["science", "int"], ["tactics", "int"]]
	},
	hacking: {
		page: 373,
		checks: { predator: ["computers", "int"], prey: ["computers", "int"] },
		// p373: Concentration, Hands-On and Vision for both.
		tags: { predator: ["CNC", "HDO", "VIS"], prey: ["CNC", "HDO", "VIS"] },
		advantages: ["backDoor", "coreCommand", "elude", "extractFile", "lead", "pause", "probe", "seizeControl", "silhouette", "stress", "trace", "victory"],
		twist: []
	},
	infiltration: {
		page: 377,
		// The Prey is the organization, whose Security bonus is 2 × its Sites or Tools Rating (p377).
		checks: { predator: ["bureaucracy", "int"], prey: ["security", "int"] },
		// p377: Bribe, Disposition and Language; the organization's check has none.
		tags: { predator: ["BRB", "DSP", "LNG"], prey: [] },
		advantages: [
			"accessPoint", "conspiracy", "convert", "crisis", "extraction", "fade", "freeTime", "haste", "intelligence", "lead", "newApproach",
			"pause", "raid", "reconnaissance", "relocate", "revelation", "showdown", "shred", "stress", "transfer"
		],
		twist: []
	},
	interrogation: {
		page: 382,
		// Intimidate uses Str for physical force and Wis for mental tricks (p382).
		checks: { predator: ["intimidate", "wis"], prey: ["resolve", "wis"] },
		// p382: Bribe, Disposition and Language; the Prey's check has none.
		tags: { predator: ["BRB", "DSP", "LNG"], prey: [] },
		advantages: ["charm", "crisis", "lead", "pause", "slip", "stress", "victory"],
		twist: []
	},
	manhunt: {
		page: 384,
		checks: { predator: ["investigation", "wis"], prey: ["blend", "cha"] },
		// p384: Bribe and Language; the Prey's check has none.
		tags: { predator: ["BRB", "LNG"], prey: [] },
		advantages: ["chase", "confront", "fade", "fakeOut", "lead", "outcry", "pause", "profile", "publicSupport", "shred", "slip", "stress", "twist", "victory"],
		// p388.
		twist: [["athletics", "str"], ["bureaucracy", "cha"], ["computers", "int"], ["drive", "dex"], ["networking", "cha"], ["search", "int"], ["sneak", "dex"], ["streetwise", "wis"]]
	},
	seduction: {
		page: 389,
		checks: { predator: ["impress", "cha"], prey: ["senseMotive", "wis"] },
		// p389: Bribe, Disposition, Hearing and Language; Disposition, Hearing and Language for the Prey.
		tags: { predator: ["BRB", "DSP", "HER", "LNG"], prey: ["DSP", "HER", "LNG"] },
		advantages: ["charm", "crisis", "disappoint", "favor", "halt", "lead", "pause", "stress", "swap", "twist", "victory"],
		// p390.
		twist: [["bluff", "cha"], ["cultures", "int"], ["drive", "dex"], ["manipulate", "cha"], ["networking", "cha"], ["profession", "cha"], ["resolve", "wis"]]
	}
});

/** The conflict types' keys. */
export const CONFLICT_KEYS = Object.freeze(Object.keys(CONFLICT_TYPES));

/** The conflicts whose Shred or Fade can touch a cover identity, where the side's cover Power Ratings matter (p372, p379, p387). */
export const COVER_TYPES = Object.freeze(["brainwashing", "infiltration", "manhunt"]);

/** Every Advantage any conflict offers. */
export const ADVANTAGES = Object.freeze([...new Set(Object.values(CONFLICT_TYPES).flatMap((type) => type.advantages))].sort());

/** @param {string} role @returns {string} */
export const otherRole = (role) => (role === "predator" ? "prey" : "predator");

/** @param {string} side @returns {string} */
export const otherSide = (side) => (side === "a" ? "b" : "a");

/** The conflicts each feat move belongs to (module/actions/conflict/reading.js featMoveProblem): a pace in a
 * brainwashing or an interrogation (Breaking Points, Hold Out; p210–211). */
export const MOVE_CONFLICTS = Object.freeze({
	call: Object.freeze(["chase"]),
	photoFinish: Object.freeze(["chase"]),
	// Defensive Driving's Crisis put on an opponent, Offensive Driving's Crisis ignored (p194; M108).
	giveCrisis: Object.freeze(["chase"]),
	skipCrisis: Object.freeze(["chase"]),
	lock: Object.freeze(["hacking"]),
	change: Object.freeze(["seduction"]),
	pace: Object.freeze(["brainwashing", "interrogation"])
});

/** Other conflicts a move's rule may name as its `conflict`: a change in a manhunt, an interrogation or a brainwashing
 * (The Game is Afoot, The Truth Will Set You Free, Subvert; p48, p50). */
export const MOVE_ALSO = Object.freeze({ change: Object.freeze(["manhunt", "interrogation", "brainwashing"]) });

/**
 * The conflicts a move belongs to: the one its rule names, if the move may be made there, or its own.
 * @param {string} move A key of MOVE_CONFLICTS.
 * @param {string} [type] The rule's `conflict`.
 * @returns {readonly string[]}
 */
export const moveConflict = (move, type = "") => (type && MOVE_ALSO[move]?.includes(type) ? [type] : MOVE_CONFLICTS[move] ?? []);

/**
 * A side's role.
 * @param {{predator: string}} conflict
 * @param {string} side
 * @returns {"predator"|"prey"}
 */
export const roleOf = (conflict, side) => (conflict.predator === side ? "predator" : "prey");

/**
 * A role's side.
 * @param {{predator: string}} conflict
 * @param {string} role
 * @returns {string}
 */
export const sideOf = (conflict, role) => (role === "predator" ? conflict.predator : otherSide(conflict.predator));

/**
 * A change to the Lead in a role's favor: the Predator drives it down, the Prey up.
 * @param {string} role
 * @param {number} amount
 * @returns {number}
 */
export const inFavorOf = (role, amount) => (role === "predator" ? -amount || 0 : amount); // || 0: no −0

/**
 * Who the Lead says has won (p365): the Predator at 0 or less, the Prey at 10 or more.
 * @param {number} lead
 * @returns {"predator"|"prey"|null}
 */
export function leadWinner(lead) {
	if (lead <= LEAD_MIN) return "predator";
	if (lead >= LEAD_MAX) return "prey";
	return null;
}

/**
 * Extra steps an Advantage chosen `count` times earns when it grows "every
 * `every` times it's chosen beyond the first".
 * @param {number} count
 * @param {number} [every=1]
 * @returns {number}
 */
export const beyondFirst = (count, every = 1) => Math.max(0, Math.floor((count - 1) / every));

/**
 * Advantages the winner may choose (p365): 1, plus 1 per 4 they won by.
 * @param {number} margin
 * @returns {number}
 */
export const advantageCount = (margin) => 1 + Math.floor(Math.max(0, margin) / MARGIN_PER_ADVANTAGE);

// ---------- Chases ----------

/**
 * Table 6.1: Maneuvering Room (p366): the fraction of the slowest top MPH
 * everyone travels at, the top MPH bonus to the fastest vehicle's Maneuver
 * checks, and the Crisis DC.
 */
export const ROOM = Object.freeze({
	open: { speed: 1, topBonus: 6, crisisDc: 15 },
	close: { speed: 3 / 4, topBonus: 4, crisisDc: 20 },
	crowded: { speed: 1 / 2, topBonus: 2, crisisDc: 30 },
	tight: { speed: 1 / 4, topBonus: 0, crisisDc: 40 }
});

/** The Room grades, most room first. */
export const ROOM_GRADES = Object.freeze(Object.keys(ROOM));

/**
 * The Maneuvering Room grade a role reads in a chase, for its top MPH bonus and Crisis DC: the chase's own, or eased
 * (tight as close, close as open) for a role whose feats ease it (Dash, Lane Dancer, p194–195). `roomEase` holds the
 * eased roles; module/actions/conflict.js works it out from the feats once for each copy of the conflict it reads.
 * @param {{setup?: {room?: string}, roomEase?: Record<string, boolean>}} conflict
 * @param {string} role
 * @returns {string|undefined}
 */
export const roomFor = (conflict, role) => (conflict.roomEase?.[role] ? easedRoom(conflict.setup?.room) : conflict.setup?.room);

/** Table 6.2: Chase Lead (p367): feet per Lead point. Ships and space vehicles count a mile. */
export const CHASE_DISTANCE = Object.freeze({
	foot: 20,
	commercialGround: 20,
	heavyGround: 30,
	personalGround: 40,
	standardGround: 50,
	mount: 30,
	personalAircraft: 40,
	lightAircraft: 200,
	heavyAircraft: 100,
	rotorWing: 100,
	performanceAircraft: 1000,
	personalWatercraft: 40,
	standardWatercraft: 50,
	submarine: 30,
	ship: 5280,
	space: 5280
});

/** The conflicts that may run alongside a combat: a chase (p367) and a hack (p373; M124). */
export const ALONGSIDE_COMBAT = Object.freeze(["chase", "hacking"]);

/**
 * How many combat rounds a conflict round alongside a combat spans (p373, Table 6.6; M124): its length in 6-second
 * rounds, rounded up, at least 1. A chase round is always one.
 * @param {number|null} seconds The conflict round's length.
 * @returns {number}
 */
export const combatRoundsFor = (seconds) => Math.max(1, Math.ceil((Number(seconds) || 0) / ROUND_SECONDS));

/** A file transfer, or the Research that finds the file, costs the hacker this on each round's check it outlasts (p375). */
export const TRANSFER_PENALTY = -4;

/**
 * The time an Extract File's transfer takes (p375–376; M124): full rounds equal to the file's Complexity DC over the
 * lower Power Rating of the two computers, rounded down, at least 1, after any Research to find an unknown file.
 * @param {object} input
 * @param {number} input.rounds core-commands.js transferRounds.
 * @param {number} [input.researchSeconds=0]
 * @returns {number} Seconds.
 */
export const transferSeconds = ({ rounds, researchSeconds = 0 }) => wholeNumber(rounds, { min: 1 }) * ROUND_SECONDS
	+ Math.max(0, Number(researchSeconds) || 0);

/**
 * The penalty a transfer still under way gives its hacker's opposed check this round (p375): −4 while it takes longer
 * than the round.
 * @param {number} remaining Seconds left of it.
 * @param {number|null} roundSeconds This round's length.
 * @returns {number}
 */
export const transferPenalty = (remaining, roundSeconds) => ((Number(remaining) || 0) > (Number(roundSeconds) || 0) ? TRANSFER_PENALTY : 0);

/** The aircraft chase classes of Table 6.2 (p367). */
export const AIR_CLASSES = Object.freeze(["personalAircraft", "lightAircraft", "heavyAircraft", "rotorWing", "performanceAircraft"]);

/** The feet a Lead point a performance aircraft may close to, to engage other aircraft (Table 6.2 *, p367). */
export const PERFORMANCE_CLOSE = 200;

/**
 * Which of a chase's sides close in to 200 ft. a Lead point, as the GC ticks them (Table 6.2 *, p367; M123).
 * @param {object} conflict
 * @returns {boolean[]} Side a's, then side b's.
 */
export const closingIn = (conflict) => SIDES.map((side) => Boolean(conflict.setup?.closeIn?.[side]));

/** A Ship-against-Ship chase round takes 2 minutes (Table 6.2 **). */
const SHIP_ROUND = 2 * MINUTE;

/**
 * Table 6.2's row for each of the pick tables' vehicle groups. Service
 * aircraft run from light planes to airliners; they're read as heavy
 * aircraft, and the GC may pick another row.
 */
export const CHASE_CLASS_BY_VEHICLE = Object.freeze({
	personalGround: "personalGround",
	mount: "mount",
	standardGround: "standardGround",
	heavyGround: "heavyGround",
	personalAir: "personalAircraft",
	rotaryWing: "rotorWing",
	performanceAir: "performanceAircraft",
	serviceAir: "heavyAircraft",
	personalWater: "personalWatercraft",
	standardWater: "standardWatercraft",
	ship: "ship",
	submarine: "submarine"
});

/**
 * How a side travels, and the Maneuver check it makes (p366): on foot,
 * a personal vehicle, any other vehicle, an animal, or a vehicle with the
 * crew quality.
 */
export const CHASE_MODES = Object.freeze({
	foot: ["athletics", "maneuverFoot"],
	personal: ["acrobatics", "maneuverPersonalVehicle"],
	vehicle: ["drive", "maneuverVehicle"],
	animal: ["survival", "maneuverAnimal"],
	crewed: ["tactics", "maneuverCrewedVehicle"]
});

/**
 * How a vehicle travels in a chase.
 * @param {string} vehicleType A key of VEHICLE_TYPES (module/config.js).
 * @param {boolean} [crew=false] Whether it has the crew quality.
 * @returns {string} A key of CHASE_MODES.
 */
export function chaseModeFor(vehicleType, crew = false) {
	if (crew) return "crewed";
	if (vehicleType === "mount") return "animal";
	return String(vehicleType).startsWith("personal") ? "personal" : "vehicle";
}

/**
 * Acceleration and Turning on foot (p366): the Str and Dex modifiers, at least 0, unless something sets both, as
 * flying on a Flight Mechanism does (4 each, p281; conditionEffects.footRatings from rules/gadgets.js withGadgetFlight).
 * @param {number} strMod
 * @param {number} dexMod
 * @param {{rating?: number|null}} [options]
 * @returns {{acceleration: number, turning: number}}
 */
export const footRatings = (strMod, dexMod, { rating = null } = {}) => (rating != null
	? { acceleration: rating, turning: rating }
	: { acceleration: Math.max(0, strMod), turning: Math.max(0, dexMod) });

/**
 * The Ratings an attacker sets against a vehicle's Defense (p291, p366): the vehicle they're in, driving or riding, or
 * else their own on foot (footRatings).
 * @param {object} input
 * @param {{acceleration?: number|null, turning?: number|null}|null} [input.vehicle] The attacker's vehicle's Ratings.
 * @param {number} [input.str=0] The attacker's Str modifier.
 * @param {number} [input.dex=0]
 * @param {number|null} [input.rating] Their effects' rating on foot (Flight, p281).
 * @returns {{acceleration: number, turning: number}}
 */
export function attackerRatings({ vehicle = null, str = 0, dex = 0, rating = null } = {}) {
	if (vehicle) return { acceleration: Number(vehicle.acceleration) || 0, turning: Number(vehicle.turning) || 0 };
	return footRatings(str, dex, { rating });
}

/**
 * A starting Lead from comparing the two sides (p366, p389): 4 if the
 * Predator is 2 or more ahead, 6 if the Prey is, otherwise 5.
 * @param {number} predator
 * @param {number} prey
 * @returns {number}
 */
export function comparedLead(predator, prey) {
	if (predator - prey >= 2) return 4;
	if (prey - predator >= 2) return 6;
	return 5;
}

/**
 * A chase's starting Lead (p366): Acceleration decides it in Open or Close
 * Room, Turning in Crowded or Tight.
 * @param {string} room
 * @param {{acceleration: number, turning: number}} predator
 * @param {{acceleration: number, turning: number}} prey
 * @returns {number}
 */
export function chaseStartingLead(room, predator, prey) {
	const stat = room === "open" || room === "close" ? "acceleration" : "turning";
	return comparedLead(predator[stat] ?? 0, prey[stat] ?? 0);
}

/**
 * Feet per Lead point in a chase (p366): the shortest of the vehicles
 * involved; and whether they're so mismatched (one more than double
 * another's) that a single opposed check settles it.
 * A performance aircraft may close to 200 ft. a Lead point to engage other aircraft (Table 6.2 *; M123): a side's
 * tick in `closing`, which counts only against an aircraft.
 * @param {string[]} classes Keys of CHASE_DISTANCE.
 * @param {boolean[]} [closing] By the same index, the sides closing in.
 * @returns {{feet: number, mismatched: boolean}}
 */
export function chaseDistance(classes, closing = []) {
	const aircraft = (key) => AIR_CLASSES.includes(key);
	const feet = classes.map((key, index) => (key === "performanceAircraft" && closing[index] && classes.some((other, at) => at !== index && aircraft(other))
		? PERFORMANCE_CLOSE : CHASE_DISTANCE[key])).filter(Number.isFinite);
	if (!feet.length) return { feet: CHASE_DISTANCE.foot, mismatched: false };
	const shortest = Math.min(...feet);
	return { feet: shortest, mismatched: Math.max(...feet) > shortest * 2 };
}

/**
 * The top MPH bonus (Table 6.1): the side whose vehicle's top MPH is highest
 * gains the Room's bonus. On a tie neither does.
 * @param {string} room
 * @param {{a: number|null, b: number|null}} top
 * @returns {{side: string, bonus: number}|null}
 */
export function topSpeedBonus(room, top) {
	const a = top.a ?? 0;
	const b = top.b ?? 0;
	if (a === b) return null;
	return { side: a > b ? "a" : "b", bonus: ROOM[room]?.topBonus ?? 0 };
}

/**
 * Everyone's speed in a chase (Table 6.1 *): the Room's fraction of the slowest top MPH, rounded down.
 * @param {string} room
 * @param {number[]} tops
 * @returns {number|null}
 */
export function chaseSpeed(room, tops) {
	const known = tops.filter((top) => Number.isFinite(top) && top > 0);
	if (!known.length) return null;
	return Math.floor(Math.min(...known) * (ROOM[room]?.speed ?? 1));
}

/**
 * Smash after an opposed check (p367): the holder gains 1 for each threat
 * they score with a Maneuver check and loses 1 for each anyone else scores,
 * then gains 1 when they win and loses 1 when anyone else does; at 0 or less
 * it's gone until they qualify again. Threats are rolled before anyone wins,
 * so they count first.
 * @param {{side: string|null, points: number}} smash
 * @param {string|null} winner The winning side, or null when no one won.
 * @param {string[]} [threats=[]] The sides that scored a threat with a Maneuver check, once per threat.
 * @returns {{side: string|null, points: number}}
 */
export function smashAfter(smash, winner, threats = []) {
	if (!smash?.side) return { side: null, points: 0 };
	let points = smash.points + threats.reduce((sum, side) => sum + (side === smash.side ? 1 : -1), 0);
	if (points <= 0) return { side: null, points: 0 };
	if (winner) points += smash.side === winner ? 1 : -1;
	return points > 0 ? { side: smash.side, points } : { side: null, points: 0 };
}

/** Choosing Room 3 times in a round sets any grade (p369). */
export const ROOM_ANY = 3;

/**
 * The grades a Room Advantage chosen `count` times may leave the chase in
 * (p369): 1 grade either way per pick, or any grade at 3 picks. One pick
 * must move it; with two, the second may undo the first.
 * @param {string} current
 * @param {number} count
 * @returns {string[]}
 */
export function roomChoices(current, count) {
	if (count <= 0) return [current];
	if (count >= ROOM_ANY) return [...ROOM_GRADES];
	const index = Math.max(0, ROOM_GRADES.indexOf(current));
	return ROOM_GRADES.filter((_, other) => Math.abs(other - index) <= count && (count > 1 || other !== index));
}

// ---------- Brainwashing and infiltration ----------

/**
 * Tables 6.4 and 6.8 (p370, p377): each approach's round and its modifiers,
 * to each role's check and error range.
 */
export const APPROACHES = Object.freeze({
	brainwashing: {
		mental: { round: 4 * HOUR, check: { predator: 0, prey: 0 }, error: { predator: 3, prey: 0 } },
		physical: { round: 2 * DAY, check: { predator: 0, prey: -2 }, error: { predator: 0, prey: 0 } }
	},
	infiltration: {
		high: { round: 4 * HOUR, check: { predator: -2, prey: 0 }, error: { predator: 1, prey: 0 } },
		low: { round: 2 * DAY, check: { predator: 0, prey: -2 }, error: { predator: 0, prey: 0 } }
	}
});

/**
 * A brainwashing attempt's starting Lead (p370): half the Prey's lower base
 * Fortitude or Will save, at least 2. At 10 or more the Prey can't be broken.
 * @param {number} fortitude Base save bonus.
 * @param {number} will      Base save bonus.
 * @returns {{lead: number, impervious: boolean}}
 */
export function brainwashStartingLead(fortitude, will) {
	const lead = Math.max(2, Math.floor(Math.min(fortitude, will) / 2));
	return { lead, impervious: lead >= LEAD_MAX };
}

/**
 * An infiltration's starting Lead (p377): the organization's Image Rating
 * for a low profile, its History Rating for a high one.
 * @param {"high"|"low"} approach
 * @param {{image?: number|null, history?: number|null}} org
 * @returns {number|null} Null when the Rating isn't known.
 */
export function infiltrationStartingLead(approach, org) {
	const rating = approach === "high" ? org.history : org.image;
	return Number.isFinite(rating) ? rating : null;
}

/**
 * The organization being infiltrated: the Prey's side, whose `org` holds its Ratings (p377).
 * @param {object} conflict
 * @returns {Record<string, number|null>}
 */
export const infiltratedOrganization = (conflict) => conflict.sides?.[sideOf(conflict, "prey")]?.org ?? {};

/**
 * The organization's Security bonus against an infiltrator (p377): twice its Sites or Tools Rating, whichever is higher.
 * @param {{sites?: number|null, tools?: number|null}} org
 * @returns {number}
 */
export const organizationSecurity = (org) => 2 * Math.max(org.sites ?? 0, org.tools ?? 0);

/** Out in the cold (p377): the Prey gains +4 for every 5 minutes, or part of them, the Predator spent talking to the outside. */
export const outsideContactBonus = (minutes) => 4 * Math.ceil(Math.max(0, minutes) / 5);

// ---------- Hacking ----------

/**
 * Table 6.6: Hack Timing (p373), by Lead 1–9, in seconds, for External and
 * Internal Access.
 */
export const HACK_TIMING = Object.freeze({
	external: [6, 30, 2 * MINUTE, 8 * MINUTE, 30 * MINUTE, 2 * HOUR, DAY, 4 * DAY, 15 * DAY],
	internal: [6, 12, 30, MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE, 20 * MINUTE, HOUR]
});

/** The system access a hack may have (p373). */
export const ACCESS = Object.freeze(Object.keys(HACK_TIMING));

/**
 * Table 6.6's multiplier for the invader's computer's Power Rating less the target system's.
 * @param {number} difference
 * @returns {number}
 */
export function hackTimeMultiplier(difference) {
	const steps = { 5: 1 / 5, 4: 1 / 4, 3: 1 / 3, 2: 1 / 2, 1: 2 / 3, 0: 1, [-1]: 1.5, [-2]: 2, [-3]: 3, [-4]: 4, [-5]: 5 };
	// What isn't a number is no difference, so the table always gives a step (M157).
	const value = Number.isFinite(Number(difference)) ? Math.trunc(Number(difference)) : 0;
	return steps[Math.max(-5, Math.min(5, value))];
}

/**
 * How long a hacking round takes (Table 6.6), rounded up, never less than a half action.
 * @param {number} lead
 * @param {"external"|"internal"} access
 * @param {number} difference The invader's computer's Power Rating less the system's.
 * @returns {number} Seconds.
 */
export function hackRound(lead, access, difference) {
	const base = HACK_TIMING[access]?.[holdLead(lead) - 1] ?? HACK_TIMING.external[0];
	return Math.max(HALF_ACTION_SECONDS, Math.ceil(base * hackTimeMultiplier(difference)));
}

/**
 * A hack's starting Lead (p373): the system's Security Power Rating, at
 * most 9; with a back door, the Lead it was installed at + 1.
 * @param {number} security
 * @param {number|null} [backDoor]
 * @returns {number}
 */
export function hackStartingLead(security, backDoor = null) {
	return holdLead(Number.isFinite(backDoor) ? backDoor + 1 : security);
}

/** Ice Man raises one of the Prey's Power Ratings in a hacking Conflict by this much, to at most ICE_MAN_MAX (p39). */
export const ICE_MAN = 2;
export const ICE_MAN_MAX = 10;

/**
 * A hacking Prey's Computer or Security Power Rating, with Ice Man's raise when the GC set it on that rating
 * (`setup.iceMan`: "computer" or "security"; p39). A rating already past 10 stays as it is.
 * @param {number|null|undefined} rating
 * @param {"computer"|"security"} key
 * @param {string|null|undefined} iceMan The rating Ice Man raises, if any.
 * @returns {number|null}
 */
export function iceManRating(rating, key, iceMan) {
	if (!Number.isFinite(rating)) return rating ?? null;
	return iceMan === key ? Math.max(rating, Math.min(ICE_MAN_MAX, rating + ICE_MAN)) : rating;
}

/** Elude lowers Trace software aimed at the winner by 3, never more (p375). */
export const ELUDE_TRACE = 3;

/**
 * The DC of a Trace or Probe's Computers check (p375–376): 10 + 5 per point
 * of the software's Power Rating, +5 each time it's chosen beyond the first.
 * @param {number} powerRating
 * @param {number} count
 * @returns {number}
 */
export const softwareDc = (powerRating, count) => 10 + 5 * Math.max(0, powerRating) + 5 * beyondFirst(count);

// ---------- Interrogations ----------

/** Table 6.10: Starting Interrogation Lead (p382), by the Prey's risk in answering. */
export const INTERROGATION_RISK = Object.freeze({ none: 3, slight: 4, moderate: 5, extreme: 6, deadly: 7 });

/** A later interrogation of the same Prey by the same Predator starts 2 lower, at least 1 (p384). */
export const interrogationStartingLead = (risk, repeat = false) =>
	Math.max(1, (INTERROGATION_RISK[risk] ?? INTERROGATION_RISK.moderate) - (repeat ? 2 : 0));

/**
 * Table 6.11: Interrogation Modifiers (p383). Each row gives the round's
 * multiplier where it has one, and the check and error modifiers for the
 * Predator and the Prey. Offers of money grow by +2 each time the bribe
 * doubles.
 */
export const INTERROGATION_MODIFIERS = Object.freeze({
	situation: {
		leave: { round: 1 / 2, check: [-6, 0], error: [2, 0] },
		imprisoned: { round: 1, check: [0, 0], error: [0, 0] },
		counsel: { round: 1.5, check: [-6, 0], error: [2, 0] }
	},
	hope: {
		none: { check: [0, 0], error: [0, 0] },
		rescue: { check: [0, 2], error: [0, 0] },
		hopeless: { check: [0, -4], error: [0, 1] }
	},
	duress: {
		none: { check: [0, 0], error: [0, 0] },
		threatMinor: { check: [0, 0], error: [0, 0] },
		threatViolence: { check: [0, -2], error: [0, 0] },
		threatDeath: { check: [0, -4], error: [0, 1] },
		threatTorture: { check: [0, -6], error: [1, 2] },
		actViolence: { check: [0, -6], error: [1, 2] },
		actKilling: { check: [0, -8], error: [2, 3] },
		actTorture: { check: [0, -10], error: [3, 4] }
	},
	incentive: {
		none: { check: [0, 0], error: [0, 0] },
		money: { check: [2, 0], error: [0, 0] },
		reducedPenalty: { check: [4, 0], error: [1, 0] },
		protection: { check: [6, 0], error: [2, 0] },
		immunity: { check: [8, 0], error: [3, 0] }
	}
});

/**
 * The worse of two duress rows (Table 6.11, p383): the rows run from the mildest to the worst, so an act the
 * interrogator inflicts never lowers a duress already in play (a beating after torture stays torture).
 * @param {string} current
 * @param {string} next
 * @returns {string}
 */
export function worseDuress(current, next) {
	const order = Object.keys(INTERROGATION_MODIFIERS.duress);
	return order.indexOf(current) > order.indexOf(next) ? current : next;
}

/** Each doubling of a bribe adds +2 to the money offer (Table 6.11 ††). */
export const MONEY_DOUBLING = 2;

/**
 * What the money incentive adds to the Predator's check (Table 6.11 ††, p383; M159): the incentive's own bonus, and
 * MONEY_DOUBLING more each time the offer doubles the Prey's bribe minimum.
 * @param {number|null|undefined} doublings moneyOffer()'s doublings.
 * @returns {number}
 */
export const moneyIncentiveBonus = (doublings) => INTERROGATION_MODIFIERS.incentive.money.check[0] + MONEY_DOUBLING * Math.max(0, doublings ?? 0);

/**
 * What an interrogation's money offer comes to (Table 6.11 ††, p383; M159): the least is a bribe's minimum for the Prey
 * (p123), and each time the offer doubles it, the bonus rises by +2. Less than the minimum is no offer.
 * @param {number} offer The cash offered.
 * @param {number} minimum The Prey's bribe minimum (module/rules/social.js bribeMinimum).
 * @returns {{doublings: number, short: boolean}|null} Null when there's no minimum to read it by.
 */
export function moneyOffer(offer, minimum) {
	const least = Number(minimum) || 0;
	if (least <= 0) return null;
	const cash = Math.max(0, Number(offer) || 0);
	if (cash < least) return { doublings: 0, short: true };
	let doublings = 0;
	while (cash >= least * 2 ** (doublings + 1)) doublings++;
	return { doublings, short: false };
}

/**
 * Table 6.11's daggered rows (p383; M124): a Prey who may willingly leave never submits to the acts of violence,
 * killing or torture, nor to any incentive (the dagger is on the Incentive heading), and most of the acts expose.
 */
export const DAGGERED_DURESS = Object.freeze(["actViolence", "actKilling", "actTorture"]);

/** The interrogation situation in which the Prey may willingly leave (Table 6.11). */
export const FREE_TO_LEAVE = "leave";

/**
 * The lethal damage an act of violence must deal (p382; M124): 5, or 1/4 the target's total wound points (rounded up),
 * whichever is lower.
 * @param {number} wounds The target's wound points.
 * @returns {number}
 */
export const violenceThreshold = (wounds) => Math.max(1, Math.min(5, Math.ceil((Number(wounds) || 0) / 4)));

/**
 * The lethal damage an act of torture must deal without a critical injury (p382; M124): 10, or 1/3 the target's total
 * wound points (rounded up), whichever is lower.
 * @param {number} wounds
 * @returns {number}
 */
export const tortureThreshold = (wounds) => Math.max(1, Math.min(10, Math.ceil((Number(wounds) || 0) / 3)));

/**
 * Whether an act qualifies for its Table 6.11 row (p382): enough lethal damage, or for torture a critical injury.
 * @param {"violence"|"torture"} act
 * @param {{damage: number, wounds: number, critical?: boolean}} input
 * @returns {boolean}
 */
export function actQualifies(act, { damage, wounds, critical = false }) {
	if (act === "torture") return Boolean(critical) || (Number(damage) || 0) >= tortureThreshold(wounds);
	return (Number(damage) || 0) >= violenceThreshold(wounds);
}

/**
 * The exposure an act that qualifies commits (Table 6.11 †, p383; Table 7.7, p438; M143), as an honor code infraction
 * for the interrogator: torture is brutal force, whatever the reason; an act of violence harms the Prey, which the honor
 * code counts only when the Prey is a bystander. Whether it was intended is the GC's call, as for every flag.
 * @param {"violence"|"torture"} act
 * @param {{bystander?: boolean}} [options]
 * @returns {{group: "honorCode", key: string}|null}
 */
export function actInfraction(act, { bystander = false } = {}) {
	if (act === "torture") return { group: "honorCode", key: "brutality" };
	if (act === "violence" && bystander) return { group: "honorCode", key: "harm" };
	return null;
}

/**
 * The incentives an interrogation's setup offers (Table 6.11, p383; M124): they stack, so the setup holds them as ticks
 * by key (`incentives`).
 * @param {object} setup
 * @returns {string[]} Keys of INTERROGATION_MODIFIERS.incentive.
 */
export function incentivesOf(setup) {
	const held = setup?.incentives ?? {};
	return Object.keys(held).filter((key) => held[key] && key !== "none" && Object.hasOwn(INTERROGATION_MODIFIERS.incentive, key));
}

/**
 * Whether a Prey free to leave refuses a duress or the incentives (Table 6.11 †, p383).
 * @param {object} setup
 * @param {"duress"|"incentive"} group
 * @param {string} key
 * @returns {boolean}
 */
export const refusedByFreePrey = (setup, group, key) => setup?.situation === FREE_TO_LEAVE
	&& (group === "incentive" ? key !== "none" : DAGGERED_DURESS.includes(key));

// ---------- Manhunts ----------

/** A manhunt's starting Lead by the starting search radius (p385). */
export const MANHUNT_RADIUS = Object.freeze({ neighborhood: 4, city: 5, state: 6, country: 7, continent: 8 });

/**
 * Table 6.13: Publicity Limits (p385). An authority or notoriety of `null`
 * means there's no limit.
 */
export const PUBLICITY = Object.freeze({
	authority: { conspiracy: 3, littleKnown: 5, questioned: 7, feared: 9, public: null },
	notoriety: { inconsequential: 0, interesting: 1, significant: 2, urgent: 4, vital: null }
});

/**
 * The most publicity a manhunt can take; it's called off on reaching it (p384).
 * @param {string} authority
 * @param {string} notoriety
 * @returns {number|null} Null for no limit.
 */
export function publicityLimit(authority, notoriety) {
	const base = PUBLICITY.authority[authority];
	const extra = PUBLICITY.notoriety[notoriety];
	if (base == null || extra == null) return null;
	return base + extra;
}

/**
 * Table 6.14: Manhunt Modifiers (p386): check and error modifiers for the
 * Predator and the Prey. `per` rows count (each Prey above 3, each person
 * given medical help). The Prey's actions are those of the last 24 hours.
 */
export const MANHUNT_MODIFIERS = Object.freeze({
	hiddenOrganization: { check: [-6, 0], error: [2, 0] },
	largePreyGroup: { check: [0, -1], error: [0, 0], per: true },
	hated: { check: [-2, 0], error: [0, 0] },
	feared: { check: [-4, 0], error: [0, -2] },
	approved: { check: [0, -2], error: [0, 0] },
	scrutinized: { check: [0, -4], error: [-2, 0] },
	recognized: { check: [0, -4], error: [0, 1] },
	publicTransport: { check: [0, -4], error: [0, 1] },
	traceableCalls: { check: [0, -2], error: [0, 0] },
	traceableId: { check: [0, -2], error: [0, 0] },
	medical: { check: [0, -4], error: [0, 1], per: true },
	spentThousands: { check: [0, -2], error: [0, 0] },
	spentTensOfThousands: { check: [0, -4], error: [0, 0] },
	spentFiftyThousandsPlus: { check: [0, -6], error: [0, 0] },
	traveled: { check: [0, -2], error: [0, 0] }
});

/** Table 6.14's money-spent rows, smallest first (p386): bands of one sum, so only one of them applies. */
export const MANHUNT_SPENDING = Object.freeze(["spentThousands", "spentTensOfThousands", "spentFiftyThousandsPlus"]);

/**
 * The manhunt modifiers with one money-spent band at most (Table 6.14, p386): the one just ticked, given `chosen`, else
 * the largest ticked.
 * @param {Record<string, unknown>} [modifiers]
 * @param {string} [chosen] The row the GC just ticked.
 * @returns {Record<string, unknown>}
 */
export function oneSpendingBand(modifiers = {}, chosen = "") {
	const ticked = MANHUNT_SPENDING.filter((key) => Number(modifiers?.[key]) > 0);
	const keep = ticked.includes(chosen) ? chosen : ticked.at(-1);
	const next = { ...modifiers };
	for (const key of MANHUNT_SPENDING) if (key !== keep && key in next) next[key] = 0;
	return next;
}

/** Each clue a profile turns up adds +2 to the Predator's later manhunt checks (p387). */
export const CLUE_BONUS = 2;

/**
 * Table 6.15: Profiling Delay (p387), by the Lead as the profile sees it:
 * when the profiler arrives, and the Canvass Area or Perception DC. At 6
 * or more there's nothing to find. `delay` is the roll of how long before
 * or after the Prey (M123): `formula` in `unit`s, times `times`; the same
 * time has none, as the GC's to say.
 * @param {number} lead
 * @returns {{arrival: string, dc: number|null, delay: {formula: string, times: number, unit: "minute"|"hour", before: boolean}|null}}
 */
export function profilingDelay(lead) {
	const rows = [
		{ arrival: "before", dc: 15, delay: { formula: "1d4", times: 1, unit: "hour", before: true } },
		{ arrival: "same", dc: 20, delay: null },
		{ arrival: "minutes", dc: 25, delay: { formula: "4d4", times: 1, unit: "minute", before: false } },
		{ arrival: "tensOfMinutes", dc: 30, delay: { formula: "2d4", times: 10, unit: "minute", before: false } },
		{ arrival: "hours", dc: 35, delay: { formula: "1d6", times: 1, unit: "hour", before: false } },
		{ arrival: "manyHours", dc: 40, delay: { formula: "4d6", times: 1, unit: "hour", before: false } }
	];
	// A Lead that isn't a whole number still reads a row (M157).
	const row = Math.max(0, Math.trunc(Number(lead)) || 0);
	if (row >= rows.length) return { arrival: "days", dc: null, delay: null };
	return rows[row];
}

/** Table 6.14's −1 to the Prey's check is for each member of the Prey group above this many (p386). */
export const LARGE_PREY_GROUP = 3;

/**
 * How many of a manhunt's Prey count for Table 6.14's large group row (p386; M123): each member above 3.
 * @param {number} members
 * @returns {number}
 */
export const largePreyCount = (members) => Math.max(0, (Math.trunc(Number(members)) || 0) - LARGE_PREY_GROUP);

/**
 * The Lead a profile works from (p387): 1 more if the Prey has a cover
 * identity, 2 more after a Fake Out, and 1 less for every 2 times Profile is
 * chosen beyond the first. The real Lead doesn't change.
 * @param {object} input
 * @param {number} input.lead
 * @param {number} input.count      Times Profile was chosen.
 * @param {boolean} [input.cover=false]
 * @param {boolean} [input.fakeOut=false]
 * @returns {number}
 */
export function profileLead({ lead, count, cover = false, fakeOut = false }) {
	return lead + (cover ? 1 : 0) + (fakeOut ? 2 : 0) - beyondFirst(count, 2);
}

// ---------- Seduction ----------

/** A seduction's starting Lead compares Career Levels (p389). */
export const seductionStartingLead = (predatorLevel, preyLevel) => comparedLead(predatorLevel, preyLevel);

// ---------- Round length ----------

/**
 * How long this round takes, in seconds (p367, p370, p373, p377, p382,
 * p385, p389), then halved for each Haste, rounded down, never below 5
 * minutes (or the round itself if that's shorter).
 * @param {object} conflict
 * @param {object} [options]
 * @param {string|null} [options.predatorStrategy] The Predator's Strategy key this round.
 * @param {string|null} [options.iceMan] The hacking Prey's rating Ice Man raises, while they hold it (p39).
 * @returns {number|null} Null when it can't be known yet (the Predator hasn't picked).
 */
export function roundLength(conflict, { predatorStrategy = null, iceMan = null } = {}) {
	const setup = conflict.setup ?? {};
	let seconds = null;
	switch (conflict.type) {
		case "chase":
			seconds = setup.ships ? SHIP_ROUND : ROUND_SECONDS;
			break;
		case "brainwashing":
		case "infiltration":
			seconds = APPROACHES[conflict.type][setup.approach]?.round ?? null;
			break;
		case "hacking": {
			const computer = (role) => conflict.sides[sideOf(conflict, role)]?.stats?.computer ?? 0;
			seconds = hackRound(conflict.lead, setup.access, computer("predator") - (iceManRating(computer("prey"), "computer", iceMan) ?? 0));
			break;
		}
		case "interrogation": {
			const time = findStrategy("interrogation", predatorStrategy)?.time;
			const factor = INTERROGATION_MODIFIERS.situation[setup.situation]?.round ?? 1;
			seconds = time ? time * factor : null;
			break;
		}
		case "manhunt":
			seconds = DAY;
			break;
		case "seduction":
			seconds = findStrategy("seduction", predatorStrategy)?.time ?? null;
			break;
	}
	if (seconds == null) return null;
	for (let step = 0; step < (conflict.haste ?? 0); step++) seconds = Math.max(Math.min(seconds, HASTE_FLOOR), Math.floor(seconds / 2));
	return pacedLength(seconds, conflict) + favorTimeThisRound(conflict);
}

/**
 * What favors called in this round add to its length (p390; M143): `conflict.favorTime`, kept for the round it was
 * called in, so a length worked out again after the reveal keeps it.
 * @param {object} conflict
 * @returns {number} Seconds.
 */
export const favorTimeThisRound = (conflict) => (conflict.favorTime?.round === (conflict.round ?? 1) ? wholeNumber(conflict.favorTime.seconds) : 0);

/** What Breaking Points and Hold Out do to a round's length: half or twice as long (p210–211). */
export const PACES = Object.freeze({ halve: 0.5, double: 2 });

/**
 * A round's length with this round's paces (`conflict.paced`: each side's {round, pace}), taken for +1 error range
 * on that side's check (Breaking Points, Hold Out; p210–211). Halving rounds down, to at least 1 second.
 * @param {number} seconds
 * @param {object} conflict
 * @returns {number}
 */
export function pacedLength(seconds, conflict) {
	let result = seconds;
	for (const entry of Object.values(conflict.paced ?? {})) {
		if (entry?.round !== conflict.round || !PACES[entry.pace]) continue;
		result = Math.max(1, Math.floor(result * PACES[entry.pace]));
	}
	return result;
}

/** The error range a side's pace adds to its check this round (p210–211). */
export const PACE_ERROR = 1;

/**
 * Whether a side has paced this round, adding PACE_ERROR to its check.
 * @param {object} conflict
 * @param {string} side
 * @returns {boolean}
 */
export const pacedThisRound = (conflict, side) => conflict.paced?.[side]?.round === conflict.round && Boolean(PACES[conflict.paced[side].pace]);

/**
 * A length in seconds as the largest whole unit: days, hours, minutes, rounds or seconds.
 * @param {number} seconds
 * @returns {{count: number, unit: "days"|"hours"|"minutes"|"rounds"|"seconds"}}
 */
export function splitDuration(seconds) {
	for (const [unit, size] of [["days", DAY], ["hours", HOUR], ["minutes", MINUTE]]) {
		if (seconds >= size && seconds % size === 0) return { count: seconds / size, unit };
	}
	if (seconds >= HOUR) return { count: Math.round((seconds / HOUR) * 10) / 10, unit: "hours" };
	if (seconds >= MINUTE) return { count: Math.round((seconds / MINUTE) * 10) / 10, unit: "minutes" };
	if (seconds >= ROUND_SECONDS && seconds % ROUND_SECONDS === 0) return { count: seconds / ROUND_SECONDS, unit: "rounds" };
	return { count: seconds, unit: "seconds" };
}

/**
 * How much of each round a side must be present and involved for, by conflict and role (p370, p373, p377, p382,
 * p385, p389; M143): `whole` for all of it, `half` for at least half, or a fixed number of seconds. A brainwashing's
 * Prey is there for all of it by its nature. A chase's participants act through the round (p367), which sets none.
 */
export const INVOLVEMENT = Object.freeze({
	brainwashing: Object.freeze({ predator: "half", prey: "whole" }),
	// Rounded down to whole combat rounds, at least 1 (p373).
	hacking: Object.freeze({ predator: "half", prey: "half", rounds: true }),
	infiltration: Object.freeze({ predator: "whole", prey: "half" }),
	interrogation: Object.freeze({ predator: "half", prey: "half" }),
	// 4 hours of each 1-day round (p385).
	manhunt: Object.freeze({ predator: 4 * HOUR, prey: 4 * HOUR }),
	seduction: Object.freeze({ predator: "half", prey: "half" })
});

/**
 * The time a side must be present and involved for in a round of this length (p370, p373, p377, p382, p385, p389;
 * M143). Half a round is rounded up to the minute (the pages that round say up, and the rest print whole hours and
 * days), but a hack's half is rounded down to whole combat rounds, at least 1. Nothing enforces it: the GC sees it.
 * @param {object} conflict
 * @param {"predator"|"prey"} role
 * @param {number|null} seconds The round's length.
 * @returns {{seconds: number, whole: boolean}|null} Null when the conflict sets none or the length isn't known yet.
 */
export function involvement(conflict, role, seconds) {
	const rule = INVOLVEMENT[conflict?.type]?.[role];
	const length = Number(seconds);
	if (!rule || seconds == null || !Number.isFinite(length) || length <= 0) return null;
	if (rule === "whole") return { seconds: length, whole: true };
	if (typeof rule === "number") return { seconds: Math.min(rule, length), whole: rule >= length };
	const half = length / 2;
	const part = INVOLVEMENT[conflict.type].rounds
		? Math.max(ROUND_SECONDS, Math.floor(half / ROUND_SECONDS) * ROUND_SECONDS)
		: Math.ceil(half / MINUTE) * MINUTE;
	return { seconds: Math.min(part, length), whole: part >= length };
}

/** Each unit splitDuration may give a fraction of, in seconds. */
const UNIT_SECONDS = Object.freeze({ hours: HOUR, minutes: MINUTE });

/**
 * A length in seconds as a localization key and its data. One that isn't a whole number of its largest unit reads as
 * the whole units and the rest, "45 minutes, 48 seconds", never "45.8 minutes" (F-046).
 * @param {number} seconds
 * @returns {{key: string, data: object}} `data.count`, or `first` and `second` as messages of their own.
 */
export function durationMessage(seconds) {
	const whole = Math.max(0, Math.round(Number(seconds) || 0));
	const split = splitDuration(whole);
	// Past an hour, the hours and then the minutes: "2 hours, 5 minutes", not "125 minutes" (F-046).
	const { count, unit } = split.unit === "minutes" && whole >= HOUR && whole < DAY ? { count: whole / HOUR, unit: "hours" } : split;
	const size = UNIT_SECONDS[unit];
	if (Number.isInteger(count) || !size) return { key: `spycraft.conflict.durations.${unit}`, data: { count } };
	const units = Math.floor(whole / size);
	const rest = whole - units * size;
	return {
		key: "spycraft.conflict.durations.pair",
		data: {
			first: { key: `spycraft.conflict.durations.${unit}`, data: { count: units } },
			second: rest < MINUTE ? { key: "spycraft.conflict.durations.seconds", data: { count: rest } } : durationMessage(rest)
		}
	};
}

// ---------- Strategies ----------

/**
 * Whether one requirement holds.
 * @param {object} term
 * @param {object} facts
 * @param {number} facts.lead
 * @param {string} [facts.approach]
 * @param {Record<string, number|null>} [facts.stats]  Unknown stats are null or missing.
 * @param {number} [facts.clues]     The interrogation Predator's clues, added to a stat term flagged `clues`.
 * @param {string[]} [facts.feats]     Feat names, any case.
 * @param {string[]|null} [facts.abilities] Class ability keys; null when they can't be known (a flat side).
 * @param {Record<string, number>} [facts.software] Power Rating of each software the side runs.
 * @param {string} [facts.role] The side's role, for an ability open in one role alone (heldAbilities).
 * @param {string|null} [facts.mode] A chase side's mode (CHASE_MODES), for an ability open in some alone (heldAbilities).
 * @param {Record<string, number|null>} [facts.ruleUses] Uses left of the rules class abilities' Strategies spend (M108).
 * @returns {boolean|null} Null when it can't be told.
 */
export function termMet(term, facts) {
	if (term.lead) return facts.lead >= term.lead[0] && facts.lead <= term.lead[1];
	if (term.any) {
		const results = term.any.map((inner) => termMet(inner, facts));
		if (results.includes(true)) return true;
		return results.includes(null) ? null : false;
	}
	if (term.stat) {
		const value = facts.stats?.[term.stat];
		// A † requirement counts the Predator's clues on top (Table 6.12, p383).
		const extra = term.clues ? Math.max(0, facts.clues ?? 0) : 0;
		return Number.isFinite(value) ? value + extra >= term.min : null;
	}
	if (term.feat) {
		if (!facts.feats) return null;
		return facts.feats.some((name) => name.toLowerCase() === term.feat.toLowerCase());
	}
	if (term.ability) return facts.abilities ? heldAbilities(term, facts).length > 0 : null;
	if (term.software) {
		const rating = facts.software?.[term.software];
		return Number.isFinite(rating) ? rating > 0 : null;
	}
	if (term.approach) return facts.approach ? facts.approach === term.approach : null;
	return null;
}

/**
 * The class abilities of an ability term the side holds and may use in its role and chase mode: The Getaway opens
 * "That's Impossible!" only to a chase's Prey (p85; the term's `onlyAs`), Insane Stunt only on foot or driving a
 * personal vehicle (p83; `onlyIn`, F-238). An unknown role or mode doesn't rule one out.
 * @param {{ability: string[], onlyAs?: Record<string, string>, onlyIn?: Record<string, string[]>}} term
 * @param {{abilities?: string[]|null, role?: string, mode?: string|null}} facts
 * @returns {string[]}
 */
export function heldAbilities(term, facts) {
	return (term.ability ?? []).filter((key) => (facts.abilities ?? []).includes(key)
		&& (!term.onlyAs?.[key] || !facts.role || term.onlyAs[key] === facts.role)
		&& (!term.onlyIn?.[key] || !facts.mode || term.onlyIn[key].includes(facts.mode)));
}

/**
 * The uses an ability term's held abilities have left between them (M108): its `uses` names each ability's rule key, and
 * the facts' `ruleUses` how many each has left. Null when it can't be told (an NPC, or a term without uses).
 * @param {object} term
 * @param {{abilities?: string[]|null, role?: string, ruleUses?: Record<string, number|null>}} facts
 * @returns {number|null}
 */
export function abilityUsesLeft(term, facts) {
	if (!term?.ability || !term.uses || !facts?.ruleUses || !facts.abilities) return null;
	let left = 0;
	for (const key of heldAbilities(term, facts)) {
		const count = facts.ruleUses[term.uses[key]];
		if (!Number.isFinite(count)) return null;
		left += Math.max(0, count);
	}
	return left;
}

/**
 * The rule whose use a class ability's Strategy spends when it wins (M108): the first held ability's with a use left,
 * in the term's order (a Wheelman's That's Impossible! before a Transporter's Getaway). Null for a Strategy without
 * one, or when none is left or it can't be told.
 * @param {object|null} strategy
 * @param {object} facts As for termMet, with `ruleUses`.
 * @returns {string|null}
 */
export const strategyUseRule = (strategy, facts) => strategyUse(strategy, facts)?.rule ?? null;

/**
 * strategyUseRule's rule, and when its use is spent: "win" for most, "choice" for an ability whose use is choosing the
 * Strategy (Insane Stunt, The Getaway, p83, p85; F-300).
 * @param {object|null} strategy
 * @param {object} facts As for termMet, with `ruleUses`.
 * @returns {{rule: string, on: "win"|"choice"}|null}
 */
export function strategyUse(strategy, facts) {
	const term = (strategy?.requires ?? []).find((entry) => entry.ability && entry.uses);
	if (!term) return null;
	const key = heldAbilities(term, facts).find((entry) => facts.ruleUses?.[term.uses[entry]] > 0);
	return key ? { rule: term.uses[key], on: term.spendOn?.[key] === "choice" ? "choice" : "win" } : null;
}

/**
 * The rule keys every class ability's Strategy may spend (conflict-strategies.js `uses`), for the facts' `ruleUses`.
 * @param {object[]} strategies
 * @returns {string[]}
 */
export const strategyUseKeys = (strategies) => [...new Set(strategies.flatMap((strategy) => strategy.requires
	.filter((term) => term.uses).flatMap((term) => Object.values(term.uses))))];

/**
 * The parts of a requirement that can't be told: the term itself, or the open halves of an "or".
 * @param {object} term
 * @param {object} facts As for termMet.
 * @returns {object[]} Empty when the requirement's verdict is known.
 */
export function unknownTerms(term, facts) {
	if (termMet(term, facts) !== null) return [];
	return term.any ? term.any.flatMap((inner) => unknownTerms(inner, facts)) : [term];
}

/**
 * Whether a side may pick a Strategy (p365): every requirement must hold.
 * @param {object} strategy
 * @param {object} facts As for termMet.
 * @returns {{met: boolean|null, terms: {term: object, met: boolean|null, missing?: object[]}[]}} `met` is null when some
 * can't be told and none fail; a term that can't be told lists the parts that aren't known (unknownTerms).
 */
export function checkStrategy(strategy, facts) {
	// A class ability's Strategy spends a use of the ability, so it's closed once none is left (p369, p374, p377, p378,
	// p386; M108).
	const terms = strategy.requires.flatMap((term) => {
		const met = termMet(term, facts);
		if (met === null) return [{ term, met, missing: unknownTerms(term, facts) }];
		return met === true && abilityUsesLeft(term, facts) === 0 ? [{ term, met }, { term: { usesLeft: true }, met: false }] : [{ term, met }];
	});
	const met = terms.some((entry) => entry.met === false) ? false : terms.some((entry) => entry.met === null) ? null : true;
	return { met, terms };
}

/**
 * The Strategies a role may consider: the conflict's general ones and its own,
 * each with whether its requirements hold.
 * @param {string} type
 * @param {string} role
 * @param {object} facts As for termMet.
 * @returns {{strategy: object, met: boolean|null, terms: object[]}[]}
 */
export function strategyOptions(type, role, facts) {
	return strategiesFor(type)
		.filter((strategy) => strategy.side === "general" || strategy.side === role)
		.map((strategy) => ({ strategy, ...checkStrategy(strategy, facts) }));
}

/**
 * The Advantages a winning Strategy offers: its own, or for a class
 * ability's Strategy any but Victory (p369, p374, p377, p378, p386). Some
 * Advantages only make sense for one role (a Raid is the Predator's, a
 * Relocate the Prey's), so "any" is read as any that a Strategy open to the
 * winner's role offers.
 * A winner whose feats make every Strategy offer the Lead Advantage (`offersLead`: Jackrabbit Start, Relentless
 * Pursuit, p194–195) has it among them too, where the conflict has one.
 * @param {string} type
 * @param {object|null} strategy
 * @param {string} role The winner's role.
 * @param {{offersLead?: boolean}} [options]
 * @returns {string[]}
 */
export function offeredAdvantages(type, strategy, role, { offersLead = false } = {}) {
	if (!strategy) return [];
	const withLead = (keys) => (offersLead && CONFLICT_TYPES[type].advantages.includes("lead") && !keys.includes("lead") ? [...keys, "lead"] : keys);
	if (strategy.advantages !== "any") return withLead([...strategy.advantages]);
	const open = new Set(strategiesFor(type)
		.filter((entry) => (entry.side === "general" || entry.side === role) && Array.isArray(entry.advantages))
		.flatMap((entry) => entry.advantages));
	return withLead(CONFLICT_TYPES[type].advantages.filter((key) => key !== "victory" && open.has(key)));
}

/**
 * A chase Strategy's modifier to the side's Maneuver check (p368), its penalty halved, rounded down, when it's one
 * of the sides' Strategies the character's feats name (`halvedSides`): Defensive Driving the Prey's, Offensive
 * Driving the Predator's (p194). General Strategies keep theirs.
 * @param {object|null} strategy
 * @param {string[]} [halvedSides] "prey" and/or "predator".
 * @returns {number}
 */
export function strategyModifier(strategy, halvedSides = []) {
	const value = strategy?.modifier ?? 0;
	if (value >= 0 || strategy.conflict !== "chase" || !halvedSides.includes(strategy.side)) return value;
	// "Rounded down" shrinks the penalty: −3 halves to −1.
	return -Math.floor(-value / 2);
}

// ---------- The round ----------

/**
 * The modifiers each role's check takes this round besides its own
 * Strategy's: approaches (Tables 6.4, 6.8), outside contact, the top MPH
 * bonus, silhouettes, the interrogation and manhunt tables (6.11, 6.14),
 * and clues from profiling.
 * @param {object} conflict
 * @param {string} role
 * @param {object} [options]
 * @param {number|null} [options.vehicle] In a chase, which of the side's vehicles the roller drives (pilotIndex); its
 *   leader by default.
 * @returns {{label: string, value: number, error: number}[]} Rows with nothing to add are left out.
 */
export function situationModifiers(conflict, role, { vehicle = null } = {}) {
	const setup = conflict.setup ?? {};
	const index = role === "predator" ? 0 : 1;
	const rows = [];
	const add = (label, value, error = 0) => {
		if (value || error) rows.push({ label, value, error });
	};
	switch (conflict.type) {
		case "chase": {
			// The pilot of the fastest vehicle, of every vehicle in the chase (Table 6.1 **; M158): the side's roller drives
			// its leader, unless the check is another of its drivers'.
			const fastest = fastestVehicle(conflict);
			const side = sideOf(conflict, role);
			const driven = vehicle ?? pilotIndex(conflict.sides[side]) ?? 0;
			if (fastest && fastest.side === side && fastest.index === driven) add("topSpeed", ROOM[roomFor(conflict, role)]?.topBonus ?? 0);
			break;
		}
		case "brainwashing":
		case "infiltration": {
			const approach = APPROACHES[conflict.type][setup.approach];
			if (approach) add("approach", approach.check[role], approach.error[role]);
			if (conflict.type === "infiltration" && role === "prey") add("outsideContact", outsideContactBonus(setup.contactMinutes ?? 0));
			// An infiltrator the Prey strings along takes more error range with its checks each time (p381; M123).
			if (conflict.type === "infiltration" && role === "predator" && conflict.strungAlong) add("strungAlong", 0, stringAlongState(conflict.strungAlong).error);
			break;
		}
		case "hacking":
			if (role === "prey") add("silhouettes", Math.max(0, setup.silhouettes ?? 0));
			// A transfer or Research still under way past this round (p375; M124).
			add("transfer", transferPenalty(setup.transfers?.[sideOf(conflict, role)]?.seconds, conflict.duration));
			break;
		case "interrogation": {
			for (const group of ["situation", "hope", "duress"]) {
				const entry = INTERROGATION_MODIFIERS[group][setup[group]];
				// A Prey free to leave never submits to a daggered act (p383; M124).
				if (!entry || (group === "duress" && refusedByFreePrey(setup, group, setup[group]))) continue;
				add(group, entry.check[index], entry.error[index]);
			}
			// Incentives stack, the money's doubling on its own row (Table 6.11, p383; M124), and a Prey free to leave takes none.
			if (setup.situation !== FREE_TO_LEAVE) {
				let check = 0;
				let error = 0;
				for (const key of incentivesOf(setup)) {
					// An offer under the Prey's bribe minimum is no offer (Table 6.11 ††; M159).
					if (key === "money" && setup.moneyShort) continue;
					const entry = INTERROGATION_MODIFIERS.incentive[key];
					check += key === "money" && role === "predator" ? moneyIncentiveBonus(setup.moneyDoublings) : entry.check[index];
					error += entry.error[index];
				}
				add("incentive", check, error);
			}
			break;
		}
		case "manhunt": {
			const modifiers = oneSpendingBand(setup.modifiers);
			for (const [key, entry] of Object.entries(MANHUNT_MODIFIERS)) {
				const count = Math.max(0, Math.trunc(Number(modifiers[key]) || 0));
				if (count) add(key, entry.check[index] * (entry.per ? count : 1), entry.error[index] * (entry.per ? count : 1));
			}
			if (role === "predator") add("clues", CLUE_BONUS * Math.max(0, setup.clues ?? 0));
			break;
		}
	}
	return rows;
}

/** The situation rows that cover every check of a conflict, not only its opposed check (p366, p381, p387; M137). */
const EVERY_CHECK = Object.freeze(["topSpeed", "strungAlong", "clues"]);

/**
 * What a side's other checks in a conflict take besides the opposed check's DC (M137): the pilot of the fastest vehicle
 * gets the Room's top MPH bonus on every Maneuver check of the chase, Crises included (Table 6.1, p366); each clue a
 * Profile finds gives +2 on every later skill check of that manhunt (p387); an infiltrator strung along takes the error
 * range on every skill check of the infiltration (p381).
 * @param {object} conflict
 * @param {string} role
 * @param {{maneuver?: boolean, pilot?: string}} [check] Whether the check is a Maneuver check, which a chase's bonus
 *   needs, and who rolls it, whose vehicle decides it (M158).
 * @returns {{value: number, error: number, labels: string[]}}
 */
export function promptModifiers(conflict, role, { maneuver = true, pilot = "" } = {}) {
	const vehicle = conflict.type === "chase" ? pilotIndex(conflict.sides?.[sideOf(conflict, role)] ?? {}, pilot) ?? 0 : null;
	const rows = situationModifiers(conflict, role, { vehicle }).filter((row) => EVERY_CHECK.includes(row.label) && (row.label !== "topSpeed" || maneuver));
	return {
		value: rows.reduce((sum, row) => sum + row.value, 0),
		error: rows.reduce((sum, row) => sum + row.error, 0),
		labels: rows.map((row) => row.label)
	};
}

/**
 * The skill tags a side's opposed check carries (p370–389): its conflict's own
 * for its role. A Strategy's or a Twist's other skill has none (Tables 6.5–6.17
 * *, p369), and a chase's Maneuver check keeps its own Table 2.9 tags.
 * @param {string} type
 * @param {string} role
 * @param {object} [options]
 * @param {boolean} [options.alternate=false] The check uses a Strategy's or a Twist's skill.
 * @returns {string[]|null} Null when the check's own tags stand.
 */
export function conflictTags(type, role, { alternate = false } = {}) {
	const tags = CONFLICT_TYPES[type]?.tags;
	if (!tags) return null;
	return alternate ? [] : [...tags[role]];
}

/**
 * The checks a Trace, Probe, Conspiracy or Profile calls for (p375–378, p387): each a skill, its check key when it's
 * one check of the skill, and its attribute (null for the check's own). A Profile's Predator, once on the scene, makes
 * an Investigation/Canvass Area or a Search/Perception check, their pick (p387; M143).
 */
export const PROMPT_CHECKS = Object.freeze({
	trace: Object.freeze([{ skill: "computers", check: null, attribute: "int" }]),
	probe: Object.freeze([{ skill: "computers", check: null, attribute: "int" }]),
	conspiracy: Object.freeze([{ skill: "impress", check: null, attribute: "cha" }]),
	profile: Object.freeze([
		{ skill: "investigation", check: "canvassArea", attribute: null },
		{ skill: "search", check: "perception", attribute: null }
	])
});

/**
 * The check a prompt calls for: the one picked of its choices, else its first.
 * @param {string} kind A key of PROMPT_CHECKS.
 * @param {number|string|null} [pick] An index into the kind's choices.
 * @returns {{skill: string, check: string|null, attribute: string|null}|null}
 */
export function promptCheck(kind, pick = 0) {
	const choices = PROMPT_CHECKS[kind];
	if (!choices) return null;
	const index = Math.trunc(Number(pick));
	return choices[Number.isInteger(index) && index >= 0 && index < choices.length ? index : 0];
}

/** The tags of the checks a Trace, Probe or Conspiracy calls for (p375–376, p378). */
export const PROMPT_TAGS = Object.freeze({
	trace: ["CNC", "HDO", "VIS"],
	probe: ["CNC", "HDO", "VIS"],
	conspiracy: ["BRB", "DSP", "LNG"]
});

/**
 * The result of a round's opposed check (p365): who wins and by how much,
 * how many Advantages that earns, and how far critical results move the Lead.
 * Equal results go to the higher bonus, then a roll-off (p93). A cooperating
 * side a helper's critical failure ruined (p93) loses; if both are ruined,
 * nobody wins the round.
 * @param {{predator: object, prey: object}} rolls Each `{result, bonus, critical, criticalFailure, rollOff, ruined, tieBonus}`;
 *   `tieBonus` is added to a result tied with the other's (a military flight suit, p286).
 * @returns {{winner: "predator"|"prey"|null, margin: number, advantages: number, shift: number, needsRollOff: boolean, noContest?: boolean}}
 */
export function resolveRound(rolls) {
	const { predator, prey } = rolls;
	if (predator.ruined && prey.ruined) return { winner: null, margin: 0, advantages: 0, shift: 0, needsRollOff: false, noContest: true };
	// A tied result rises by a military flight suit's Constitution modifier, piloting an aircraft (p286).
	const tied = (predator.result ?? 0) === (prey.result ?? 0);
	const resultOf = (roll) => (roll.result ?? 0) + (tied ? roll.tieBonus ?? 0 : 0);
	const keys = ["result", "bonus", "rollOff"];
	let winner = predator.ruined ? "prey" : prey.ruined ? "predator" : null;
	for (const key of winner ? [] : keys) {
		const diff = key === "result" ? resultOf(predator) - resultOf(prey) : (predator[key] ?? 0) - (prey[key] ?? 0);
		if (diff) {
			winner = diff > 0 ? "predator" : "prey";
			break;
		}
	}
	if (!winner) return { winner: null, margin: 0, advantages: 0, shift: 0, needsRollOff: true };
	const loser = otherRole(winner);
	const margin = Math.max(0, resultOf(rolls[winner]) - resultOf(rolls[loser]));
	// A critical success by the winner, and a critical failure by the loser, each shift the Lead 1 their way.
	const steps = (rolls[winner].critical ? 1 : 0) + (rolls[loser].criticalFailure ? 1 : 0);
	return { winner, margin, advantages: advantageCount(margin), shift: inFavorOf(winner, steps), needsRollOff: false };
}

// ---------- Crises and other checks an Advantage calls for ----------

/**
 * How each conflict's Crisis Advantage plays (p369, p371–372, p379, p384, p389):
 * the check or save each participant makes, the DC, how much each extra pick
 * lowers the winner's DC and how low it may go, and how far skipping it
 * moves the Lead against the one who skips.
 */
export const CRISIS = Object.freeze({
	chase: { step: 5, floor: 10, skip: 3 },
	brainwashing: { step: 2, floor: 5, skip: 3 },
	infiltration: { step: 4, floor: 20, skip: 3 },
	interrogation: { step: 4, floor: 20, skip: 2 },
	seduction: { step: 4, floor: 20, skip: 2 }
});

/** Trace and Probe checks can be skipped for 2 Lead the winner's way (p375–376). */
export const SOFTWARE_SKIP = 2;

/**
 * A role's Crisis DC before the winner's reduction.
 * @param {object} conflict
 * @param {string} role
 * @param {object} levels Career Levels by role; an NPC's is the Threat Level (p371).
 * @returns {number}
 */
export function crisisDc(conflict, role, levels) {
	const opponent = levels[otherRole(role)] ?? 0;
	switch (conflict.type) {
		case "chase":
			return ROOM[roomFor(conflict, role)]?.crisisDc ?? ROOM.open.crisisDc;
		case "brainwashing":
			return 10 + Math.ceil(opponent / 2);
		case "infiltration": {
			if (role === "prey") return 25 + (levels.predator ?? 0);
			const org = infiltratedOrganization(conflict);
			const ratings = ["goals", "history", "image", "sites", "tools"].map((key) => org[key] ?? 0).sort((a, b) => b - a);
			return 25 + ratings[0] + ratings[1];
		}
		default:
			return 25 + opponent;
	}
}

/**
 * What each role rolls in a Crisis: a check as `{skill, attribute, check}`,
 * or a save the participant chooses as `{saves}`.
 * @param {object} conflict
 * @param {string} role
 * @returns {{skill?: string, attribute?: string, check?: string|null, saves?: string[], maneuver?: boolean}}
 */
export function crisisCheck(conflict, role) {
	switch (conflict.type) {
		case "chase":
			return { maneuver: true };
		case "brainwashing":
			return { saves: ["fortitude", "will"] };
		case "infiltration":
			return role === "predator" ? { skill: "impress", attribute: "cha", check: null } : { skill: "security", attribute: "int", check: null };
		case "interrogation":
			return { skill: "senseMotive", attribute: "wis", check: null };
		default:
			return { skill: "cultures", attribute: "cha", check: null };
	}
}

/**
 * A Crisis's two checks (p365): the winner's DC drops with each extra pick.
 * @param {object} conflict
 * @param {string} winner The winning role.
 * @param {number} count  Times Crisis was chosen.
 * @param {object} levels Career Levels by role.
 * @returns {{role: string, dc: number, skip: number}[]}
 */
export function crisisPrompts(conflict, winner, count, levels) {
	const rules = CRISIS[conflict.type];
	return ROLES.map((role) => {
		const base = crisisDc(conflict, role, levels);
		const dc = role === winner ? Math.max(Math.min(base, rules.floor), base - rules.step * beyondFirst(count)) : base;
		return { role, dc, skip: rules.skip };
	});
}

/**
 * Who makes a side's Crisis check (p369, p372; M123): each participant, its roller and those who help; in a chase, each
 * vehicle, which its driver rolls for. A side with no character still makes one, the GC's flat roll ("").
 * @param {string} type
 * @param {{roller?: string, helpers?: string[], vehicle?: string, vehicles?: string[], drivers?: string[]}} side
 * @returns {string[]} UUIDs, or [""].
 */
export function crisisRollers(type, side) {
	// Each vehicle's driver, its leader's first (p365, p369; M158); one with no driver crashes (p293), the GC's roll.
	if (type === "chase" && sideVehicles(side).length) {
		const drivers = sideDrivers(side);
		const rollers = [...new Set([side.roller || drivers[0] || "", ...drivers.slice(1)])];
		return rollers.length ? rollers : [""];
	}
	const rollers = [...new Set([side?.roller, ...(side?.helpers ?? [])].filter(Boolean))];
	return rollers.length ? rollers : [""];
}

/**
 * How a Crisis ends once everyone has rolled or skipped (p369, p372, p379,
 * p384, p389). Each who skips gives the opponent Lead. A side fails only when
 * every one of its participants failed (M123). If exactly one side fails, the
 * other wins; if both do, it goes on, except in a chase, where each who
 * fails crashes and a crash takes that side out.
 * @param {string} type
 * @param {Record<"predator"|"prey", "pass"|"fail"|"skip"|("pass"|"fail"|"skip")[]>} results Each role's, or each of its
 *   participants'.
 * @returns {{shift: number, winner: "predator"|"prey"|"none"|null, failed: string[]}}
 */
export function resolveCrisis(type, results) {
	const rules = CRISIS[type];
	const listed = Object.fromEntries(ROLES.map((role) => [role, [results[role]].flat().filter(Boolean)]));
	let shift = 0;
	for (const role of ROLES) shift += listed[role].filter((status) => status === "skip").length * inFavorOf(otherRole(role), rules.skip);
	const failed = ROLES.filter((role) => listed[role].length > 0 && listed[role].every((status) => status === "fail"));
	let winner = null;
	if (failed.length === 1) winner = otherRole(failed[0]);
	else if (failed.length === 2 && type === "chase") winner = "none";
	return { shift, winner, failed };
}

// ---------- Advantages ----------

/**
 * How much a Shred takes off identities or cover (p372, p381, p387): 1, and 1 more for every 2 times it's chosen beyond
 * the first, plus what the winner's abilities take off beyond that (Permanent Record, p76; M93).
 * @param {number} count
 * @param {number} [extra=0]
 * @returns {number}
 */
export const shredAmount = (count, extra = 0) => 1 + beyondFirst(count, 2) + Math.max(0, Math.trunc(extra) || 0);

/**
 * Cover identities after a Shred (p372, p381, p387): the lowest loses 1, and
 * 1 more for every 2 times Shred is chosen beyond the first. One that hits 0
 * is blown, and the rest moves on to the next lowest.
 * Permanent Record takes the winner's Wisdom modifier more (at least 1, p76; M93).
 * @param {number[]} covers Power Ratings.
 * @param {number} count
 * @param {number} [extra=0] What the winner's abilities take off beyond it.
 * @returns {{covers: number[], blown: number}}
 */
export function shredCovers(covers, count, extra = 0) {
	let left = shredAmount(count, extra);
	const sorted = [...covers].filter((rating) => rating > 0).sort((a, b) => a - b);
	let blown = 0;
	while (left > 0 && sorted.length) {
		sorted[0] -= 1;
		left -= 1;
		if (sorted[0] <= 0) {
			sorted.shift();
			blown += 1;
		}
	}
	return { covers: sorted, blown };
}

/** Fade can't raise a cover identity above 7; with none, it makes one at 2 (p379, p387). */
export const FADE_MAX = 7;
export const FADE_NEW = 2;

/**
 * Cover identities after a Fade: the lowest gains 1, and 1 more for every 2
 * times it's chosen beyond the first, up to 7. With none, the side gains one at 2.
 * @param {number[]} covers
 * @param {number} count
 * @returns {number[]}
 */
export function fadeCovers(covers, count) {
	const sorted = [...covers].filter((rating) => rating > 0).sort((a, b) => a - b);
	// With none, the new cover is the lowest, so the extra picks raise it too (p379, p387; M157).
	if (!sorted.length) return [Math.min(FADE_MAX, FADE_NEW + beyondFirst(count, 2))];
	// Raised to 7 at most, never lowered: a cover above 7 stays where it is (M157).
	sorted[0] = Math.max(sorted[0], Math.min(FADE_MAX, sorted[0] + 1 + beyondFirst(count, 2)));
	return sorted.sort((a, b) => a - b);
}

/**
 * The numbers an Advantage chosen `count` times in one round comes to, for
 * the card (p367–390). Advantages without numbers give an empty object.
 * @param {string} type
 * @param {string} key
 * @param {number} count
 * @returns {Record<string, number>}
 */
export function advantageNumbers(type, key, count) {
	const everyTwo = 1 + beyondFirst(count, 2);
	switch (key) {
		case "lead": return { amount: everyTwo };
		case "attack": return { bonus: 4 + 2 * beyondFirst(count), threat: beyondFirst(count) };
		case "defense": return { bonus: 4 + 2 * beyondFirst(count), error: beyondFirst(count) };
		case "impact": return { reduction: 4 * beyondFirst(count), dice: count };
		case "pause": return { rounds: count, publicity: type === "manhunt" ? count : 0 };
		case "room": return { grades: count };
		case "stress": return { dice: count };
		case "haste": return { halvings: count };
		case "alterMemory": return { events: count };
		case "revelation": return { dice: count };
		case "slip": return { secrets: everyTwo, penalty: 6 + 2 * beyondFirst(count) };
		case "favor": return { penalty: 6 + 2 * beyondFirst(count) };
		case "charm":
		case "disappoint": return { grades: 1 + beyondFirst(count, 3) };
		case "splinter": return { rounds: count };
		case "shred":
		case "fade": return { amount: everyTwo };
		case "accessPoint": return { hours: Math.min(4, everyTwo) };
		case "freeTime": return { hours: Math.min(3, everyTwo) };
		case "intelligence":
		case "reconnaissance": return { pieces: everyTwo };
		case "relocate": return { sites: everyTwo };
		case "transfer": return { sites: 1 + beyondFirst(count, 3) };
		case "conspiracy": return { targets: count };
		case "convert": return { rounds: count };
		case "coreCommand":
		case "seizeControl": return { count };
		case "extractFile": return { files: everyTwo };
		case "elude": return { rounds: count };
		case "silhouette":
		case "backDoor": return { count };
		case "outcry": return { amount: everyTwo };
		case "publicSupport": return { amount: 2 + beyondFirst(count, 2) };
		case "fakeOut": return { profiles: everyTwo };
		default: return {};
	}
}

/** How far advantageStep looks for an Advantage's growth, and the pick count it reads a cap at. */
const STEP_EVERY = [1, 2, 3];
const STEP_FAR = 99;

/**
 * What each extra pick of an Advantage in the same round adds (p369, p371–372, p375–376, p379–382, p384, p387–390),
 * read off the numbers the tracker itself uses: for each number that grows, how many extra picks it takes (`every`),
 * what they add (`amount`), and the most it reaches where it's capped (`max`). A Crisis lowers the winner's DC to a
 * floor, Trace and Probe raise their DC, and a Profile counts the Lead lower.
 * @param {string} type
 * @param {string} key
 * @returns {Record<string, {every: number, amount: number, max?: number}>|null} Null when extra picks add nothing.
 */
export function advantageStep(type, key) {
	if (key === "crisis") return CRISIS[type] ? { dc: { every: 1, amount: CRISIS[type].step, floor: CRISIS[type].floor } } : null;
	if (key === "trace" || key === "probe") return { dc: { every: 1, amount: softwareDc(0, 2) - softwareDc(0, 1) } };
	if (key === "profile") {
		const every = STEP_EVERY.find((picks) => profileLead({ lead: 0, count: 1 + picks }) !== profileLead({ lead: 0, count: 1 }));
		return every ? { lead: { every, amount: profileLead({ lead: 0, count: 1 }) - profileLead({ lead: 0, count: 1 + every }) } } : null;
	}
	const base = advantageNumbers(type, key, 1);
	const steps = {};
	for (const [name, first] of Object.entries(base)) {
		const every = STEP_EVERY.find((picks) => advantageNumbers(type, key, 1 + picks)[name] !== first);
		if (!every) continue;
		const far = advantageNumbers(type, key, STEP_FAR)[name];
		const capped = far === advantageNumbers(type, key, STEP_FAR + 2 * every)[name];
		steps[name] = { every, amount: advantageNumbers(type, key, 1 + every)[name] - first, ...(capped ? { max: far } : {}) };
	}
	return Object.keys(steps).length ? steps : null;
}

/**
 * How many of the opponent's a hack's Back Door or Silhouette Advantage
 * could wipe out (p375): Back Door wipes the Prey's silhouettes, and
 * Silhouette the Predator's back doors, this hack's and an earlier one's.
 * @param {object} setup The hack's setup.
 * @param {"backDoor"|"silhouette"} key
 * @returns {number}
 */
export function hackWipes(setup, key) {
	if (key === "backDoor") return Math.max(0, Math.trunc(setup?.silhouettes ?? 0));
	if (key === "silhouette") return (Number.isFinite(setup?.backDoor) ? 1 : 0) + (Number.isFinite(setup?.priorBackDoor) ? 1 : 0);
	return 0;
}

/**
 * Apply the Advantages the winner chose (p365–390) to a conflict. Returns
 * the new conflict, and what the Foundry side still has to do: roll stress,
 * hand out bonus dice, and put up the checks a Crisis, Trace, Probe,
 * Conspiracy or Profile calls for.
 * @param {object} conflict
 * @param {object} input
 * @param {string} input.winner   The winning role.
 * @param {Record<string, number>} input.choices Times each Advantage was chosen.
 * @param {boolean} [input.spendSmash=false] A winner with Smash spends 1 (p367).
 * @param {object} [input.levels] Career Levels by role, for Crisis DCs.
 * @param {string} [input.room] The grade a chase's Room Advantage leaves it in (roomChoices).
 * @param {number} [input.smashInstead=0] Extra Lead from a chase's Lead Advantage taken off the
 *   opponent's Smash instead (p369).
 * @param {number} [input.leadShift=0] What the campaign adds to a Lead Advantage (speed-frame, thriller; p410).
 * @param {number} [input.wipes=0] How many Back Door or Silhouette Advantages wipe out one of the opponent's
 *   silhouettes or back doors instead (p375); see hackWipes.
 * @param {number} [input.coverCut=0] What a Shred takes off beyond its own, by the winner's abilities (Permanent Record, p76).
 *   `ended` is the winning side, or "none", when an Advantage ends the conflict.
 * @returns {{conflict: object, lead: {from: number, to: number}, stress: number, dice: number, prompts: object[], ended: string|null,
 *   reason: string, notes: string[]}} `reason` names an ending with no winner that isn't a Halt (`extraction`).
 */
export function applyAdvantages(conflict, {
	winner, choices, spendSmash = false, levels = {}, room = null, smashInstead = 0, leadShift = 0, wipes = 0, coverCut = 0
}) {
	const next = structuredClone(conflict);
	const setup = next.setup ?? (next.setup = {});
	const loser = otherRole(winner);
	const winnerSide = sideOf(next, winner);
	const loserSide = sideOf(next, loser);
	const count = (key) => Math.max(0, Math.trunc(choices[key] ?? 0));
	const from = next.lead;
	const prompts = [];
	const notes = [];
	let ended = null;

	// The Lead first, so a back door records where it ends up. In a chase, each extra point may come off
	// the opponent's Smash instead (p369).
	if (count("lead")) {
		// Speed-frame adds 1 to a Lead Advantage, thriller takes 1 off, never below 0 (p410).
		const amount = Math.max(0, advantageNumbers(next.type, "lead", count("lead")).amount + (Math.trunc(leadShift) || 0));
		const opponentSmash = next.type === "chase" && setup.smash?.side === loserSide ? setup.smash.points : 0;
		const instead = Math.max(0, Math.min(Math.trunc(smashInstead) || 0, amount - 1, opponentSmash));
		next.lead += inFavorOf(winner, amount - instead);
		if (instead) setup.smash = setup.smash.points - instead > 0 ? { side: loserSide, points: setup.smash.points - instead } : { side: null, points: 0 };
	}
	if (count("room") && next.type === "chase" && room && roomChoices(setup.room, count("room")).includes(room)) setup.room = room;
	// A Favor is owed until the winner calls it in, which costs a point of Lead (p389). One won with a Strategy Table
	// 6.17 marks ** adds the favor's own time to the round it's done in (p390; M143).
	if (count("favor")) {
		const favors = next.sides[winnerSide].favors ?? [];
		const timed = favorTimed(next, winnerSide);
		next.sides[winnerSide].favors = [...favors, {
			penalty: advantageNumbers(next.type, "favor", count("favor")).penalty, round: next.round ?? 1, ...(timed ? { timed } : {})
		}];
	}
	// Splinter turns the Prey group's next checks into team checks at its lowest bonus (p372).
	if (count("splinter")) next.sides[loserSide].splinter = { from: (next.round ?? 1) + 1, rounds: count("splinter") };
	if (next.type === "chase" && spendSmash && setup.smash?.side === winnerSide && setup.smash.points > 0) {
		setup.smash = { side: winnerSide, points: setup.smash.points - 1 };
		if (setup.smash.points <= 0) setup.smash = { side: null, points: 0 };
		if (winner === "predator") next.lead -= 1;
		else notes.push("smashDefense");
	}
	if (count("pause")) {
		next.paused = (next.paused ?? 0) + count("pause");
		if (next.type === "manhunt") setup.publicity = Math.max(0, (setup.publicity ?? 0) - count("pause"));
	}
	// Haste shortens the round after this one (p372); `haste` is what shortens this one.
	if (count("haste")) next.hasteNext = (next.hasteNext ?? 0) + count("haste");
	if (count("newApproach") % 2) {
		const approaches = Object.keys(APPROACHES[next.type] ?? {});
		if (approaches.length) setup.approach = approaches.find((key) => key !== setup.approach) ?? setup.approach;
	}
	// A Twist opens other skills for the winner's next opposed check; it remembers the round it was won in.
	if (count("twist")) next.sides[winnerSide].twist = next.round ?? 1;
	if (count("shred")) {
		const { covers, blown } = shredCovers(next.sides[loserSide].covers ?? [], count("shred"), coverCut);
		next.sides[loserSide].covers = covers;
		if (blown) notes.push("coverBlown");
	}
	if (count("fade")) next.sides[winnerSide].covers = fadeCovers(next.sides[winnerSide].covers ?? [], count("fade"));
	// Each Back Door or Silhouette either wipes out one of the opponent's, or adds the winner's own (p375).
	if (count("backDoor")) {
		const wiped = Math.min(wholeNumber(wipes), count("backDoor"), hackWipes(setup, "backDoor"));
		setup.silhouettes = (setup.silhouettes ?? 0) - wiped;
		if (count("backDoor") > wiped) setup.backDoor = next.lead;
	}
	if (count("silhouette")) {
		const wiped = Math.min(wholeNumber(wipes), count("silhouette"), hackWipes(setup, "silhouette"));
		// This hack's back door goes first, then one left by an earlier hack.
		for (let index = 0; index < wiped; index++) {
			if (Number.isFinite(setup.backDoor)) setup.backDoor = null;
			else {
				setup.priorBackDoor = null;
				setup.priorBackDoorWiped = true;
			}
		}
		setup.silhouettes = (setup.silhouettes ?? 0) + count("silhouette") - wiped;
	}
	if (count("elude")) next.sides[winnerSide].elude = Math.max(next.sides[winnerSide].elude ?? 0, count("elude") + 1);
	if (count("outcry")) setup.publicity = (setup.publicity ?? 0) + advantageNumbers(next.type, "outcry", count("outcry")).amount;
	if (count("publicSupport")) {
		setup.publicity = Math.max(0, (setup.publicity ?? 0) - advantageNumbers(next.type, "publicSupport", count("publicSupport")).amount);
	}
	if (count("fakeOut")) setup.fakeOuts = (setup.fakeOuts ?? 0) + advantageNumbers(next.type, "fakeOut", count("fakeOut")).profiles;

	if (count("crisis") && CRISIS[next.type]) {
		// Each participant makes it, a vehicle's driver for it in a chase (p369, p372; M123).
		for (const prompt of crisisPrompts(next, winner, count("crisis"), levels)) {
			const side = sideOf(next, prompt.role);
			for (const actor of crisisRollers(next.type, next.sides[side])) prompts.push({ kind: "crisis", side, dc: prompt.dc, skip: prompt.skip, actor });
		}
	}
	for (const kind of ["trace", "probe"]) {
		if (!count(kind)) continue;
		// Elude lowers Trace software aimed at its winner (p375).
		const eluding = kind === "trace" && (next.sides[loserSide].elude ?? 0) > 0 ? ELUDE_TRACE : 0;
		const rating = Math.max(0, (next.sides[winnerSide].software?.[kind] ?? 0) - eluding);
		prompts.push({ kind, side: loserSide, dc: softwareDc(rating, count(kind)), skip: SOFTWARE_SKIP, winner: winnerSide });
	}
	if (count("conspiracy")) {
		const history = infiltratedOrganization(next).history ?? 0;
		prompts.push({ kind: "conspiracy", side: sideOf(next, "predator"), dc: 10 + 5 * history, targets: count("conspiracy") });
	}
	if (count("profile")) {
		const lead = profileLead({
			lead: next.lead,
			count: count("profile"),
			cover: (next.sides[sideOf(next, "prey")].covers ?? []).length > 0,
			fakeOut: (setup.fakeOuts ?? 0) > 0
		});
		if (setup.fakeOuts) setup.fakeOuts -= 1;
		const delay = profilingDelay(lead);
		if (delay.dc == null) notes.push("profileTooLate");
		else prompts.push({ kind: "profile", side: winnerSide, dc: delay.dc, arrival: delay.arrival, delay: delay.delay });
	}

	// Each Swap trades the roles and adds 1 to the Lead (p369, p390). It goes last, so the checks above
	// are set by the roles the round was fought in.
	for (let index = 0; index < count("swap"); index++) {
		next.predator = otherSide(next.predator);
		next.lead += 1;
	}

	// Extraction ends an infiltration as Halt does, with no winner: no covers blown, no bar on trying again and no dice
	// for the Prey, who may trigger no events because of it (p379; M137). Its reason says the infiltrator got out.
	let reason = "";
	if (count("victory")) ended = winnerSide;
	else if (count("halt")) ended = "none";
	else if (count("extraction")) {
		ended = "none";
		reason = "extraction";
	}
	next.lead = clampLead(next.lead) ?? from;
	return {
		conflict: next,
		lead: { from, to: next.lead },
		stress: count("stress"),
		dice: count("revelation"),
		prompts,
		ended,
		reason,
		notes
	};
}

/**
 * Whether a Favor the side won this round takes its own time on the clock (p390, Table 6.17 **; M143): the side's
 * Strategy this round is one of the five the table marks. The table's marks are followed, not the cards'.
 * @param {object} conflict
 * @param {string} side
 * @returns {boolean}
 */
export function favorTimed(conflict, side) {
	return conflict.type === "seduction" && Boolean(findStrategy("seduction", conflict.strategies?.[side])?.favorTime);
}

/**
 * The seconds a favor adds to the round it's done in (p390; M143): the time it takes, in minutes as the GC gives it,
 * for a favor won with a marked Strategy; none for any other.
 * @param {{timed?: boolean}|null} favor
 * @param {number} minutes
 * @returns {number}
 */
export const favorSeconds = (favor, minutes) => (favor?.timed ? wholeNumber(minutes) * MINUTE : 0);

/**
 * Call in a Favor a side is owed (p389): the loser does the favor, and the
 * Lead moves 1 toward the side that owed it. A favor that takes its own time adds it to this round's length (p390),
 * kept in `favorTime` for roundLength.
 * @param {object} conflict
 * @param {string} side The side calling it in.
 * @param {object} [options]
 * @param {number} [options.minutes=0] How long a timed favor takes (favorSeconds).
 * A favor still owed when the seduction ends ("We Had Some Good Times" offers Favor with Halt, p492) may be called in
 * after it, with no Lead left to move and no round to lengthen.
 * @returns {{conflict: object, favor: {penalty: number, round: number, timed?: boolean}, seconds: number}|null} Null when
 *   none is owed. `seconds` is what the round grew by.
 */
export function demandFavor(conflict, side, { minutes = 0 } = {}) {
	const favors = conflict.sides[side]?.favors ?? [];
	if (!favors.length) return null;
	const next = structuredClone(conflict);
	const [favor, ...rest] = favors;
	next.sides[side].favors = rest;
	if (conflict.status === "ended") return { conflict: next, favor, seconds: 0 };
	next.lead = clampLead(next.lead + inFavorOf(otherRole(roleOf(next, side)), 1)) ?? conflict.lead;
	const seconds = favorSeconds(favor, minutes);
	if (seconds) {
		const round = next.round ?? 1;
		next.favorTime = { round, seconds: favorTimeThisRound(next) + seconds };
		// A round whose length isn't known yet (the Predator hasn't picked) takes it when it is (roundLength).
		if (Number.isFinite(next.duration)) next.duration += seconds;
	}
	return { conflict: next, favor, seconds };
}

/**
 * Whether a Splinter has a side making team checks this round (p372).
 * @param {object} conflict
 * @param {string} side
 * @returns {boolean}
 */
export function splintered(conflict, side) {
	const splinter = conflict.sides[side]?.splinter;
	const round = conflict.round ?? 1;
	return Boolean(splinter) && round >= splinter.from && round < splinter.from + splinter.rounds;
}

/**
 * A flat side's natural 20 and 1 (p98, p365): its threat, which the GC activates, and its error, which the other side
 * does, each with an action die, and the field that records it paid for.
 */
export const FLAT_ACTIVATIONS = Object.freeze({
	threat: Object.freeze({ natural: 20, sets: "critical" }),
	error: Object.freeze({ natural: 1, sets: "criticalFailure" })
});

/**
 * Whether a flat side's roll holds a threat or error not yet activated (FLAT_ACTIVATIONS).
 * @param {{natural?: number, critical?: boolean, criticalFailure?: boolean}|null|undefined} flat
 * @param {"threat"|"error"} kind
 * @returns {boolean}
 */
export function flatActivatable(flat, kind) {
	const how = FLAT_ACTIVATIONS[kind];
	return Boolean(how && flat && flat.natural === how.natural && !flat[how.sets]);
}

/**
 * Whether a character takes part in any of these running conflicts, on either side: Therapy and R&R are never made
 * while one goes on (p145, p151). "In your presence" is read as the character or their patient being in it.
 * @param {object[]} conflicts The active conflicts.
 * @param {string} uuid
 * @returns {boolean}
 */
export function takesPart(conflicts, uuid) {
	if (!uuid) return false;
	return (conflicts ?? []).some((conflict) => conflict?.status === "active" && SIDES.some((key) => {
		const side = conflict.sides?.[key];
		return Boolean(side) && (side.roller === uuid || (side.actors ?? []).includes(uuid) || (side.helpers ?? []).includes(uuid));
	}));
}

/**
 * Whether the conflict has ended, and who won (p365, p384): the Lead, a
 * manhunt's publicity limit, or a result already set.
 * @param {object} conflict
 * @returns {"predator"|"prey"|"none"|null}
 */
export function conflictWinner(conflict) {
	const lead = leadWinner(conflict.lead);
	if (lead) return lead;
	if (conflict.type === "manhunt") {
		const limit = publicityLimit(conflict.setup?.authority, conflict.setup?.notoriety);
		if (limit != null && (conflict.setup?.publicity ?? 0) >= limit) return "prey";
	}
	return null;
}

/**
 * The items whose Power Rating a side's round check uses (p129, p373; M141): in a hacking conflict, the computer the
 * side hacks with or defends, whose rating its Strategies and Table 6.6 read. An optimized one makes its Damage save
 * after each such check (module/actions/repair.js).
 * @param {{type?: string, sides?: Record<string, {computer?: string}>}} conflict
 * @param {string} side
 * @returns {string[]} Item UUIDs.
 */
export function sidePowerItems(conflict, side) {
	const computer = conflict?.type === "hacking" ? conflict.sides?.[side]?.computer : "";
	return computer ? [computer] : [];
}
