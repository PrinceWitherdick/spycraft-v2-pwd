/**
 * What the skill checks table's retry, Bribe, Cross-Check and Project
 * Investment fields do (module/rules/checks-table.js, p103–104). Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

import { succeeded } from "./check-card.js";
import { CHECK_UNIT_SECONDS } from "./check-time.js";
import { TIME_UNITS } from "./time.js";

/** A retry whose Retry entry says the check grows harder widens the error range by 2 a try (p104, Table 2.9). */
export const RETRY_ERROR_GROWTH = 2;

/**
 * The failed tries since the last success, from a check's cards in order.
 * A negative result is an error too (p99), which the card's tier already counts.
 * @param {(string|null)[]} tiers resultTier's, oldest first; null for a card not yet settled.
 * @returns {{failures: number, criticalFailure: boolean}} `criticalFailure` when the last failure was one.
 */
export function failedAttempts(tiers) {
	let failures = 0;
	let criticalFailure = false;
	for (const tier of tiers) {
		if (!tier) continue;
		if (succeeded(tier)) {
			failures = 0;
			criticalFailure = false;
		} else {
			failures++;
			criticalFailure = tier === "criticalFailure";
		}
	}
	return { failures, criticalFailure };
}

/**
 * Whether, and how, a check may be tried again after failing (p99, p104).
 * @param {{retry?: boolean|"gc"|"special", retryRules?: string[]}|null} row The check's Table 2.9 row.
 * @param {{failures?: number, criticalFailure?: boolean}} [attempts] failedAttempts's.
 * @returns {{allowed: boolean, reason: "never"|"criticalFailure"|null, needsApproval: boolean, errorIncrease: number,
 *   payAgain: boolean, special: boolean}} `special` when the check's Retry entry sets its own terms.
 */
export function retryCheck(row, { failures = 0, criticalFailure = false } = {}) {
	const result = { allowed: true, reason: null, needsApproval: false, errorIncrease: 0, payAgain: false, special: false };
	if (!row || failures <= 0) return result;
	const rules = row.retryRules ?? [];
	if (row.retry === false) return { ...result, allowed: false, reason: "never" };
	if (criticalFailure && rules.includes("noRetryAfterCriticalFailure")) return { ...result, allowed: false, reason: "criticalFailure" };
	return {
		...result,
		needsApproval: row.retry === "gc",
		special: row.retry === "special",
		errorIncrease: rules.includes("errorGrows") ? RETRY_ERROR_GROWTH * failures : 0,
		payAgain: rules.includes("payAgain")
	};
}

/** The check times a retry waits out (p104; M141): a minute or longer. A combat action's is the fight's to pace. */
const WAITED_UNITS = Object.freeze(["minute", "hour", "day", "month"]);

/**
 * How long a check took, in seconds of world time, for a retry to wait out (p104; M141): none for a combat action's
 * time (free, half or full, a round at most) or a time that varies.
 * @param {{count: number|null, unit: string}|null|undefined} time A card's `time`.
 * @returns {number}
 */
export function trySeconds(time) {
	const count = Number(time?.count);
	if (!WAITED_UNITS.includes(time?.unit) || !Number.isFinite(count) || count <= 0) return 0;
	return count * CHECK_UNIT_SECONDS[time.unit];
}

/** Table 3.1's restart points as seconds of work before False Start's check begins again (p202). */
export const RESTART_SECONDS = Object.freeze({
	round: TIME_UNITS.round, minute: TIME_UNITS.minute, tenMinutes: 10 * TIME_UNITS.minute, hour: TIME_UNITS.hour,
	day: TIME_UNITS.day, week: TIME_UNITS.week, month: TIME_UNITS.month
});

/**
 * How long a failed try held up a retry (p104, p202; M141): its own time, or, stopped mid-way under False Start, only
 * the work up to Table 3.1's restart point.
 * @param {{count: number|null, unit: string}|null|undefined} time
 * @param {string|null} [restart] falseStartPoint's, when False Start stopped it.
 * @returns {number}
 */
export function waitedSeconds(time, restart = null) {
	const full = trySeconds(time);
	return restart && RESTART_SECONDS[restart] ? Math.min(full, RESTART_SECONDS[restart]) : full;
}

