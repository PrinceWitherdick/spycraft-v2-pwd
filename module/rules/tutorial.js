/**
 * The tutorial coach's logic (M213): where one reader is in a script of chapters and steps, what a thing they did in
 * the game does to that, the cards shown the first time something happens, and when a group's next chapter opens. The
 * coach's own glue, not the book's rules, so nothing here cites a page. Pure: the script is data, and what happens in
 * the game reaches it as small plain signals.
 *
 * Steps only ever lead forward, inside their own chapter, so no script can go round in circles and a chapter's end is
 * always a place a group can wait for one another.
 */

import { wholeNumber } from "./modifiers.js";

/** Who does a step: the agent's player, the GC, or whichever the reader is. */
const STEP_SEATS = Object.freeze(["agent", "gc", "both"]);

/** What a step may wait for (docs/plans/m213-m215-tutorial.md, "Signals"). */
export const SIGNALS = Object.freeze([
	"check", "settled", "boost", "threatSpent", "errorSpent", "attack", "initiative", "save", "damage", "damageApplied",
	"request", "sent", "target", "fightStart", "turn", "round", "fightEnd", "healed", "down", "condition", "open", "close"
]);

/** What `next` may name as well as a step: the chapter's end. */
const CHAPTER_END = "end";

/** The ways out of a step that `next` may tell apart. */
const NEXT_KEYS = Object.freeze(["success", "failure", "otherwise"]);

/** A step's result once it was done, when its signal had no outcome of its own. */
export const DONE = "done";

/** A step's result when the reader skipped it. */
const SKIPPED = "skipped";

/** A step's result when the reader took what it offered, for a later step's `when` to tell from Next. */
const OFFERED = "offered";

/**
 * @typedef {{signal: string|string[]} & Record<string, *>} Pattern A signal to wait for. Each other key must equal the signal's
 *   own, or be a list holding it.
 *
 * @typedef {{signal: string, outcome?: string} & Record<string, *>} Signal Something that happened in the game.
 *
 * @typedef {object} Step
 * @property {string} id Unique in the script.
 * @property {"agent"|"gc"|"both"} seat Whose step it is. A reader without that seat passes over it.
 * @property {number} [page] The rulebook PDF page.
 * @property {Pattern} [until] What ends it. Without one it has a Next button.
 * @property {string|{success?: string, failure?: string, otherwise?: string}} [next] A later step of its chapter, or
 *   CHAPTER_END; the step after it by default, and for an outcome that isn't named.
 * @property {string} [stage] What the run sets out on the map as the step comes up (module/tutorial/scene.js), once.
 * @property {boolean} [fight] Whether the fight is made as the step comes up.
 * @property {string} [offer] Something the coach will do for the reader at a press, on a step with no `until`. Taking it
 *   ends the step "offered".
 * @property {"missed"} [lists] The moments that never came up, each to open.
 * @property {{step: string, outcome?: string, not?: string}} [when] Shown only if an earlier step ended that way, or
 *   didn't. A step never reached ended no way at all.
 *
 * @typedef {object} Chapter
 * @property {string} id Unique in the script.
 * @property {Step[]} steps
 * @property {{on: Pattern, to: string}[]} [jumps] Where a signal goes from any earlier step of the chapter: the guard
 *   may fall before the steps on his turn are reached, and the agent may drop at any point.
 * @property {boolean} [fight] Whether the fight is made as the chapter opens, for a group.
 *
 * @typedef {object} Moment A card for the first time something happens, over whatever step is open.
 * @property {string} id Unique among the moments.
 * @property {Pattern} on
 * @property {"agent"|"gc"|"both"} [seat="both"]
 * @property {number} [page]
 * @property {string} [offer] As a step's.
 * @property {boolean} [again] Whether it comes up each time it happens, rather than once.
 *
 * @typedef {{id: string, chapters: Chapter[], moments?: Moment[]}} Script
 *
 * @typedef {object} Progress One reader's place in a script. Plain data, to be stored as it is.
 * @property {string} script The script's id.
 * @property {string[]} seats The seats the reader has: both alone, one in a group.
 * @property {boolean} gated Whether a chapter's end waits for openChapter, as in a group.
 * @property {string} chapter
 * @property {string|null} step Null at a gate, and once it's finished.
 * @property {string[]} trail The steps shown before this one in the chapter, for Back.
 * @property {Record<string, string>} results How each step ended: its signal's outcome, "done" or "skipped".
 * @property {string[]} due The moments waiting to be shown, first first.
 * @property {string[]} seen The moments that have come up, those due included.
 * @property {boolean} finished
 */

