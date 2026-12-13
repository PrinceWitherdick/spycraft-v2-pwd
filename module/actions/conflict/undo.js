import { UNDOABLE, undoLeftovers, undoRefusal } from "../../rules/conflict-record.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { SYSTEM_ID } from "../../system-id.js";
import { activePairs, getConflict } from "./reading.js";
import { collectLeftovers } from "./undo-notes.js";

// ---------- Undo the last step (M162 item 2) ----------

/** Fired on the active GM's client once a step it can take back is kept, so the window's board offers Undo. */
export const UNDO_HOOK = `${SYSTEM_ID}.conflictUndo`;

/**
 * @typedef {object} UndoEntry
 * @property {string} action The step taken.
 * @property {number} round The round it was taken in.
 * @property {object[]} before Each conflict it touched, as it was before.
 * @property {Record<string, object>} picks The secret picks this client held for them before (a reveal spends them).
 * @property {Record<string, {round: number, step: string, status: string}>} after Where it left each of them.
 * @property {string[]} left What it did outside the conflicts that undoing it won't take back.
 */

/** The last undoable step, by each conflict it touched. Kept on the active GM's client only, one step deep. */
const LAST = new Map();

/**
 * The conflicts a step touches: a group's pairs for a group's step, the one conflict otherwise.
 * @param {string} action
 * @param {object} conflict
 * @returns {object[]}
 */
const touched = (action, conflict) => (action.startsWith("group") ? activePairs(conflict) : [conflict]);

/** @param {object} conflict @returns {{round: number, step: string, status: string}} */
const placeOf = (conflict) => ({ round: conflict.round, step: conflict.step, status: conflict.status });

/**
 * Run a handler, keeping what the conflicts were before it when it's one of the steps the GC can take back.
 * @template T
 * @param {string} action
 * @param {object|null} conflict
 * @param {() => Promise<T>} run
 * @returns {Promise<T>}
 */
export async function withUndo(action, conflict, run) {
	if (!conflict || !UNDOABLE.includes(action) || game.users.activeGM !== game.user) return run();
	const before = touched(action, conflict).map((entry) => foundry.utils.deepClone(entry));
	const held = getSetting(SETTINGS.conflictPicks) ?? {};
	const picks = Object.fromEntries(before.filter((entry) => held[entry.id]).map((entry) => [entry.id, foundry.utils.deepClone(held[entry.id])]));
	// A step that fails after saving the conflict, in what it does outside it (stress rolled on a character, say), is
	// still kept, so the GC can take back what it saved (F-053); the failure goes on to the caller.
	const noted = new Set();
	const failure = { failed: false, error: null };
	const { answer } = await collectLeftovers(run, noted).catch((error) => {
		Object.assign(failure, { failed: true, error });
		return { answer: null };
	});
	keepUndo(action, conflict, { before, picks, answer, noted });
	if (failure.failed) throw failure.error;
	return answer;
}

/**
 * Keep a step the GC can take back, once it's run, if it moved a conflict on and ended none.
 * @param {string} action
 * @param {object} conflict
 * @param {{before: object[], picks: Record<string, object>, answer: unknown, noted: Set<string>}} step
 */
function keepUndo(action, conflict, { before, picks, answer, noted }) {
	const current = new Map(before.map((entry) => [entry.id, getConflict(entry.id)]));
	const changed = before.filter((entry) => {
		const now = current.get(entry.id);
		return now && (now.round !== entry.round || now.step !== entry.step || now.status !== entry.status);
	});
	if (answer?.warning || !changed.length) return;
	// One step deep: this one replaces whatever these conflicts kept before.
	for (const entry of before) forget(entry.id);
	// A step that ended a conflict can't be taken back (an ending's cards and effects are out in the world).
	const after = Object.fromEntries(before.map((entry) => [entry.id, placeOf(current.get(entry.id) ?? entry)]));
	if (Object.values(after).some((place) => place.status !== "active")) return;
	/** @type {UndoEntry} */
	const kept = { action, round: conflict.round, before, picks, after, left: undoLeftovers(noted) };
	for (const entry of before) LAST.set(entry.id, kept);
	// The window's board offers it now: the step's own save drew it, and ran everything else watching the conflicts,
	// before this was kept.
	Hooks.callAll(UNDO_HOOK);
}

/**
 * Forget a conflict's last step, and the others that step touched.
 * @param {string} id
 */
export function forget(id) {
	const entry = LAST.get(id);
	if (!entry) return;
	for (const conflict of entry.before) if (LAST.get(conflict.id) === entry) LAST.delete(conflict.id);
}

/**
 * What the GC may take back on a conflict now, read on the active GM's client.
 * @param {string} id
 * @param {(id: string) => object|null} [read=getConflict] Where the conflicts it touched are read from now: a copy the
 *   caller holds already, not changed here.
 * @returns {{entry: UndoEntry|null, refusal: string}}
 */
export function undoFor(id, read = getConflict) {
	const entry = LAST.get(id) ?? null;
	const now = entry ? Object.fromEntries(Object.keys(entry.after).map((key) => {
		const conflict = read(key);
		return [key, conflict ? placeOf(conflict) : null];
	})) : {};
	return { entry, refusal: undoRefusal(entry, now) };
}
