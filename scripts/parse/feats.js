/**
 * Parse stage for Chapter 3 (feats, p172–211). Reads reading-order page text
 * and finds each feat's name, tree, page and prerequisites. The benefit text
 * comes along only so an author can summarize it in our own words; it is
 * never written outside .extract/ (docs/LEGAL.md).
 */
import { normalize } from "./text.js";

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

/**
 * Names the page breaks over two lines, where the words run round a picture. Each is joined before the names are read.
 */
export const SPLIT_NAMES = Object.freeze(["Tac-Squad Basics", "Professional Driver — Closed Course"]);

/**
 * What the page text can't give. Where two columns' feats start level, the extracted page runs their names together
 * and their text apart, and a feat can land in the middle of the next tree. Each entry holds the fields as the feat's
 * own text prints them (prerequisites in the book's wording), read on the page by hand.
 */
export const FEAT_FIXES = Object.freeze({
	// p193: the last two Chance feats come out among the first Chase feats.
	"Tough Luck": { tree: "chance" },
	"Trouble Magnet": { tree: "chance" },
	// p198: the name stands at the page's foot, and its text under Whack's name.
	"Spider Mastery": { prerequisites: "Athletics 6+ ranks, Spider Basics" },
	Whack: { prerequisites: "Bludgeon, ability to inflict 3 dice of sneak attack damage" },
	// p200: the Gear tree's last feats and the Basic Skill tree's first share their lines.
	"Well-Funded": { prerequisites: "Silver Spoon" },
	Burglar: { tree: "basicSkill" },
	Diplomat: { tree: "basicSkill", page: 200 },
	// p201: the Basic Skill tree's last feats come out under the Advanced Skill tree's first.
	"Private Eye": { tree: "basicSkill" },
	"Speed Demon": { tree: "basicSkill" },
	// p205–206: names two and three to a line, apart from their text.
	"High-Tech Contacts": { prerequisites: "Networking 3+ ranks, Techie" },
	"Not the Face!": { tree: "style", page: 206, prerequisites: "Career Level 3+, Charmer" },
	"Political Immunity": { tree: "style", page: 206, prerequisites: "Bureaucracy 18+ ranks, Political Favors" },
	// p211.
	"Forensic Genius": { tree: "tradecraft", page: 211, prerequisites: "Analysis 4+ ranks" },
	"Safe House": { prerequisites: "Career level 3+, Lifestyle 3+" }
});

/** Feats the book prints after the rest of their tree, out of alphabetical order, in the order printed (p201). */
export const PRINTED_LAST = Object.freeze(["Scholar", "Speed Demon"]);

/** The most lines a feat's flavor sentence wraps over. */
const FLAVOR_LINES = 5;

/** How a line that ends a sentence ends. */
const SENTENCE_END = /[.!?…"')]$/;

/** A line that opens a feat's rules. */
const RULES_LINE = /^(Prerequisites?|Benefits?):/;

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
	// A tree diagram's requirement, such as "Level 6+", can stand on a line of its own, and a feat's own can wrap.
	if (/\d\+/.test(line) || MARKER.test(line)) return false;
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
		// Sidebars can land between the two markers; the prerequisites are the first sentence, which may wrap over lines.
		prerequisites: cut(prereqAt, benefitAt).split(/\.\s/)[0].replace(/\.$/, "").replace(/\s+/g, " ").trim(),
		benefit: cut(benefitAt, specialAt > benefitAt ? specialAt : -1),
		special: specialAt > benefitAt ? cut(specialAt, -1) : ""
	};
}

/**
 * Find every feat in the chapter, in the order its text is reached. The text is as xpdf's reading order gives it: a
 * sentence may be one line or wrap over several, and blocks are parted by blank lines.
 * @param {{page: number, text: string}[]} pages Reading-order text of p172–211.
 * @returns {{name: string, tree: string, page: number, prerequisites: string, benefit: string, special: string, flavor: string}[]}
 */
export function parseFeats(pages) {
	const lines = blockLines(pages);
	// Drop the tree diagrams: capitalized names, each with a summary line under it.
	const prose = [];
	for (let i = 0; i < lines.length; i++) {
		if (isDiagramName(lines[i].text)) {
			const next = lines[i + 1]?.text ?? "";
			const summary = next && !isDiagramName(next) && !MARKER.test(next) && !/[.]$/.test(next) && next.length < 60;
			// A feat's own name can follow the last diagram entry directly.
			if (summary && !(looksLikeName(next) && (startsFeat(lines, i + 1) || (lines[i + 1].opens && startsPair(lines, i + 1))))) i++;
			continue;
		}
		// Section headings and running heads, such as "Basic Combat Feats", can land mid-feat.
		if (/^[A-Za-z ]*\bFeats$/i.test(lines[i].text)) continue;
		// A heading can break before its last word.
		if (lines[i + 1]?.text === "Feats" && looksLikeName(lines[i].text)) continue;
		prose.push(lines[i]);
	}

	const feats = [];
	let tree = null;
	let current = null;
	// The second of two names printed side by side, waiting for its own text.
	let waiting = null;
	const treesSeen = new Set();
	const finish = () => {
		if (current && MARKER.test(current.body)) feats.push({ ...current, ...splitFeatText(current.body.trim()), body: undefined });
		current = null;
	};
	const start = (text, page) => {
		const next = TREE_BY_FIRST_FEAT[text];
		if (next && !treesSeen.has(next)) {
			tree = next;
			treesSeen.add(next);
		}
		// A couple of names are printed in quotes, such as "Not the Face!"; the quotes aren't part of the name.
		return tree ? { name: text.replace(/^"(.*)"$/, "$1"), tree, page, body: "" } : null;
	};

	for (let i = 0; i < prose.length; i++) {
		const { page, text } = prose[i];
		if (looksLikeName(text) && startsFeat(prose, i)) {
			finish();
			current = start(text, page);
			continue;
		}
		// Two feats that start level with each other in the page's two columns come out as both names, then one's text,
		// then, at once or further on, the other's.
		if (startsPair(prose, i)) {
			finish();
			const pair = [prose[i], prose[i + 1]];
			// With a gap under the second name, the first feat's text comes first; with none, the text is the second's own.
			// The feat left waiting may be the first of the next tree, so it's started when its text is reached.
			if (!prose[i + 2]?.opens) pair.reverse();
			current = start(pair[0].text, pair[0].page);
			waiting = pair[1];
			i++;
			continue;
		}
		if (waiting && current && MARKER.test(current.body) && startsRules(prose, i)) {
			finish();
			current = start(waiting.text, waiting.page);
			waiting = null;
		}
		if (current) current.body += `${text}\n`;
	}
	finish();
	return feats.map(({ body: _body, ...feat }) => feat);
}