/* -------------------------------------------- */
/*  Reading the script                           */
/* -------------------------------------------- */

/**
 * Whether a signal is the one a pattern waits for.
 * @param {Pattern|undefined} pattern
 * @param {Signal|null|undefined} signal
 * @returns {boolean}
 */
export function matchesSignal(pattern, signal) {
	if (!pattern || !signal) return false;
	return Object.entries(pattern).every(([key, wanted]) => (Array.isArray(wanted) ? wanted.includes(signal[key]) : wanted === signal[key]));
}

/** Where a chapter comes in a script. @type {(script: Script, id: string) => number} -1 for one it hasn't got. */
export const chapterIndex = (script, id) => script.chapters.findIndex((chapter) => chapter.id === id);

/**
 * The windows a script waits for the opening or shutting of, so the others needn't be watched.
 * @param {Script} script
 * @returns {string[]} Their short names.
 */
export function appsWaitedFor(script) {
	const patterns = [...script.chapters.flatMap(({ steps, jumps = [] }) => [...steps.map(({ until }) => until), ...jumps.map(({ on }) => on)]), ...(script.moments ?? []).map(({ on }) => on)];
	return [...new Set(patterns.filter((pattern) => [pattern?.signal].flat().some((signal) => signal === "open" || signal === "close")).flatMap(({ app }) => app ?? []))];
}

const chapterOf = (script, progress) => script.chapters[chapterIndex(script, progress.chapter)] ?? null;

const stepIndex = (chapter, id) => chapter.steps.findIndex((step) => step.id === id);

/**
 * The step a reader is on.
 * @param {Progress} progress
 * @param {Script} script
 * @returns {Step|null}
 */
export function currentStep(progress, script) {
	return chapterOf(script, progress)?.steps.find((step) => step.id === progress.step) ?? null;
}

/** Whether a step was done, rather than skipped or never reached. Its result then stands. */
const isDone = (progress, step) => step.id in progress.results && progress.results[step.id] !== SKIPPED;

const seated = (progress, seat = "both") => seat === "both" || progress.seats.includes(seat);

/** Whether a step is one for this reader, as things went for them. */
function available(progress, step) {
	if (!seated(progress, step.seat)) return false;
	if (!step.when) return true;
	const result = progress.results[step.when.step];
	return "outcome" in step.when ? result === step.when.outcome : result !== step.when.not;
}

/** Where a step leads for one outcome, as an index in its chapter; the number of steps for the chapter's end. */
function nextIndex(chapter, index, outcome) {
	const { next } = chapter.steps[index];
	const to = typeof next === "string" ? next : next?.[outcome] ?? next?.otherwise;
	if (to === undefined) return index + 1;
	return to === CHAPTER_END ? chapter.steps.length : stepIndex(chapter, to);
}

/** Every way out of a step, as indexes in its chapter. The step after it is one, unless every outcome is sent somewhere. */
function waysOut(chapter, index) {
	const { next } = chapter.steps[index];
	const named = typeof next === "string" ? [next] : Object.values(next ?? {});
	const ways = named.map((id) => (id === CHAPTER_END ? chapter.steps.length : stepIndex(chapter, id)));
	return typeof next === "string" || next?.otherwise ? ways : [...ways, index + 1];
}

/**
 * Where a step's ways out come together again: the first place every one of them passes, the chapter's end if nowhere
 * sooner.
 */
