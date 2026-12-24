/**
 * Disposition (p459–460): how each NPC feels about each player character, and
 * what that does to checks aimed at the NPC, whose side it takes, whether it
 * joins a fight, and how long it takes to talk it round. Pure functions with
 * no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */
import { SKILLS } from "../config.js";
import { fieldParts, sameFocus } from "./expertise.js";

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
 * Whether an ability may shift an NPC's disposition without a check (p459):
 * no NPC is the target of more than 1 such ability a mission.
 * @param {number|string} last The mission count it last took one in; 0 for never.
 * @param {number|string} mission The mission count now.
 * @returns {boolean}
 */
export const automaticShiftAllowed = (last, mission) => !Number(last) || Number(last) !== Number(mission);

/**
 * The checks made to shift a disposition, as `skill.check` keys. Seductive's +4 is for these (p452; F-329). Two
 * places in the book say which they are, and they don't agree, so a check either names counts:
 * - "Shifting Disposition" (p459) lists Impress/Influence, Impress/Persuasion, Impress/Seduction, Intimidate/
 *   Domination, Manipulate/Slander and Networking/Endorsement. Seduction is a Dramatic Conflict rather than a check
 *   (p387), and seductive names it apart.
 * - The checks whose own text moves a disposition (p134–147) are Influence, Performance, Domination, Slander and
 *   Endorsement: Performance does to a crowd what Influence does to one NPC, and Persuasion's text (p135) moves none.
 * The Disposition tag is wider still: it marks every check a disposition changes.
 */
