import { describe, expect, it } from "vitest";
import { gcDiceMoved, isHalfMade, isRunMessage, isSystemCard, isTutorialMade, partIn, playsTutorialAgent, sameGame, stagesDue } from "../../module/rules/tutorial-run.js";

const RUN = "run1";
const made = (part) => ({ tutorial: { run: RUN, ...(part ? { part } : {}) } });

describe("a tutorial run's documents", () => {
	it("are told by their flag, and their parts by their run", () => {
		expect([made("agent"), made(), {}, undefined, null].map(isTutorialMade)).toEqual([true, true, false, false, false]);
		expect([made("agent"), made("guard"), { tutorial: { part: "agent" } }, {}].map(playsTutorialAgent)).toEqual([true, false, false, false]);
		expect(partIn(made("guard"), RUN)).toBe("guard");
		expect(partIn(made("guard"), "run2")).toBe(null);
		expect(partIn(made(), RUN)).toBe(null);
		expect(partIn({}, undefined)).toBe(null);
	});

	it("are in one game with their own run's alone, and the campaign's with each other", () => {
		expect(sameGame(made("agent"), made("guard"))).toBe(true);
		expect(sameGame({}, undefined)).toBe(true);
		// A copy the GC makes of a tutorial character has its run emptied, and is the campaign's.
		expect(sameGame({ tutorial: { run: "", part: "agent" } }, {})).toBe(true);
		expect(sameGame(made("agent"), {})).toBe(false);
		expect(sameGame(undefined, made("guard"))).toBe(false);
		expect(sameGame(made("agent"), { tutorial: { run: "run2" } })).toBe(false);
	});
});

describe("which chat goes with a run", () => {
	const of = { run: RUN, actors: ["agent1", "guard1"] };
	it("is what's marked as its own, and the system's cards about its characters", () => {
		expect(isRunMessage({ flags: made() }, of)).toBe(true);
		expect(isRunMessage({ flags: { card: true, check: { actor: "Actor.agent1" } }, speaker: {} }, of)).toBe(true);
		expect(isRunMessage({ flags: { card: true }, speaker: { actor: "guard1" } }, of)).toBe(true);
	});

	it("isn't the campaign's cards, or anything typed", () => {
		expect(isRunMessage({ flags: { card: true, check: { actor: "Actor.other" } }, speaker: { actor: "other" } }, of)).toBe(false);
		expect(isRunMessage({ flags: undefined, speaker: { actor: "agent1" } }, of)).toBe(false);
		expect(isRunMessage({ flags: { card: true, tutorial: { run: "run2" } }, speaker: {} }, of)).toBe(false);
		expect([undefined, null, {}, { card: true }].map(isSystemCard)).toEqual([false, false, false, true]);
	});
});

describe("the stages still to be set", () => {
	const script = { id: "s", chapters: [
		{ id: "one", steps: [{ id: "a", stage: "yard" }, { id: "b" }, { id: "c", stage: "hall" }, { id: "d", stage: "desk" }] },
		{ id: "two", steps: [{ id: "e", stage: "yard" }] }
	] };
	const at = (step, trail, chapter = "one") => ({ chapter, step, trail });

	it("are those of the steps come to, the ones passed over among them, once each", () => {
		expect(stagesDue(at("c", ["a", "b"]), script, []).map(({ id }) => id)).toEqual(["a", "c"]);
		expect(stagesDue(at("c", ["a", "b"]), script, ["a"]).map(({ id }) => id)).toEqual(["c"]);
		expect(stagesDue(at("a", []), script, ["a", "c"])).toEqual([]);
		expect(stagesDue(at("e", [], "two"), script, []).map(({ id }) => id)).toEqual(["e"]);
		expect(stagesDue(at(null, []), script, [])).toEqual([]);
	});
});

it("a run is only half made until its scene is, and a group's until its players are written down, or once it's being cleared up", () => {
	const solo = { scene: "s", before: { scene: null, gcDice: 5 } };
	const group = { scene: "s", before: { ...solo.before, characters: { ann: null } } };
	expect([solo, { ...group, group: { chapter: "briefing" } }].map(isHalfMade)).toEqual([false, false]);
	expect([{ ...solo, scene: "" }, group, { ...solo, clearing: true }].map(isHalfMade)).toEqual([true, true, true]);
});

it("the GC's dice are someone else's doing only when they're neither the run's count nor the old one", () => {
	const run = { before: { gcDice: 5 }, gcDice: 2 };
	expect([2, 5, 4, 0].map((now) => gcDiceMoved(run, now))).toEqual([false, false, true, true]);
});