function meetingIndex(chapter, index) {
	const common = (sets) => sets.reduce((all, set) => new Set([...all].filter((at) => set.has(at))));
	const end = chapter.steps.length;
	// What's certain to be passed from each place on. Steps only lead forward, so working back from the end finds it all.
	const certain = [];
	certain[end] = new Set([end]);
	for (let at = end - 1; at > index; at--) certain[at] = new Set([at, ...common(waysOut(chapter, at).map((way) => certain[way]))]);
	return Math.min(...common(waysOut(chapter, index).map((way) => certain[way])));
}

/**
 * Where a step leads a reader who passes over it. Someone else's step leads by its result where that's known; where it
 * isn't, to the place its ways meet, so nobody is told a thing went one way when it went the other.
 */
function passedIndex(progress, chapter, index) {
	const step = chapter.steps[index];
	if (seated(progress, step.seat)) return nextIndex(chapter, index);
	return isDone(progress, step) ? nextIndex(chapter, index, progress.results[step.id]) : meetingIndex(chapter, index);
}

/* -------------------------------------------- */
/*  Moving through it                            */
/* -------------------------------------------- */

/** Settle on the first step for this reader from an index on, or on the chapter's end. */
function land(progress, script, chapter, index) {
	let at = index;
	while (at < chapter.steps.length && !available(progress, chapter.steps[at])) at = passedIndex(progress, chapter, at);
	if (at < chapter.steps.length) return { ...progress, chapter: chapter.id, step: chapter.steps[at].id };
	const following = script.chapters[chapterIndex(script, chapter.id) + 1];
	const ended = { ...progress, chapter: chapter.id, step: null, trail: [] };
	if (!following) return { ...ended, finished: true };
	return progress.gated ? ended : land(ended, script, following, 0);
}

/** Leave the current step for another in its chapter, remembering the way back. */
function leaveFor(progress, script, index) {
	return land({ ...progress, trail: [...progress.trail, progress.step] }, script, chapterOf(script, progress), index);
}

/**
 * Leave the current step the way its result leads, recording the result unless one already stands. What a reader made of
 * an offer is a choice, not something that happened, so gone back to it can be made again.
 */
function leave(progress, script, result) {
	const chapter = chapterOf(script, progress);
	const step = currentStep(progress, script);
	const stands = isDone(progress, step) && !step.offer;
	const results = stands ? progress.results : { ...progress.results, [step.id]: result };
	return leaveFor({ ...progress, results }, script, nextIndex(chapter, stepIndex(chapter, step.id), results[step.id]));
}

/**
 * A reader's place at the start of a script.
 * @param {Script} script
 * @param {object} [options]
 * @param {string[]} [options.seats] The seats they have; both, for someone alone.
 * @param {boolean} [options.gated=false] Whether each chapter's end waits for the group.
 * @returns {Progress}
 */
export function startProgress(script, { seats = ["agent", "gc"], gated = false } = {}) {
	const fresh = { script: script.id, seats: [...seats], gated, chapter: "", step: null, trail: [], results: {}, due: [], seen: [], finished: false };
	return land(fresh, script, script.chapters[0], 0);
}

/**
 * What something that happened does to a reader's place. It may bring up moments, end the step, and jump ahead in the
 * chapter. A step already done, gone back to, isn't done over: its first result stands.
 * @param {Progress} progress
 * @param {Script} script
 * @param {Signal} signal
 * @returns {Progress} The same object when it does nothing, so there's nothing to save.
 */
export function advance(progress, script, signal) {
	if (progress.finished) return progress;
	const come = (script.moments ?? []).filter((moment) => !progress[moment.again ? "due" : "seen"].includes(moment.id) && seated(progress, moment.seat)
		&& matchesSignal(moment.on, signal)).map((moment) => moment.id);
	const after = come.length ? { ...progress, due: [...progress.due, ...come], seen: [...new Set([...progress.seen, ...come])] } : progress;

	const step = currentStep(after, script);
	if (!step) return after;
	const chapter = chapterOf(script, after);
	const at = stepIndex(chapter, step.id);
	const ends = !isDone(after, step) && matchesSignal(step.until, signal);
	const result = signal.outcome ?? DONE;
	const target = (chapter.jumps ?? []).filter((jump) => matchesSignal(jump.on, signal))
		.map((jump) => stepIndex(chapter, jump.to)).find((index) => index > at);
	if (target !== undefined) {
		return leaveFor(ends ? { ...after, results: { ...after.results, [step.id]: result } } : after, script, target);
	}
	return ends ? leave(after, script, result) : after;
}

