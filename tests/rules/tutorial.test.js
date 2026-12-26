import { describe, expect, it } from "vitest";
import {
	advance, canGoOn, chapterGate, currentStep, dismissMoment, goBack, goOn, matchesSignal, missedMoments, openChapter, panelState,
	passHeld, resumeProgress, scriptProblems, skipStep, startProgress
} from "../../module/rules/tutorial.js";

/** A practice script with one of everything: a branch, a step for each seat, a jump, a step that depends on another. */
const SCRIPT = {
	id: "practice",
	chapters: [
		{
			id: "wall",
			steps: [
				{ id: "hello", seat: "both" },
				{ id: "ask", seat: "gc", until: { signal: "open", app: "rollRequest" } },
				{
					id: "climb", seat: "agent", page: 115, until: { signal: "check", check: "climb" },
					next: { success: "spare", failure: "boost" }
				},
				{ id: "boost", seat: "agent", until: { signal: "boost" }, next: "end" },
				{ id: "spare", seat: "agent" }
			]
		},
		{
			id: "fight",
			steps: [
				{ id: "heard", seat: "agent", when: { step: "climb", outcome: "failure" } },
				{ id: "quiet", seat: "agent", when: { step: "climb", not: "failure" } },
				{ id: "aim", seat: "agent", until: { signal: "target" } },
				{ id: "shoot", seat: "agent", until: { signal: "attack" } },
				{ id: "guard", seat: "gc", until: { signal: "attack" } },
				{ id: "over", seat: "both", next: "end" },
				{ id: "dropped", seat: "both" }
			],
			jumps: [{ on: { signal: "fightEnd" }, to: "over" }, { on: { signal: "down" }, to: "dropped" }]
		}
	],
	moments: [
		{ id: "threat", page: 98, on: { signal: ["check", "attack"], threat: true } },
		{ id: "error", seat: "gc", on: { signal: ["check", "attack"], error: true } }
	]
};

const climbed = (outcome, more = {}) => ({ signal: "check", skill: "athletics", check: "climb", outcome, ...more });
const at = (progress) => progress.step;
/** Send several signals, one after another; "next" and "skip" press those buttons. */
const play = (progress, ...moves) => moves.reduce((now, move) => {
	if (move === "next") return goOn(now, SCRIPT);
	if (move === "skip") return skipStep(now, SCRIPT);
	return advance(now, SCRIPT, move);
}, progress);
const solo = () => startProgress(SCRIPT);
const player = () => startProgress(SCRIPT, { seats: ["agent"], gated: true });
const gc = () => startProgress(SCRIPT, { seats: ["gc"], gated: true });
const asked = { signal: "open", app: "rollRequest" };

/** A script of one chapter, for the checks. */
const oneChapter = (steps, more = {}) => ({ id: "x", chapters: [{ id: "c", steps, ...more }] });

describe("matching a signal", () => {
	it("needs every key a pattern names, and ignores the signal's others", () => {
		expect(matchesSignal({ signal: "check", check: "climb" }, climbed("success"))).toBe(true);
		expect(matchesSignal({ signal: "check", check: "hide" }, climbed("success"))).toBe(false);
		expect(matchesSignal({ signal: "check", threat: true }, climbed("success"))).toBe(false);
	});

	it("takes any of a list", () => {
		expect(matchesSignal({ signal: ["check", "attack"] }, { signal: "attack" })).toBe(true);
		expect(matchesSignal({ signal: ["check", "attack"] }, { signal: "turn" })).toBe(false);
	});

	it("matches nothing without a pattern or a signal", () => {
		expect(matchesSignal(undefined, { signal: "turn" })).toBe(false);
		expect(matchesSignal({ signal: "turn" }, null)).toBe(false);
	});
});

