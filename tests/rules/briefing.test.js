import { describe, expect, it } from "vitest";
import {
	BRIEFING_STYLES,
	CIPHER_ALPHABET,
	MAX_PLAY_SECONDS,
	REDACTION_GLYPH,
	REDACT_PATTERN,
	STYLE_TIMING,
	blockPause,
	briefingStyle,
	inkJitter,
	motionFor,
	nextSpeed,
	redactable,
	redactionFiller,
	revealRate,
	scramble,
	seedOf,
	seededRandom
} from "../../module/rules/briefing.js";

describe("briefings (module/rules/briefing.js)", () => {
	it("has a pace for every style, and falls back to the first", () => {
		for (const style of BRIEFING_STYLES) expect(STYLE_TIMING[style].cps).toBeGreaterThan(0);
		expect(briefingStyle("cipher")).toBe("cipher");
		expect(briefingStyle("hologram")).toBe("terminal");
	});

	it("plays at the style's pace, quickened so long text still finishes in time", () => {
		expect(revealRate(100, "typewriter")).toBe(STYLE_TIMING.typewriter.cps);
		expect(revealRate(100, "typewriter", 2)).toBe(STYLE_TIMING.typewriter.cps * 2);
		const long = 20000;
		const rate = revealRate(long, "typewriter");
		expect(long / rate).toBeLessThan(MAX_PLAY_SECONDS + 0.001);
		expect(long / revealRate(long, "terminal", 4)).toBeLessThan(MAX_PLAY_SECONDS / 4 + 0.001);
		expect(revealRate(0, "terminal")).toBe(STYLE_TIMING.terminal.cps);
	});

	it("shortens the block pause as the speed rises", () => {
		expect(blockPause("typewriter", 2)).toBe(STYLE_TIMING.typewriter.blockPause / 2);
	});

	it("scrambles what isn't shown yet, keeping the spaces, breaks and length", () => {
		const rng = seededRandom(7);
		const text = "Meet at the docks\nat dawn.";
		const result = scramble(text, 4, rng);
		expect(result).toHaveLength(text.length);
		expect(result.slice(0, 4)).toBe("Meet");
		[...text].forEach((char, index) => {
			if (/\s/.test(char)) expect(result[index]).toBe(char);
			else if (index >= 4) expect(CIPHER_ALPHABET.includes(result[index])).toBe(true);
		});
		expect(scramble(text, text.length, rng)).toBe(text);
	});

	it("redacts every letter, keeping the word breaks", () => {
		const filler = redactionFiller("Agent Lark");
		expect(filler).toBe(`${REDACTION_GLYPH.repeat(5)} ${REDACTION_GLYPH.repeat(4)}`);
		expect(/[A-Za-z]/.test(filler)).toBe(false);
		expect(redactionFiller("")).toBe("");
	});

	it("finds @Redact[...] and makes text safe to put in one", () => {
		const matches = [..."The @Redact[safe house] is at @redact[Pier 9].".matchAll(REDACT_PATTERN)].map((match) => match[1]);
		expect(matches).toEqual(["safe house", "Pier 9"]);
		expect(redactable(" a ] b\nc ")).toBe("a b c");
	});

	it("draws the same seeded numbers on every client", () => {
		const a = seededRandom(seedOf("t1"));
		const b = seededRandom(seedOf("t1"));
		expect([a(), a(), a()]).toEqual([b(), b(), b()]);
		expect(seedOf("t1")).not.toBe(seedOf("t2"));
		const jitter = inkJitter(seededRandom(1));
		expect(Math.abs(jitter.y)).toBeLessThan(1);
		expect(jitter.ink).toBeGreaterThan(0.7);
	});

	it("plays as the motion setting asks, or as the browser prefers", () => {
		expect(motionFor("auto", true)).toBe("reduced");
		expect(motionFor("auto", false)).toBe("full");
		expect(motionFor("off", false)).toBe("off");
		expect(motionFor("full", true)).toBe("full");
	});

	it("steps the viewer's speed round", () => {
		expect([nextSpeed(1), nextSpeed(2), nextSpeed(4), nextSpeed(3)]).toEqual([2, 4, 1, 1]);
	});
});
