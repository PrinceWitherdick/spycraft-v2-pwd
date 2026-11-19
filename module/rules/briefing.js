/**
 * Intel Phase briefings (module/actions/briefing.js): the GC writes a mission's briefing as a journal page, and it
 * plays out for the players in a style, typed, struck, stamped or decrypted. These are the table's conventions, not
 * the book's rules, so nothing here cites a page. Pure: the viewer (module/apps/BriefingViewer.js) and its reveal
 * engine (module/apps/briefing/reveal.js) read it.
 */

/** The looks a briefing may play in. */
export const BRIEFING_STYLES = Object.freeze(["terminal", "typewriter", "dossier", "cipher"]);

/** The classification a briefing is marked with, from none up. */
export const CLASSIFICATIONS = Object.freeze(["none", "confidential", "secret", "topSecret", "eyesOnly"]);

/** The stamps a dossier is marked with. */
export const STAMPS = Object.freeze(["topSecret", "classified", "eyesOnly", "urgent", "burnAfterReading", "approved"]);

/** How fast a briefing may be played: slower or quicker than its style's own pace. */
export const BRIEFING_SPEEDS = Object.freeze({ min: 0.5, max: 3 });

/** The speeds the viewer's control bar steps through. */
export const VIEWER_SPEEDS = Object.freeze([1, 2, 4]);

/**
 * How each style plays: characters a second at normal speed, the pause at the end of each block (ms), how long its
 * opening runs before the text starts (ms), and whether characters land in chunks (each struck on its own) or
 * resolve from scrambled glyphs.
 */
export const STYLE_TIMING = Object.freeze({
	terminal: Object.freeze({ cps: 55, blockPause: 220, introMs: 900, mode: "type" }),
	typewriter: Object.freeze({ cps: 16, blockPause: 520, introMs: 500, mode: "strike" }),
	dossier: Object.freeze({ cps: 32, blockPause: 300, introMs: 1700, mode: "type" }),
	cipher: Object.freeze({ cps: 40, blockPause: 160, introMs: 700, mode: "scramble" })
});

/** The longest a briefing plays at normal speed, in seconds: longer text plays faster. */
export const MAX_PLAY_SECONDS = 90;

/**
 * @param {string} style
 * @returns {string} The style, or the first one if it's none of them.
 */
export const briefingStyle = (style) => (BRIEFING_STYLES.includes(style) ? style : BRIEFING_STYLES[0]);

/**
 * Characters a second to reveal a briefing at: the style's pace times the speed, quickened so the whole of it plays in
 * at most `maxSeconds` (divided by the speed).
 * @param {number} totalChars
 * @param {string} style
 * @param {number} [speed=1]
 * @param {number} [maxSeconds=MAX_PLAY_SECONDS]
 * @returns {number}
 */
export function revealRate(totalChars, style, speed = 1, maxSeconds = MAX_PLAY_SECONDS) {
	const pace = STYLE_TIMING[briefingStyle(style)].cps;
	const factor = Math.max(0.1, Number(speed) || 1);
	const needed = Math.max(0, totalChars) / Math.max(1, maxSeconds);
	return Math.max(pace, needed) * factor;
}

/**
 * How long a style's pause at the end of a block is at a speed (ms): quicker as the speed rises.
 * @param {string} style
 * @param {number} [speed=1]
 * @returns {number}
 */
export const blockPause = (style, speed = 1) => STYLE_TIMING[briefingStyle(style)].blockPause / Math.max(0.1, Number(speed) || 1);

/** The glyphs an encrypted briefing scrambles through. */
export const CIPHER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#$%&@*+=<>/\\[]{}";

/**
 * A text with its first `shown` characters as they are and the rest scrambled: each replaced by a glyph from the
 * alphabet, but spaces and line breaks kept, so the words keep their shape and wrap where they will.
 * @param {string} text
 * @param {number} shown
 * @param {() => number} rng Numbers in [0, 1).
 * @param {string} [alphabet=CIPHER_ALPHABET]
 * @returns {string}
 */
export function scramble(text, shown, rng, alphabet = CIPHER_ALPHABET) {
	const chars = [...text];
	return chars.map((char, index) => (index < shown || /\s/.test(char) ? char : alphabet[Math.floor(rng() * alphabet.length) % alphabet.length])).join("");
}

/** What stands in for a redacted letter: a full block. */
export const REDACTION_GLYPH = "█";

/**
 * A redaction's stand-in: as long as the text and broken where it breaks, so the bar wraps as the words would, with
 * none of its letters kept.
 * @param {string} text
 * @returns {string}
 */
export const redactionFiller = (text) => [...String(text ?? "")].map((char) => (/\s/.test(char) ? char : REDACTION_GLYPH)).join("");

/** `@Redact[words]` in a briefing's text: words players see as a black bar. The words can't hold "]". */
export const REDACT_PATTERN = /@Redact\[([^\]]+)\]/gi;

/**
 * Text made safe to put in `@Redact[...]`: closing brackets can't go inside it, and runs of spaces and line breaks
 * become one space.
 * @param {string} text
 * @returns {string}
 */
export const redactable = (text) => String(text ?? "").replace(/\]/g, " ").replace(/\s+/g, " ").trim();

/**
 * A seeded random number generator (mulberry32), so a typewriter's ink falls the same way on every client and on a
 * replay.
 * @param {number} seed
 * @returns {() => number} Numbers in [0, 1).
 */
export function seededRandom(seed) {
	let state = Math.trunc(Number(seed) || 0) >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * A number from a string, to seed seededRandom with: a transmission's id, say.
 * @param {string} text
 * @returns {number}
 */
export function seedOf(text) {
	let hash = 2166136261;
	for (const char of String(text ?? "")) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
	return hash;
}

/**
 * Where a typewriter's struck letters land: a small, seeded offset and darkness for each, as worn type does.
 * @param {() => number} rng
 * @returns {{y: number, rotate: number, ink: number}} The drop in px, the turn in degrees, and the ink's opacity.
 */
export function inkJitter(rng) {
	return { y: Math.round((rng() - 0.5) * 16) / 10, rotate: Math.round((rng() - 0.5) * 30) / 10, ink: Math.round((0.72 + rng() * 0.28) * 100) / 100 };
}

/**
 * How a client should play a briefing, from its motion setting and the browser's reduced-motion choice: in full, with
 * fades only, or shown finished.
 * @param {string} setting "auto", "full", "reduced" or "off" (module/settings.js BRIEFING_MOTIONS).
 * @param {boolean} prefersReduced
 * @returns {"full"|"reduced"|"off"}
 */
export function motionFor(setting, prefersReduced) {
	if (setting === "full" || setting === "reduced" || setting === "off") return setting;
	return prefersReduced ? "reduced" : "full";
}

/**
 * The next of the viewer's speeds after this one, round again after the last.
 * @param {number} speed
 * @returns {number}
 */
export function nextSpeed(speed) {
	const index = VIEWER_SPEEDS.indexOf(speed);
	return VIEWER_SPEEDS[(index + 1) % VIEWER_SPEEDS.length];
}
