/**
 * Uses of feats and class abilities that come so many to a round, scene,
 * combat, session, mission or conflict (e.g. "once per session", "uses per
 * combat equal to your starting action dice"). A character records each use
 * with the period it was used in, its "epoch": the session's number, the
 * mission's, the scene's, the combat and its round, or the conflict. A record
 * from an earlier epoch counts as nothing used, so nothing has to be cleared
 * when a period ends. Rules whose uses name a `pool` share one count, such as
 * the rages every Berserker feat gives.
 */

/**
 * The key a rule's uses are counted under: its pool's, or its own ref.
 * @param {{ref: string, uses?: {pool?: string}}} rule
 * @returns {string}
 */
export const useKey = (rule) => (rule.uses?.pool ? `pool:${rule.uses.pool}` : rule.ref);

/**
 * The limits a rule's uses are counted against: its period's, and a round's beside it when `uses.round` caps how many
 * of them a round may take (Contempt's once a round of its uses per combat, p176; M74). A `roundPool` shares the
 * round's count between rules, as Surge of Speed's uses and Tempo's extra ones do (p83, p177).
 * Outside a fight there's no round to count, so only the period's limit holds.
 * @param {{ref: string, uses: {per: string, max: number, pool?: string, round?: number, roundPool?: string}}} rule
 * @param {Record<string, string>} epochs
 * @returns {{key: string, per: string, max: number}[]}
 */
function useLimits(rule, epochs) {
	const limits = [{ key: useKey(rule), per: rule.uses.per, max: rule.uses.max ?? 0 }];
	const round = Number(rule.uses.round);
	if (round > 0 && rule.uses.per !== "round" && epochs?.round) {
		limits.push({ key: rule.uses.roundPool ? `pool:${rule.uses.roundPool}` : useKey(rule), per: "round", max: round });
	}
	return limits;
}

/**
 * @typedef {object} UseRecord
 * @property {string} ref   The rule's ref (module/rules/feat-rules.js).
 * @property {string} per
 * @property {string} epoch
 * @property {number} used
 */

/**
 * How many uses a rule has left in this period: the fewest any of its limits leaves, or with `period` its period's
 * alone, as a sheet shows them (Contempt's "2/3" while this round's is spent).
 * @param {{ref: string, uses: {per: string, max: number, round?: number}}} rule
 * @param {UseRecord[]} records
 * @param {Record<string, string>} epochs The current epoch of each period.
 * @param {object} [options]
 * @param {boolean} [options.period=false]
 * @returns {number}
 */
export function usesLeft(rule, records, epochs, { period = false } = {}) {
	if (!rule?.uses) return Infinity;
	return Math.min(...useLimits(rule, epochs).slice(0, period ? 1 : undefined).map(({ key, per, max }) => {
		const epoch = String(epochs?.[per] ?? "");
		const record = (records ?? []).find((entry) => entry.ref === key && entry.per === per && entry.epoch === epoch);
		return Math.max(0, max - (record?.used ?? 0));
	}));
}

/**
 * The records after spending (or, with a negative count, giving back) uses
 * of a rule, against each of its limits. Records from past epochs are dropped as they're replaced.
 * @param {UseRecord[]} records
 * @param {{ref: string, uses: {per: string}}} rule
 * @param {Record<string, string>} epochs
 * @param {number} [count=1]
 * @returns {UseRecord[]}
 */
export function spendUses(records, rule, epochs, count = 1) {
	let result = records ?? [];
	for (const { key, per } of useLimits(rule, epochs)) {
		const epoch = String(epochs?.[per] ?? "");
		const others = result.filter((entry) => entry.ref !== key || entry.per !== per);
		const current = result.find((entry) => entry.ref === key && entry.per === per && entry.epoch === epoch);
		const used = Math.max(0, (current?.used ?? 0) + count);
		result = used ? [...others, { ref: key, per, epoch, used }] : others;
	}
	return result;
}

/**
 * The records left once an extra Intel Phase gives the Intel Phase's abilities back (Sum Up, p73; F-317): those of
 * rules used only in the Intel Phase and counted by the mission go, so they may be used again in it.
 * @param {UseRecord[]} records
 * @param {{ref: string, intelPhase?: boolean, uses?: {per: string, pool?: string}}[]} rules The character's.
 * @returns {UseRecord[]}
 */
export function freshIntelPhaseUses(records, rules) {
	const keys = new Set((rules ?? []).filter((rule) => rule?.intelPhase && rule.uses?.per === "mission").map(useKey));
	return (records ?? []).filter((record) => !(record.per === "mission" && keys.has(record.ref)));
}

/**
 * The records one use of a rule is counted in: one for each of its limits, so giving the use back (a deleted card, a
 * closed dialog) gives back the round's as well as the period's.
 * @param {{ref: string, uses: {per: string}}} rule
 * @param {Record<string, string>} epochs
 * @returns {{ref: string, per: string, epoch: string}[]}
 */
export const spentRecords = (rule, epochs) => useLimits(rule, epochs).map(({ key, per }) => ({ ref: key, per, epoch: String(epochs?.[per] ?? "") }));

/**
 * Whether a mark (a rage, a stance's trade…) is in force: set in the period that's still current.
 * @param {{per: string, until: string}} mark
 * @param {Record<string, string>} now The current epoch of each period.
 * @returns {boolean}
 */
export const markInForce = (mark, now) => mark.until !== "" && now[mark.per] === mark.until;

/**
 * The keys of the marks in force.
 * @param {{key: string, per: string, until: string}[]} marks
 * @param {Record<string, string>} now
 * @returns {string[]}
 */
export const marksInForce = (marks, now) => (marks ?? []).filter((mark) => markInForce(mark, now)).map((mark) => mark.key);

/**
 * The values of the marks in force, by key, for formulas (@markValue.<key>).
 * @param {{key: string, per: string, until: string, value: number}[]} marks
 * @param {Record<string, string>} now
 * @returns {Record<string, number>}
 */
export const markValues = (marks, now) => Object.fromEntries((marks ?? []).filter((mark) => markInForce(mark, now)).map((mark) => [mark.key, mark.value ?? 0]));
