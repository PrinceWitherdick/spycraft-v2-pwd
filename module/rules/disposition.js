/**
 * Disposition (p459–460): how each NPC feels about each player character, and
 * what that does to checks aimed at the NPC, whose side it takes, whether it
 * joins a fight, and how long it takes to talk it round. Pure functions with
 * no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/**
 * Table 7.14: Disposition Effects (p459), best to worst. `intimacy` and
 * `fondness` are the check modifier and the error (E) or threat (T) range
 * change; `loyalty` is the d20 target to side with a character; `combat` is
 * the Impress/Persuasion DC to talk the NPC into a fight and the d20 target
 * for it to join on its own (null DC: only a Triumph will do); `priority`
 * multiplies the time checks with the Disposition tag take (rounded up).
 */
export const DISPOSITIONS = Object.freeze({
	helpful: { intimacy: { modifier: -8, error: 3 }, fondness: { modifier: 6, threat: 3 }, loyalty: 18, combat: { dc: 10, join: 10 }, priority: 1 / 4 },
	supportive: { intimacy: { modifier: -6, error: 2 }, fondness: { modifier: 4, threat: 2 }, loyalty: 16, combat: { dc: 15, join: 8 }, priority: 1 / 3 },
	friendly: { intimacy: { modifier: -4, error: 1 }, fondness: { modifier: 2, threat: 1 }, loyalty: 14, combat: { dc: 20, join: 6 }, priority: 1 / 2 },
	intrigued: { intimacy: { modifier: -2, error: 0 }, fondness: { modifier: 1, threat: 0 }, loyalty: 12, combat: { dc: 25, join: 4 }, priority: 3 / 4 },
	neutral: { intimacy: { modifier: 0, error: 0 }, fondness: { modifier: 0, threat: 0 }, loyalty: 10, combat: { dc: 30, join: 2 }, priority: 1 },
	aloof: { intimacy: { modifier: -2, error: 0 }, fondness: { modifier: -1, error: 0 }, loyalty: 8, combat: { dc: 40, join: 4 }, priority: 1.5 },
	unfriendly: { intimacy: { modifier: -4, error: 1 }, fondness: { modifier: -2, error: 1 }, loyalty: 6, combat: { dc: 50, join: 6 }, priority: 2 },
	hostile: { intimacy: { modifier: -6, error: 2 }, fondness: { modifier: -4, error: 2 }, loyalty: 4, combat: { dc: 60, join: 8 }, priority: 3 },
	adversarial: { intimacy: { modifier: -8, error: 3 }, fondness: { modifier: -6, error: 3 }, loyalty: 2, combat: { dc: null, join: 10 }, priority: 4 }
});

/** The grades best to worst. */
export const DISPOSITION_ORDER = Object.freeze(Object.keys(DISPOSITIONS));

/** Every disposition starts here (p459). */
export const DEFAULT_DISPOSITION = "neutral";

/** No disposition moves more than this many grades either way in one mission (p459). */
export const MISSION_SHIFT_LIMIT = 2;

/**
 * Checks whose result and error range the target's disposition changes
 * ("Intimacy", p459), and those whose result and threat or error range it
 * changes ("Fondness"), as `skill.check` keys of Table 2.9.
 */
export const INTIMACY_CHECKS = Object.freeze([
	"blend.stealth", "bluff.deception", "impress.influence", "impress.performance", "intimidate.coercion", "intimidate.domination",
	"networking.endorsement"
]);
export const FONDNESS_CHECKS = Object.freeze([
	"bureaucracy.bribe", "cultures.communication", "impress.persuasion", "medicine.therapy", "networking.mediation",
	"senseMotive.innuendo", "streetwise.bribe", "streetwise.haggle", "tactics.rally"
]);

/**
 * @param {string} skill
 * @param {string|null} check
 * @returns {"intimacy"|"fondness"|null} Which column a check reads, if any.
 */
export function dispositionColumn(skill, check) {
	const key = `${skill}.${check}`;
	if (INTIMACY_CHECKS.includes(key)) return "intimacy";
	if (FONDNESS_CHECKS.includes(key)) return "fondness";
	return null;
}

/**
 * @param {string} grade
 * @returns {string} The grade, or neutral for anything unknown.
 */
export const dispositionOrNeutral = (grade) => (Object.hasOwn(DISPOSITIONS, grade) ? grade : DEFAULT_DISPOSITION);

/**
 * What a target's disposition does to a check made against it (p459). The
 * diplomatic quality adds 1 to a positive bonus (p408).
 * @param {string} skill
 * @param {string|null} check
 * @param {string} grade
 * @param {object} [options]
 * @param {number} [options.bonus=0] From campaignEffects' dispositionBonus.
 * @returns {{column: "intimacy"|"fondness", modifier: number, threat: number, error: number}|null}
 *   Null when the check doesn't read disposition.
 */
export function dispositionCheck(skill, check, grade, { bonus = 0 } = {}) {
	const column = dispositionColumn(skill, check);
	if (!column) return null;
	const row = DISPOSITIONS[dispositionOrNeutral(grade)][column];
	return {
		column,
		modifier: row.modifier > 0 ? row.modifier + bonus : row.modifier,
		threat: row.threat ?? 0,
		error: row.error ?? 0
	};
}

