/**
 * Conflict endings and quick versions (M60). Pure: the Foundry side is module/actions/conflict-endings.js and
 * module/actions/chase-checks.js.
 * - A chase's ending (p369): the Predator's half-action surprise round and free Impact, or the Prey's parting Crisis.
 * - Impact's leap onto the other vehicle (p369).
 * - Stress from a conflict can't be recovered until it ends (p369, p372, p384, and the other conflicts' Stress).
 * - Quick versions (p373, p382, p384): an unmonitored or hurried hack and a streamlined manhunt as Complex Tasks, a
 *   streamlined interrogation as one Intimidate check, and a mismatched chase as one opposed check (p366).
 * - Restoring altered memories: a Medicine/Therapy Complex Task (p370).
 * - A vehicle defense system Mechanism's obstacle (p283).
 * Four legs carrying more (p349) is module/rules/gear.js's carryingCapacity.
 */
import { jumpDistance } from "./athletics.js";
import { COLLISION_STEP } from "./collisions.js";

/* -------------------------------------------- */
/*  A chase's ending (p369)                      */
/* -------------------------------------------- */

/**
 * What the winner of a chase may still do once it's over (p369):
 * - the Predator's team has a half-action surprise round, and the Predator may apply 1 Impact Advantage to the Prey;
 * - the Prey may apply 1 Crisis Advantage to the Predator as they get away.
 */
export const CHASE_ENDINGS = Object.freeze({ predator: Object.freeze(["surprise", "impact"]), prey: Object.freeze(["crisis"]) });

/**
 * The ending moves still open to a finished chase's winner, each once.
 * @param {{type: string, status: string, winnerRole: "predator"|"prey"|null, ending?: Record<string, unknown>}} chase
 * @returns {string[]} Keys of CHASE_ENDINGS' lists.
 */
export function chaseEndingMoves({ type, status, winnerRole, ending = {} }) {
	if (type !== "chase" || status === "active" || !CHASE_ENDINGS[winnerRole]) return [];
	return CHASE_ENDINGS[winnerRole].filter((move) => !ending?.[move]);
}

/* -------------------------------------------- */
/*  Impact's leap (p369)                         */
/* -------------------------------------------- */

/** The leap onto the other vehicle must clear 5 ft. (p369). */
export const LEAP_FEET = 5;

/** Leaping between two moving surfaces is at −4 (p109). */
export const LEAP_PENALTY = -4;

/**
 * Whether an Acrobatics/Jump check clears the gap between two vehicles (p369, p109): a standing long jump, since a
 * vehicle gives no 20-ft. run-up, at −4 between moving surfaces, must carry 5 ft.
 * @param {object} input
 * @param {number} input.result The Jump check's result, without the −4.
 * @param {number} [input.speed=30] The jumper's Speed, which scales the distance.
 * @param {string|null} [input.tier=null] The check's tier, for a threat's or critical success's extra distance.
 * @returns {boolean}
 */
export function leapClears({ result, speed = 30, tier = null }) {
	const jump = jumpDistance("standing", { result: result + LEAP_PENALTY, speed, tier });
	return Boolean(jump) && jump.feet >= LEAP_FEET;
}

/**
 * What falling between the vehicles adds to the fall (p369): 1d6 collision damage for each 10 MPH they're going.
 * @param {number} mph
 * @returns {string|null} A formula, or null below 10 MPH.
 */
export function leapCollision(mph) {
	const steps = Math.floor(Math.max(0, Number(mph) || 0) / COLLISION_STEP);
	return steps > 0 ? `${steps}d6` : null;
}

/* -------------------------------------------- */
/*  Stress held until the end (p369 and on)       */
/* -------------------------------------------- */

/**
 * The stress damage a character can't recover yet because a conflict they're in dealt it (p369, p372, p384): what each
 * running conflict's Stress Advantages dealt them. A conflict over holds none.
 * @param {object[]} conflicts Every conflict, as stored.
 * @param {string} uuid The character's.
 * @returns {number}
 */
export function conflictHeldStress(conflicts, uuid) {
	return (conflicts ?? []).filter((conflict) => conflict?.status === "active")
		.reduce((sum, conflict) => sum + Math.max(0, Number(conflict.heldStress?.[uuid]) || 0), 0);
}

/**
 * A conflict's held stress after a Stress Advantage dealt some.
 * @param {Record<string, number>|undefined} held By character UUID.
 * @param {string} uuid
 * @param {number} amount What the character's stress actually rose by.
 * @returns {Record<string, number>}
 */
export function holdStress(held, uuid, amount) {
	const add = Math.max(0, Math.trunc(Number(amount) || 0));
	if (!add) return { ...(held ?? {}) };
	return { ...(held ?? {}), [uuid]: (held?.[uuid] ?? 0) + add };
}

/* -------------------------------------------- */
/*  Quick versions (p366, p373, p382, p384)       */
/* -------------------------------------------- */

/** A streamlined manhunt's Investigation check carries the Bribe and Language tags (p384). */
export const QUICK_MANHUNT_TAGS = Object.freeze(["BRB", "LNG"]);

/**
 * The conflicts the GC may settle the quick way: how (a Complex Task or one check), and its skill, attribute and tags.
 * An interrogation's attribute follows the force used (quickInterrogation).
 */
export const QUICK_VERSIONS = Object.freeze({
	hacking: Object.freeze({ how: "task", skill: "computers", attribute: "int" }),
	manhunt: Object.freeze({ how: "task", skill: "investigation", attribute: "wis", tags: QUICK_MANHUNT_TAGS }),
	interrogation: Object.freeze({ how: "check", skill: "intimidate" })
});

