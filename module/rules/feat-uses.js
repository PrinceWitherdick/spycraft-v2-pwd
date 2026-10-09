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
 * @typedef {object} UseRecord
 * @property {string} ref   The rule's ref (module/rules/feat-rules.js).
 * @property {string} per
 * @property {string} epoch
 * @property {number} used
 */

/**
 * How many uses a rule has left in this period.
 * @param {{ref: string, uses: {per: string, max: number}}} rule
 * @param {UseRecord[]} records
 * @param {Record<string, string>} epochs The current epoch of each period.
 * @returns {number}
 */
export function usesLeft(rule, records, epochs) {
	if (!rule?.uses) return Infinity;
	const epoch = String(epochs?.[rule.uses.per] ?? "");
	const record = (records ?? []).find((entry) => entry.ref === useKey(rule) && entry.per === rule.uses.per && entry.epoch === epoch);
	return Math.max(0, (rule.uses.max ?? 0) - (record?.used ?? 0));
}

/**
 * The records after spending (or, with a negative count, giving back) uses
 * of a rule. Records from past epochs are dropped as they're replaced.
 * @param {UseRecord[]} records
 * @param {{ref: string, uses: {per: string}}} rule
 * @param {Record<string, string>} epochs
 * @param {number} [count=1]
 * @returns {UseRecord[]}
 */
export function spendUses(records, rule, epochs, count = 1) {
	const per = rule.uses.per;
	const epoch = String(epochs?.[per] ?? "");
	const key = useKey(rule);
	const others = (records ?? []).filter((entry) => entry.ref !== key || entry.per !== per);
	const current = (records ?? []).find((entry) => entry.ref === key && entry.per === per && entry.epoch === epoch);
	const used = Math.max(0, (current?.used ?? 0) + count);
	return used ? [...others, { ref: key, per, epoch, used }] : others;
}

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
