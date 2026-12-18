/**
 * How feats and class abilities change the way a skill check rolls (M44): a
 * check rolled twice, the lowest boosting die counted higher, and Complex Tasks
 * that need fewer Challenges. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

import { MODIFIER_TYPES } from "./modifiers.js";
import { SUCCEED_OVER } from "./sure-success.js";

/**
 * The natural roll kept of two, when a check is rolled twice and the roller keeps the result they prefer (Eye for
 * Detail, Go Native, Filed in Triplicate, p73–77): the higher, since every outcome only gets better with it.
 * @param {number} first
 * @param {number} second
 * @returns {{natural: number, other: number, keptSecond: boolean}}
 */
export function keptNatural(first, second) {
	const keptSecond = second > first;
	return { natural: keptSecond ? second : first, other: keptSecond ? first : second, keptSecond };
}

/**
 * What each action die of a roll shows: an exploding die is one die with all its rolls (p63), so a result that exploded
 * runs on into the next.
 * @param {{result: number, exploded?: boolean, active?: boolean, discarded?: boolean}[]} results The dice term's results.
 * @returns {number[]}
 */
export function dieTotals(results) {
	const dice = [];
	let running = null;
	for (const entry of results ?? []) {
		if (entry.active === false || entry.discarded) continue;
		running = (running ?? 0) + (Number(entry.result) || 0);
		if (!entry.exploded) {
			dice.push(running);
			running = null;
		}
	}
	if (running !== null) dice.push(running);
	return dice;
}

/**
 * What the lowest of a boost's action dice gains by counting as a value instead (Calculating's Intelligence modifier,
 * p80): 0 when it already shows at least that. With the dice already boosting the same roll, only the single lowest
 * of them all counts as the value (F-291): the gain is what that adds beyond what the earlier boosts gained, so a lower
 * die now takes the earlier lowest's place.
 * @param {{result: number, exploded?: boolean, active?: boolean, discarded?: boolean}[]} results The dice term's results.
 * @param {number} value
 * @param {number[]} [before=[]] The dice already boosting the roll (dieTotals), before this boost.
 * @returns {number}
 */
export function calculatedGain(results, value, before = []) {
	const dice = dieTotals(results);
	if (!dice.length) return 0;
	const want = Math.trunc(Number(value) || 0);
	const gainOf = (list) => (list.length ? Math.max(0, want - Math.min(...list)) : 0);
	return gainOf([...before, ...dice]) - gainOf(before);
}

/**
 * The Challenges a Complex Task needs once the character's rules have their say (Forensic Genius' −2, All the Right
 * Answers' Wisdom modifier, p73, p211): never fewer than 1.
 * @param {number} need The Challenges before the rules.
 * @param {number} shift What the rules add (`taskChallenges`).
 * @returns {number}
 */
export function taskChallengesWith(need, shift) {
	return Math.max(1, need + Math.trunc(Number(shift) || 0));
}

/** The action dice activating a check's error costs unless a rule moves it (p91). */
const ERROR_COST = 1;

/**
 * The names of the rules that raise what activating a card's error costs (Clean and Polished with a Possession, p199;
 * a dependable or unreliable vehicle, p294–297; F-145), for the dialog that asks the dice to say why its price is what
 * it is. Each name once.
 * @param {object[]} applied The roll's applied rules (rollRules' `applied`), each with its name and resolved value.
 * @param {string[]} [keys=["errorCost"]] The effect keys that raise it: an attack's "missCost" as well.
 * @returns {string[]}
 */
export function errorCostSources(applied, keys = ["errorCost"]) {
	const names = (applied ?? []).filter((rule) => rule?.kind === "effect" && keys.includes(rule.key) && Number(rule.value) > 0)
		.map((rule) => rule.cardName ?? rule.name ?? "").filter(Boolean);
	return [...new Set(names)];
}

/**
 * The rules that raised a card's error price above 1 die, kept on the card for the dialog that asks the dice to name
 * them (Clean and Polished with a Possession, p199; F-145). Nothing when the price isn't raised.
 * @param {number|undefined} cost The card's errorCost.
 * @param {object[]} applied The roll's applied rules.
 * @param {string[]} [keys] The effect keys that raise it (errorCostSources').
 * @returns {{errorCostBy?: string[]}}
 */