/**
 * Pass the steps whose thing is already so as they open (the sheet is open, the target is set), so doing it early
 * isn't punished.
 * @param {Progress} progress
 * @param {Script} script
 * @param {(until: Pattern) => Signal|null|undefined} holds The signal that already stands for a pattern, if one does.
 * @returns {Progress} The same object when nothing was.
 */
export function passHeld(progress, script, holds) {
	let now = progress;
	for (let step = currentStep(now, script); step?.until && !isDone(now, step); step = currentStep(now, script)) {
		const signal = holds(step.until);
		if (!matchesSignal(step.until, signal)) break;
		now = advance(now, script, signal);
	}
	return now;
}

/**
 * Whether the current step has a Next button: one with nothing to do, or one already done and gone back to.
 * @param {Progress} progress
 * @param {Script} script
 * @returns {boolean}
 */
export function canGoOn(progress, script) {
	const step = currentStep(progress, script);
	return Boolean(step) && (!step.until || isDone(progress, step));
}

/** Next. @type {(progress: Progress, script: Script) => Progress} */
export const goOn = (progress, script) => (canGoOn(progress, script) ? leave(progress, script, DONE) : progress);

/** Take what a step offers, and go on from it. @type {(progress: Progress, script: Script) => Progress} */
export const takeOffer = (progress, script) => (canGoOn(progress, script) ? leave(progress, script, OFFERED) : progress);

/** Skip, which every step has. @type {(progress: Progress, script: Script) => Progress} */
export const skipStep = (progress, script) => (currentStep(progress, script) ? leave(progress, script, SKIPPED) : progress);

/**
 * End the current step because someone else saw it done: a blind roll's card may never reach the player who made it.
 * @param {Progress} progress
 * @param {Script} script
 * @param {string} id The step seen done.
 * @param {string} [result] How it ended, where that's for the reader to know.
 * @returns {Progress} The same object when that isn't the step they're on, or it's done already.
 */
export function settleStep(progress, script, id, result = DONE) {
	const step = currentStep(progress, script);
	return step?.id === id && !isDone(progress, step) ? leave(progress, script, result) : progress;
}

/**
 * Tell a reader how other people's steps went, for the steps after them to follow. Their own aren't touched.
 * @param {Progress} progress
 * @param {Script} script
 * @param {Record<string, string>} known Results by step id.
 * @returns {Progress} The same object when there's nothing new in it.
 */
export function learnResults(progress, script, known) {
	const others = script.chapters.flatMap(({ steps }) => steps).filter((step) => !seated(progress, step.seat));
	const news = others.filter(({ id }) => known[id] && known[id] !== progress.results[id]);
	return news.length ? { ...progress, results: { ...progress.results, ...Object.fromEntries(news.map(({ id }) => [id, known[id]])) } } : progress;
}

/** Back to the step shown before, in this chapter. @type {(progress: Progress) => Progress} */
export function goBack(progress) {
	if (progress.step === null || !progress.trail.length) return progress;
	return { ...progress, step: progress.trail.at(-1), trail: progress.trail.slice(0, -1) };
}

/** Put away the moment being shown. @type {(progress: Progress) => Progress} */
export const dismissMoment = (progress) => (progress.due.length ? { ...progress, due: progress.due.slice(1) } : progress);

/**
 * The moments that never came up for this reader, for the last chapter to list.
 * @param {Progress} progress
 * @param {Script} script
 * @returns {Moment[]}
 */
export const missedMoments = (progress, script) => (script.moments ?? [])
	.filter((moment) => seated(progress, moment.seat) && !progress.seen.includes(moment.id));

/**
 * What the panel's heading and buttons need.
 * @param {Progress} progress
 * @param {Script} script
 * @returns {{chapter: number, chapters: number, step: Step|null, moment: Moment|null, waiting: boolean, next: boolean,
 *   back: boolean, finished: boolean}} `chapter` counts from 1; `waiting` at a gate.
 */
