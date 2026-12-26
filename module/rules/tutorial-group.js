/**
 * The tutorial for a group (M215, docs/plans/m213-m215-tutorial.md §6): what the GC's record of the run and each
 * player's own stored place come to together. The coach's own glue, not the book's rules. Pure: module/actions/tutorial-group.js
 * stores the two and runs it.
 *
 * Only the GC can write a world setting, so the run's record is the GC's: the chapter that's open, how the GC's own steps
 * went, and what the GC's browser saw for a player. A player's place is their own, kept on their User. Everyone can read
 * both, so nothing here writes down how a secret check went until the GC's step that shows it.
 */
import {
	DONE, advance, chapterGate, chapterIndex, currentStep, isThrough, learnResults, openChapter, resumeProgress, settleStep, startProgress
} from "./tutorial.js";
import { gcSettles } from "./tutorial-signals.js";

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
 * @typedef {{run: string, progress: Progress, shut?: string|null}} StoredPlace A player's place, on their User, the run it's
 *   in, and the chapter they put their coach away in, while it's put away.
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
 * Whether a reader's coach comes up by itself as their browser loads: not at the tutorial's end, nor put away since the
 * chapter that's open began. The next chapter brings it back.
 * @param {Progress} place Their place (readerPlace).
 * @param {{shut?: string|null, group: GroupRecord}} options
 * @returns {boolean}
 */
export const comesBack = (place, { shut = null, group }) => !place.finished && shut !== group.chapter;

/**
 * What the GC's browser writes down for a player when it sees what their step waits for in a card their own may not be
 * able to read: a secret roll, which may never reach it, and a result that rests on the GC's own rolls. For a secret
 * roll that's only that it was made ("done"), and not how it went.
 * @param {GroupRecord} group
 * @param {Script} script
 * @param {object} options
 * @param {string} options.user The player whose agent rolled.
 * @param {Progress|null} options.progress Their place.
 * @param {import("./tutorial.js").Signal} options.signal
 * @returns {GroupRecord} The same object when there's nothing to write.
 */
export function settleFor(group, script, { user, progress, signal }) {
	const step = progress && gcSettles(signal) ? currentStep(progress, script) : null;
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
 * The chapter after the one that's open.
 * @param {GroupRecord} group
 * @param {Script} script
 * @returns {string|null} Null after the last.
 */
export const nextChapter = (group, script) => script.chapters[chapterIndex(script, group.chapter) + 1]?.id ?? null;

/**
 * Where the group stands at the end of the open chapter.
 * @param {GroupRecord} group
 * @param {Script} script
 * @param {Member[]} members The GC among them.
 * @returns {{open: boolean, waiting: string[], next: string|null}} Whether everyone's done with it, who isn't, and the
 *   chapter after it, null after the last.
 */
export const groupGate = (group, script, members) => ({ ...chapterGate(script, group.chapter, members), next: nextChapter(group, script) });

/**
 * Open the next chapter, once everyone's done or when the GC says so.
 * @param {GroupRecord} group
 * @param {Script} script
 * @returns {GroupRecord} The same object at the last chapter.
 */
export function openNext(group, script) {
	const next = nextChapter(group, script);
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
	return members.filter(({ gc }) => !gc).map(({ id, here, progress }) => ({ id, here, step: progress?.step ?? null, done: isThrough(script, group.chapter, progress) }));
}
