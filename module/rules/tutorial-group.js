/**
 * The tutorial for a group (M215, docs/plans/m213-m215-tutorial.md §6): what the GC's record of the run and each
 * player's own stored place come to together. The coach's own glue, not the book's rules. Pure: module/actions/tutorial-group.js
 * stores the two and runs it.
 *
 * Only the GC can write a world setting, so the run's record is the GC's: the chapter that's open, how the GC's own steps
 * went, and what the GC's browser saw for a player. A player's place is their own, kept on their User. Everyone can read
 * both, so nothing here writes down how a secret check went until the GC's step that shows it.
 */
import { advance, chapterGate, currentStep, learnResults, openChapter, resumeProgress, settleStep, startProgress } from "./tutorial.js";

/**
 * @typedef {import("./tutorial.js").Script} Script
 * @typedef {import("./tutorial.js").Progress} Progress
 *
 * @typedef {object} GroupRecord The GC's part, in the run's record.
 * @property {string} chapter The chapter that's open.
 * @property {Record<string, string>} known How the GC's own steps went, for the players' cards after them.
 * @property {Record<string, Record<string, string>>} settled By user id, the player's steps the GC saw done, and how each
 *   ended. A secret check's only says "done".
 * @property {string[]} players The user ids of those playing, the GC aside.
 *
 * @typedef {{run: string, progress: Progress}} StoredPlace A player's place, on their User, and the run it's in.
 *
 * @typedef {object} Member
 * @property {string} id The user's id.
 * @property {boolean} here Whether they're logged in.
 * @property {boolean} [gc] Whether they're the GC.
 * @property {Progress|null} progress Null for one who hasn't started.
 */

/** The seats a group's reader has: one each. */
const seatsOf = (gc) => (gc ? ["gc"] : ["agent"]);

/**
 * A group's record as a run starts.
 * @param {Script} script
 * @param {string[]} [players]
 * @returns {GroupRecord}
 */
export const startGroup = (script, players = []) => ({ chapter: script.chapters[0].id, known: {}, settled: {}, players: [...players] });

/** The end of a secret check's step, which is all anyone's told of it. */
const DONE = "done";

/**
 * A reader's place, from what's stored: worked out afresh each time, so a reload or a late arrival needs nobody's help.
 * Someone new starts at the chapter that's open.
 * @param {Script} script
 * @param {object} options
 * @param {string} options.run The run's id.
 * @param {string} options.user
 * @param {boolean} [options.gc=false]
 * @param {GroupRecord} options.group
 * @param {StoredPlace|null} [options.stored] Their place as they last stored it. One from another run is nothing.
 * @returns {Progress}
 */
export function readerPlace(script, { run, user, gc = false, group, stored = null }) {
	const kept = stored?.run === run ? resumeProgress({ ...stored.progress, seats: seatsOf(gc), gated: true }, script) : null;
	const start = kept ?? startProgress(script, { seats: seatsOf(gc), gated: true });
	let place = openChapter(learnResults(start, script, group.known), script, group.chapter);
	// In the order they were seen, which is the order the steps come in.
	for (const [id, result] of Object.entries(group.settled[user] ?? {})) place = settleStep(place, script, id, result);
	return place;
}

/**
 * What the GC's browser writes down for a player when it sees what their step waits for in a card their own may not be
 * able to read: a secret roll, which may never reach it, and a result that rests on the GC's own rolls. For a secret
 * roll that's only that it was made, and not how it went.
 * @param {GroupRecord} group
 * @param {Script} script
 * @param {object} options
 * @param {string} options.user The player whose agent rolled.
 * @param {Progress|null} options.progress Their place.
 * @param {import("./tutorial.js").Signal} options.signal
 * @returns {GroupRecord} The same object when there's nothing to write.
 */
export function settleFor(group, script, { user, progress, signal }) {
	const step = progress && (signal.secret || signal.signal === "settled") ? currentStep(progress, script) : null;
	const seen = group.settled[user] ?? {};
	if (!step?.until || step.id in seen) return group;
	const after = advance(progress, script, signal);
	// Seeing a moment changes the place as well, and leaves the step where it is.
	if (!(step.id in after.results) || step.id in progress.results) return group;
	return { ...group, settled: { ...group.settled, [user]: { ...seen, [step.id]: signal.secret ? DONE : after.results[step.id] } } };
}

/**
 * How the GC's own steps went, for the players to follow.
 * @param {GroupRecord} group
 * @param {Script} script
 * @param {Progress} progress The GC's place.
 * @returns {GroupRecord} The same object when there's nothing new.
 */
export function shareResults(group, script, progress) {
	const theirs = script.chapters.flatMap(({ steps }) => steps).filter(({ id, seat }) => seat === "gc" && id in progress.results);
	const news = theirs.filter(({ id }) => progress.results[id] !== group.known[id]);
	return news.length ? { ...group, known: { ...group.known, ...Object.fromEntries(news.map(({ id }) => [id, progress.results[id]])) } } : group;
}

/**
 * Where the group stands at the end of the open chapter.
 * @param {GroupRecord} group
 * @param {Script} script
 * @param {Member[]} members The GC among them.
 * @returns {{open: boolean, waiting: string[], next: string|null}} Whether everyone's done with it, who isn't, and the
 *   chapter after it, null after the last.
 */
export function groupGate(group, script, members) {
	const at = script.chapters.findIndex(({ id }) => id === group.chapter);
	return { ...chapterGate(script, group.chapter, members), next: script.chapters[at + 1]?.id ?? null };
}

/**
 * Open the next chapter, once everyone's done or when the GC says so.
 * @param {GroupRecord} group
 * @param {Script} script
 * @returns {GroupRecord} The same object at the last chapter.
 */
export function openNext(group, script) {
	const { next } = groupGate(group, script, []);
	return next ? { ...group, chapter: next } : group;
}

/**
 * Where each player is, for the GC's panel.
 * @param {GroupRecord} group
 * @param {Script} script
 * @param {Member[]} members
 * @returns {{id: string, here: boolean, step: string|null, done: boolean}[]} The players, not the GC. `step` is null
 *   before they've started and once they're done with the chapter.
 */
export function playerSteps(group, script, members) {
	return members.filter(({ gc }) => !gc).map((member) => {
		const { waiting } = chapterGate(script, group.chapter, [{ ...member, here: true }]);
		return { id: member.id, here: member.here, step: member.progress?.step ?? null, done: !waiting.length };
	});
}

/**
 * Whether an agent went round by the yard door: the climb failed, and no boost turned it.
 * @param {Record<string, string>} [results] How the player's steps went.
 * @returns {boolean}
 */
export const wentRound = (results = {}) => "short" in results || (results.climb === "failure" && results.boost !== "success");

/**
 * Whether the guards have reason to come in ready, as when anyone was seen in the hall or the porter wasn't fooled. A
 * step skipped or never come to counts against them, as it does for one person (module/tutorial/scene.js stageFor).
 * @param {GroupRecord} group
 * @param {(Record<string, string>|undefined)[]} results Each player's.
 * @returns {boolean}
 */
export const isAlarmed = (group, results) => group.known["porter-answer"] !== "success" || results.some((theirs) => theirs?.["hide-result"] !== "success");
