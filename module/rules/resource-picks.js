/**
 * The resource picks M28 left as text (p283–285), and the crews and NPCs that come with gear (p285, p291): the
 * people a pick sends (a trained animal, a translator, a doctor, civilians, a body double or clone, and a manhunt's
 * detective), Hospitalization's faster healing, a Work Group's taken-20 result, Smuggling's Caliber limit,
 * Reconnaissance's photographs, a Phone Line Trace's checks, a Cell Phone Dump the GC may shield, an Unmarked
 * Weapon's missing marks, and a vehicle's skeleton crew. Pure functions with no Foundry dependency. Page numbers are
 * PDF page indexes (printed page + 2).
 */

import { PROFICIENCIES } from "../config.js";
import { wholeNumber } from "./modifiers.js";
import { WEAPON_CATEGORIES } from "./weapons.js";

/** The resource picks this file plays (p283–285). */
export const SUPPORT_KINDS = Object.freeze([
	"trainedAnimal", "bodies", "civilians", "hospitalization", "manhunt", "medicalAssistance", "phoneDump", "phoneTrace",
	"reconnaissance", "smuggling", "translator", "unmarkedWeapon", "workGroup",
	// M120: a Security pick's lodging (p285) and a Tradecraft pick's detention (p288).
	"lodging", "detention"
]);

/** Each kind's name as the packs print it, at its start. */
const NAMES = Object.freeze([
	["animal, trained", "trainedAnimal"], ["body,", "bodies"], ["body double", "bodies"], ["cell phone dump", "phoneDump"], ["phone dump", "phoneDump"],
	["civilians", "civilians"], ["hospitalization", "hospitalization"], ["manhunt", "manhunt"],
	["medical assistance", "medicalAssistance"], ["phone line trace", "phoneTrace"], ["reconnaissance", "reconnaissance"],
	["smuggling", "smuggling"], ["translator", "translator"], ["unmarked weapon", "unmarkedWeapon"], ["work group", "workGroup"],
	["lodging", "lodging"], ["detention", "detention"]
]);

/**
 * A resource pick of this file by its name, as the packs print it: the fallback for an item whose kind isn't
 * entered (module/rules/gear-kinds.js).
 * @param {string} name
 * @returns {string|null} One of SUPPORT_KINDS.
 */
export function supportKind(name) {
	const value = String(name ?? "").trim().toLowerCase();
	return NAMES.find(([start]) => value.startsWith(start))?.[1] ?? null;
}

/**
 * Which version of a pick its name gives: a gaggle or swarm of civilians, broad, narrow or keyhole reconnaissance,
 * a corpse, body double or clone, a public or private hospital, and the weapons an unmarked weapon covers.
 * @param {string} kind One of SUPPORT_KINDS.
 * @param {string} name
 * @returns {string} "" when the kind has none or the name doesn't say.
 */
export function supportVariant(kind, name) {
	const value = String(name ?? "").toLowerCase();
	const first = (words) => words.find((word) => value.includes(word)) ?? "";
	switch (kind) {
		case "civilians": return first(["swarm", "gaggle"]) || "gaggle";
		case "reconnaissance": return first(["keyhole", "narrow", "broad"]) || "broad";
		case "bodies": return value.includes("clone") ? "clone" : value.includes("double") ? "double" : "corpse";
		case "hospitalization": return first(["private", "public"]) || "public";
		case "unmarkedWeapon": return value.includes("rifle") ? "long" : value.includes("melee") ? "short" : "other";
		default: return "";
	}
}

/* -------------------------------------------- */
/*  The people a pick sends                      */
/* -------------------------------------------- */