export function errorCostBy(cost, applied, keys) {
	const names = cost > 1 ? errorCostSources(applied, keys) : [];
	return names.length ? { errorCostBy: names } : {};
}

/**
 * What a check's rules put on its card besides how its boosts roll (module/actions/check.js ruleCardFields): a
 * success that completes 1 more Challenge or wins 1 more Advantage (Behind Closed Doors, p79); an error that may fail
 * even a success (All or Nothing, p191) and a cap each boost lifts (Well-Rounded, p203); a synergy maximum past +5
 * (Always Get Your Man, p208); the result it succeeds up to anyway, the class levels + 20 (All Over the World and its
 * kin, p33), against a DC only for "Put Your Backs Into It!" (p74); the natural roll it counts a lower one as (Practice
 * Makes Perfect, p202); and what activating an error costs, 1 die more or fewer with a dependable, unreliable or
 * forgiving vehicle's Maneuver checks, never below 0.
 * @param {object} effects The check's rule effects.
 * @returns {{challengeBonus?: number, moreAdvantages?: number, anyError?: true, boostCap?: number, synergyMax?: number,
 *   autoSucceed?: number, autoSucceedDc?: number, naturalFloor?: number, errorCost?: number}}
 */
export function ruleCardNumbers(effects) {
	const { autoSucceed, autoSucceedDc, naturalFloor, errorCost, errorCostCut, synergyMax, anyError, boostCap, challengeBonus, moreAdvantages } = effects ?? {};
	// Simply Irresistible: opponents pay 1 die less to activate the error, never below 1 (p207; F-097).
	const cut = Math.max(0, Number(errorCostCut) || 0);
	const cost = errorCost || cut ? Math.max(cut ? 1 : 0, ERROR_COST + (Number(errorCost) || 0) - cut) : null;
	return {
		...(challengeBonus > 0 ? { challengeBonus } : {}),
		...(moreAdvantages > 0 ? { moreAdvantages } : {}),
		...(anyError ? { anyError: true } : {}),
		...(boostCap > 0 ? { boostCap } : {}),
		...(synergyMax > MODIFIER_TYPES.synergy.max ? { synergyMax } : {}),
		...(autoSucceed ? { autoSucceed: autoSucceed + SUCCEED_OVER } : {}),
		...(autoSucceedDc ? { autoSucceedDc: autoSucceedDc + SUCCEED_OVER } : {}),
		...(naturalFloor ? { naturalFloor } : {}),
		...(cost !== null ? { errorCost: cost } : {})
	};
}

/** The parts of a roll a rule's modifier may widen or narrow, and the effects that change its ranges, named on the card. */
const RANGE_PARTS = Object.freeze(["threat", "error", "cap"]);
const RANGE_EFFECTS = Object.freeze(["noCap", "naturalFloor"]);

/**
 * Which rules changed a roll's threat range, error range or result cap, or lifted the cap or floored the natural roll,
 * for the card to name them (F-135): All or Nothing's +5 threat and error, The Dice are Hot's lifted cap (p191),
 * Practice Makes Perfect's floor (p202). One rule's changes to one part add up.
 * @param {object[]} applied The rules a roll applied (rollRules' `applied`), each with its name and resolved value.
 * @returns {{name: string, part: "threat"|"error"|"cap"|"noCap"|"naturalFloor", value: number}[]}
 */
export function ruleRangeNotes(applied) {
	const notes = new Map();
	for (const rule of applied ?? []) {
		const name = rule?.cardName ?? rule?.name ?? "";
		if (!name) continue;
		let part = null;
		if (rule.kind === "modifier" && RANGE_PARTS.includes(rule.field)) part = rule.field;
		else if (rule.kind === "effect" && RANGE_EFFECTS.includes(rule.key) && rule.value) part = rule.key;
		if (!part) continue;
		const value = part === "noCap" ? 0 : Number(rule.value) || 0;
		if (!value && part !== "noCap") continue;
		const key = `${name}|${part}`;
		const note = notes.get(key) ?? { name, part, value: 0 };
		note.value = part === "naturalFloor" ? Math.max(note.value, value) : note.value + value;
		notes.set(key, note);
	}
	return [...notes.values()].filter((note) => note.value || note.part === "noCap");
}