export function panelState(progress, script) {
	return {
		chapter: chapterIndex(script, progress.chapter) + 1,
		chapters: script.chapters.length,
		step: currentStep(progress, script),
		moment: (script.moments ?? []).find((moment) => moment.id === progress.due[0]) ?? null,
		waiting: progress.step === null && !progress.finished,
		next: canGoOn(progress, script),
		back: progress.step !== null && progress.trail.length > 0,
		finished: progress.finished
	};
}

/**
 * A stored place made good against the script as it is now, since an update may have changed it between two sittings.
 * A step that's gone starts its chapter again, and a chapter that's gone starts the script again; what was done and
 * seen is kept where it still means something.
 * @param {*} stored
 * @param {Script} script
 * @returns {Progress|null} Null when there's nothing stored for this script.
 */
export function resumeProgress(stored, script) {
	if (stored?.script !== script.id) return null;
	const steps = new Set(script.chapters.flatMap((chapter) => chapter.steps.map((step) => step.id)));
	const moments = new Set((script.moments ?? []).map((moment) => moment.id));
	const seats = (stored.seats ?? []).filter((seat) => seat === "agent" || seat === "gc");
	const fresh = startProgress(script, { ...(seats.length ? { seats } : {}), gated: Boolean(stored.gated) });
	const kept = {
		...fresh,
		results: Object.fromEntries(Object.entries(stored.results ?? {}).filter(([id]) => steps.has(id))),
		due: (stored.due ?? []).filter((id) => moments.has(id)),
		seen: (stored.seen ?? []).filter((id) => moments.has(id))
	};
	const chapter = script.chapters[chapterIndex(script, stored.chapter)];
	if (stored.finished) return { ...kept, chapter: script.chapters.at(-1).id, step: null, trail: [], finished: true };
	if (!chapter) return land(kept, script, script.chapters[0], 0);
	if ((stored.step ?? null) === null) return land(kept, script, chapter, chapter.steps.length);
	const at = stepIndex(chapter, stored.step);
	if (at < 0) return land(kept, script, chapter, 0);
	return land({ ...kept, trail: (stored.trail ?? []).filter((id) => stepIndex(chapter, id) >= 0) }, script, chapter, at);
}

/* -------------------------------------------- */
/*  A group's gates                              */
/* -------------------------------------------- */

/**
 * Open a chapter for a reader: the group is ready, the GC moved on, or they've just joined. Never takes them back.
 * @param {Progress} progress
 * @param {Script} script
 * @param {string} chapterId
 * @returns {Progress} The same object when they're there already, or past it.
 */
export function openChapter(progress, script, chapterId) {
	const to = chapterIndex(script, chapterId);
	if (progress.finished || to <= chapterIndex(script, progress.chapter)) return progress;
	return land({ ...progress, step: null, trail: [] }, script, script.chapters[to], 0);
}

/**
 * Whether a reader is done with a chapter.
 * @param {Script} script
 * @param {string} chapterId
 * @param {Progress|null} progress Null for one who hasn't started.
 * @returns {boolean}
 */
export function isThrough(script, chapterId, progress) {
	if (!progress) return false;
	const [at, theirs] = [chapterIndex(script, chapterId), chapterIndex(script, progress.chapter)];
	return progress.finished || theirs > at || (theirs === at && progress.step === null);
}

/**
 * Whether a group is done with a chapter, and who it's waiting for. Someone who has left holds nobody up, and with
 * nobody there it stays shut.
 * @param {Script} script
 * @param {string} chapterId
 * @param {{id: string, here: boolean, progress: Progress|null}[]} members `progress` null for one who hasn't started.
 * @returns {{open: boolean, waiting: string[]}} The ids of those still in it.
 */
export function chapterGate(script, chapterId, members) {
	const here = members.filter((member) => member.here);
	const waiting = here.filter((member) => !isThrough(script, chapterId, member.progress)).map((member) => member.id);
	return { open: here.length > 0 && !waiting.length, waiting };
}

