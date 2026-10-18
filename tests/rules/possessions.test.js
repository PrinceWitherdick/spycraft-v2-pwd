import { describe, expect, it } from "vitest";
import { POSSESSION_KINDS, POSSESSION_ROWS, possessionKind, possessionRow, readPossessionText } from "../../module/rules/possessions.js";

/**
 * Table 7.16's lines as the importer would hand them over. Every word here is invented; only the shape (headings,
 * result numbers, rows running on) follows the book.
 */
function invented() {
	const list = (heading, rows) => [heading, ...rows.flatMap(({ min, max }, index) => {
		const range = min === max ? `${min}` : `${min}–${max}`;
		// Every third row runs on to a second line, which starts with a number that doesn't follow on from the row.
		return index % 3 === 0 ? [`${range} Made-up thing number ${index}`, `${index + 30} more words of it`] : [`${range} Made-up thing number ${index}`];
	})];
	return [
		"Table 7.15: Something Else",
		"1 A line from another table",
		"Table 7.16: Random Possessions",
		"NPC*/Result Possessions",
		...list("Uninvolved Civilian/Non-Villain Antagonist", POSSESSION_ROWS.civilian),
		...list("Minion", POSSESSION_ROWS.minion),
		"Table 7.16: Random Possessions Continued",
		"NPC*/Result Possessions",
		...list("Henchman", POSSESSION_ROWS.henchman),
		"mastermind's line that only looks like a heading",
		...list("Mastermind", POSSESSION_ROWS.mastermind),
		"* A made-up footnote.",
		"** Another one."
	];
}

describe("Table 7.16: Random Possessions (p462–463)", () => {
	it("covers 1–20 for every kind, with no gaps", () => {
		for (const kind of POSSESSION_KINDS) {
			for (let natural = 1; natural <= 20; natural++) expect(possessionRow(kind, natural), `${kind} ${natural}`).toBeTruthy();
		}
		expect(POSSESSION_ROWS.civilian.map((row) => row.max)).toEqual([1, 2, 3, 4, 7, 10, 18, 19, 20]);
	});

	it("finds a result's row and its dice", () => {
		expect(possessionRow("civilian", 12)).toMatchObject({ min: 11, max: 18, index: 6, rolls: { cash: "2d6 * 50" } });
		expect(possessionRow("henchman", 16)).toMatchObject({ min: 15, max: 16, index: 14 });
		expect(possessionRow("mastermind", 17)).toMatchObject({ markedForDeath: true, rolls: { count: "1d6" } });
		// The minion list prints 19–20 and 20; a 20 is the clue.
		expect(possessionRow("minion", 20)).toMatchObject({ clue: true, index: 15 });
		expect(possessionRow("nobody", 5)).toBeNull();
	});

	it("reads an NPC's list from its villain rank", () => {
		expect(possessionKind("henchman")).toBe("henchman");
		expect(possessionKind("standard")).toBe("civilian");
		expect(possessionKind(undefined)).toBe("civilian");
	});

	it("reads each kind's rows from the imported lines, in order", () => {
		const read = readPossessionText(invented());
		expect(Object.keys(read)).toEqual(POSSESSION_KINDS);
		for (const kind of POSSESSION_KINDS) expect(read[kind]).toHaveLength(POSSESSION_ROWS[kind].length);
		expect(read.civilian[0]).toBe("Made-up thing number 0 30 more words of it");
		expect(read.civilian[1]).toBe("Made-up thing number 1");
		// The line before the mastermind heading runs on from the henchman's last row.
		expect(read.henchman.at(-1)).toContain("only looks like a heading");
	});

	it("leaves out a list whose rows don't add up", () => {
		const lines = invented().filter((line) => line !== "3 Made-up thing number 2");
		expect(readPossessionText(lines).civilian).toBeUndefined();
		expect(readPossessionText(lines).minion).toHaveLength(16);
	});
});
