/**
 * The tutorial coach's practice script (tests/foundry/practice-script.js): sound, with words for everything in it. The
 * panel itself needs a browser, and is in tests/foundry/coach.smoke.js.
 */
import { describe, expect, it } from "vitest";
import { scriptProblems } from "../module/rules/tutorial.js";
import { PRACTICE_SCRIPT, practiceWords } from "./foundry/practice-script.js";

describe("the coach's practice script", () => {
	it("is a sound script", () => expect(scriptProblems(PRACTICE_SCRIPT)).toEqual([]));

	it("has words for every chapter, step and moment", () => {
		const { chapters, moments } = PRACTICE_SCRIPT;
		for (const { id } of chapters) expect(practiceWords("chapter", id).title, id).toBeTruthy();
		const cards = [...chapters.flatMap(({ steps }) => steps).map(({ id }) => ["step", id]), ...moments.map(({ id }) => ["moment", id])];
		for (const [kind, id] of cards) expect(practiceWords(kind, id), id).toMatchObject({ title: expect.any(String), text: expect.any(String) });
	});
});