export const SHIFT_CHECKS = Object.freeze([
	"impress.influence", "impress.performance", "impress.persuasion", "intimidate.domination", "manipulate.slander",
	"networking.endorsement"
]);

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
 * Move an NPC's disposition entry toward someone (p459): by some grades within the mission's limit, or to a grade
 * outright (the GC's word). The first move of a mission records where it started, and the grades a move lasting
 * the scene or the mission gains are kept, to be undone as it ends (p382, p389).
 * @param {{grade: string, start?: string, scene?: number, temporary?: number}} entry
 * @param {object} move
 * @param {number} [move.steps=0]
 * @param {string|null} [move.to=null] A grade to set past the limit, in place of `steps`.
 * @param {"scene"|"mission"|null} [move.lasts=null]
 * @returns {{entry: object, moved: number, limited: boolean}} A new entry; `moved` in grades, positive when better.
 */
export function moveDisposition(entry, { steps = 0, to = null, lasts = null } = {}) {
	const start = entry.start || entry.grade;
	const shifted = to ? { grade: dispositionOrNeutral(to), limited: false } : shiftDisposition({ grade: entry.grade, start, steps });
	const moved = dispositionSteps(entry.grade, shifted.grade);
	// A grade set outright replaces what lasted a scene or a mission before it, so New Mission doesn't take a seduction's
	// grade back (p390: until other things change it; M157).
	const next = to ? { ...entry, grade: shifted.grade, start, temporary: 0, scene: 0 } : { ...entry, grade: shifted.grade, start };
	if (lasts === "scene") next.scene = (next.scene ?? 0) + moved;
	if (lasts === "mission") next.temporary = (next.temporary ?? 0) + moved;
	return { entry: next, moved, limited: shifted.limited };
}

/**
 * Take back a shift that lasted a while, by what still holds of it (True Believer's grades as its Charisma minutes run
 * out, p33; F-258): the steps it moved, no more than the entry's part for that span (`scene` or `temporary`), since
 * a scene's or a mission's end may have taken it back already.
 * @param {{grade: string, start?: string, scene?: number, temporary?: number}} entry
 * @param {number} steps What the shift moved, positive for an improvement.
 * @param {"scene"|"mission"} lasts
 * @returns {object|null} The entry with it taken back, or null when nothing of it holds.
 */
export function undoHeldShift(entry, steps, lasts) {
	const part = lasts === "scene" ? entry.scene : entry.temporary;
	const held = Math.min(Math.trunc(Number(steps) || 0), Math.max(0, Math.trunc(Number(part) || 0)));
	return held > 0 ? moveDisposition(entry, { steps: -held, lasts }).entry : null;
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
 * A shift toward a character whose rules soften a worsening (No Hard Feelings, p69, p78): it moves `cut` grades
 * less, never turning into an improvement, and with `undone` lasts only until the mission ends, unless it ends
 * sooner anyway. An improvement is left alone.
 * @param {{steps: number, lasts?: "scene"|"mission"|null}} shift
 * @param {{cut?: number, undone?: boolean}} [softening] The character's `worseningCut` and `worseningUndone` effects.
 * @returns {{steps: number, lasts: "scene"|"mission"|null}}
 */
export function softenedShift({ steps, lasts = null, after }, { cut = 0, undone = false } = {}) {
	const less = Math.max(0, Math.trunc(Number(cut) || 0));
	// Domination's drop below where the check found it, set as it ends, is a worsening too (p137; F-222): a grade less,
	// and from Level 8 only until the mission ends.
	const soft = Number.isFinite(after) && after < 0 ? Math.min(0, Math.trunc(after) + less) : after;
	const afterPart = after === undefined ? {} : { after: soft, ...(undone && soft < 0 ? { afterLasts: "mission" } : {}) };
	if (!(steps < 0)) return { steps, lasts, ...afterPart };
	const softened = Math.min(0, Math.trunc(steps) + less);
	return { steps: softened, lasts: undone && softened && lasts !== "scene" ? "mission" : lasts, ...afterPart };
}

/**
 * What the holds ending now add to an entry's `temporary`: Domination's `after` that lasts only the mission (No Hard
 * Feelings at Level 8, p79; F-222), undone as the mission ends with the rest.
 * @param {{after?: number, afterLasts?: string}[]} ending
 * @returns {number} Grades, 0 or less.
 */
export const missionAfter = (ending) => ending.reduce((sum, hold) => sum + (hold.afterLasts === "mission" ? Math.min(0, Math.trunc(hold.after ?? 0) || 0) : 0), 0);

/**
 * An improvement held to a best grade (Doublespeak's Supportive, p35): the steps it may still take from `grade`,
 * never fewer than 0. A worsening, or one with no cap, is left alone.
 * @param {string} grade
 * @param {number} steps Positive is better.
 * @param {string|null} [cap]
 * @returns {number}
 */
export function cappedSteps(grade, steps, cap = null) {
	if (!cap || !(steps > 0)) return steps;
	return Math.max(0, Math.min(steps, dispositionSteps(grade, cap)));
}

/**
 * Player characters and villains have no disposition (p460). A rule that
 * would shift one instead moves how the shifter fares against them, by one
 * step each time, up to 2 either way; opposite shifts cancel step by step.
 * Each step gives ±2 with Intimacy and Fondness checks against them; the
 * second step makes it ±4 and adds 1 to the threat (better) or error (worse)
 * range. The checks' time is ½ and ¼ of the usual when better, ×2 and ×4 when
 * worse. It all ends with the scene.
 */
export const PERSONAL_SHIFTS = Object.freeze({
	2: { modifier: 4, threat: 1, error: 0, time: 1 / 4 },
	1: { modifier: 2, threat: 0, error: 0, time: 1 / 2 },
	[-1]: { modifier: -2, threat: 0, error: 0, time: 2 },
	[-2]: { modifier: -4, threat: 0, error: 1, time: 4 }
});

/** The furthest a player character's or villain's shifts go either way (p460). */
export const PERSONAL_SHIFT_LIMIT = 2;

/**
 * A player character's or villain's standing toward one character after
 * another shift (p460).
 * @param {number} level Where it stands now, −2 to 2.
 * @param {number} steps The shift: positive for better. Each rule applied counts once, whatever its grades.
 * @returns {number}
 */
export function shiftPersonal(level, steps) {
	const step = Math.sign(Math.trunc(steps) || 0);
	return Math.max(-PERSONAL_SHIFT_LIMIT, Math.min(PERSONAL_SHIFT_LIMIT, (Math.trunc(level) || 0) + step));
}

/**
 * What a player character's or villain's standing does to a check aimed at
 * them (p460).
 * @param {string} skill
 * @param {string|null} check
 * @param {number} level
 * @returns {{column: "intimacy"|"fondness", modifier: number, threat: number, error: number, time: number}|null}
 *   Null when the check doesn't read disposition or nothing has shifted.
 */
export function personalDispositionCheck(skill, check, level) {
	const column = dispositionColumn(skill, check);
	const row = PERSONAL_SHIFTS[Math.trunc(level) || 0];
	return column && row ? { column, ...row } : null;
}

/**
 * What a Triumph does to those who see it (p99): each standard character,
 * standard villains included, moves 2 grades better toward the one who
 * scored it until the mission ends; a special character who isn't a villain
 * moves 1 grade, once a session. Villains have no disposition, so a standard
 * villain's comes as a shift in the player character's favor instead (p460).
 * @param {object} witness
 * @param {boolean} witness.special
 * @param {boolean} witness.villain
 * @param {boolean} [witness.shiftedThisSession=false] A special character already moved by a Triumph this session.
 * @returns {{kind: "grades", steps: number}|{kind: "personal", steps: number}|null}
 */
export function triumphShift({ special, villain, shiftedThisSession = false }) {
	if (!special) return villain ? { kind: "personal", steps: 1 } : { kind: "grades", steps: 2 };
	if (villain || shiftedThisSession) return null;
	return { kind: "grades", steps: 1 };
}

/**
 * A disposition as a new mission starts (p99, p459): shifts that lasted only
 * until the mission's end (a Triumph's) are undone, and the next shifts count
 * from where it then stands.
 * @param {{grade: string, start?: string, temporary?: number}} entry `temporary`: grades gained for this mission only.
 * @returns {{grade: string, start: string, temporary: number}}
 */
export function newMissionDisposition(entry) {
	const grade = undoShifts(entry.grade, (Math.trunc(entry.temporary ?? 0) || 0) + (Math.trunc(entry.scene ?? 0) || 0));
	// A social check's holds all end with the mission at the latest (M27); an `after` that lasts the mission goes with it.
	const holds = (entry.holds ?? []).map((hold) => (hold.afterLasts === "mission" ? { ...hold, after: 0 } : hold));
	return { ...entry, grade: releaseHolds(grade, holds), start: "", temporary: 0, scene: 0, holds: [] };
}

/**
 * A grade with some shifts in the character's favor taken back, held to the list.
 * @param {string} grade
 * @param {number} steps Grades gained that no longer count.
 * @returns {string}
 */
function undoShifts(grade, steps) {
	const index = DISPOSITION_ORDER.indexOf(dispositionOrNeutral(grade));
	return DISPOSITION_ORDER[Math.min(DISPOSITION_ORDER.length - 1, Math.max(0, index + steps))];
}

/**
 * A disposition as a scene ends: shifts that lasted only until then (an
 * interrogation's Charm, p382) are undone. The mission's limit still counts
 * from where it started.
 * @param {{grade: string, scene?: number, holds?: object[]}} entry `scene`: grades gained for this scene only;
 *   `holds`: a social check's shifts, those lasting the scene ending now (M27).
 * @returns {{grade: string, scene: number, holds: object[]}}
 */
export function endSceneDisposition(entry) {
	const holds = entry.holds ?? [];
	const ending = holds.filter((hold) => hold.lasts === "scene");
	const grade = releaseHolds(undoShifts(entry.grade, Math.trunc(entry.scene ?? 0) || 0), ending);
	const temporary = (Math.trunc(entry.temporary ?? 0) || 0) + missionAfter(ending);
	return { ...entry, grade, scene: 0, holds: holds.filter((hold) => hold.lasts !== "scene"), ...(temporary ? { temporary } : {}) };
}

/**
 * Where a disposition stands once some holds end: each one's grades undone, and Domination's `after` set for good
 * from where the check found it (p137).
 * @param {string} grade
 * @param {{steps: number, after?: number}[]} ending
 * @returns {string}
 */
export function releaseHolds(grade, ending) {
	let index = DISPOSITION_ORDER.indexOf(dispositionOrNeutral(grade));
	// Undoing a gain moves down the list (worse); `after` counts from the grade the hold began at.
	for (const hold of ending) index += Math.trunc(hold.steps) - Math.trunc(hold.after ?? 0);
	return DISPOSITION_ORDER[Math.min(DISPOSITION_ORDER.length - 1, Math.max(0, index))];
}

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
 * Whether an NPC on the map is offered the roll to join a fight as it starts (p459; M144): not in it already, not a
 * villain (villains ignore disposition), not dead or out of action, and able to see or hear it (`perceives` false only
 * when the map reader says it can't).
 * @param {object} npc
 * @param {boolean} npc.fighting  A combatant already.
 * @param {boolean} npc.immune    A villain.
 * @param {boolean} npc.out       Dead, unconscious or otherwise unable to act.
 * @param {boolean} [npc.perceives=true]
 * @returns {boolean}
 */
export const joinOffered = ({ fighting, immune, out, perceives = true }) => !fighting && !immune && !out && perceives !== false;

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
 * Table 7.15: NPC Knowledge (p462): the lowest opposed check margin for each
 * Competence grade's knowledge. Anyone but the mission's villains knows no
 * more than grade III's.
 */
export const KNOWLEDGE_MARGINS = Object.freeze([0, 5, 9, 13, 17, 21, 26, 31, 36, 41]);

/** The highest knowledge a snitch who isn't a villain can give (Table 7.15 †). */
export const NON_VILLAIN_KNOWLEDGE = 3;

/**
 * The highest knowledge each villain rank can give (Table 7.15, p462): grades IV–VII need one of the mission's
 * villains, minions included, and VIII–X a henchman or mastermind.
 */
export const KNOWLEDGE_BY_RANK = Object.freeze({ standard: NON_VILLAIN_KNOWLEDGE, minion: 7, henchman: 10, mastermind: 10 });

/**
 * What a snitch gives up (p461–462): the grade of knowledge the margin earns,
 * no higher than the NPC's Competence grade, and no higher than its villain rank allows.
 * @param {object} input
 * @param {number} input.margin     The characters' check less the NPC's.
 * @param {number} input.competence The NPC's Competence grade, 1–10.
 * @param {string} [input.villain="standard"] The NPC's villain rank: standard, minion, henchman or mastermind.
 * @returns {number} 0 when the check didn't win.
 */
export function snitchKnowledge({ margin, competence, villain = "standard" }) {
	if (margin < 0) return 0;
	let earned = 0;
	for (const [index, least] of KNOWLEDGE_MARGINS.entries()) if (margin >= least) earned = index + 1;
	return Math.min(earned, Math.max(0, competence), KNOWLEDGE_BY_RANK[villain] ?? NON_VILLAIN_KNOWLEDGE);
}

/**
 * What it costs the GC to decide an NPC knows nothing (p461–462; M125): 1 action die for a standard NPC or minion, 2
 * for a special NPC or henchman. A mastermind always knows something, so no dice may buy that.
 * @param {{villain?: string, special?: boolean}} npc
 * @returns {number|null} Null for a mastermind.
 */
export function silenceCost({ villain = "standard", special = false } = {}) {
	if (villain === "mastermind") return null;
	return special || villain === "henchman" ? 2 : 1;
}

/**
 * @typedef {object} FriendlyStart
 * A class ability that makes NPCs in the holder's field start out friendlier (Professional Recognition p33, p44;
 * Hacker Culture p39; Professional Courtesy p87): the `friendlyStart` effect's entries.
 * @property {string} [skill]      The skill the NPC needs ranks in.
 * @property {boolean} [keySkill]  In place of `skill`: the holder's Field of Expertise key skill, with its focus for a
 *   focus skill (Professional Courtesy, p87; M98), once for each field they have.
 * @property {number} ranks        How many it needs at least.
 * @property {boolean} [matchFocus] The NPC needs a focus in that skill that the holder has too.
 * @property {{skill: string, focus: string}} [focus] A focus the NPC needs as well (Science (Mathematics)).
 * @property {number} [steps=1]    Grades better.
 */

/**
 * How many grades better an NPC's disposition toward a character starts, from the character's `friendlyStart`
 * entries and the NPC's skills (p33, p39, p44, p87). Each entry the NPC meets counts.
 * @param {FriendlyStart[]} entries
 * @param {object} input
 * @param {Record<string, {ranks: number, focuses?: Iterable<string>}>} input.npcSkills
 * @param {Record<string, {focuses?: Iterable<string>}>} [input.holderSkills]
 * @param {object[]} [input.fields] The holder's `expertField` entries, for a `keySkill` entry (M98).
 * @returns {number}
 */
export function friendlyStartSteps(entries, { npcSkills, holderSkills = {}, fields = [] }) {
	const focusesOf = (skills, key) => [...(skills?.[key]?.focuses ?? [])];
	let steps = 0;
	for (const entry of (entries ?? []).flatMap((each) => keySkillEntries(each, fields))) {
		if (!entry?.skill || (npcSkills?.[entry.skill]?.ranks ?? 0) < (Number(entry.ranks) || 0)) continue;
		const theirs = focusesOf(npcSkills, entry.skill);
		if (entry.matchFocus && !theirs.some((focus) => focusesOf(holderSkills, entry.skill).some((mine) => sameFocus(mine, focus)))) continue;
		if (entry.focus && !focusesOf(npcSkills, entry.focus.skill).some((focus) => sameFocus(focus, entry.focus.focus))) continue;
		steps += Math.max(0, Math.trunc(Number(entry.steps ?? 1)) || 0);
	}
	return steps;
}

/**
 * A `keySkill` entry as one entry for each of the holder's fields (p87; M98): its key skill, and for a focus skill the
 * key focus as the focus the NPC needs too. A focus key skill without its focus picked reaches nobody. Any other entry
 * as it is.
 * @param {FriendlyStart} entry
 * @param {object[]} fields
 * @returns {FriendlyStart[]}
 */
function keySkillEntries(entry, fields) {
	if (!entry?.keySkill) return [entry];
	return (fields ?? []).map(fieldParts).filter((field) => SKILLS[field.skill] && (!SKILLS[field.skill].focus || field.keyFocus))
		.map(({ skill, keyFocus }) => ({ ...entry, skill, ...(SKILLS[skill].focus ? { focus: { skill, focus: keyFocus } } : {}) }));
}

/**
 * Where an NPC's disposition toward a character starts: Neutral, some grades better for friendlyStartSteps (p459), and
 * some worse for `worse` (the Marks' 2 grades, module/rules/standing.js hostileStartSteps, p192).
 * @param {number} steps
 * @param {number} [worse=0]
 * @returns {string}
 */
export const startingDisposition = (steps, worse = 0) => undoShifts(DEFAULT_DISPOSITION,
	Math.max(0, Math.trunc(worse) || 0) - Math.max(0, Math.trunc(steps) || 0));
