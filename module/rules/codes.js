import { MAX_CHALLENGES } from "./inventions.js";
import { complexityOf } from "./repair.js";
import { BASE_ERROR } from "./skills.js";

/**
 * Codes (p113, p155–156): Science (Mathematics) checks set a code's Challenges up, each with no DC, and the lowest
 * result is the DC of the Analysis (Decipher) checks that crack it. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

/** A Mathematics result of this or less sets its Challenge up but ends the code (p155). */
export const CODE_LOW_RESULT = 20;

/** What each Mathematics check after the first adds to the error range, a retry or a new Challenge alike (p155–156). */
export const CODE_ERROR_STEP = 1;

/** A threat's −1 error range with the code's later checks this scene; an error's +2 for the rest of the code (p156). */
export const CODE_THREAT_ERROR = -1;
export const CODE_ERROR_ERROR = 2;

/**
 * A Mathematics critical success's boost (p156): for 2 more action dice, 1 action die's result is added to the lowest
 * result made for the code. A Decipher error's critical failure costs the maker 1 die, even when they aren't there.
 */
export const CODE_BOOST = Object.freeze({ dice: 2, rolled: 1 });
export const CODE_ACTIVATION_DICE = 1;

/**
 * @typedef {object} CodeCheck One Mathematics check made for a code, in the order they were made.
 * @property {"new"|"retry"} kind A new Challenge, or the last one tried again for a higher result.
 * @property {number} result
 * @property {string|null} tier The card's resultTier with no DC; null while unknown.
 * @property {number|string} [scene] The scene it was made in.
 * @property {number} [boost] A critical success's boost (CODE_BOOST): added to the lowest result set up once it counts.
 */

/**
 * @typedef {object} CodeProgress
 * @property {number[]} results     Each Challenge's result, in order.
 * @property {number} checks        Mathematics checks counted so far.
 * @property {"low"|"criticalFailure"|"most"|"closed"|null} ended Why no more Challenges may be set up.
 * @property {number} errorIncrease What the next check adds to its error range.
 * @property {boolean} threat       A threat this scene narrows the next check's error range.
 * @property {boolean} rattled      An error widens every later check's.
 */

/**
 * Where a code stands after its Mathematics checks (p155–156). A check sets up a new Challenge, or tries the last one
 * again, its result replacing the last; a critical success sets up the next as well with the same result, up to 10
 * Challenges or the computer's Power Rating, whichever is lower. A result of 20 or less still counts but ends the
 * code; a critical failure sets nothing up and ends it; 10 Challenges end it, and its maker may stop at any time.
 * Each check after the first adds 1 to the error range. A threat takes 1 off this scene's later checks, an error adds 2
 * to every later one; neither stacks.
 * @param {CodeCheck[]} checks
 * @param {object} [options]
 * @param {number|null} [options.power=null] The computer's Power Rating.
 * @param {boolean} [options.closed=false]   Its maker stopped.
 * @param {number|string|null} [options.scene=null] The scene now, for a threat's narrowing.
 * @returns {CodeProgress}
 */
export function codeProgress(checks, { power = null, closed = false, scene = null } = {}) {
	const results = [];
	let ended = null;
	let counted = 0;
	let threatScene;
	let rattled = false;
	const doubleLimit = Math.min(MAX_CHALLENGES, Number.isFinite(power) && power !== null ? power : MAX_CHALLENGES);
	for (const check of checks ?? []) {
		if (ended) break;
		if (check.tier == null) continue;
		counted += 1;
		if (check.tier === "error") rattled = true;
		if (check.tier === "threat") threatScene = check.scene ?? null;
		if (check.tier === "criticalFailure") {
			ended = "criticalFailure";
			break;
		}
		if (check.kind === "retry" && results.length) results[results.length - 1] = check.result;
		else results.push(check.result);
		if (check.tier === "criticalSuccess" && results.length < doubleLimit) results.push(check.result);
		// The boost goes on the lowest result so far, this one's included (p156).
		if (check.tier === "criticalSuccess" && check.boost > 0) {
			const lowest = results.indexOf(Math.min(...results));
			results[lowest] += check.boost;
		}
		if (check.result <= CODE_LOW_RESULT) ended = "low";
		else if (results.length >= MAX_CHALLENGES) ended = "most";
	}
	if (!ended && closed && results.length) ended = "closed";
	const threat = threatScene !== undefined && (scene === null || String(threatScene) === String(scene));
	return {
		results,
		checks: counted,
		ended,
		errorIncrease: counted * CODE_ERROR_STEP + (rattled ? CODE_ERROR_ERROR : 0) + (threat ? CODE_THREAT_ERROR : 0),
		threat,
		rattled
	};
}