describe("moving through a script", () => {
	it("starts on the first step for the reader's seats", () => {
		expect(at(solo())).toBe("hello");
		expect(at(play(gc(), "next"))).toBe("ask");
		expect(at(play(player(), "next")), "the GC's step is passed over").toBe("climb");
	});

	it("has Next only where there's nothing to do", () => {
		expect(canGoOn(solo(), SCRIPT)).toBe(true);
		const waiting = play(solo(), "next");
		expect(canGoOn(waiting, SCRIPT)).toBe(false);
		expect(goOn(waiting, SCRIPT)).toBe(waiting);
	});

	it("ends a step on its own signal, and gives back the same object on any other", () => {
		const waiting = play(solo(), "next");
		expect(advance(waiting, SCRIPT, { signal: "open", app: "agentSheet" })).toBe(waiting);
		expect(at(advance(waiting, SCRIPT, asked))).toBe("climb");
	});

	it("doesn't change the place it was given", () => {
		const before = play(solo(), "next");
		const copy = structuredClone(before);
		advance(before, SCRIPT, asked);
		skipStep(before, SCRIPT);
		expect(before).toEqual(copy);
	});

	it("branches on the outcome", () => {
		const climbing = play(solo(), "next", asked);
		expect(at(play(climbing, climbed("success")))).toBe("spare");
		expect(at(play(climbing, climbed("failure")))).toBe("boost");
	});

	it("goes to the step after it on an outcome nobody named, and on a skip", () => {
		const climbing = play(solo(), "next", asked);
		expect(at(play(climbing, climbed(undefined)))).toBe("boost");
		expect(at(play(climbing, "skip"))).toBe("boost");
	});

	it("opens the next chapter by itself for someone alone, by how the last one went", () => {
		expect(play(solo(), "next", asked, climbed("success"), "next")).toMatchObject({ chapter: "fight", step: "quiet", trail: [] });
		expect(at(play(solo(), "next", asked, climbed("failure"), { signal: "boost" }))).toBe("heard");
		expect(at(play(solo(), "next", asked, "skip", "skip")), "a skipped climb wasn't a failure").toBe("quiet");
	});

	it("passes a step's thing that's already so, and stops at the first that isn't", () => {
		const waiting = play(solo(), "next");
		const holds = (until) => (until.signal === "open" ? asked : null);
		expect(at(passHeld(waiting, SCRIPT, holds))).toBe("climb");
		expect(passHeld(waiting, SCRIPT, () => null)).toBe(waiting);
		expect(passHeld(waiting, SCRIPT, () => ({ signal: "turn" })), "an answer to some other question").toBe(waiting);
		const reading = solo();
		expect(passHeld(reading, SCRIPT, holds), "a step to read").toBe(reading);
	});
});

describe("jumping ahead", () => {
	const fighting = () => play(solo(), "next", asked, climbed("success"), "next", "next");

	it("goes on when the fight ends before the steps on it are done", () => {
		expect(at(fighting())).toBe("aim");
		const over = play(fighting(), { signal: "fightEnd" });
		expect(at(over)).toBe("over");
		expect(over.results).not.toHaveProperty("aim");
		expect(goBack(over).step, "Back goes where the reader was").toBe("aim");
	});

	it("goes where the agent dropping leads, from any step, and never back", () => {
		const dropped = play(fighting(), { signal: "target" }, { signal: "down" });
		expect(at(dropped)).toBe("dropped");
		expect(advance(dropped, SCRIPT, { signal: "fightEnd" })).toBe(dropped);
		expect(advance(dropped, SCRIPT, { signal: "down" })).toBe(dropped);
	});

	it("records the step when the same signal ends it", () => {
		const script = oneChapter([{ id: "a", seat: "both", until: { signal: "fightEnd" } }, { id: "b", seat: "both" }, { id: "c", seat: "both" }],
			{ jumps: [{ on: { signal: "fightEnd" }, to: "c" }] });
		expect(advance(startProgress(script), script, { signal: "fightEnd" })).toMatchObject({ step: "c", results: { a: "done" } });
	});
});

describe("going back", () => {
	it("retraces the steps shown, not the ones passed over", () => {
		const back = goBack(play(player(), "next"));
		expect(back.step).toBe("hello");
		expect(goBack(back)).toBe(back);
	});

	it("lets a first result stand, and goes on the way it led", () => {
		const back = goBack(play(solo(), "next", asked, climbed("failure")));
		expect(back.step).toBe("climb");
		expect(advance(back, SCRIPT, climbed("success")), "a second roll isn't the lesson's").toBe(back);
		expect(canGoOn(back, SCRIPT)).toBe(true);
		expect(at(goOn(back, SCRIPT))).toBe("boost");
		expect(skipStep(back, SCRIPT).results.climb, "nor does a skip undo it").toBe("failure");
	});

	it("still lets a skipped step be done", () => {
		const back = goBack(play(solo(), "next", asked, "skip"));
		expect(canGoOn(back, SCRIPT)).toBe(false);
		expect(play(back, climbed("success"))).toMatchObject({ step: "spare", results: { climb: "success" } });
	});

	it("doesn't cross a chapter's start", () => {
		const fight = play(solo(), "next", asked, climbed("success"), "next");
		expect(goBack(fight)).toBe(fight);
	});
});

