/**
 * M77: dispositions, threats and favors. Who starts out worse toward a character (the Marks, p192), who a Threaten
 * may humiliate (p363, Glint of Madness p205), Intimidate standing in for talk (Hostile Negotiator, p72), bribing
 * the honorable without the penalty (Favor for a Favor, p33, p36), a won seduction's toll (Silver Tongue, p207), a
 * Security Detail's feelings (p79), and what a teammate brings to a check (Follow My Lead p36, Cleaning Crew p69).
 * Pure: module/actions/standing.js reads the actors and the map. Page numbers are PDF pages (printed page + 2).
 */
import { DISPOSITION_ORDER, dispositionOrNeutral } from "./disposition.js";

/**
 * @typedef {object} HostileStart
 * @property {string} tree    The feat tree counted (rangedCombat, unarmedCombat, meleeCombat).
 * @property {number} [feats=2] How many feats of it the other character must hold.
 * @property {number} [steps=2] How many grades worse their disposition starts.
 */

/**
 * How many grades worse a character's disposition toward the holder starts, from the holder's `hostileStart` entries
 * and the feats that character holds (Mark of Conflict, Strife and Turmoil: 2 or more feats of the tree, 2 grades
 * worse, p192). Each entry met counts.
 * @param {HostileStart[]} entries
 * @param {Record<string, number>} featCount The other character's feats by tree (featCountByTree).
 * @returns {number}
 */
export function hostileStartSteps(entries, featCount) {
	let steps = 0;
	for (const entry of entries ?? []) {
		if (!entry?.tree) continue;
		const needed = Math.max(1, Math.trunc(Number(entry.feats ?? 2)) || 1);
		if ((Number(featCount?.[entry.tree]) || 0) >= needed) steps += Math.max(0, Math.trunc(Number(entry.steps ?? 2)) || 0);
	}
	return steps;
}

/**
 * What one attack must have cost an opponent before a Threaten may humiliate them (p363): 5 or more vitality points,
 * or 1 or more wound points. A standard character has neither, so 5 or more damage reaching it stands in for the
 * vitality.
 */
export const THREATEN_HURT = Object.freeze({ vitality: 5, wounds: 1, damage: 5 });

/**
 * Whether one attack's hit hurt its target enough to be threatened (p363).
 * @param {object} lost What the hit cost the target.
 * @param {"standard"|"special"|string|null} lost.kind The target's damage kind.
 * @param {number} [lost.vitality=0]
 * @param {number} [lost.wounds=0]
 * @param {number} [lost.damage=0] A standard character's scene damage gained.
 * @returns {boolean}
 */
export function hurtEnoughToThreaten({ kind, vitality = 0, wounds = 0, damage = 0 }) {
	if (kind === "standard") return (Number(damage) || 0) >= THREATEN_HURT.damage;
	return (Number(vitality) || 0) >= THREATEN_HURT.vitality || (Number(wounds) || 0) >= THREATEN_HURT.wounds;
}

/**
 * @typedef {object} HurtBy
 * @property {string} combat The combat the hurts came in, "" outside one.
 * @property {string[]} by   The attackers whose attacks hurt the character enough (THREATEN_HURT).
 */

/**
 * A character's record of who has hurt them enough to threaten, with one more attacker. A record from another combat
 * starts afresh.
 * @param {HurtBy|null|undefined} record
 * @param {string} attacker
 * @param {string} combat
 * @returns {HurtBy}
 */
export function withHurtBy(record, attacker, combat = "") {
	const same = record && (record.combat ?? "") === (combat ?? "");
	const by = same ? [...(record.by ?? [])] : [];
	if (attacker && !by.includes(attacker)) by.push(attacker);
	return { combat: combat ?? "", by };
}

/**
 * Whether an attacker has hurt the character enough to threaten them in this combat.
 * @param {HurtBy|null|undefined} record
 * @param {string} attacker
 * @param {string} combat
 * @returns {boolean}
 */
export const hurtByIn = (record, attacker, combat = "") => Boolean(record && (record.combat ?? "") === (combat ?? "") && record.by?.includes(attacker));

/**
 * Why a Threaten can't be made on its target, or null when it can (p363): the target must be within CQB Range and
 * have been hurt by one of the character's attacks, unless a feat lets them threaten one they haven't injured (Glint
 * of Madness p205, CQB Mastery with a readied ranged weapon p182). An unknown distance doesn't bar it.
 * @param {object} input
 * @param {boolean} input.hurt Whether the character's attacks hurt the target enough (hurtByIn).
 * @param {boolean} [input.unhurtAllowed=false]
 * @param {number|null} [input.feet] The distance to the target, null when unknown.
 * @param {number} input.cqb The character's CQB Range in feet.
 * @returns {"range"|"unhurt"|null}
 */
export function threatenBar({ hurt, unhurtAllowed = false, feet = null, cqb }) {
	if (Number.isFinite(feet) && feet > cqb) return "range";
	if (!hurt && !unhurtAllowed) return "unhurt";
	return null;
}