/**
 * @typedef {object} Code A finished code.
 * @property {number} challenges The Decipher Challenges it takes.
 * @property {number} power      Its Power Rating.
 * @property {number} dc         Each Decipher check's DC.
 * @property {number} error      Each Decipher check's base error range.
 * @property {number} caliber    As Tradecraft gear.
 */

/**
 * A code from its Challenges' results (p156): its Power Rating and Decipher Challenges are the Challenges set up, the
 * Decipher DC is the lowest result, the Decipher error range is half the Challenges (at least 1), and as Tradecraft
 * gear its Caliber is half the Challenges, rounded up.
 * @param {number[]} results
 * @param {object} [options]
 * @param {number} [options.dcBonus=0] Added to the Decipher DC (Complex Substitution's 5, p38).
 * @returns {Code|null} Null with no Challenge set up.
 */
export function finishedCode(results, { dcBonus = 0 } = {}) {
	if (!results?.length) return null;
	const challenges = results.length;
	return {
		challenges,
		power: challenges,
		dc: Math.min(...results) + Math.max(0, Number(dcBonus) || 0),
		error: Math.max(1, Math.floor(challenges / 2)),
		caliber: Math.ceil(challenges / 2)
	};
}

/**
 * Table 2.16: Decipher Time (p113), by how far the computer's Power Rating is above the code's: 5 or more, 4, … 0, …
 * −4. Below that, a year for each point.
 */
export const DECIPHER_TIMES = Object.freeze([
	{ difference: 5, count: 15, unit: "minute" },
	{ difference: 4, count: 30, unit: "minute" },
	{ difference: 3, count: 1, unit: "hour" },
	{ difference: 2, count: 2, unit: "hour" },
	{ difference: 1, count: 4, unit: "hour" },
	{ difference: 0, count: 1, unit: "day" },
	{ difference: -1, count: 3, unit: "day" },
	{ difference: -2, count: 10, unit: "day" },
	{ difference: -3, count: 1, unit: "month" },
	{ difference: -4, count: 3, unit: "month" }
]);

/**
 * How long each Decipher check takes (Table 2.16, p113).
 * @param {number} computer The decipherer's computer's Power Rating, 0 without one.
 * @param {number} code     The code's Power Rating.
 * @returns {{count: number, unit: string}}
 */
export function decipherTime(computer, code) {
	const difference = (Math.trunc(computer) || 0) - (Math.trunc(code) || 0);
	if (difference <= -5) return { count: -difference, unit: "year" };
	const row = DECIPHER_TIMES.find((entry) => difference >= entry.difference);
	return { count: row.count, unit: row.unit };
}

/**
 * Whether an item is a requested code (a Tradecraft "Code" pick, p236–237, p288): the code its holder gained, at its
 * table entry's Power Rating and Complexity. A code written with Mathematics is one of the world's codes, kept apart
 * (its gear carries the world's code id), so it isn't one of these.
 * @param {{type?: string, name?: string, system?: {category?: string}, flags?: object}} item
 * @param {string} [systemId] The system's flag scope, for the world code's id.
 * @returns {boolean}
 */
export function isRequestedCode(item, systemId = "") {
	if (item?.type !== "gear" || item.system?.category !== "T" || !/^code\b/i.test(item.name ?? "")) return false;
	return !(systemId && item.flags?.[systemId]?.code);
}

/**
 * What cracking a requested code takes (p113, p288; F-280): Decipher checks at its Complexity's DC, which Complex
 * Substitution raises by 5 for a code its holder requested (p38), and its Complexity's error range on the base 1. The
 * book gives a requested code no number of Challenges, so the cracker's count is taken, 1–10 (p113).
 * @param {object} input
 * @param {string} input.complexity The item's Complexity, such as "13+(2×TL)/+0".
 * @param {number} [input.power=0] Its Power Rating.
 * @param {number} [input.dcBonus=0] Its holder's code DC bonus (Complex Substitution's 5).
 * @param {number} [input.threatLevel=1] The mission's, for a Complexity that reads it.
 * @param {number} [input.challenges=1]
 * @returns {{dc: number, error: number, power: number, challenges: number}|null} Null when the Complexity gives no DC.
 */
export function requestedCodeCrack({ complexity, power = 0, dcBonus = 0, threatLevel = 1, challenges = 1 }) {
	const { dc, error } = complexityOf(complexity, threatLevel);
	if (dc == null) return null;
	return {
		dc: dc + (Number(dcBonus) || 0),
		error: Math.max(1, BASE_ERROR + (Number(error) || 0)),
		power: Math.max(0, Math.trunc(Number(power)) || 0),
		challenges: Math.min(MAX_CHALLENGES, Math.max(1, Math.trunc(Number(challenges)) || 1))
	};
}
