/**
 * The tutorial for a group (M215, docs/plans/m213-m215-tutorial.md §6): what the GC's record of the run and each
 * player's own stored place come to together. The coach's own glue, not the book's rules. Pure: module/actions/tutorial.js
 * is to store the two and run it.
 *
 * Only the GC can write a world setting, so the run's record is the GC's: the chapter that's open, how the GC's own steps
 * went, and the blind rolls the GC saw for a player. A player's place is their own, kept on their User. Everyone can read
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
 * @property {Record<string, string[]>} settled By user id, the player's steps the GC saw done by a blind roll.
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

/** @type {(script: Script) => GroupRecord} A group's record as a run starts. */
export const startGroup = (script) => ({ chapter: script.chapters[0].id, known: {}, settled: {} });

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
	for (const id of group.settled[user] ?? []) place = settleStep(place, script, id);
	return place;
}

/**
 * What the GC's browser writes down for a player when it sees their secret roll: that the step is done, and not how it
 * went. The player's own browser may never be sent the card.
 * @param {GroupRecord} group
 * @param {Script} script
 * @param {object} options
 * @param {string} options.user The player whose agent rolled.
 * @param {Progress|null} options.progress Their place.
 * @param {import("./tutorial.js").Signal} options.signal
 * @returns {GroupRecord} The same object when there's nothing to write.
 */
export function settleBlind(group, script, { user, progress, signal }) {
	const step = signal.secret && progress ? currentStep(progress, script) : null;
	const seen = group.settled[user] ?? [];
	if (!step?.until || seen.includes(step.id)) return group;
	const after = advance(progress, script, signal);
	// Seeing a moment changes the place as well, and leaves the step where it is.
	return step.id in after.results && !(step.id in progress.results) ? { ...group, settled: { ...group.settled, [user]: [...seen, step.id] } } : group;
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
