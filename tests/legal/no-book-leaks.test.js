/**
 * The rulebook is copyrighted and every page carries the buyer's name and
 * order number. Mechanics may be committed as Open Game Content (docs/LEGAL.md),
 * but the PDF itself and raw text extracted from it never may. This test fails
 * the build if either reaches git.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanPage } from "../../scripts/extract.js";

const root = join(import.meta.dirname, "../..");

/** Files git tracks or would add: everything not gitignored. */
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
	.split("\n")
	.filter(Boolean);

/**
 * The watermark's shape: an order number in brackets. Written as a pattern
 * with a digit count so no real order number sits in this file.
 */
const WATERMARK = /\(\s*Order\s*#\s*\d{5,}\s*\)/;

const BINARY = new Set([".png", ".webp", ".jpg", ".jpeg", ".ttf", ".woff", ".woff2", ".db", ".ldb"]);

describe("nothing from the book reaches git", () => {
	it("tracks no PDFs", () => {
		expect(files.filter((file) => extname(file).toLowerCase() === ".pdf")).toEqual([]);
	});

	it("tracks nothing from .extract/", () => {
		expect(files.filter((file) => file.startsWith(".extract/"))).toEqual([]);
	});

	it("tracks no text carrying the purchase watermark", () => {
		const marked = files
			.filter((file) => !BINARY.has(extname(file).toLowerCase()))
			.filter((file) => WATERMARK.test(readFileSync(join(root, file), "utf8")));
		expect(marked).toEqual([]);
	});
});

describe("cleanPage", () => {
	it("drops the watermark and the page footer", () => {
		// Assembled at runtime so this file doesn't trip the watermark scan above.
		const watermark = ["Some Buyer (Order #", "12345678)"].join("");
		const page = [watermark, "Rules text.", "", "PAGE", "", "469", ""].join("\n");
		expect(cleanPage(page)).toBe("Rules text.\n");
	});

	it("drops the watermark when table mode spaces it out", () => {
		const watermark = ["      Some  Buyer  ( Order  # ", "12345678 )"].join("");
		expect(cleanPage([watermark, "Rules text."].join("\n"))).toBe("Rules text.\n");
	});

	it("keeps bare numbers that are table cells", () => {
		const page = ["Score", "12", "Cost", "4"].join("\n");
		expect(cleanPage(page)).toBe("Score\n12\nCost\n4\n");
	});
});
