/**
 * Contacts and the people they know (Networking p146, p460–461). A contact
 * enters play at a grade and improves when the player spends a new contact on
 * it. Each knows one consultant or specialist per grade, fixed at the grade
 * the contact had when they were introduced. Calling one in is a
 * Networking/Contact check whose DC, error range and timings come from Table
 * 2.35. Pure functions with no Foundry dependency; page numbers are PDF page
 * indexes (printed page + 2).
 */

import { CONTACT_GRADES } from "../config.js";
import { registerCardChange } from "./card-changes.js";

/** What gave the agent a contact. Only those from Networking (and Level 1's) spend Networking's allowance (p146). */
export const CONTACT_SOURCES = Object.freeze(["networking", "origin", "feat", "ability", "other"]);

/**
 * Where a contact moves, for the Contact check's conditional synergy (p146):
 * corporate or government contacts take Bureaucracy, a contact from a focus
 * region Cultures, an urban one Streetwise and a wilderness one Survival.
 */
export const CONTACT_CIRCLES = Object.freeze({ corporate: "bureaucracy", region: "cultures", urban: "streetwise", wilderness: "survival" });

/** The two kinds of people a contact knows (p460). */
export const PERSON_KINDS = Object.freeze(["consultant", "specialist"]);

/** Ranks of Networking bought per new contact or grade improvement (p146). */
export const RANKS_PER_CONTACT = 4;

/** Talent and Specialty contacts go up a grade at these Career Levels (Table 1.2, p21–28). */
export const ORIGIN_RISES = Object.freeze([6, 12, 18]);

/**
 * Table 2.35 by contact grade (p146): the time spent putting the word out,
 * in seconds; the Contact check's DC; how far its error range widens; and
 * how many d6 hours the contact takes to respond.
 */
export const APPROACH = Object.freeze({
	acquaintance: { summon: 3600, dc: 30, error: 3, response: 4 },
	associate: { summon: 1800, dc: 25, error: 2, response: 3 },
	confederate: { summon: 600, dc: 20, error: 1, response: 2 },
	partner: { summon: 60, dc: 15, error: 0, response: 1 }
});

/**
 * Table 2.35's mission conditions (p146), by how the mission's Threat Level
 * compares with the caller's Career Level: a factor on the summon and
 * response times, and the DC and error range changes.
 */
export const MISSION_CONDITIONS = Object.freeze({
	lower: { time: 0.5, dc: -5, error: -1 },
	equal: { time: 1, dc: 0, error: 0 },
	higher: { time: 2, dc: 5, error: 1 }
});

/** A Contact check's error makes the contact dodge the caller for the mission: +5 DC and +1 error range each time (p146). */
export const DODGE = Object.freeze({ dc: 5, error: 1 });

/**
 * A contact feat's contact (the Style feats such as Academic Contacts,
 * p203–207): Contact checks calling on it take half the time, rounded down,
 * and their error range drops by 2, to 0 at least.
 */
export const FAVORED = Object.freeze({ time: 0.5, error: -2 });

/** A threat and a critical success cut the response time (p146), with these floors in minutes. */
export const RESPONSE_CUTS = Object.freeze({ threat: { factor: 0.5, minimum: 15 }, critical: { factor: 0.25, minimum: 5 } });

/** A consultant's skill bonus is the Threat Level plus this, by grade; he ignores result caps (p461). */
export const CONSULTANT_BONUS = Object.freeze({ acquaintance: 8, associate: 12, confederate: 16, partner: 20 });

/** The NPC grade a consultant or specialist uses for anything else (p461). */
export const PERSON_NPC_GRADE = Object.freeze({ acquaintance: 2, associate: 4, confederate: 6, partner: 8 });

/** The class levels a specialist's ability may come from, by grade (p460). */
export const SPECIALIST_LEVELS = Object.freeze({
	acquaintance: { base: 6, expert: 2 },
	associate: { base: 8, expert: 4 },
	confederate: { base: 10, expert: 6 },
	partner: { base: 12, expert: 8 }
});

/**
 * @param {string} grade
 * @returns {number} 0 for acquaintance up to 3 for partner; 0 for anything unknown.
 */