/**
 * @typedef {object} Companion What a pick sends, from the sample NPCs (p455–458).
 * @property {string} npc The sample NPC's name in the npcs compendium; "" when the player picks one.
 * @property {number|null} tier Its Tier; null for a special NPC's own.
 * @property {"scene"|"day"|"mission"} lasts When it leaves: at the scene's end, after 24 hours or the team's next
 *   combat, or with the mission.
 * @property {boolean} leavesHurt It also leaves on a failed Damage save or Morale check, or a critical injury.
 * @property {number} page
 */

/** The people each pick sends (p283–285). */
export const COMPANIONS = Object.freeze({
	// An animal from the samples, worth no more than 10 XP per point of Power Rating; it serves the mission (p283).
	trainedAnimal: { npc: "", tier: null, lasts: "mission", leavesHurt: false, page: 283 },
	// A Tier II bystander who looks like someone the characters name, or a clone of them; a corpse is no NPC (p283).
	bodies: { npc: "Bystander", tier: 2, lasts: "mission", leavesHurt: false, page: 283 },
	// Tier I NPCs worth up to 20 XP each, focused on one character, place or event for the scene (p283).
	civilians: { npc: "Bystander", tier: 1, lasts: "scene", leavesHurt: true, page: 283 },
	// A police detective of the resource's Caliber in Tier, who makes the manhunt's checks (p284).
	manhunt: { npc: "Police Detective", tier: null, lasts: "mission", leavesHurt: false, page: 284 },
	// A doctor of the resource's Power Rating in Tier, for 24 hours or until the team's next combat (p284).
	medicalAssistance: { npc: "Doctor", tier: null, lasts: "day", leavesHurt: false, page: 284 },
	// A Tier I academic with 2 Cultures focuses, for the scene (p285).
	translator: { npc: "Academic", tier: 1, lasts: "scene", leavesHurt: true, page: 285 }
});

/**
 * The Tier a pick's NPC comes at: the manhunt's detective at the resource's Caliber, the doctor at its Power Rating,
 * and the rest as COMPANIONS fixes it (p283–285).
 * @param {string} kind
 * @param {{caliber?: number, power?: number}} resource
 * @returns {number|null} Null leaves the NPC's own Tier.
 */
export function companionTier(kind, { caliber = 1, power = 0 } = {}) {
	if (kind === "manhunt") return wholeNumber(caliber, { min: 1, max: 5 });
	if (kind === "medicalAssistance") return wholeNumber(power || caliber, { min: 1, max: 5 });
	return COMPANIONS[kind]?.tier ?? null;
}

/** Civilians come by the gaggle or the swarm (p283): 4d6 × 5 or 4d6 × 10 people. */
export const CIVILIANS = Object.freeze({ gaggle: { dice: "4d6", times: 5 }, swarm: { dice: "4d6", times: 10 }, maxXp: 20 });

/**
 * How many civilians come (p283).
 * @param {"gaggle"|"swarm"} variant
 * @param {number} rolled The 4d6.
 * @returns {number}
 */
export const civilianCount = (variant, rolled) => Math.max(0, Math.trunc(rolled) || 0) * (CIVILIANS[variant] ?? CIVILIANS.gaggle).times;

/** A translator's Cultures focuses (p285), and a doctor's hours with the team (p284). */
export const TRANSLATOR_FOCUSES = 2;
export const MEDICAL_HOURS = 24;

/** A trained animal is worth up to 10 XP a point of the resource's Power Rating (p283). */
export const ANIMAL_XP_PER_POWER = 10;

/**
 * The most XP a trained animal from a resource may be worth (p283).
 * @param {number} power
 * @returns {number}
 */
export const trainedAnimalXp = (power) => Math.max(0, Math.trunc(power) || 0) * ANIMAL_XP_PER_POWER;

/**
 * Whether a sample animal may come from a Trained Animal resource (p283): worth no more than its limit. One that isn't
 * trained must take a trained quality first (p447), so it's offered, needing one.
 * @param {{xp: number, trained: number}} animal Its XP reward and its trained qualities.
 * @param {number} power The resource's Power Rating.
 * @returns {{allowed: boolean, needsTraining: boolean}}
 */
