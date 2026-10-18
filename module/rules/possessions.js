/**
 * Table 7.16: Random Possessions (p462–463): what a d20 finds in an NPC's
 * pockets, by the NPC's kind. Only the table's shape is here: each kind's
 * result ranges, and the dice some rows call for. What each row finds is
 * the book's flavor text (Product Identity, docs/LEGAL.md), which the
 * in-app importer reads from the user's own PDF (module/importer/). Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

/** The PDF pages the table is on, which the importer reads it from. */
export const POSSESSION_PAGES = Object.freeze([462, 463]);

/** The kinds of NPC the table has a list for; any of them also serves a foil with that NPC (p463). */
export const POSSESSION_KINDS = Object.freeze(["civilian", "minion", "henchman", "mastermind"]);

/**
 * Each kind's rows by d20 result, low to high. `rolls` are the dice a row calls for, by what they count: cash in
 * dollars, a distance in blocks or miles, damage, how many. `caliber` is a Caliber I or II item the GC picks or
 * rolls. The minion list prints 19–20 and 20; a 20 takes the last row.
 */
export const POSSESSION_ROWS = Object.freeze({
	civilian: [
		{ min: 1, max: 1 },
		{ min: 2, max: 2 },
		{ min: 3, max: 3 },
		{ min: 4, max: 4 },
		{ min: 5, max: 7, rolls: { numbers: "1d12" } },
		{ min: 8, max: 10, rolls: { blocks: "1d4", miles: "2d20", lifestyle: "1d6" }, caliber: [1, 2] },
		{ min: 11, max: 18, rolls: { cash: "2d6 * 50" } },
		// Implicating the agents in violence against this one makes them wanted (p404).
		{ min: 19, max: 19, wanted: true },
		{ min: 20, max: 20, caliber: [1] }
	],
	minion: [
		{ min: 1, max: 1 },
		{ min: 2, max: 3 },
		{ min: 4, max: 5 },
		{ min: 6, max: 6 },
		{ min: 7, max: 7 },
		{ min: 8, max: 8 },
		{ min: 9, max: 9 },
		{ min: 10, max: 10 },
		{ min: 11, max: 11 },
		{ min: 12, max: 12 },
		{ min: 13, max: 13 },
		{ min: 14, max: 14 },
		{ min: 15, max: 15 },
		{ min: 16, max: 18 },
		{ min: 19, max: 19 },
		{ min: 20, max: 20, clue: true }
	],
	henchman: [
		...Array.from({ length: 6 }, (_, index) => ({ min: index + 1, max: index + 1 })),
		{ min: 7, max: 7, rolls: { acid: "2d10" } },
		...Array.from({ length: 7 }, (_, index) => ({ min: index + 8, max: index + 8 })),
		{ min: 15, max: 16 },
		{ min: 17, max: 17 },
		{ min: 18, max: 18, clue: true },
		{ min: 19, max: 19, clue: true },
		{ min: 20, max: 20, clue: true }
	],
	mastermind: [
		...Array.from({ length: 15 }, (_, index) => ({ min: index + 1, max: index + 1 })),
		{ min: 16, max: 16, rolls: { count: "1d6" } },
		{ min: 17, max: 17, rolls: { count: "1d6" }, markedForDeath: true },
		{ min: 18, max: 18, caliber: [1] },
		{ min: 19, max: 19, rolls: { explosive: "6d6" } },
		{ min: 20, max: 20, clue: true }
	]
});

/**
 * The kind of list an NPC's pockets read (p463): a minion's, henchman's or mastermind's by its villain rank,
 * otherwise the uninvolved civilian's or non-villain antagonist's.
 * @param {string|null|undefined} villain The NPC's villain rank: "standard", "minion", "henchman" or "mastermind".
 * @returns {string}
 */
export const possessionKind = (villain) => (POSSESSION_KINDS.includes(villain) ? villain : "civilian");

/**
 * The row a d20 lands on.
 * @param {string} kind
 * @param {number} natural 1–20.
 * @returns {{min: number, max: number, index: number}|null} With its `index` in the kind's list, which the imported
 *   text follows.
 */
export function possessionRow(kind, natural) {
	const rows = POSSESSION_ROWS[kind];
	if (!rows) return null;
	const value = Math.min(20, Math.max(1, Math.trunc(natural) || 1));
	const index = rows.findLastIndex((entry) => value >= entry.min && value <= entry.max);
	return index < 0 ? null : { ...rows[index], index };
}

/**
 * The heading each kind's list starts under in the book, as a whole line (p462–463), so a row that runs on to a line
 * starting with one of the words stays a row.
 */
const KIND_HEADINGS = Object.freeze([
	["civilian", /^uninvolved civilian\W+non\W?villain antagonist$/i],
	["minion", /^minion$/i],
	["henchman", /^henchman$/i],
	["mastermind", /^mastermind$/i]
]);

/**
 * Read Table 7.16's rows from the lines of its two pages, as the importer takes them from the user's PDF: each
 * kind's rows in order, a row's text running on over the lines after it until the next result number. A number at
 * the start of a line begins a new row only when it follows on from the last one, so a line that happens to start
 * with a number stays in its row. Lines before the table's title, and its footnotes, are left out.
 * @param {string[]} lines
 * @returns {Record<string, string[]>} Each kind's rows in POSSESSION_ROWS's order; a kind whose count doesn't match
 *   the table is left out.
 */
export function readPossessionText(lines) {
	const found = {};
	let started = false;
	let kind = null;
	let last = null;
	for (const raw of lines) {
		const line = String(raw ?? "").replace(/\s+/g, " ").trim();
		if (!line) continue;
		if (/^Table 7\.16\b/i.test(line)) {
			started = true;
			continue;
		}
		if (!started || /^NPC\W*\/?\s*Result\b/i.test(line)) continue;
		// The footnotes close each page's part of the table.
		if (/^\*/.test(line)) {
			kind = null;
			continue;
		}
		const heading = KIND_HEADINGS.find(([, pattern]) => pattern.test(line));
		if (heading) {
			kind = heading[0];
			found[kind] = [];
			last = null;
			continue;
		}
		if (!kind) continue;
		const start = line.match(/^(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?\s+(.*)$/);
		const min = start ? Number(start[1]) : null;
		const follows = start && (last ? min > last.min && min <= last.max + 1 : min === 1);
		if (follows) {
			last = { min, max: start[2] ? Number(start[2]) : min, text: start[3] };
			found[kind].push(last);
		} else if (last) last.text = `${last.text} ${line}`;
	}
	return Object.fromEntries(Object.entries(found)
		.filter(([key, rows]) => rows.length === POSSESSION_ROWS[key].length)
		.map(([key, rows]) => [key, rows.map((row) => row.text.trim())]));
}