export const gradeIndex = (grade) => Math.max(0, CONTACT_GRADES.indexOf(grade));

/**
 * @param {number} index
 * @returns {string} The grade at an index, held to acquaintance–partner.
 */
export const gradeAt = (index) => CONTACT_GRADES[Math.min(CONTACT_GRADES.length - 1, Math.max(0, index))];

/**
 * A contact's grade now (p146, p460): the grade it entered play at, plus
 * the improvements bought for it, plus, for a Talent's or Specialty's, a grade
 * at each of Career Levels 6, 12 and 18. Partner is the highest. A Networking
 * contact with a Contacts feat's theme enters play at associate grade at least
 * (THEMED_GRADE, p203–207).
 * @param {object} contact
 * @param {string} [contact.base="acquaintance"]
 * @param {number} [contact.improvements=0]
 * @param {string} [contact.source]
 * @param {boolean} [contact.themed=false] It has the theme of a Contacts feat the agent holds.
 * @param {number} [careerLevel=0]
 * @returns {string}
 */
export function contactGrade({ base = "acquaintance", improvements = 0, source, themed = false } = {}, careerLevel = 0) {
	const rises = source === "origin" ? ORIGIN_RISES.filter((level) => careerLevel >= level).length : 0;
	const start = themed && source === "networking" ? Math.max(gradeIndex(base), gradeIndex(THEMED_GRADE)) : gradeIndex(base);
	return gradeAt(start + Math.max(0, improvements) + rises);
}

/**
 * The grade a new Networking contact enters play at when it has the theme of a Contacts feat the agent holds, with
 * the GC's approval (Academic Contacts and the rest, p203–207), in place of acquaintance.
 */
export const THEMED_GRADE = "associate";

/**
 * The themes the agent's Contacts feats raise later Networking contacts for (p203–207): each feat's contact rule's
 * `later`, the theme in a few words ("academic or scholastic"), by feat name.
 * @param {object[]} rules The agent's rules (sourceRules).
 * @returns {{feat: string, theme: string}[]}
 */
export function laterThemes(rules) {
	const seen = new Map();
	for (const rule of rules ?? []) {
		if (rule.kind !== "action" || typeof rule.contact?.later !== "string" || !rule.name || seen.has(rule.name)) continue;
		seen.set(rule.name, { feat: rule.name, theme: rule.contact.later });
	}
	return [...seen.values()];
}

/**
 * How many new contacts (or improvements) Networking has given the agent,
 * and how many are spent (p146): 1 at Career Level 1, then 1 per 4 ranks
 * bought. A contact from Networking spends 1, and so does each improvement,
 * whatever gave the contact.
 * @param {object} input
 * @param {number} input.careerLevel
 * @param {number} input.networkingRanks
 * @param {{source?: string, improvements?: number}[]} input.contacts
 * @returns {{allowed: number, spent: number, over: boolean}}
 */
export function contactAllowance({ careerLevel, networkingRanks, contacts = [] }) {
	const allowed = (careerLevel >= 1 ? 1 : 0) + Math.floor(Math.max(0, networkingRanks) / RANKS_PER_CONTACT);
	const spent = contacts.reduce((sum, contact) => sum + (contact.source === "networking" ? 1 : 0) + Math.max(0, contact.improvements ?? 0), 0);
	return { allowed, spent, over: spent > allowed };
}

/**
 * How many of the origin's acquaintance-grade contacts an agent's origin
 * contacts use (p20): one merged from several at creation entered play a
 * grade up for each extra one.
 * @param {{source?: string, base?: string}[]} contacts
 * @returns {number}
 */
export function originContactsHeld(contacts = []) {
	return contacts.filter((contact) => contact.source === "origin").reduce((sum, contact) => sum + gradeIndex(contact.base) + 1, 0);
}

/**
 * What's wrong with a contact's people (p460): more than 1 per grade, or one
 * introduced at a grade the contact hasn't reached.
 * @param {string} grade The contact's grade now.
 * @param {{grade: string}[]} people
 * @returns {{tooMany: boolean, tooHigh: number}} The number of people above the contact's grade.
 */
export function peopleWarnings(grade, people = []) {
	const limit = gradeIndex(grade) + 1;
	return {
		tooMany: people.length > limit,
		tooHigh: people.filter((person) => gradeIndex(person.grade) > gradeIndex(grade)).length
	};
}