export function trainedAnimalChoice({ xp, trained }, power) {
	return { allowed: xp <= trainedAnimalXp(power), needsTraining: !trained };
}

/* -------------------------------------------- */
/*  Hospitalization                              */
/* -------------------------------------------- */

/**
 * Hospitalization (p284): the patient recovers faster, "see page 333" (p335), where the faster rate is a Treatment
 * check's doubled one. Read so: a hospitalized character heals at least at double the natural rate, as if treated
 * every day, and a better Treatment rate still counts.
 */
export const HOSPITAL_RATE = 2;

/**
 * The healing rate in hospital: the day's Treatment rate, at least doubled (p284, p335).
 * @param {number} rate The rate otherwise.
 * @param {boolean} hospitalized
 * @returns {number}
 */
export const hospitalRate = (rate, hospitalized) => (hospitalized ? Math.max(HOSPITAL_RATE, rate) : rate);

/* -------------------------------------------- */
/*  Work Group                                   */
/* -------------------------------------------- */

/** The work groups and the skill each brings (p285). */
export const WORK_GROUPS = Object.freeze({
	construction: { skills: ["science"], focus: "Engineering" },
	counterfeiters: { skills: ["falsify"] },
	lab: { skills: ["analysis"] },
	repairShop: { skills: ["electronics", "mechanics"] },
	thinkTank: { skills: ["investigation"] },
	workshop: { skills: ["science"], focus: "Fabrication" }
});

/** A work group's bonus is 5 a point of Power Rating; it takes 20, in twice the usual time (p285). */
export const WORK_GROUP = Object.freeze({ perPower: 5, take: 20, timeScale: 2 });

/**
 * What a work group delivers (p285): the result of 1 successful check taken 20 with its skill bonus. A Complex Task
 * takes a request for each Challenge.
 * @param {number} power
 * @returns {{bonus: number, result: number, timeScale: number}}
 */
export function workGroupResult(power) {
	const bonus = Math.max(0, Math.trunc(power) || 0) * WORK_GROUP.perPower;
	return { bonus, result: WORK_GROUP.take + bonus, timeScale: WORK_GROUP.timeScale };
}

/* -------------------------------------------- */
/*  Smuggling                                    */
/* -------------------------------------------- */

/**
 * Whether Smuggling gets an item across a border or checkpoint (p285): one item of the resource's Caliber, a
 * Restricted item counting a Caliber higher, so a Restricted Caliber V item needs the pick bought with Reputation or
 * Net Worth. Read as "no higher than", since an item of a lower Caliber is no harder to move.
 * @param {object} input
 * @param {number} input.caliber The resource's Caliber.
 * @param {boolean} input.bought It was bought with Reputation or Net Worth.
 * @param {number} input.itemCaliber
 * @param {boolean} input.restricted
 * @returns {{allowed: boolean, counts: number, limit: number}}
 */
export function smuggles({ caliber, bought, itemCaliber, restricted }) {
	const counts = Math.max(1, Math.trunc(itemCaliber) || 1) + (restricted ? 1 : 0);
	const limit = Math.max(1, Math.trunc(caliber) || 1) + (bought ? 1 : 0);
	return { allowed: counts <= limit, counts, limit };
}

/* -------------------------------------------- */
/*  Reconnaissance                               */
/* -------------------------------------------- */

/**
 * Reconnaissance photographs (p284): Search/Perception checks made from them as if there, at a penalty by how wide
 * they look.
 */
export const RECONNAISSANCE = Object.freeze({
	broad: { penalty: -6, area: "blocks4" },
	narrow: { penalty: -3, area: "block" },
	keyhole: { penalty: 0, area: "building" }
});

/* -------------------------------------------- */
/*  Phone Line Trace                             */
/* -------------------------------------------- */

