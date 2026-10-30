/**
 * Appraise's estimate (Analysis/Appraise, p112, Table 2.14). Pure: the dice come in already rolled.
 */

/** A failed estimate, as a percentage of the actual value, by the item's obscurity (Table 2.14). */
export const APPRAISE_FAILED = Object.freeze({
	common: "(2d4 + 5) * 10",
	uncommon: "(2d6 + 3) * 10",
	rare: "(2d8 + 1) * 10",
	obscure: "1d20 * 10"
});

/** How far a success's estimate is off, in percent: 1d10, or 1d6 with a threat (p112). */
export const APPRAISE_OFF = Object.freeze({ success: "1d10", threat: "1d6" });

/** A critical failure multiplies how far the estimate is off by 3d4 (p112). */
export const APPRAISE_CRITICAL_FAILURE = "3d4";

/**
 * The formulas an estimate needs rolled for a tier (p112).
 * @param {string} tier A resultTier.
 * @param {string} obscurity A key of APPRAISE_FAILED.
 * @returns {{off?: string, percent?: string, times?: string}}
 */
export function appraiseDice(tier, obscurity) {
	if (tier === "criticalSuccess") return {};
	if (tier === "success" || tier === "threat") return { off: APPRAISE_OFF[tier] };
	const percent = APPRAISE_FAILED[obscurity] ?? APPRAISE_FAILED.common;
	return tier === "criticalFailure" ? { percent, times: APPRAISE_CRITICAL_FAILURE } : { percent };
}

/**
 * What the appraiser believes something is worth (p112): exact on a critical success; within 1d10% up or down on a
 * success, 1d6% on a threat; Table 2.14's percentage of the value on a failure, twice as far off on an error and 3d4
 * times as far on a critical failure. Rounded to the unit, never below 0.
 * @param {object} input
 * @param {string} input.tier
 * @param {number} input.value The actual value.
 * @param {{off?: number, up?: boolean, percent?: number, times?: number}} input.rolled What appraiseDice's formulas rolled,
 *   and whether a success errs up.
 * @returns {number}
 */
export function appraiseEstimate({ tier, value, rolled = {} }) {
	const actual = Math.max(0, Number(value) || 0);
	if (tier === "criticalSuccess") return actual;
	if (tier === "success" || tier === "threat") return Math.max(0, Math.round(actual * (1 + (rolled.up ? 1 : -1) * (rolled.off ?? 0) / 100)));
	const off = (rolled.percent ?? 100) - 100;
	const scale = tier === "error" ? 2 : tier === "criticalFailure" ? rolled.times ?? 1 : 1;
	return Math.max(0, Math.round(actual * (100 + off * scale) / 100));
}
