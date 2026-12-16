/**
 * M79: sure successes and Complex Tasks. Pure parts; module/actions/sure-success.js is the Foundry side, and
 * module/rules/check-card.js, module/rules/complex-tasks.js, module/actions/contest.js, module/actions/conflict and
 * module/chat/task-card.js read what's here. Page numbers are PDF pages (printed page + 2).
 * - Succeeding anyway (All Over the World p34, 'L337 p38, Stalker p45, Human Nature p46–47, Flawless Search p49,
 *   "Put Your Backs Into It!" p74): a failed check without an error succeeds when the DC, or the opposing result, is no
 *   higher than the class level + 20, at the lowest grade of success: its result counts as the DC, or as the opposing
 *   result, so nothing that reads how far it got past them finds any margin.
 * - Long Con (p70): a Charisma-based check in a Complex Task or a Dramatic Conflict set to the DC + 1, with no error
 *   or threat; against an opposing result, that result + 1.
 * - Behind Closed Doors (p79): a success completes 1 more Challenge, and in a Dramatic Conflict wins 1 more Advantage.
 * - Persistent (p32): before a Complex Task's first Challenge, 1 action die rolled sets how many Challenges may be
 *   taken as 10, without the time doubling.
 * - Traceless (p198): an Analysis Complex Task examining the holder needs 2 more Challenges, 10 at most.
 * - Behind the Scenes (p32): a free Request check that succeeds by itself, up to DC 20, 30 or 40 by its stage.
 * - M108: a check skipped outright, up to DC class level + 20, its result the DC (Master Cracker p38, Master Tracker
 *   p46, That's Impossible! p54, Insane Stunt p83); Crusade and Master Thief set an opposed result to the other's + 1
 *   as Long Con does (p33, p40), in a contest too (declareOpposed); Convincing's forced re-roll (p36).
 */
import { advantageCount, resolveRound } from "./conflicts.js";
import { d20Face, registerCardChange, rolledAgain } from "./card-changes.js";

/** What a sure-success ability adds to the class level for the highest DC it succeeds against (p34, p38). */
export const SUCCEED_OVER = 20;

/**
 * Whether a check that failed succeeds anyway (p34, p38, p45–49, p74): no error, and the DC (or the opposing result)
 * no higher than the most it succeeds against.
 * @param {object} input
 * @param {number} [input.autoSucceed] The most it succeeds against: the class levels + 20; 0 or none for nothing.
 * @param {boolean|null} input.success Whether the check succeeded as rolled; null with no DC yet.
 * @param {boolean} [input.error=false] It erred, or its error was activated.
 * @param {number|null} input.against The DC, or the opposing result.
 * @returns {boolean}
 */
export function succeedsAnyway({ autoSucceed = 0, success, error = false, against }) {
	if (!(autoSucceed > 0) || success !== false || error || against == null || !Number.isFinite(Number(against))) return false;
	return Number(against) <= autoSucceed;
}

/**
 * A rescued check's outcome (p34): a success at the lowest grade, its result counted as the DC. `rolled` keeps what
 * it came to.
 * @template {{result: number}} Outcome
 * @param {Outcome} outcome
 * @param {number} dc
 * @returns {Outcome & {success: true, rescued: true, rolled: number}}
 */
export const rescuedOutcome = (outcome, dc) => ({ ...outcome, success: true, rescued: true, rolled: outcome.result, result: dc, threat: false, triumph: false });

/**
 * Long Con's set result (p70): the DC + 1, which can be no error or threat. Null with no DC yet.
 * @param {number|null} dc
 * @returns {{raw: number, capped: false, result: number, success: true, threat: false, error: false, triumph: false}|null}
 */
export const declaredResult = (dc) => (knownDc(dc) ? sureResult(Number(dc) + 1) : null);

/**
 * Whether a check has a DC to read.
 * @param {unknown} dc
 * @returns {boolean}
 */
const knownDc = (dc) => dc != null && Number.isFinite(Number(dc));

/**
 * A success set at a result, which can be no error or threat.
 * @param {number} result
 * @returns {{raw: number, capped: false, result: number, success: true, threat: false, error: false, triumph: false}}
 */
const sureResult = (result) => ({ raw: result, capped: false, result, success: true, threat: false, error: false, triumph: false });