/**
 * A Phone Line Trace (p284): up to 7 Investigation (Int) checks at DC 20, Concentration and Gear Only (Computer), on
 * a computer of at least the resource's Caliber in Power Rating, each needing the line open a time set by the
 * Caliber. Each success narrows where the call comes from.
 */
export const PHONE_TRACE = Object.freeze({
	dc: 20,
	checks: 7,
	seconds: { 3: 60, 4: 30, 5: 6 },
	areas: ["continent", "nation", "city", "blocks16", "blocks4", "block", "phone"]
});

/**
 * How long the line must stay open for each of a trace's checks (p284).
 * @param {number} caliber
 * @returns {number} Seconds; a Caliber below III traces at III's pace, since the pick starts there.
 */
export const traceSeconds = (caliber) => PHONE_TRACE.seconds[Math.min(5, Math.max(3, Math.trunc(caliber) || 3))];

/**
 * Where a trace has narrowed the call to (p284).
 * @param {number} successes
 * @returns {string|null} A key of PHONE_TRACE.areas, null before the first success.
 */
export const traceArea = (successes) => PHONE_TRACE.areas[Math.min(PHONE_TRACE.checks, Math.trunc(successes) || 0) - 1] ?? null;

/**
 * Whether a computer can run the trace (p284).
 * @param {number} computerPower
 * @param {number} caliber
 * @returns {boolean}
 */
export const traceComputer = (computerPower, caliber) => (Number(computerPower) || 0) >= (Math.trunc(caliber) || 1);

/* -------------------------------------------- */
/*  Cell Phone Dump and Unmarked Weapon          */
/* -------------------------------------------- */

/** The GC may spend 2 action dice to shield the person a phone dump names, and the pick comes back (p284). */
export const PHONE_DUMP_SHIELD = 2;

/** A Wanted event an unmarked weapon's use sets off costs the GC 1 more action die (p285). */
export const UNMARKED_WANTED = 1;

/**
 * What a weapon the GC names makes a Wanted event cost (p285, p319; M146): 1 action die more when its use set the event
 * off and it's unmarked, and less by its upgrades' `wantedDiscount` when the police have heard of it (a full auto
 * adjustment's 1, p319).
 * @param {object} weapon
 * @param {boolean} [weapon.unmarked=false]
 * @param {number} [weapon.discount=0]
 * @returns {number} The dice added to the cost, less than 0 to take dice off.
 */
export function wantedWeaponChange({ unmarked = false, discount = 0 } = {}) {
	return (unmarked ? UNMARKED_WANTED : 0) - Math.max(0, Math.trunc(Number(discount)) || 0);
}

/** The weapon proficiencies each Unmarked Weapon pick covers (Table 4.11's three rows). */
const MELEE = ["blunt", "edged", "exoticBlunt", "exoticEdged", "unarmed"];
export const UNMARKED_COVERS = Object.freeze({
	short: Object.freeze([...MELEE, "handgun", "hurled", "exoticHurled"]),
	long: Object.freeze(["rifle", "shotgun", "submachineGun"]),
	other: Object.freeze(PROFICIENCIES.filter((key) => ![...MELEE, "handgun", "hurled", "exoticHurled", "rifle", "shotgun", "submachineGun"].includes(key)))
});

/**
 * Whether an Unmarked Weapon pick covers a weapon (p285), by the weapon's category.
 * @param {string} variant "short", "long" or "other" (supportVariant).
 * @param {string} category The weapon's category (module/rules/weapons.js WEAPON_CATEGORIES).
 * @returns {boolean}
 */
export function unmarkedCovers(variant, category) {
	const proficiency = WEAPON_CATEGORIES[category]?.proficiency;
	return Boolean(proficiency) && (UNMARKED_COVERS[variant] ?? []).includes(proficiency);
}

/* -------------------------------------------- */
/*  Detention and Lodging (M120)                 */
/* -------------------------------------------- */

