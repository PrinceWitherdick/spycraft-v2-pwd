/**
 * What a number typed into one of the agent file's meters means (docs/plans/m148-m154-agent-file.md, M149): "-7" takes
 * 7 off what's there, "+5" adds 5, a plain number replaces it, and "=-3" sets it to −3 (a plain "-3" being a change).
 * Pure: no Foundry globals.
 */

/** A whole number, signed or not, with space allowed around it and its sign. */
const NUMBER = /^\s*([+\-−]?)\s*(\d+)\s*$/u;

/**
 * The value a typed entry gives a track holding `current`.
 * @param {number} current What the track holds now.
 * @param {string|number|null|undefined} typed What was typed.
 * @param {{min?: number}} [options] The lowest the track may hold (subdual and stress can't go under 0).
 * @returns {number} The new value, or `current` for anything that isn't a number.
 */
export function applyDelta(current, typed, { min = -Infinity } = {}) {
	if (typeof typed === "number") return Number.isFinite(typed) ? Math.max(min, Math.trunc(typed)) : current;
	const text = String(typed ?? "").trim();
	// "=" sets the value outright, so a negative can be typed as a value rather than a change.
	const set = text.startsWith("=");
	const match = NUMBER.exec(set ? text.slice(1) : text);
	if (!match) return current;
	const [, sign, digits] = match;
	const amount = Number(digits) * (sign && sign !== "+" ? -1 : 1);
	const value = set || !sign ? amount : current + amount;
	return Math.max(min, value);
}