/**
 * @param {number} threatLevel
 * @param {number} careerLevel
 * @returns {"lower"|"equal"|"higher"} How the mission's Threat Level compares with the caller's level (Table 2.35).
 */
export function missionCondition(threatLevel, careerLevel) {
	if (threatLevel < careerLevel) return "lower";
	return threatLevel > careerLevel ? "higher" : "equal";
}

/**
 * A Networking/Contact check to reach one of a contact's people (Table
 * 2.35, p146): the DC, the error range (at least 1 after the mission's
 * conditions, then widened by any dodging and narrowed by a favored contact),
 * the time spent putting the word out, and the response time's dice.
 * @param {object} input
 * @param {string} input.grade        The contact's grade.
 * @param {number} input.threatLevel
 * @param {number} input.careerLevel
 * @param {number} [input.dodging=0]  Errors on Contact checks with this contact this mission.
 * @param {boolean} [input.favored=false] A contact feat's contact.
 * @returns {{dc: number, error: number, errorIncrease: number, summonSeconds: number, responseDice: number, responseFactor: number, condition: string}}
 */
export function contactCheck({ grade, threatLevel, careerLevel, dodging = 0, favored = false }) {
	const row = APPROACH[grade] ?? APPROACH.acquaintance;
	const condition = missionCondition(threatLevel, careerLevel);
	const mission = MISSION_CONDITIONS[condition];
	const dodge = Math.max(0, dodging);
	let error = Math.max(1, 1 + row.error + mission.error) + dodge * DODGE.error;
	if (favored) error = Math.max(0, error + FAVORED.error);
	const summon = row.summon * mission.time;
	return {
		dc: row.dc + mission.dc + dodge * DODGE.dc,
		error,
		// The Contact check's own base error range is 1 (Table 2.9).
		errorIncrease: error - 1,
		summonSeconds: favored ? Math.floor(summon * FAVORED.time) : summon,
		responseDice: row.response,
		responseFactor: mission.time,
		condition
	};
}

/**
 * How long the contact takes to call back (p146): the response dice in
 * hours times the mission's factor, cut to half (15 minutes at least) by a
 * threat or a quarter (5 minutes at least) by a critical success, rounded down.
 * @param {number} hours The response dice's total.
 * @param {number} factor From contactCheck.
 * @param {"success"|"threat"|"critical"} [outcome="success"]
 * @returns {number} Minutes.
 */
export function responseMinutes(hours, factor, outcome = "success") {
	const minutes = Math.floor(hours * 60 * factor);
	const cut = RESPONSE_CUTS[outcome];
	return cut ? Math.max(cut.minimum, Math.floor(minutes * cut.factor)) : minutes;
}

/**
 * What a settled Contact check does to the contact (p146).
 * @param {{success: boolean, error?: boolean, criticalFailure?: boolean}} outcome
 * @returns {{summoned: boolean, unavailable: ""|"scene"|"mission", dodge: number}}
 */
export function contactOutcome({ success, error = false, criticalFailure = false }) {
	if (success) return { summoned: true, unavailable: "", dodge: 0 };
	if (criticalFailure) return { summoned: false, unavailable: "mission", dodge: 0 };
	return { summoned: false, unavailable: "scene", dodge: error ? 1 : 0 };
}

/**
 * A contact item's data from a Dossier row of before contacts were items:
 * a name and free text for what it offered at each grade reached. The highest
 * grade with text is the contact's grade, and each grade's text becomes a
 * person at that grade, of a kind for the player to choose.
 * @param {{name?: string} & Record<string, string>} row
 * @returns {{name: string, system: object}}
 */
export function legacyContact(row = {}) {
	const reached = CONTACT_GRADES.filter((grade) => String(row[grade] ?? "").trim());
	const top = reached.length ? gradeIndex(reached.at(-1)) : 0;
	return {
		name: String(row.name ?? "").trim(),
		system: {
			base: "acquaintance",
			improvements: top,
			gainedFrom: "networking",
			people: reached.map((grade) => ({ kind: "", grade, name: String(row[grade]).trim() }))
		}
	};
}