describe("moments", () => {
	it("come up the first time only, over the step", () => {
		const first = play(solo(), climbed("success", { threat: true }));
		expect(first).toMatchObject({ step: "hello", due: ["threat"], seen: ["threat"] });
		expect(panelState(first, SCRIPT).moment.page).toBe(98);
		const put = dismissMoment(first);
		expect(put.due).toEqual([]);
		expect(advance(put, SCRIPT, { signal: "attack", threat: true })).toBe(put);
		expect(dismissMoment(put)).toBe(put);
	});

	it("wait their turn when several come at once, and don't hold the step up", () => {
		const both = play(solo(), "next", asked, climbed("success", { threat: true, error: true }));
		expect(both).toMatchObject({ step: "spare", due: ["threat", "error"] });
		expect(dismissMoment(both).due).toEqual(["error"]);
	});

	it("go to their own seat, and the ones that never came are listed", () => {
		const rolled = play(player(), climbed("failure", { error: true }));
		expect(rolled.due).toEqual([]);
		expect(missedMoments(rolled, SCRIPT).map((moment) => moment.id)).toEqual(["threat"]);
		expect(missedMoments(solo(), SCRIPT).map((moment) => moment.id)).toEqual(["threat", "error"]);
	});

	it("still come at a gate, and not once it's all over", () => {
		const gate = play(player(), "next", climbed("success"), "next");
		expect(play(gate, { signal: "attack", threat: true }).due).toEqual(["threat"]);
		const finished = { ...gate, finished: true };
		expect(advance(finished, SCRIPT, { signal: "attack", threat: true })).toBe(finished);
	});
});

describe("a group's gates", () => {
	const waitingAtWall = () => play(player(), "next", climbed("success"), "next");

	it("stop each reader at a chapter's end", () => {
		const gate = waitingAtWall();
		expect(gate).toMatchObject({ chapter: "wall", step: null, finished: false });
		expect(panelState(gate, SCRIPT)).toMatchObject({ waiting: true, next: false, back: false, step: null });
		for (const move of [goBack(gate), goOn(gate, SCRIPT), skipStep(gate, SCRIPT)]) expect(move).toBe(gate);
	});

	it("open when everyone here is through, naming who isn't", () => {
		const gate = (...members) => chapterGate(SCRIPT, "wall", members);
		const done = { id: "ana", here: true, progress: waitingAtWall() };
		expect(gate(done, { id: "bo", here: true, progress: player() })).toEqual({ open: false, waiting: ["bo"] });
		expect(gate(done, { id: "bo", here: true, progress: null }), "not started").toEqual({ open: false, waiting: ["bo"] });
		expect(gate(done, { id: "bo", here: false, progress: player() }), "left").toEqual({ open: true, waiting: [] });
		expect(gate(done, { id: "bo", here: true, progress: openChapter(player(), SCRIPT, "fight") }), "already ahead").toEqual({ open: true, waiting: [] });
		expect(gate({ ...done, here: false }), "nobody there").toEqual({ open: false, waiting: [] });
	});

	it("let the GC move on from anyone's step, and never take anyone back", () => {
		const moved = openChapter(play(player(), "next"), SCRIPT, "fight");
		expect(moved).toMatchObject({ chapter: "fight", step: "quiet", trail: [] });
		expect(openChapter(moved, SCRIPT, "wall")).toBe(moved);
		expect(openChapter(moved, SCRIPT, "fight")).toBe(moved);
		expect(openChapter(moved, SCRIPT, "nowhere")).toBe(moved);
	});

	it("finish after the last chapter, for a group and alone", () => {
		const shot = [{ signal: "fightEnd" }, "next"];
		expect(play(openChapter(player(), SCRIPT, "fight"), ...shot)).toMatchObject({ step: null, finished: true });
		const alone = play(solo(), "next", asked, climbed("success"), "next", ...shot);
		expect(alone.finished).toBe(true);
		expect(panelState(alone, SCRIPT)).toMatchObject({ waiting: false, chapter: 2, chapters: 2 });
	});

	it("wait at once when a chapter has nothing for the reader's seat", () => {
		const script = { id: "x", chapters: [{ id: "a", steps: [{ id: "one", seat: "agent" }] }, { id: "b", steps: [{ id: "two", seat: "gc" }] }] };
		expect(startProgress(script, { seats: ["gc"], gated: true })).toMatchObject({ chapter: "a", step: null, finished: false });
		expect(startProgress(script, { seats: ["gc"] })).toMatchObject({ chapter: "b", step: "two" });
	});
});

