/**
 * Helpers shared by the parse stages. Everything here is a pure function over
 * page text, so the tests can feed it short hand-written fixtures.
 */

/** Curly quotes, en dashes and the minus sign, folded to what the parsers match on. */
export function normalize(text) {
	return String(text ?? "")
		.replace(/[\u2018\u2019]/g, "'")
		.replace(/[\u201C\u201D]/g, "\"")
		.replace(/[\u2013\u2212]/g, "-")
		.replace(/\u00A0/g, " ")
		.replace(/\t/g, " ");
}

/**
 * Join pages into one list of lines, each tagged with its PDF page and whether it opens a block: the first line of a
 * page, or one after a blank line.
 * @param {{page: number, text: string}[]} pages
 * @returns {{page: number, text: string, opens: boolean}[]}
 */
export function pageLines(pages) {
	return pages.flatMap(({ page, text }) => normalize(text).split(/\r?\n/).map((line) => line.trim())
		.map((line, index, lines) => ({ page, text: line, opens: index === 0 || !lines[index - 1] }))
		.filter((line) => line.text));
}

/**
 * Text to match as itself inside a RegExp.
 * @param {string} text
 * @returns {string}
 */
export const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A key made from a name: lower case, words joined by hyphens.
 * @param {string} name
 * @returns {string}
 */
export function slugify(name) {
	return normalize(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * The book's name for something in title case, keeping short joining words
 * lower case: "fortunes of war" becomes "Fortunes of War".
 * @param {string} text
 * @returns {string}
 */
export function titleCase(text) {
	const small = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "vs"]);
	return text.split(" ").map((word, index) => {
		if (/^[IVX]+$/.test(word)) return word;
		const lower = word.toLowerCase();
		if (index > 0 && small.has(lower)) return lower;
		// Capitalize after a hyphen or an opening mark, but not after an apostrophe inside a word ("that's").
		return lower.replace(/(^["'(]?|-)([a-z])/g, (_, lead, letter) => lead + letter.toUpperCase());
	}).join(" ");
}