/**
 * The contacts a feat's or ability's action rule brings (`contact`: the Contacts
 * feats' associate, favored by the feat, p203–207; Connected's acquaintance with
 * a consultant, p33; Networks' and Schmooze's associates, p32–33, p36, p44, p49)
 * that the agent has yet to add. A rule brings `max` contacts, 1 if it doesn't
 * say (Networks, once for each time it's picked). A rule with `repeat` may add
 * one each time it's used, so none is owed.
 * @param {object[]} rules From sourceRules.
 * @param {{grantedBy?: string}[]} contacts The agent's contacts, with the rule ref that added each.
 * @returns {object[]} The rules whose contact is missing.
 */
export function contactsOwed(rules, contacts = []) {
	return (rules ?? []).filter((rule) => rule.kind === "action" && rule.contact && !rule.contact.repeat
		&& contactsAdded(rule, contacts) < ruleContactCount(rule));
}

/**
 * How many contacts a rule brings, without `repeat`: its `max`, or 1.
 * @param {{max?: number}} rule
 * @returns {number}
 */
export const ruleContactCount = (rule) => (rule.max === undefined ? 1 : Math.max(0, Math.trunc(Number(rule.max)) || 0));

/**
 * How many of the agent's contacts a rule added.
 * @param {{ref: string}} rule
 * @param {{grantedBy?: string}[]} contacts
 * @returns {number}
 */
export const contactsAdded = (rule, contacts) => (contacts ?? []).filter((contact) => contact.grantedBy === rule.ref).length;

/**
 * A contact item's data from a rule's `contact` (p146, p203–207, p460): the grade it enters play at, what gave it,
 * whether the feat favors it, its theme as the description, and a consultant if the rule brings one.
 * @param {{source: string, contact: {grade?: string, favored?: boolean, theme?: string, consultant?: boolean}}} rule
 * @returns {object}
 */
export function ruleContactData({ source, contact }) {
	const base = CONTACT_GRADES.includes(contact.grade) ? contact.grade : "acquaintance";
	return {
		base,
		improvements: 0,
		gainedFrom: source === "ability" ? "ability" : "feat",
		favored: Boolean(contact.favored),
		description: contact.theme ? `<p>${contact.theme}</p>` : "",
		people: contact.consultant ? [{ kind: "consultant", grade: base, name: "", skill: "" }] : []
	};
}

/**
 * What a paid consultant's help costs (Connected's $100 an hour, p34; M138): the fee for each hour the check took,
 * rounded up to whole hours, at least 1. Null when the check's time varies or isn't known, which leaves it to the GC.
 * @param {{count: number|null, unit: string}|null|undefined} time The check's time.
 * @param {number} perHour
 * @param {Record<string, number>} unitSeconds Seconds in each time unit (module/rules/check-time.js CHECK_UNIT_SECONDS).
 * @returns {{hours: number, amount: number}|null}
 */
export function consultantFee(time, perHour, unitSeconds) {
	const fee = Math.max(0, Math.trunc(Number(perHour)) || 0);
	const seconds = Number(time?.count) * (unitSeconds?.[time?.unit] ?? NaN);
	if (!fee || !Number.isFinite(seconds) || time?.count == null) return null;
	const hours = Math.max(1, Math.ceil(seconds / 3600));
	return { hours, amount: hours * fee };
}

// A paid consultant's fee settled from his card, once (Connected, p34; M138): what was paid, after any Haggle.
registerCardChange({
	type: "consultantPaid",
	player: true,
	allowed: (state, _outcome, user) => Boolean(user.ownsRoller && state.consultantFee && !state.consultantFee.paid),
	apply: (state, change) => (state.consultantFee && !state.consultantFee.paid
		? { ...state, consultantFee: { ...state.consultantFee, paid: true, price: Math.max(0, Math.trunc(Number(change.price)) || 0) } }
		: null)
});

/**
 * A consultant's bonus with his one skill (p461).
 * @param {string} grade The consultant's own grade.
 * @param {number} threatLevel
 * @returns {number}
 */
export const consultantBonus = (grade, threatLevel) => threatLevel + (CONSULTANT_BONUS[grade] ?? CONSULTANT_BONUS.acquaintance);
