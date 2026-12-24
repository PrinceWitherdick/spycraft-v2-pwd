/**
 * The compendium sources are what the parse stage writes: `npm run parse -- --check` finds nothing to change in any
 * pack. A hand edit to packs/src that the parser doesn't know of fails here, so teach the parser (an override list, or
 * a written field it keeps) or re-run the parse. The extracted pages aren't in the repo (docs/LEGAL.md), so this runs
 * only where `.extract/` is: the PDF machine, and cloud sessions after `npm run book:pull`.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, pagePath } from "../../scripts/files.js";

/** A page from each range the parse reads: origins, class tables, feats, gear tables, NPCs. */
const extracted = [["pages", 20], ["table", 33], ["pages", 174], ["pages", 215], ["table", 228], ["pages", 285], ["pages", 455]]
	.every(([mode, page]) => existsSync(pagePath(mode, page)));

describe.skipIf(!extracted)("packs/src against the parse (needs .extract)", () => {
	it("has nothing to add, change or remove in any pack", () => {
		const output = execFileSync(process.execPath, [join(ROOT, "scripts", "parse.js"), "--check"], { cwd: ROOT, encoding: "utf8" });
		const packs = output.split("\n").filter((line) => /^[a-z]+: \d+ documents/.test(line));
		expect(packs.length).toBeGreaterThanOrEqual(12);
		expect(packs.filter((line) => !line.endsWith(", unchanged"))).toEqual([]);
	});
});