/**
 * When a failed check may be tried again (p104; M141): not until the time the failed try took has passed, "unless
 * stated otherwise", which leaves the GC to overrule.
 * @param {{at?: number|null, seconds?: number}|null|undefined} failure The failed try's world time and length.
 * @returns {number|null} The world time, or null when there's nothing to wait out.
 */
export function retryReadyAt(failure) {
	const { at, seconds } = failure ?? {};
	if (!Number.isFinite(at) || !(seconds > 0)) return null;
	return at + seconds;
}

/**
 * How long a retry has still to wait (p104; M141), in the largest unit it fills, rounded up: days, hours, minutes or
 * rounds.
 * @param {number|null} readyAt retryReadyAt's.
 * @param {number} now The world time.
 * @returns {{count: number, unit: "day"|"hour"|"minute"|"round"}|null} Null when it may be tried now.
 */
export function retryWait(readyAt, now) {
	const left = Number.isFinite(readyAt) ? readyAt - now : 0;
	if (!(left > 0)) return null;
	const unit = ["day", "hour", "minute"].find((key) => left >= TIME_UNITS[key]) ?? "round";
	return { count: Math.ceil(left / TIME_UNITS[unit]), unit };
}

/** The skills a Bribe check is made with in place of a Bribe-tagged check: Bureaucracy in a corporate or government setting, otherwise Streetwise (p103). */
export const BRIBE_SKILLS = Object.freeze(["bureaucracy", "streetwise"]);

/** A Cross-Check made as an active check takes triple the time (p103). */
export const CROSS_CHECK_TIME = 3;

/**
 * Whether a check may be made actively by taking triple the time: it has the
 * Cross-Check tag, so it's usually secret (p103).
 * @param {{tags?: string[]}|null} row
 * @returns {boolean}
 */
export const crossCheckable = (row) => Boolean(row?.tags?.includes("XCK"));

/**
 * Whether a character's rules give this check the CrossCheck tag by name, "skill.check" (Ambush Basics, p195).
 * @param {{crossCheckTag?: string[]}} effects The check's rule effects.
 * @param {{skill: string, key: string}|null} row
 * @returns {boolean}
 */
export const tagsCrossCheck = (effects, row) => Boolean(row && (effects?.crossCheckTag ?? []).includes(`${row.skill}.${row.key}`));

/**
 * Whether a check may be made actively as a Cross-Check (p103): one with the Cross-Check tag, or any secret one when the
 * roller's rules give their secret checks the tag (Attention to Detail, p202), or this check by name, theirs or a
 * cooperative check's helper's (Ambush Basics, p195).
 * @param {object|null} row
 * @param {{secretCrossCheck?: boolean, crossCheckTag?: string[]}} effects The roller's rule effects with the check.
 * @param {{crossCheck?: boolean}|null} [group] The group check, which a helper's rules may have tagged.
 * @returns {boolean}
 */
export const crossCheckFor = (row, effects, group = null) => crossCheckable(row) || Boolean(group?.crossCheck)
	|| Boolean(effects?.secretCrossCheck && row?.modes?.includes("secret")) || tagsCrossCheck(effects, row);

/**
 * A check's row as the roller's rules leave it: without the tags they take away (a `dropTags` effect), such as
 * Spider Basics' Hands-On and Vision on Climb (p198), which lose their penalties, or Mingling's Flat-Footed and
 * Disposition on Stealth (p197), which lose the tag outright. The row itself when nothing is taken away.
 * @param {{tags?: string[]}|null} row
 * @param {string[]} [dropped]
 * @returns {object|null}
 */
export const withoutTags = (row, dropped) => (row?.tags?.some((tag) => dropped?.includes(tag))
	? { ...row, tags: row.tags.filter((tag) => !dropped.includes(tag)) } : row);

/**
 * Table 2.8: Project Investments (p104), by complexity DC. Each level's time is
 * a dice formula and a unit, with the money spent.
 */