/**
 * Whether a conflict may still be settled the quick way: active, alone, and its first round not under way.
 * @param {object} conflict
 * @returns {boolean}
 */
export const quickOpen = (conflict) => conflict.status === "active" && !conflict.group && !conflict.quick && conflict.round === 1 && conflict.step === "choose";

/**
 * A hack as a Complex Task (p373), for an unmonitored system or when the GC wants it quicker or safer: a Challenge for
 * each point of the system's Power Rating, and a Computers (Int) DC of a known Sys-Op's Computers bonus + 10, or with
 * none known, the team's Threat Level + 15.
 * @param {object} input
 * @param {number} input.rating The system's Power Rating: the defending computer's, or else its Security Rating.
 * @param {number|null} [input.sysOp=null] A known Sys-Op's Computers bonus.
 * @param {number} [input.threatLevel=1]
 * @returns {{challenges: number, dc: number, skill: string, attribute: string}}
 */
export function quickHack({ rating, sysOp = null, threatLevel = 1 }) {
	return {
		challenges: Math.max(1, Math.trunc(Number(rating) || 0)),
		dc: Number.isFinite(sysOp) ? sysOp + 10 : Math.max(1, Math.trunc(threatLevel) || 1) + 15,
		skill: QUICK_VERSIONS.hacking.skill,
		attribute: QUICK_VERSIONS.hacking.attribute
	};
}

/**
 * A manhunt as a Complex Task (p384): a Challenge for each point of the starting Lead, and an Investigation (Wis) DC of
 * the Prey's Blend bonus + 10.
 * @param {object} input
 * @param {number} input.lead The manhunt's starting Lead.
 * @param {number} input.blend The Prey's Blend bonus.
 * @returns {{challenges: number, dc: number, skill: string, attribute: string, tags: string[]}}
 */
export function quickManhunt({ lead, blend }) {
	return {
		challenges: Math.max(1, Math.trunc(Number(lead) || 0)),
		dc: Math.trunc(Number(blend) || 0) + 10,
		skill: QUICK_VERSIONS.manhunt.skill,
		attribute: QUICK_VERSIONS.manhunt.attribute,
		tags: [...QUICK_MANHUNT_TAGS]
	};
}

/**
 * An interrogation as a standard check (p382): Intimidate (Str for physical force, Wis for mental tricks) against the
 * target's Bluff bonus + 10, with Table 6.11's modifiers to the interrogator's check and error range still applying.
 * @param {object} input
 * @param {number} input.bluff The Prey's Bluff bonus.
 * @param {"physical"|"mental"} [input.force="mental"]
 * @param {{check: number, error: number}} [input.situation] Table 6.11's modifiers to the Predator.
 * @returns {{dc: number, skill: string, attribute: string, modifier: number, error: number}}
 */
export function quickInterrogation({ bluff, force = "mental", situation = { check: 0, error: 0 } }) {
	return {
		dc: Math.trunc(Number(bluff) || 0) + 10,
		skill: QUICK_VERSIONS.interrogation.skill,
		attribute: force === "physical" ? "str" : "wis",
		modifier: situation?.check ?? 0,
		error: situation?.error ?? 0
	};
}

/**
 * How a quick version's outcome decides the conflict: the Predator wins with success, the Prey otherwise.
 * @param {boolean} success
 * @returns {"predator"|"prey"}
 */
export const quickWinner = (success) => (success ? "predator" : "prey");

/* -------------------------------------------- */
/*  Altered memories (p370)                      */
/* -------------------------------------------- */

/** Restoring altered memories: 5 Challenges of an hour each (p370). */
export const MEMORY_TASK = Object.freeze({ challenges: 5, hours: 1, base: 20, skill: "medicine", check: "therapy", attribute: "wis" });

/**
 * The DC of the Medicine/Therapy Complex Task that brings back a brainwashed character's true memories (p370): 20 +
 * the brainwasher's Manipulate bonus.
 * @param {number} manipulate The brainwasher's Manipulate bonus.
 * @returns {number}
 */
export const memoryDc = (manipulate) => MEMORY_TASK.base + Math.trunc(Number(manipulate) || 0);

/**
 * Whether another Medicine/Therapy task may try to restore these memories (p370): not after one failed this mission.
 * @param {{failedMission?: number|null}} effect The altered-memories effect.
 * @param {number} mission The current mission's epoch.
 * @returns {boolean}
 */
export const mayRestoreMemories = (effect, mission) => effect?.failedMission !== mission;

/* -------------------------------------------- */
/*  A vehicle defense system's obstacle (p283)    */
/* -------------------------------------------- */

/** Outside a chase, a vehicle defense system reaches 25 ft. × its Power Rating behind the vehicle (p283). */
export const DEFENSE_SYSTEM_FEET = 25;

/**
 * How far behind the vehicle the obstacle reaches outside a chase (p283).
 * @param {number} rating The Mechanism's Power Rating.
 * @returns {number} Feet.
 */
export const defenseSystemReach = (rating) => DEFENSE_SYSTEM_FEET * Math.max(0, Math.trunc(Number(rating) || 0));

/**
 * Whether a vehicle defense system's obstacle catches a chase's Predators (p283): only the Prey deploys it, with a
 * Lead no greater than the Mechanism's Power Rating.
 * @param {object} input
 * @param {"predator"|"prey"} input.role The deploying vehicle's role.
 * @param {number} input.lead
 * @param {number} input.rating
 * @returns {boolean}
 */
export const defenseSystemCatches = ({ role, lead, rating }) => role === "prey" && Number(lead) <= Math.trunc(Number(rating) || 0);

