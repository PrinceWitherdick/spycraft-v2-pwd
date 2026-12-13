// ---------- What an undone step can't take back (M162 item 2) ----------

/** The leftovers the step running now has noted, or null outside an undoable step. */
let collecting = null;

/**
 * Note that the step running now did something outside the conflict that undoing it won't take back: stress rolled,
 * dice given, a damage card, Intel effects, time passed (module/rules/conflict-record.js LEFTOVERS).
 * @param {string} key
 */
export function noteLeftover(key) {
	collecting?.add(key);
}

/**
 * Run an undoable step, gathering what it notes. Steps run one at a time on the active GM's client (run.js queued),
 * so one collector is enough.
 * @template T
 * @param {() => Promise<T>} run
 * @param {Set<string>} [noted] Where the leftovers go: the caller's own, kept if the step fails partway.
 * @returns {Promise<{answer: T, noted: Set<string>}>}
 */
export async function collectLeftovers(run, noted = new Set()) {
	const outer = collecting;
	collecting = noted;
	try {
		const answer = await run();
		return { answer, noted };
	} finally {
		collecting = outer;
	}
}
