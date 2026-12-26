import { describe, expect, it } from "vitest";
import { groupGate, openNext, playerSteps, readerPlace, settleFor, shareResults, startGroup } from "../../module/rules/tutorial-group.js";
import { advance, goOn, skipStep } from "../../module/rules/tutorial.js";
import { NIGHT_DESK } from "../../module/tutorial/night-desk.js";
import { isAlarmed, wentRound } from "../../module/tutorial/scene.js";

const SCRIPT = { id: "s", chapters: [
	{ id: "hall", steps: [
		{ id: "lie", seat: "agent", until: { signal: "check", check: "deception" } },
		{ id: "hidden", seat: "agent" },
		{ id: "answer", seat: "gc", until: { signal: "settled" }, next: { success: "believed", failure: "doubted", otherwise: "believed" } },
		{ id: "believed", seat: "both", next: "after" },
		{ id: "doubted", seat: "both" },
		{ id: "after", seat: "both" }
	] },
	{ id: "desk", steps: [{ id: "fight", seat: "both" }] }
] };
const RUN = "run1";
const place = (options = {}) => readerPlace(SCRIPT, { run: RUN, user: "ann", group: startGroup(SCRIPT), ...options });
const store = (progress, run = RUN) => ({ run, progress });
const SECRET = { signal: "check", who: "agent", check: "deception", secret: true, outcome: "failure" };

describe("a reader's place in a group", () => {
	it("is one seat's, from the chapter that's open", () => {
		expect(place()).toMatchObject({ seats: ["agent"], gated: true, chapter: "hall", step: "lie" });
		expect(place({ gc: true })).toMatchObject({ seats: ["gc"], step: "answer" });
		expect(place({ group: { ...startGroup(SCRIPT), chapter: "desk" } })).toMatchObject({ chapter: "desk", step: "fight" });
	});

	it("is picked up where it was stored, unless that was another run's", () => {
		const further = store(skipStep(place(), SCRIPT));
		expect(place({ stored: further }).step).toBe("hidden");
		expect(place({ stored: { ...further, run: "run0" } }).step).toBe("lie");
	});

	it("moves on when the GC saw a blind roll the player's browser wasn't sent, without saying how it went", () => {
		const group = settleFor(startGroup(SCRIPT), SCRIPT, { user: "ann", progress: place(), signal: SECRET });
		expect(group.settled).toEqual({ ann: { lie: "done" } });
		expect(JSON.stringify(group)).not.toContain("failure");
		expect(place({ group })).toMatchObject({ step: "hidden", results: { lie: "done" } });
		expect(place({ group, user: "bob" }).step).toBe("lie");
		// Seen twice, or on a step it doesn't end, there's nothing to write.
		expect(settleFor(group, SCRIPT, { user: "ann", progress: place(), signal: SECRET })).toBe(group);
		for (const signal of [{ ...SECRET, secret: false }, { ...SECRET, check: "climb" }]) {
			expect(settleFor(group, SCRIPT, { user: "bob", progress: place(), signal })).toBe(group);
		}
		expect(settleFor(group, SCRIPT, { user: "cat", progress: null, signal: SECRET })).toBe(group);
	});
});

describe("a result that rests on the GC's rolls", () => {
	const script = { id: "s", chapters: [{ id: "hall", steps: [
		{ id: "hide", seat: "agent", until: { signal: "settled" }, next: { success: "unseen", failure: "seen", otherwise: "end" } },
		{ id: "unseen", seat: "agent", next: "end" }, { id: "seen", seat: "agent" }
	] }] };

	it("is told to the player whose roll it was", () => {
		const start = startGroup(script, ["ann", "bob"]);
		const at = (user, group) => readerPlace(script, { run: RUN, user, group });
		const group = settleFor(start, script, { user: "ann", progress: at("ann", start), signal: { signal: "settled", outcome: "failure" } });
		expect(group).toMatchObject({ players: ["ann", "bob"], settled: { ann: { hide: "failure" } } });
		expect(at("ann", group)).toMatchObject({ step: "seen", results: { hide: "failure" } });
		expect(at("bob", group).step).toBe("hide");
	});
});

describe("what sets the map", () => {
	it("is whether each climbed the wall, a boost included", () => {
		expect([{ climb: "success" }, { climb: "failure", boost: "success" }, { climb: "failure", boost: "failure" }, { climb: "failure", short: "done" }, {}, undefined].map(wentRound))
			.toEqual([false, false, true, true, false, false]);
	});

	it("is whether anyone gave the guards cause", () => {
		const group = { ...startGroup(SCRIPT), known: { "porter-answer": "success" } };
		const hid = { "hide-result": "success" };
		expect(isAlarmed(group, [hid, hid])).toBe(false);
		for (const other of [{ "hide-result": "failure" }, { "hide-result": "skipped" }, {}, undefined]) expect(isAlarmed(group, [hid, other])).toBe(true);
		expect(isAlarmed(startGroup(SCRIPT), [hid])).toBe(true);
	});
});

