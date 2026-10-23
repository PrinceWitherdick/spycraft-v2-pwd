/**
 * How feats and class abilities change the way a skill check rolls (M44): a
 * check rolled twice, the lowest boosting die counted higher, and Complex Tasks
 * that need fewer Challenges. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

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
 * What the lowest of a boost's action dice gains by counting as a value instead (Calculating's Intelligence modifier,
 * p80): 0 when it already shows at least that. An exploding die is one die with all its rolls (p63), so a result that
 * exploded runs on into the next.
 * @param {{result: number, exploded?: boolean, active?: boolean, discarded?: boolean}[]} results The dice term's results.
 * @param {number} value
 * @returns {number}
 */
export function calculatedGain(results, value) {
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
	if (!dice.length) return 0;
	return Math.max(0, Math.trunc(Number(value) || 0) - Math.min(...dice));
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