/** Detention's limit and term (p288): the target's Lifestyle no more than 2 × the pick's Power Rating, and at least 1 day. */
export const DETENTION = Object.freeze({ lifestylePerPower: 2, minDays: 1 });

/**
 * Whether a Detention pick can hold someone, and for how long (p288): their Lifestyle may be no more than 2 × the
 * pick's Power Rating, and they're held for as many days as the difference between their Lifestyle and the Power
 * Rating, 1 at least, before they're released or eliminated.
 * @param {object} input
 * @param {number} input.pr The pick's Power Rating.
 * @param {number} input.lifestyle The target's Lifestyle.
 * @returns {{allowed: boolean, limit: number, days: number}} `limit` is the highest Lifestyle the pick holds.
 */
export function detention({ pr, lifestyle }) {
	const power = wholeNumber(pr);
	const level = wholeNumber(lifestyle);
	const limit = power * DETENTION.lifestylePerPower;
	return { allowed: level <= limit, limit, days: Math.max(DETENTION.minDays, Math.abs(level - power)) };
}

/**
 * A lodging's false name (p285): an Investigation/Research check at DC 20, with the Bribe and Language tags, spots the
 * name as fake, unless one of the characters put their cover identity up for the booking.
 */
export const LODGING_NAME = Object.freeze({ skill: "investigation", check: "research", dc: 20, tags: Object.freeze(["BRB", "LNG"]) });

/**
 * Whether the check against a lodging's false name can find anything (p285): not when a cover identity was put up.
 * @param {object} input
 * @param {boolean} [input.cover=false] A character put their cover identity up for the booking.
 * @returns {{dc: number|null, tags: readonly string[]}} A null DC when there's nothing to spot.
 */
export const lodgingNameCheck = ({ cover = false } = {}) => ({ dc: cover ? null : LODGING_NAME.dc, tags: LODGING_NAME.tags });

/* -------------------------------------------- */
/*  Skeleton crews                               */
/* -------------------------------------------- */

/** A skeleton crew's members are Tier I vehicle crew members (p291). */
export const CREW_MEMBER = Object.freeze({ npc: "Vehicle Crew Member", tier: 1 });

/**
 * A vehicle's skeleton crew (p291): from a Possession, its first Occupancy number less 1; from mission gear, less the
 * number of characters on the team. A Lifestyle vehicle comes with basic crew too, which the book doesn't count, so
 * it's read as a Possession's.
 * @param {object} input
 * @param {number} input.occupancy The vehicle's first Occupancy number.
 * @param {"possession"|"lifestyle"|"mission"} input.source
 * @param {number} [input.team=1] Characters on the team.
 * @returns {number}
 */
export function skeletonCrew({ occupancy, source, team = 1 }) {
	const seats = Math.max(0, Math.trunc(occupancy) || 0);
	return Math.max(0, seats - (source === "mission" ? Math.max(0, Math.trunc(team) || 0) : 1));
}

/**
 * The vehicle on the map a skeleton crew boards (p291): the one its owner is aboard; else the only vehicle in play
 * named as the owner's vehicle is (ignoring case); else none, and the GC seats them. Nothing else ties an agent's
 * vehicle pick to a vehicle on the map.
 * @template {{name: string}} V
 * @param {object} input
 * @param {string} input.itemName The owner's vehicle pick's name.
 * @param {V|null} [input.ownerVehicle] The vehicle the owner is aboard.
 * @param {V[]} [input.vehicles] The vehicles in play.
 * @returns {V|null}
 */
export function crewVehicleFor({ itemName, ownerVehicle = null, vehicles = [] }) {
	if (ownerVehicle) return ownerVehicle;
	const key = String(itemName ?? "").trim().toLowerCase();
	if (!key) return null;
	const named = vehicles.filter((vehicle) => String(vehicle?.name ?? "").trim().toLowerCase() === key);
	return named.length === 1 ? named[0] : null;
}