/**
 * Move a disposition some grades, better (positive) or worse (negative),
 * without going more than 2 grades from where it started the mission (p459).
 * @param {object} input
 * @param {string} input.grade  Where it is now.
 * @param {string} [input.start] Where it was when the mission began; the current grade if unknown.
 * @param {number} input.steps
 * @returns {{grade: string, limited: boolean}} `limited` when the mission's limit held it back.
 */
export function shiftDisposition({ grade, start, steps }) {
	const index = DISPOSITION_ORDER.indexOf(dispositionOrNeutral(grade));
	const origin = DISPOSITION_ORDER.indexOf(dispositionOrNeutral(start ?? grade));
	const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
	// Better is up the list, so a positive shift lowers the index.
	const wanted = clamp(index - Math.trunc(steps || 0), 0, DISPOSITION_ORDER.length - 1);
	const clamped = clamp(wanted, origin - MISSION_SHIFT_LIMIT, origin + MISSION_SHIFT_LIMIT);
	return { grade: DISPOSITION_ORDER[clamped], limited: clamped !== wanted };
}

/**
 * How many grades apart two dispositions are, positive when `to` is better.
 * @param {string} from
 * @param {string} to
 * @returns {number}
 */
export const dispositionSteps = (from, to) =>
	DISPOSITION_ORDER.indexOf(dispositionOrNeutral(from)) - DISPOSITION_ORDER.indexOf(dispositionOrNeutral(to));

/**
 * Whose side an NPC takes in an unprompted choice (p459): it rolls a d20 for
 * each side in turn, strongest feeling first, and goes with the first whose
 * Loyalty it rolls under or equal; failing all, it settles for the last.
 * @param {{id: string, grade: string}[]} sides
 * @param {number[]} rolls One d20 per side, in the order they'd be rolled.
 * @returns {{id: string, rolls: {id: string, roll: number, target: number, sides: boolean}[]}|null}
 */
export function loyaltyChoice(sides, rolls) {
	if (!sides.length) return null;
	const ordered = [...sides].sort((a, b) => DISPOSITION_ORDER.indexOf(dispositionOrNeutral(a.grade)) - DISPOSITION_ORDER.indexOf(dispositionOrNeutral(b.grade)));
	const record = [];
	for (const [index, side] of ordered.entries()) {
		if (index === ordered.length - 1 && ordered.length > 1) {
			record.push({ id: side.id, roll: null, target: null, sides: true });
			return { id: side.id, rolls: record };
		}
		const target = DISPOSITIONS[dispositionOrNeutral(side.grade)].loyalty;
		const roll = rolls[index];
		const sidesWith = roll <= target;
		record.push({ id: side.id, roll, target, sides: sidesWith });
		if (sidesWith) return { id: side.id, rolls: record };
	}
	// One side only: the NPC sides against it.
	return { id: null, rolls: record };
}

/**
 * Whether an NPC joins a fight it sees on its own (p459): a d20 of the
 * disposition's number or less, toward whoever it feels most strongly about.
 * @param {string} grade
 * @param {number} roll
 * @returns {boolean}
 */
export const joinsCombat = (grade, roll) => roll <= DISPOSITIONS[dispositionOrNeutral(grade)].combat.join;

/**
 * The strongest feeling in a list of grades: the one furthest from neutral,
 * the better one on a tie.
 * @param {string[]} grades
 * @returns {string}
 */
export function strongestDisposition(grades) {
	const neutral = DISPOSITION_ORDER.indexOf(DEFAULT_DISPOSITION);
	let best = DEFAULT_DISPOSITION;
	for (const grade of grades.map(dispositionOrNeutral)) {
		const distance = Math.abs(DISPOSITION_ORDER.indexOf(grade) - neutral);
		const bestDistance = Math.abs(DISPOSITION_ORDER.indexOf(best) - neutral);
		if (distance > bestDistance || (distance === bestDistance && DISPOSITION_ORDER.indexOf(grade) < DISPOSITION_ORDER.indexOf(best))) best = grade;
	}
	return best;
}

/**
 * A Disposition-tagged check's time against an NPC (p460): the usual time
 * times the disposition's Priority, rounded up.
 * @param {number} time
 * @param {string} grade
 * @returns {number}
 */
export const priorityTime = (time, grade) => Math.ceil(time * DISPOSITIONS[dispositionOrNeutral(grade)].priority);

/**
 * Table 7.15: NPC Knowledge (p462): the lowest opposed check margin for each
 * Competence grade's knowledge. Anyone but the mission's villains knows no
 * more than grade III's.
 */
export const KNOWLEDGE_MARGINS = Object.freeze([0, 5, 9, 13, 17, 21, 26, 31, 36, 41]);

/** The highest knowledge a snitch who isn't a villain can give (Table 7.15 †). */
export const NON_VILLAIN_KNOWLEDGE = 3;

/**
 * What a snitch gives up (p461–462): the grade of knowledge the margin earns,
 * no higher than the NPC's Competence grade, and no higher than III unless it's
 * a villain.
 * @param {object} input
 * @param {number} input.margin     The characters' check less the NPC's.
 * @param {number} input.competence The NPC's Competence grade, 1–10.
 * @param {boolean} [input.villain=false]
 * @returns {number} 0 when the check didn't win.
 */
export function snitchKnowledge({ margin, competence, villain = false }) {
	if (margin < 0) return 0;
	let earned = 0;
	for (const [index, least] of KNOWLEDGE_MARGINS.entries()) if (margin >= least) earned = index + 1;
	return Math.min(earned, Math.max(0, competence), villain ? 10 : NON_VILLAIN_KNOWLEDGE);
}