/* -------------------------------------------- */
/*  Checking a script                            */
/* -------------------------------------------- */

const repeats = (ids) => [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];

/** What's wrong with a pattern, a seat or a page, for scriptProblems. */
function partProblems(at, { pattern, seat, page }) {
	const unknown = pattern ? [pattern.signal].flat().filter((signal) => !SIGNALS.includes(signal)) : [];
	return [
		...unknown.map((signal) => `${at} waits for "${signal}", which isn't a signal`),
		!STEP_SEATS.includes(seat) ? `${at} has no such seat as "${seat}"` : "",
		page !== undefined && !(wholeNumber(page) === page && page > 0) ? `${at} cites "${page}", which isn't a page` : ""
	].filter(Boolean);
}

/** The steps of a chapter nothing leads to. */
function strandedSteps(chapter) {
	const reached = new Set([0, ...(chapter.jumps ?? []).map((jump) => stepIndex(chapter, jump.to))]);
	// Steps only lead forward, so one pass in order finds them all.
	chapter.steps.forEach((_step, index) => {
		if (reached.has(index)) for (const way of waysOut(chapter, index)) reached.add(way);
	});
	return chapter.steps.filter((_step, index) => !reached.has(index));
}

/**
 * What's wrong with a script, for the test that checks each one, so a mistake is found there and not in play.
 * @param {Script} script
 * @returns {string[]} In plain words; empty for a sound one.
 */
export function scriptProblems(script) {
	const chapters = script.chapters ?? [];
	const all = chapters.flatMap((chapter) => chapter.steps);
	const moments = script.moments ?? [];
	const problems = [
		...(chapters.length ? [] : ["it has no chapters"]),
		...repeats(chapters.map((chapter) => chapter.id)).map((id) => `two chapters are called "${id}"`),
		...repeats(all.map((step) => step.id)).map((id) => `two steps are called "${id}"`),
		...repeats(moments.map((moment) => moment.id)).map((id) => `two moments are called "${id}"`),
		...all.filter((step) => step.id === CHAPTER_END).map(() => `a step is called "${CHAPTER_END}", which means the chapter's end`),
		...moments.flatMap((moment) => partProblems(`moment "${moment.id}"`, { pattern: moment.on ?? {}, seat: moment.seat ?? "both", page: moment.page }))
	];
	const earlier = new Set();
	for (const chapter of chapters) {
		if (!chapter.steps.length) problems.push(`chapter "${chapter.id}" has no steps`);
		chapter.steps.forEach((step, index) => {
			const at = `step "${step.id}"`;
			problems.push(...partProblems(at, { pattern: step.until, seat: step.seat, page: step.page }));
			const { next } = step;
			if (step.offer && step.until) problems.push(`${at} has an offer and something to wait for, so its button would never be drawn`);
			for (const key of typeof next === "object" ? Object.keys(next) : []) {
				if (!NEXT_KEYS.includes(key)) problems.push(`${at} leads somewhere on "${key}", which isn't an outcome`);
			}
			for (const id of typeof next === "string" ? [next] : Object.values(next ?? {})) {
				if (id !== CHAPTER_END && stepIndex(chapter, id) <= index) problems.push(`${at} leads to "${id}", which isn't a later step of its chapter`);
			}
			if (step.when) {
				if (!earlier.has(step.when.step)) problems.push(`${at} depends on "${step.when.step}", which isn't an earlier step`);
				if (("outcome" in step.when) === ("not" in step.when)) problems.push(`${at} depends on a step without one of "outcome" or "not"`);
			}
			earlier.add(step.id);
		});
		for (const jump of chapter.jumps ?? []) {
			problems.push(...partProblems(`a jump in chapter "${chapter.id}"`, { pattern: jump.on ?? {}, seat: "both" }));
			if (stepIndex(chapter, jump.to) < 0) problems.push(`a jump in chapter "${chapter.id}" goes to "${jump.to}", which isn't one of its steps`);
		}
		problems.push(...strandedSteps(chapter).map((step) => `nothing leads to step "${step.id}"`));
	}
	return problems;
}