/**
 * Whether a rule taken with a Threaten lets it reach an opponent the character hasn't hurt, once it's chosen: a trick
 * with `unhurt` (One Warning, p189) or a cheaper-time rule whose value has it (Stare Down's free Threaten, p68).
 * Glint of Madness and CQB Mastery hold the `threatenUnhurt` effect instead (p182, p205).
 * @param {object|null|undefined} rule
 * @returns {boolean}
 */
export const reachesUnhurt = (rule) => Boolean(rule?.unhurt || rule?.value?.unhurt);

/** The dispositions toward the roller Hostile Negotiator works against: Neutral or worse (p72). */
export const NEUTRAL_OR_WORSE = Object.freeze(DISPOSITION_ORDER.slice(DISPOSITION_ORDER.indexOf("neutral")));

/**
 * The modifier that puts another skill's bonus in place of a check's own (Hostile Negotiator's Intimidate on
 * Manipulate or Networking, p72): the difference, which may be a penalty when the other skill is worse.
 * @param {number} own The check's own skill bonus.
 * @param {number} other The bonus that stands in.
 * @returns {number}
 */
export const bonusInPlace = (own, other) => (Number(other) || 0) - (Number(own) || 0);

/**
 * A Bribe's honorable target as Favor for a Favor leaves it (p33, p36): an honorable target is bribed without the
 * penalty, the DC 15 higher, the error range 2 wider and the disposition lost on a failure (p165). Only a target
 * already honorable spends a use.
 * @param {{dice: number, applied?: boolean}|null} honorable
 * @param {boolean} favor Whether the roller ticked Favor for a Favor.
 * @returns {{dice: number, applied?: boolean, waived?: boolean}|null}
 */
export function favorWaives(honorable, favor) {
	if (!honorable || !favor || !honorable.applied) return honorable;
	return { ...honorable, waived: true };
}

/**
 * Whether an honorable target's penalty counts on a Bribe (p165): it's honorable, and Favor for a Favor didn't waive
 * it (p33, p36).
 * @param {{applied?: boolean, waived?: boolean}|null|undefined} honorable
 * @returns {boolean}
 */
export const honorablePenalized = (honorable) => Boolean(honorable?.applied && !honorable.waived);

/** Silver Tongue's toll on the loser of a seduction the holder wins: 1 temporary Wis, never below 6 (p207). */
export const SILVER_TONGUE = Object.freeze({ attribute: "wis", amount: 1, floor: 6 });

/**
 * How much attribute damage may be dealt without taking the score below a floor.
 * @param {number} score The score as it stands.
 * @param {number} amount
 * @param {number} floor
 * @returns {number}
 */
export const flooredLoss = (score, amount, floor) => Math.max(0, Math.min(Math.trunc(Number(amount) || 0), Math.trunc(Number(score) || 0) - floor));

/**
 * The dispositions a class ability's called-in helpers start with (Security Detail's bodyguards: Supportive toward the
 * Politico and Friendly toward each teammate, p79).
 * @param {string} owner The caller's actor id.
 * @param {string[]} team The teammates' actor ids.
 * @param {{owner?: string, team?: string}} grades
 * @returns {{actor: string, grade: string, start: string}[]}
 */
export function calledInDispositions(owner, team, grades = {}) {
	const entries = [];
	if (owner && grades.owner) entries.push({ actor: owner, grade: dispositionOrNeutral(grades.owner), start: "" });
	if (grades.team) {
		for (const id of new Set(team ?? [])) {
			if (id && id !== owner) entries.push({ actor: id, grade: dispositionOrNeutral(grades.team), start: "" });
		}
	}
	return entries;
}

/**
 * @typedef {object} TeamCheck
 * @property {string} [skill]  The check's skill, or any.
 * @property {string} [check]  The check's "skill.key", or any of the skill's.
 * @property {string} type     The bonus's type (insight, synergy…).
 * @property {number} [within] Only for a teammate this many feet from the holder or nearer.
 * @property {boolean} [senses] Only for a teammate the holder can see or hear: "present with" them.
 */

/**
 * The bonuses teammates' `teamCheck` rules give a character's check (Follow My Lead's Cha modifier as insight with
 * Falsify/Disguise, p36; Cleaning Crew's ½ class level as synergy with Blend within 30 ft., p69). Each holder's rule
 * names the check, the type and how near the roller must be; the check's stacking keeps the best of each type.
 * @param {{name: string, value: number, team: TeamCheck, feet?: number|null, perceives?: boolean}[]} offers Each
 *   holder's rule, with the feet between holder and roller (null when unknown) and whether the holder perceives them.
 * @param {{skill: string, check: string|null}} roll The check: its skill and "skill.key".
 * @returns {{label: string, name: string, type: string, value: number}[]}
 */
export function teamCheckModifiers(offers, { skill, check }) {
	const modifiers = [];
	for (const offer of offers ?? []) {
		const team = offer?.team ?? {};
		const value = Math.trunc(Number(offer?.value) || 0);
		if (!value || !team.type) continue;
		if (team.skill && team.skill !== skill) continue;
		if (team.check && team.check !== check) continue;
		if (team.within != null && !(Number.isFinite(offer.feet) && offer.feet <= team.within)) continue;
		if (team.senses && offer.perceives === false) continue;
		modifiers.push({ label: "feat", name: offer.name, type: team.type, value });
	}
	return modifiers;
}