describe("picking a run up again", () => {
	it("comes back exactly as it was stored, at every kind of place", () => {
		const places = [
			solo(), play(solo(), "next", asked, climbed("failure", { threat: true })), play(player(), "next", climbed("success"), "next"),
			play(solo(), "next", asked, climbed("success"), "next", { signal: "fightEnd" }, "next")
		];
		for (const place of places) expect(resumeProgress(JSON.parse(JSON.stringify(place)), SCRIPT)).toEqual(place);
	});

	it("has nothing to pick up for another script, or none", () => {
		expect(resumeProgress(undefined, SCRIPT)).toBeNull();
		expect(resumeProgress({ script: "other" }, SCRIPT)).toBeNull();
	});

	it("starts the chapter again when the step is gone, keeping what was done", () => {
		const stored = { ...play(solo(), "next", asked, climbed("success", { threat: true }), "next", "next"), step: "gone" };
		stored.results = { ...stored.results, alsoGone: "done" };
		stored.seen = ["threat", "gone"];
		const back = resumeProgress(stored, SCRIPT);
		expect(back).toMatchObject({ chapter: "fight", step: "quiet", trail: [], seen: ["threat"] });
		expect(back.results.climb).toBe("success");
		expect(back.results).not.toHaveProperty("alsoGone");
	});

	it("starts the script again when the chapter is gone", () => {
		expect(resumeProgress({ ...solo(), chapter: "gone", step: "gone" }, SCRIPT)).toMatchObject({ chapter: "wall", step: "hello" });
	});
});

describe("the panel", () => {
	it("knows the chapter, the step and the buttons", () => {
		expect(panelState(play(solo(), "next"), SCRIPT)).toMatchObject({ chapter: 1, chapters: 2, next: false, back: true, waiting: false, moment: null });
		expect(currentStep(solo(), SCRIPT).id).toBe("hello");
	});
});

describe("checking a script", () => {
	const problemsOf = (steps, more) => scriptProblems(oneChapter(steps, more));

	it("passes a sound one", () => {
		expect(scriptProblems(SCRIPT)).toEqual([]);
	});

	it.each([
		["a signal nobody sends", [{ id: "a", seat: "both", until: { signal: "wish" } }], "isn't a signal"],
		["one of several nobody sends", [{ id: "a", seat: "both", until: { signal: ["turn", "wish"] } }], "waits for \"wish\""],
		["an unknown seat", [{ id: "a", seat: "director" }], "no such seat"],
		["no seat", [{ id: "a" }], "no such seat"],
		["a page that isn't one", [{ id: "a", seat: "both", page: "p63" }], "isn't a page"],
		["two steps of one name", [{ id: "a", seat: "both" }, { id: "a", seat: "both" }], "two steps are called"],
		["a step called end", [{ id: "end", seat: "both" }], "means the chapter's end"],
		["a way back", [{ id: "a", seat: "both" }, { id: "b", seat: "both", next: "a" }], "isn't a later step"],
		["a step that isn't there", [{ id: "a", seat: "both", next: "z" }], "isn't a later step"],
		["an outcome that isn't one", [{ id: "a", seat: "both", next: { maybe: "end" } }], "isn't an outcome"],
		["a step nothing leads to", [{ id: "a", seat: "both", next: "end" }, { id: "b", seat: "both" }], "nothing leads to step \"b\""],
		["a step that depends on a later one", [{ id: "a", seat: "both", when: { step: "b", not: "failure" } }, { id: "b", seat: "both" }], "isn't an earlier step"],
		["a dependence on nothing in particular", [{ id: "a", seat: "both" }, { id: "b", seat: "both", when: { step: "a" } }], "without one of"],
		["a chapter with no steps", [], "has no steps"]
	])("finds %s", (_name, steps, words) => {
		expect(problemsOf(steps).join("\n")).toContain(words);
	});

	it("finds a jump or a moment that can't work", () => {
		const step = { id: "a", seat: "both" };
		expect(problemsOf([step], { jumps: [{ on: { signal: "down" }, to: "z" }] })).toEqual(["a jump in chapter \"c\" goes to \"z\", which isn't one of its steps"]);
		expect(scriptProblems({ ...oneChapter([step]), moments: [{ id: "m", on: { signal: "wish" } }] })[0]).toContain("moment \"m\" waits for \"wish\"");
		expect(scriptProblems({ id: "x", chapters: [] })).toEqual(["it has no chapters"]);
	});

	it("counts a jump's target as led to, and every outcome sent somewhere as leaving nothing over", () => {
		expect(problemsOf([{ id: "a", seat: "both", next: "end" }, { id: "b", seat: "both" }], { jumps: [{ on: { signal: "down" }, to: "b" }] })).toEqual([]);
		expect(problemsOf([{ id: "a", seat: "both", next: { success: "c", otherwise: "end" } }, { id: "b", seat: "both" }, { id: "c", seat: "both" }]))
			.toEqual(["nothing leads to step \"b\""]);
	});
});
