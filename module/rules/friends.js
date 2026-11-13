/**
 * M87: friends on call, the pure parts (module/actions/friends.js and module/actions/companions.js are the Foundry
 * side).
 * - Backup (Faceman p37, Guide p75): a friend of a standard NPC type the caller picks, of the stage's Tier, with a
 *   Grade VIII skill the caller picks and 1 gear pick of the stage's Caliber. They're Supportive toward the caller,
 *   turn up 1d6 hours after the call and help until the scene they arrive in ends, when their item goes with them.
 * - Old Debts (Faceman's Masks, p36): they turn up in 1d4 hours instead, Helpful toward the caller.
 * - Security Detail (p79): once the detail is dismissed, or every bodyguard is killed or captured, a Request check
 *   against DC 15, +10 for each new detail already summoned this mission, brings an identical one 2d6 hours later.
 * - Faculty, Friends on the Force and Pit Crew (p44, p48, p53) work only in a city: their action rules' `when` is
 *   {terrain: "urban"}, read from the map where the GC lets the system.
 */

import { markedIn } from "./epochs.js";
import { TIME_UNITS } from "./time.js";

/** Backup's friend (p37, p75): the skill's grade, and how many hours away and how friendly they are, with Old Debts or without. */
export const BACKUP = Object.freeze({
	grade: 8,
	maxStage: 4,
	hours: "1d6",
	disposition: "supportive",
	oldDebts: Object.freeze({ hours: "1d4", disposition: "helpful" })
});

/** A new security detail's Request check and how long it takes to arrive (p79). */
export const REPLACEMENT = Object.freeze({ dc: 15, step: 10, hours: "2d6" });

/**
 * What Backup's friend is, for the stage the ability has reached (p37, p75).
 * @param {number} stage The ability's numeral: Backup I to IV.
 * @param {object} [options]
 * @param {boolean} [options.oldDebts=false] Old Debts: sooner, and Helpful (p36).
 * @returns {{tier: number, caliber: number, hours: string, disposition: string}}
 */
export function backupFriend(stage, { oldDebts = false } = {}) {
	const level = Math.min(BACKUP.maxStage, Math.max(1, Math.trunc(Number(stage)) || 1));
	const soon = oldDebts ? BACKUP.oldDebts : BACKUP;
	return { tier: level, caliber: level, hours: soon.hours, disposition: soon.disposition };
}

/**
 * An NPC's skill list with one skill at a grade: an entry of the skill without a focus is raised to it if lower, else
 * a new one is added (the skilled quality's list, p452).
 * @param {{skill: string, grade: number, focus?: string}[]} skilled
 * @param {string} skill
 * @param {number} [grade=BACKUP.grade]
 * @returns {{skill: string, grade: number, focus: string}[]}
 */
export function withSkill(skilled, skill, grade = BACKUP.grade) {
	const list = (skilled ?? []).map((entry) => ({ ...entry, focus: entry.focus ?? "" }));
	if (!skill) return list;
	const held = list.find((entry) => entry.skill === skill && !entry.focus);
	if (held) held.grade = Math.max(Number(held.grade) || 0, grade);
	else list.push({ skill, grade, focus: "" });
	return list;
}

/**
 * An NPC's equipment with 1 more gear pick of a Caliber (p445): Backup's item.
 * @param {object} equipment The NPC's equipment: {weapon, gear, vehicle} of counts by "c1"–"c5", and ammo.
 * @param {number} caliber
 * @returns {object}
 */
export function withGearPick(equipment, caliber) {
	const key = `c${Math.min(5, Math.max(1, Math.trunc(Number(caliber)) || 1))}`;
	const gear = { ...(equipment?.gear ?? {}) };
	gear[key] = (Number(gear[key]) || 0) + 1;
	return { ...(equipment ?? {}), gear };
}

/**
 * A new security detail's Request check DC (p79): 15, and 10 more for each new detail summoned this mission.
 * @param {number} summoned How many new details were already summoned this mission.
 * @returns {number}
 */
export const replacementDc = (summoned) => REPLACEMENT.dc + REPLACEMENT.step * Math.max(0, Math.trunc(Number(summoned)) || 0);

/**
 * How many new details a record says were summoned in a mission.
 * @param {{mission: string, count: number}|null|undefined} record
 * @param {string} mission
 * @returns {number}
 */
export const summonedIn = (record, mission) => (markedIn(record, mission) ? Math.max(0, Number(record.count) || 0) : 0);

/**
 * The game time someone called arrives at.
 * @param {number} now The game clock, in seconds.
 * @param {number} hours
 * @returns {number}
 */
export const arrivalTime = (now, hours) => (Number(now) || 0) + Math.max(0, Number(hours) || 0) * TIME_UNITS.hour;

/**
 * Split the people on their way into those due by now and those still coming.
 * @template {{at: number}} T
 * @param {T[]} entries
 * @param {number} now
 * @returns {{due: T[], coming: T[]}}
 */
export function arrivals(entries, now) {
	const due = [];
	const coming = [];
	for (const entry of entries ?? []) (Number(entry?.at) <= now ? due : coming).push(entry);
	return { due, coming };
}