/**
 * Whether a check may be skipped (Master Cracker p38, Master Tracker p46, That's Impossible! p54, Insane Stunt p83;
 * M108): it has a DC, and the DC is no higher than the most the ability succeeds against, the class level + 20.
 * @param {number|null} dc
 * @param {number} most The `skipCheck` effect's class level, with SUCCEED_OVER added.
 * @returns {boolean}
 */
export function skipCheckReaches(dc, most) {
	return knownDc(dc) && Number(most) > 0 && Number(dc) <= Number(most);
}

/**
 * Whether a check's DC is high enough for a bonus die that comes only past one (…I Know What I'm Doing's d10, with a DC
 * more than 20 higher than the career level, p83; F-237): a DC known, and above the floor.
 * @param {number|null} dc
 * @param {number} over The `freeBoostOver` effect: the career level + 20; 0 or none for no floor.
 * @returns {boolean}
 */
export function freeBoostReaches(dc, over) {
	if (!(Number(over) > 0)) return true;
	return knownDc(dc) && Number(dc) > Number(over);
}

/**
 * A skipped check's outcome (M108): a success with no die rolled, its result counted as the DC, as a rescued check's is
 * (p34), so nothing that reads how far it got past the DC finds any margin. Null with no DC.
 * @param {number|null} dc
 * @returns {{raw: number, capped: false, result: number, success: true, threat: false, error: false, triumph: false, skipped: true}|null}
 */
export const skippedResult = (dc) => (knownDc(dc) ? { ...sureResult(Number(dc)), skipped: true } : null);

/**
 * @typedef {object} OpposedSide
 * @property {number} result
 * @property {number} [autoSucceed]       The most its roller succeeds against anyway (p34).
 * @property {boolean} [error]            It erred.
 * @property {boolean} [criticalFailure]  Its error was activated.
 * @property {boolean} [ruined]           A helper's critical failure ruined it (p93).
 */

/**
 * Whether the loser of an opposed check wins anyway (p34): it failed without an error, and the winner's result is no
 * higher than the most it succeeds against.
 * @param {OpposedSide|null} winner
 * @param {OpposedSide|null} loser
 * @returns {boolean}
 */
export function opposedRescue(winner, loser) {
	if (!winner || !loser || loser.ruined || loser.criticalFailure) return false;
	return succeedsAnyway({ autoSucceed: loser.autoSucceed, success: false, error: Boolean(loser.error), against: winner.result });
}

/**
 * Long Con against an opposing result (p70): the side that set its result takes the other's result + 1, with no
 * error, threat or critical. When both sides set theirs, neither does, and both stand as rolled.
 * @template {{result: number, declared?: boolean, ruined?: boolean}} Roll
 * @param {Record<string, Roll>} rolls Two rolls, by side or role.
 * @returns {{rolls: Record<string, Roll>, declared: string|null}} The rolls, and the side whose result was set.
 */
export function declareOpposed(rolls) {
	const keys = Object.keys(rolls ?? {});
	const setters = keys.filter((key) => rolls[key]?.declared && !rolls[key]?.ruined);
	if (keys.length !== 2 || setters.length !== 1) return { rolls, declared: null };
	const [key] = setters;
	const other = rolls[keys.find((entry) => entry !== key)];
	const result = (Number(other?.result) || 0) + 1;
	return {
		rolls: { ...rolls, [key]: { ...rolls[key], result, critical: false, threat: false, error: false, criticalFailure: false } },
		declared: key
	};
}

/**
 * A Dramatic Conflict round as the sure-success abilities leave it (p34, p70, p79, p365): Long Con's set result, then
 * the round, then the loser's win anyway at the lowest grade (no margin, so 1 Advantage and no shift), then Behind Closed
 * Doors' 1 more Advantage for its winner.
 * @param {{predator: object, prey: object}} rolls As resolveRound takes them, each with `autoSucceed`, `error`,
 *   `declared` and `moreAdvantages` too.
 * @returns {ReturnType<typeof resolveRound> & {rolls: {predator: object, prey: object}, rescued?: string, declared?: string,
 *   moreAdvantages?: number}} `rolls` as Long Con left them.
 */