describe("someone else's result", () => {
	const atHidden = skipStep(place(), SCRIPT);

	it("leads a player to what really happened", () => {
		for (const [outcome, step] of [["success", "believed"], ["failure", "doubted"]]) {
			const gc = advance(place({ gc: true }), SCRIPT, { signal: "settled", outcome });
			const group = shareResults(startGroup(SCRIPT), SCRIPT, gc);
			expect(group.known).toEqual({ answer: outcome });
			expect(goOn(place({ group, stored: store(atHidden) }), SCRIPT).step).toBe(step);
			expect(shareResults(group, SCRIPT, gc)).toBe(group);
		}
	});

	it("isn't guessed at before it's in, or if the GC skipped it: the player goes to where both ways meet", () => {
		expect(goOn(place({ stored: store(atHidden) }), SCRIPT).step).toBe("after");
		const skipped = shareResults(startGroup(SCRIPT), SCRIPT, skipStep(place({ gc: true }), SCRIPT));
		expect(goOn(place({ group: skipped, stored: store(atHidden) }), SCRIPT).step).toBe("after");
	});
});

describe("a group's gate", () => {
	const done = (options) => {
		let progress = place(options);
		while (progress.step) progress = skipStep(progress, SCRIPT);
		return progress;
	};
	const gc = { id: "gc", here: true, gc: true, progress: done({ gc: true }) };
	const ann = { id: "ann", here: true, progress: done() };
	const bob = { id: "bob", here: true, progress: place() };

	it("opens once everyone here is done, and says who it's waiting for", () => {
		const group = startGroup(SCRIPT);
		expect(groupGate(group, SCRIPT, [gc, ann, bob])).toEqual({ open: false, waiting: ["bob"], next: "desk" });
		expect(groupGate(group, SCRIPT, [gc, ann, { ...bob, here: false }])).toMatchObject({ open: true, waiting: [] });
		expect(groupGate(group, SCRIPT, [gc, ann, { id: "cat", here: true, progress: null }]).waiting).toEqual(["cat"]);
	});

	it("lets the GC move everyone on, and has nothing after the last chapter", () => {
		const group = openNext(startGroup(SCRIPT), SCRIPT);
		expect(group.chapter).toBe("desk");
		expect(place({ group, stored: store(bob.progress) })).toMatchObject({ chapter: "desk", step: "fight" });
		expect(openNext(group, SCRIPT)).toBe(group);
		expect(groupGate(group, SCRIPT, [gc]).next).toBe(null);
	});

	it("shows the GC where each player is", () => {
		expect(playerSteps(startGroup(SCRIPT), SCRIPT, [gc, ann, { ...bob, here: false }])).toEqual([
			{ id: "ann", here: true, step: null, done: true }, { id: "bob", here: false, step: "lie", done: false }
		]);
	});
});

describe("the Night Desk for a group", () => {
	it("goes from end to end for a player and the GC, a chapter at a time", () => {
		let group = startGroup(NIGHT_DESK);
		const stored = {};
		const read = (user, gc) => readerPlace(NIGHT_DESK, { run: RUN, user, gc, group, stored: stored[user] });
		for (const { id } of NIGHT_DESK.chapters) {
			expect(group.chapter).toBe(id);
			const members = [["gc", true], ["ann", false]].map(([user, gc]) => {
				let progress = read(user, gc);
				expect(progress.chapter, user).toBe(id);
				while (progress.step) progress = skipStep(progress, NIGHT_DESK);
				stored[user] = store(progress);
				return { id: user, gc, here: true, progress };
			});
			expect(groupGate(group, NIGHT_DESK, members)).toMatchObject({ open: true });
			group = openNext(group, NIGHT_DESK);
		}
		expect(stored.ann.progress.finished && stored.gc.progress.finished).toBe(true);
	});

	it("has no step whose secret result would show in where the player goes next", () => {
		const secret = NIGHT_DESK.chapters.flatMap(({ steps }) => steps).filter(({ until }) => until?.signal === "check" && until.check === "deception");
		expect(secret).toHaveLength(1);
		for (const { next } of secret) expect(next ?? "").toBeTypeOf("string");
	});
});
