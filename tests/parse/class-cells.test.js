import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveValue } from "../../module/rules/feat-rules.js";
import { ROOT } from "../../scripts/files.js";
import { fileName } from "../../scripts/parse/documents.js";
import { TABLE_CELL_FIXES, fixTableCells } from "../../scripts/parse/classes.js";

const pack = (name) => JSON.parse(readFileSync(join(ROOT, "packs", "src", "classes", fileName(name)), "utf8"));
const cells = (name) => pack(name).system.table.map((row) => row.abilities).join(" | ");

describe("class table cells where the table and the ability's text disagree", () => {
	it("puts the text's value in the cell, and says so when a printed cell is gone", () => {
		const rows = [{ abilities: "Calculating" }, { abilities: "Cunning plan 1/session" }, { abilities: "Renaissance man 1/session" },
			{ abilities: "Cunning plan 2/session, renaissance man 2/session" }];
		expect(fixTableCells("Schemer", rows).map((row) => row.abilities)).toEqual([
			"Calculating", "Cunning plan 1/scene", "Renaissance man 1/mission", "Cunning plan 2/scene, renaissance man 2/mission"
		]);
		expect(rows[1].abilities, "the rows read are left alone").toBe("Cunning plan 1/session");
		expect(fixTableCells("Soldier", rows)).toBe(rows);
		expect(() => fixTableCells("Sleuth", rows)).toThrow(/global search 2\/session/);
	});

	it.each(Object.entries(TABLE_CELL_FIXES))("%s's pack rows hold the ability text's values", (name, fixes) => {
		const held = cells(name);
		for (const [printed, text] of fixes) {
			expect(held, text).toContain(text);
			expect(held, printed).not.toContain(printed);
		}
	});

	it("keeps Behind the Scenes at 10 + 10 a stage, DC 20, 30 and 40 as its text has it (p32)", () => {
		const rule = pack("Advocate").system.abilities.find((ability) => ability.name === "Behind the Scenes").rules.find((entry) => entry.key === "freeRequest");
		expect([1, 2, 3].map((numeral) => resolveValue(rule.max, { numeral }))).toEqual([20, 30, 40]);
		expect(rule.uses).toEqual({ per: "mission", max: "@startingDice" });
	});

	it("counts each ability's uses by the period its text gives (p48, p50, p81)", () => {
		const uses = (name, ability) => pack(name).system.abilities.find((entry) => entry.name === ability).rules.find((rule) => rule.uses).uses;
		expect(uses("Schemer", "Cunning Plan")).toMatchObject({ per: "scene", max: "@cell.uses" });
		expect(uses("Schemer", "Renaissance Man")).toMatchObject({ per: "mission", max: "@cell.uses" });
		expect(uses("Sleuth", "Global Search")).toMatchObject({ per: "mission", max: "@cell.uses" });
		expect(uses("Snoop", "Big Brother")).toMatchObject({ per: "mission", max: "@cell.uses" });
	});
});