export function sureRound(rolls) {
	const set = declareOpposed(rolls);
	const round = resolveRound(set.rolls);
	const declared = { rolls: set.rolls, ...(set.declared ? { declared: set.declared } : {}) };
	if (!round.winner) return { ...round, ...declared };
	let winner = round.winner;
	let result = { ...round, ...declared };
	const loser = winner === "predator" ? "prey" : "predator";
	if (opposedRescue(set.rolls[winner], set.rolls[loser])) {
		winner = loser;
		result = { ...result, winner, margin: 0, advantages: advantageCount(0), shift: 0, rescued: winner };
	}
	const more = Math.max(0, Math.trunc(Number(set.rolls[winner]?.moreAdvantages) || 0));
	return more ? { ...result, advantages: result.advantages + more, moreAdvantages: more } : result;
}

/**
 * A two-sided contest's winner once a loser's ability may still win it (p34): the winner and loser swap, with no
 * margin and no critical, as the lowest grade of success.
 * @template {OpposedSide & {id: string}} Side
 * @param {{winner: Side|null, loser: Side|null, critical: boolean, needsRollOff: boolean}} result As contestWinner gives it.
 * @returns {{winner: Side|null, loser: Side|null, critical: boolean, needsRollOff: boolean, rescued?: boolean}}
 */
export function rescueContest(result) {
	if (!result?.winner || !result.loser || !opposedRescue(result.winner, result.loser)) return result;
	return { ...result, winner: result.loser, loser: result.winner, critical: false, rescued: true };
}

/** The most Challenges Traceless adds to an Analysis Complex Task (p198). */
export const TRACELESS_CHALLENGES = Object.freeze({ more: 2, most: 10 });

/**
 * The Challenges an Analysis Complex Task examining someone needs (p198): Traceless' 2 more, but never past 10, and
 * a task already past 10 keeps its own.
 * @param {number} need
 * @param {number} more The subject's `aimedChallenges`.
 * @param {number} [most=10]
 * @returns {number}
 */
export function examinedChallenges(need, more, most = TRACELESS_CHALLENGES.most) {
	const base = Math.max(1, Math.trunc(Number(need)) || 1);
	const added = Math.max(0, Math.trunc(Number(more)) || 0);
	if (!added || base >= most) return base;
	return Math.min(most, base + added);
}

/**
 * How many of a Complex Task's Challenges Persistent still lets its holder take as 10 (p32): the die's result, less
 * those taken that way already.
 * @param {{count: number}|null|undefined} persistent The task's Persistent, once the die is rolled.
 * @param {number} used Challenges taken as 10 through it so far.
 * @returns {number}
 */
export function persistentLeft(persistent, used) {
	if (!persistent) return 0;
	return Math.max(0, (Math.trunc(Number(persistent.count)) || 0) - Math.max(0, Math.trunc(Number(used)) || 0));
}

/**
 * Whether Persistent may still be used on a task (p32): once a task, before its first Challenge is rolled.
 * @param {{persistent?: object|null}} state The task's state.
 * @param {number} challenges Challenges rolled so far (pressure checks aren't Challenges).
 * @returns {boolean}
 */
export const persistentOpen = (state, challenges) => !state?.persistent && !(challenges > 0);

/**
 * The highest Request DC Behind the Scenes succeeds against at a stage (p32): 20, 30 at Level 11, 40 at Level 19.
 * @param {number} stage 1–3.
 * @returns {number}
 */
export const behindTheScenesDc = (stage) => 10 + 10 * Math.max(1, Math.min(3, Math.trunc(Number(stage)) || 1));

/**
 * Whether a free Request that succeeds by itself reaches a DC (p32): no upper limit means any.
 * @param {number|null} dc The Request's DC; null for money, which has none.
 * @param {number|null|undefined} most The free Request's highest DC.
 * @returns {boolean}
 */
export const freeRequestReaches = (dc, most) => most == null || dc == null || Number(dc) <= Number(most);

/**
 * Whether a free Request succeeds by itself: up to its highest DC (Behind the Scenes, p32), or at any DC with `always`
 * (Executive Decision, p79; the Political feats, p206; M106).
 * @param {{always?: boolean, max?: number|null}|null} rule The free Request's rule.
 * @returns {boolean}
 */
export const freeRequestSure = (rule) => Boolean(rule) && (Boolean(rule.always) || Number.isFinite(rule.max));

