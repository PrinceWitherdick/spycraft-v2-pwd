/**
 * Parse stage for Chapter 3 (feats, p172–211). Reads reading-order page text
 * and finds each feat's name, tree, page and prerequisites. The benefit text
 * comes along only so an author can summarize it in our own words; it is
 * never written outside .extract/ (docs/LEGAL.md).
 */
import { pageLines } from "./text.js";

/**
 * The feat trees in book order (p173), each with the first feat printed in
 * it. Feats run alphabetically within a tree, but the section headings are
 * split across lines and repeated as running heads, so the parser switches
 * tree when it reaches the next tree's first feat instead.
 */
export const FIRST_FEAT_BY_TREE = Object.freeze({
	basicCombat: "Armor Basics",
	meleeCombat: "All-Out Attack",
	rangedCombat: "Autofire Basics",
	unarmedCombat: "Berserker Basics",
	chance: "All or Nothing",
	chase: "Baby It",
	covert: "Ambush Basics",
	gear: "Clean and Polished",
	basicSkill: "Actor",
	advancedSkill: "Advanced Skill Mastery",
	style: "Academic Contacts",
	terrain: "Always Get Your Man",
	tradecraft: "Breaking Points"
});

const TREE_BY_FIRST_FEAT = Object.fromEntries(Object.entries(FIRST_FEAT_BY_TREE).map(([tree, first]) => [first, tree]));

/** Words a feat name may keep in lower case. */
const JOINING = new Set(["a", "an", "and", "are", "at", "by", "for", "in", "is", "my", "of", "on", "or", "the", "to", "vs.", "with"]);

/** Where a feat's rules begin. */
const MARKER = /\b(Prerequisites?|Benefits?):/;

/**
 * Whether a line could be a feat's name: short, in title case, and not a
 * sentence.
 * @param {string} line
 * @returns {boolean}
 */
export function looksLikeName(line) {
	// Some names end in "!", such as Bail Out!, so only other punctuation marks a sentence.
	if (line.length > 48 || /[.:?,;]$/.test(line) || /^[•\d[]/.test(line)) return false;
	if (line === line.toUpperCase()) return false;
	const words = line.split(" ");
	return words.every((word, index) => {
		const bare = word.replace(/^[("'-]+|[)"'!,]+$/g, "");
		if (!/[A-Za-z0-9]/.test(bare)) return true;
		if (index > 0 && JOINING.has(bare)) return true;
		return /^[A-Z0-9]/.test(bare);
	});
}

/**
 * Tree diagram blocks list feats in capitals, each followed by a one-line
 * prerequisite summary. Neither belongs to the prose.
 * @param {string} line
 * @returns {boolean}
 */
function isDiagramName(line) {
	return /[A-Z]{2}/.test(line) && line === line.toUpperCase();
}

/**
 * Split a feat's text into its parts.
 * @param {string} text Everything after the feat's name.
 * @returns {{flavor: string, prerequisites: string, benefit: string, special: string}}
 */
export function splitFeatText(text) {
	const find = (pattern) => {
		const match = pattern.exec(text);
		return match ? match.index : -1;
	};
	const prereqAt = find(/\bPrerequisites?:/);
	const benefitAt = find(/\bBenefits?:/);
	const specialAt = find(/\bSpecial:/);
	const cut = (from, to) => (from < 0 ? "" : text.slice(from, to < 0 ? undefined : to).replace(/^\w+:\s*/, "").trim());
	const firstMarker = [prereqAt, benefitAt].filter((at) => at >= 0).sort((a, b) => a - b)[0] ?? text.length;
	return {
		flavor: text.slice(0, firstMarker).trim(),
		// Sidebars can land between the two markers; the prerequisites are the first sentence.
		prerequisites: cut(prereqAt, benefitAt).split(/\n|\.\s/)[0].replace(/\.$/, "").trim(),
		benefit: cut(benefitAt, specialAt > benefitAt ? specialAt : -1),
		special: specialAt > benefitAt ? cut(specialAt, -1) : ""
	};
}

/**
 * Find every feat in the chapter.
 * @param {{page: number, text: string}[]} pages Reading-order text of p172–211.
 * @returns {{name: string, tree: string, page: number, prerequisites: string, benefit: string, special: string, flavor: string}[]}
 */
export function parseFeats(pages) {
	const lines = pageLines(pages);
	// Drop the tree diagrams: capitalized names, each with a summary line under it.
	const prose = [];
	for (let i = 0; i < lines.length; i++) {
		if (isDiagramName(lines[i].text)) {
			const next = lines[i + 1]?.text ?? "";
			const summary = next && !isDiagramName(next) && !MARKER.test(next) && !/[.]$/.test(next) && next.length < 60;
			// A feat's own name can follow the last diagram entry directly.
			if (summary && !(looksLikeName(next) && startsFeat(lines, i + 1))) i++;
			continue;
		}
		// Section headings and running heads, such as "Basic Combat Feats", can land mid-feat.
		if (/^[A-Za-z ]*\bFeats$/i.test(lines[i].text)) continue;
		prose.push(lines[i]);
	}

	const feats = [];
	let tree = null;
	let current = null;
	const treesSeen = new Set();
	const finish = () => {
		if (current && MARKER.test(current.body)) feats.push({ ...current, ...splitFeatText(current.body.trim()), body: undefined });
		current = null;
	};

	for (let i = 0; i < prose.length; i++) {
		const { page, text } = prose[i];
		if (looksLikeName(text) && startsFeat(prose, i)) {
			finish();
			const next = TREE_BY_FIRST_FEAT[text];
			if (next && !treesSeen.has(next)) {
				tree = next;
				treesSeen.add(next);
			}
			// A couple of names are printed in quotes, such as "Not the Face!"; the quotes aren't part of the name.
			if (tree) current = { name: text.replace(/^"(.*)"$/, "$1"), tree, page, body: "" };
			continue;
		}
		if (current) current.body += `${text}\n`;
	}
	finish();
	return feats.map(({ body: _body, ...feat }) => feat);
}

/**
 * Whether the name at `index` is followed by a feat's rules before any other
 * name turns up: the next line or the one after holds a Prerequisites or
 * Benefit marker.
 */
function startsFeat(lines, index) {
	// A name is followed by a sentence: its flavor line or its rules. A table's
	// column header, such as Table 3.1's "Restart Point", is followed by a row of cells.
	const next = lines[index + 1]?.text ?? "";
	if (!MARKER.test(next) && !/[.!?…"'”)]$/.test(next)) return false;
	for (let j = index + 1; j <= index + 3 && j < lines.length; j++) {
		const text = lines[j].text;
		if (MARKER.test(text)) return true;
		if (looksLikeName(text)) return false;
	}
	return false;
}