/**
 * The chapter's feats as the packs hold them: read from the pages, put right where the pages can't be read
 * (FEAT_FIXES), and in the book's order.
 * @param {{page: number, text: string}[]} pages Reading-order text of p174–211.
 * @returns {object[]}
 */
export const bookFeats = (pages) => inBookOrder(fixFeats(parseFeats(pages)));

/**
 * The feats with FEAT_FIXES applied: a feat the read missed is added, and one it found takes the listed fields.
 * @param {object[]} feats
 * @returns {object[]}
 */
export function fixFeats(feats) {
	const fixed = feats.map((feat) => ({ ...feat, ...FEAT_FIXES[feat.name] }));
	const found = new Set(feats.map((feat) => feat.name));
	for (const [name, fix] of Object.entries(FEAT_FIXES)) {
		if (found.has(name)) continue;
		// A feat with no text of its own needs its tree and page from the list; one whose tree nothing read is left out.
		if (!fix.tree || !fix.page) continue;
		fixed.push({ name, flavor: "", prerequisites: "", benefit: "", special: "", ...fix });
	}
	return fixed;
}

/**
 * The feats as the book prints them: by tree (p173), and by name within a tree, a leading "The" aside, but for the
 * feats in PRINTED_LAST.
 * @param {object[]} feats
 * @returns {object[]}
 */
export function inBookOrder(feats) {
	const trees = Object.keys(FIRST_FEAT_BY_TREE);
	const order = ({ name }) => (PRINTED_LAST.includes(name) ? `\uffff${PRINTED_LAST.indexOf(name)}` : name.toLowerCase().replace(/^the /, ""));
	return [...feats].sort((a, b) => trees.indexOf(a.tree) - trees.indexOf(b.tree) || (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

/** Whether the lines at `index` and after it are two feats' names, the second followed by a feat's rules. */
function startsPair(lines, index) {
	return looksLikeName(lines[index].text) && !!lines[index + 1] && looksLikeName(lines[index + 1].text) && startsFeat(lines, index + 1);
}

/**
 * A chapter's lines, each tagged with its PDF page and whether it opens a block: the first line of a page, or one
 * after a blank line.
 * @param {{page: number, text: string}[]} pages
 * @returns {{page: number, text: string, opens: boolean}[]}
 */
function blockLines(pages) {
	return pages.flatMap(({ page, text }) => {
		const lines = normalize(text).split(/\r?\n/).map((line) => line.trim());
		const tagged = lines.map((line, index) => ({ page, text: line, opens: index === 0 || !lines[index - 1] })).filter((line) => line.text);
		return tagged.filter((line, index) => {
			const next = tagged[index + 1];
			if (next && SPLIT_NAMES.includes(`${line.text} ${next.text}`)) next.joined = line;
			if (!line.joined) return true;
			tagged[index - 1].text += ` ${line.text}`;
			return false;
		});
	});
}

/**
 * Whether the line at `index` opens a block holding a feat's rules with no name over it: a flavor sentence, then
 * a Prerequisites or Benefit line.
 */
function startsRules(lines, index) {
	if (!lines[index].opens || looksLikeName(lines[index].text)) return false;
	for (let j = index; j < lines.length && (j === index || !lines[j].opens); j++) {
		if (RULES_LINE.test(lines[j].text)) return true;
	}
	return false;
}

/**
 * Whether the name at `index` is followed by a feat's rules before any other
 * name turns up: the next line or the one after holds a Prerequisites or
 * Benefit marker.
 */
function startsFeat(lines, index) {
	// A name is followed by a sentence, its flavor, which may wrap over a few lines, and then its rules. A table's
	// column header, such as Table 3.1's "Restart Point", is followed by rows of cells, which end in no full stop.
	for (let j = index + 1; j <= index + FLAVOR_LINES + 1 && j < lines.length; j++) {
		const text = lines[j].text;
		if (MARKER.test(text)) return j === index + 1 || !RULES_LINE.test(text) || SENTENCE_END.test(lines[j - 1].text);
		if (looksLikeName(text)) return false;
	}
	return false;
}
