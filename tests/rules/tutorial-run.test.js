import { describe, expect, it } from "vitest";
import { gcDiceMoved, isRunMessage, isSystemCard, isTutorialMade, partIn, playsTutorialAgent, stagesDue } from "../../module/rules/tutorial-run.js";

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
});

describe("which chat goes with a run", () => {
	const of = { run: RUN, actors: ["agent1", "guard1"] };
	const card = '<div class="spycraft spycraft-card">A roll</div>';

	it("is what's marked as its own, and the system's cards about its characters", () => {
		expect(isRunMessage({ content: "", flags: made() }, of)).toBe(true);
		expect(isRunMessage({ content: card, flags: { check: { actor: "Actor.agent1" } }, speaker: {} }, of)).toBe(true);
		expect(isRunMessage({ content: card, flags: {}, speaker: { actor: "guard1" } }, of)).toBe(true);
	});

	it("isn't the campaign's cards, or anything typed", () => {
		expect(isRunMessage({ content: card, flags: { check: { actor: "Actor.other" } }, speaker: { actor: "other" } }, of)).toBe(false);
		expect(isRunMessage({ content: "I climb the wall. That's spycraft!", flags: undefined, speaker: { actor: "agent1" } }, of)).toBe(false);
		expect(isRunMessage({ content: card, flags: { tutorial: { run: "run2" } }, speaker: {} }, of)).toBe(false);
		expect(isSystemCard({ content: "I say spycraft" })).toBe(false);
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

it("the GC's dice are someone else's doing only when they're neither the run's count nor the old one", () => {
	const run = { before: { gcDice: 5 }, gcDice: 2 };
	expect([2, 5, 4, 0].map((now) => gcDiceMoved(run, now))).toEqual([false, false, true, true]);
});