export const PROJECT_INVESTMENTS = Object.freeze([
	{ dc: 15, low: ["1", "round", 5], medium: ["1", "hour", 100], high: ["1", "week", 2500] },
	{ dc: 20, low: ["1d4", "round", 10], medium: ["1d4", "hour", 250], high: ["1d3", "week", 5000] },
	{ dc: 25, low: ["2d4", "round", 25], medium: ["2d4", "hour", 1000], high: ["2d4", "week", 10000] },
	{ dc: 30, low: ["3d4", "round", 50], medium: ["3d4", "hour", 2500], high: ["3d4", "week", 25000] },
	{ dc: 40, low: ["1d4", "minute", 100], medium: ["1d4", "day", 5000], high: ["1d4", "month", 50000] },
	{ dc: 45, low: ["2d4", "minute", 250], medium: ["2d4", "day", 10000], high: ["2d4", "month", 100000] },
	{ dc: 50, low: ["3d4", "minute", 500], medium: ["3d4", "day", 25000], high: ["3d4", "month", 250000] },
	{ dc: 60, low: ["4d4", "minute", 1000], medium: ["4d4", "day", 50000], high: ["4d4", "month", 500000] }
]);

/** Building a Large or bigger item multiplies the DC, time and money (p103), by Size letter. */
export const INVESTMENT_SIZE_MULTIPLIERS = Object.freeze({ L: 2, H: 4, G: 8, C: 16, E: 32, V: 64 });

/** The Project Investment levels Table 2.8 prices; "special" sets its own. */
const PRICED_LEVELS = Object.freeze(["low", "medium", "high"]);

/**
 * What building an item of a Size multiplies a Project Investment check's DC, time and money by (p103): 2 for Large up
 * to 64 for Vast, else 1, as for a level Table 2.8 doesn't price.
 * @param {string} level The check's `pji`.
 * @param {string} [size="M"]
 * @returns {number}
 */
export const investmentMultiplier = (level, size = "M") => (PRICED_LEVELS.includes(level) ? INVESTMENT_SIZE_MULTIPLIERS[size] ?? 1 : 1);

/**
 * What a Project Investment check costs (Table 2.8, p103–104). A DC between
 * the table's rows takes the row below it; under 15, the first.
 * @param {object} input
 * @param {number|null} input.dc     The project's complexity DC, before Size.
 * @param {string} input.level       The check's `pji`: "low", "medium" or "high"; "special" sets its own.
 * @param {string} [input.size="M"]  The Size of the item built, when the check builds one.
 * @returns {{dc: number, multiplier: number, time: {formula: string, unit: string}, cost: number}|null}
 *   The DC with Size, and the time and money each try (each Challenge of a Complex Task) spends. Null
 *   without a DC or a level the table covers.
 */
export function projectInvestment({ dc, level, size = "M" }) {
	if (dc == null || !Number.isFinite(Number(dc)) || !PRICED_LEVELS.includes(level)) return null;
	const row = PROJECT_INVESTMENTS.findLast((entry) => entry.dc <= Number(dc)) ?? PROJECT_INVESTMENTS[0];
	const [formula, unit, cost] = row[level];
	const multiplier = investmentMultiplier(level, size);
	return {
		dc: Number(dc) * multiplier,
		multiplier,
		time: { formula: multiplier > 1 ? `(${formula}) * ${multiplier}` : formula, unit },
		cost: cost * multiplier
	};
}

/**
 * The money a single check's Project Investment spends as it's made (p103–104, p124, p129, p142–143, p159; M140):
 * Table 2.8's at the item's Complexity DC, lost whatever the result. Repair and Installation read the Medium column,
 * Optimize the Low. None for a check that spends only time (Disable, Sabotage), a Complex Task's (a task's Challenges
 * pay their own), a level the table doesn't price, or a check with no DC yet.
 * @param {{level: string, base?: number|null, size?: string, free?: boolean, complex?: boolean}|null} investment
 *   The check card's `investment`.
 * @returns {number}
 */
export function investmentCharge(investment) {
	if (!investment || investment.free || investment.complex) return 0;
	return projectInvestment({ dc: investment.base ?? null, level: investment.level, size: investment.size })?.cost ?? 0;
}