/**
 * The table entries a free Request that names its item may bring (the Political feats, p206; F-183): those whose name
 * starts with one the rule's `grant` names (case aside), and with a `power`, only those whose Power Rating (a number or
 * a range, "1–3") holds it. Any Caliber: the pick comes whatever the mission's.
 * @template {{name: string, system?: {powerRating?: string}}} T
 * @param {T[]} catalog
 * @param {{names?: string[], power?: number}} grant
 * @returns {T[]}
 */
export function grantChoices(catalog, grant) {
	const names = (grant?.names ?? []).map((name) => String(name).trim().toLowerCase()).filter(Boolean);
	if (!names.length) return [];
	const power = Number.isFinite(grant.power) ? grant.power : null;
	const holds = (rating) => {
		const [low, high = low] = String(rating ?? "").match(/\d+/g)?.map(Number) ?? [];
		return low !== undefined && power >= low && power <= high;
	};
	return (catalog ?? []).filter((entry) => names.some((name) => String(entry.name).trim().toLowerCase().startsWith(name))
		&& (power === null || holds(entry.system?.powerRating)));
}

/**
 * The Calibers a Request may ask for when a free Request ignores the mission's Caliber (Executive Decision, p79; M106):
 * every Caliber a Request can reach, else those the mission allows.
 * @param {number[]} calibers The mission's (requestCaliberList).
 * @param {number[]} every Every Caliber a Request can reach.
 * @param {boolean} ignoring Whether the free Request chosen ignores the mission's Caliber.
 * @returns {number[]}
 */
export const freeRequestCalibers = (calibers, every, ignoring) => (ignoring && every.length > calibers.length ? every : calibers);

/**
 * Whether a card may still be turned by Cheat Death (p83; M106): a check or save that failed against a known DC, by a
 * roller with a use left (the card's `cheatDeath`, set as it was rolled), not yet set. Its result becomes the DC + 1,
 * as Long Con's does (declaredResult). Attacks, Knowledge and Initiative checks have none.
 * @param {object|null} state
 * @param {{success: boolean|null}|null} outcome
 * @returns {boolean}
 */
export function cheatDeathDue(state, outcome) {
	if (!state?.cheatDeath || state.cheatedDeath || state.declared || state.attack || state.knowledge || state.initiative) return false;
	return state.dc != null && outcome?.success === false;
}

/**
 * Whether Convincing may force a card's re-roll (p36; M108): a skill check that succeeded, not as a critical success, made
 * by someone else, whose die can be rolled again: not taken as 10 or 20, skipped or set, nor forced once already.
 * Whether it would penetrate the holder's disguise or cover is the player's to judge.
 * @param {object|null} state
 * @param {{success: boolean|null, critical?: boolean}|null} outcome
 * @returns {boolean}
 */
export function convincingDue(state, outcome) {
	if (!state || state.attack || state.save || state.knowledge || state.initiative || state.take) return false;
	if (state.forcedReroll || state.skipped || state.declared || state.rescued) return false;
	return outcome?.success === true && !outcome.critical && !outcome.rescued;
}

// Cheat Death: its result becomes the DC + 1, once (p83; M106). The roller's owner asks for it; the button is
// module/actions/sure-success.js's.
registerCardChange({
	type: "cheatDeath",
	player: true,
	order: 20,
	allowed: (state, outcome, { ownsRoller }) => ownsRoller && cheatDeathDue(state, outcome),
	apply: (state, change, outcome) => (cheatDeathDue(state, outcome)
		? { ...state, declared: true, cheatedDeath: true, boosts: [], threatDice: 0, errorDice: 0, threatActivated: false, errorActivated: false }
		: null)
});

// Convincing: another agent's owner forces a successful check that would see through their disguise or cover to be
// rolled again, once; what was spent on the old roll is gone (p36; M108). The same `allowed` lets the GC record it and
// shows the holder's button (module/actions/sure-success.js).
registerCardChange({
	type: "forceReroll",
	player: true,
	order: 30,
	allowed: (state, outcome, { ownsRoller, hasOpponent }) => !ownsRoller && hasOpponent && convincingDue(state, outcome),
	apply: (state, change, outcome) => (convincingDue(state, outcome) && d20Face(change.natural)
		? { ...rolledAgain(state, change.natural), forcedReroll: { natural: state.natural, by: String(change.by ?? "") } }
		: null)
});
