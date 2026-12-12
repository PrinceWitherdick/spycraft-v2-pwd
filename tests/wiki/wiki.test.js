/**
 * The wiki (scripts/wiki.js): wiki/ plus a page for every Guides compendium page. These run the
 * same check `npm run wiki` does, so a broken link or a guide page missing from the sidebar fails
 * the build rather than waiting for someone to build the wiki.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { checkShots, checkWiki, guidePages, pagesWithoutImages, placeImage, readShots, renderSite, siteHtml, slug, wikiPages } from "../../scripts/wiki.js";

// The screenshots are gitignored, so the tests see the wiki as CI does: without them.
const pages = wikiPages([]);
const names = new Set(pages.map((page) => page.name));

describe("the wiki", () => {
	it("passes its own check", () => {
		expect(checkWiki(pages, [])).toEqual([]);
	});

	it("has a page for every guide and every guide page", () => {
		const guides = guidePages();
		expect(guides.map((guide) => guide.guide)).toEqual(["Player's Guide", "GC's Guide", "Rules Quick Reference"]);
		for (const guide of guides) {
			expect(names).toContain(guide.slug);
			for (const page of guide.pages) expect(names).toContain(page.slug);
		}
	});

	it("fills the sidebar's guides line", () => {
		const sidebar = pages.find((page) => page.name === "_Sidebar").text;
		expect(sidebar).toContain("**[Player's Guide](Players-Guide)**");
		expect(sidebar).toContain("- [Making an agent](Players-Guide-Making-an-agent)");
	});
});

describe("checkWiki", () => {
	const page = (name, text, written = true) => ({ name, text, written });
	const base = [page("Home", "# Home"), page("_Sidebar", "- [Home](Home)")];

	it("finds links to nowhere, pages missing from the sidebar and missing images", () => {
		const problems = checkWiki([...base, page("Lost", "See [Nowhere](Nowhere). ![x](images/x.webp)")], []);
		expect(problems).toEqual([
			"Lost.md: link to a page that does not exist: Nowhere",
			"Lost.md: missing image images/x.webp",
			"Lost is not linked from _Sidebar.md"
		]);
	});

	it("holds hand-written pages to the house style", () => {
		const problems = checkWiki([...base.slice(0, 1), page("_Sidebar", "- [Style](Style)"), page("Style", "Ask the GM — or not.")], []);
		expect(problems).toEqual(["Style.md:1: em dash", "Style.md:1: says GM, not GC"]);
	});

	it("leaves code and generated pages' dashes alone", () => {
		const problems = checkWiki([...base.slice(0, 1), page("_Sidebar", "- [Code](Code)"), page("Code", "Run `GM` — here", false)], []);
		expect(problems).toEqual([]);
	});
});

describe("screenshots", () => {
	it("are listed for pages and headings that exist", () => {
		expect(checkShots(pagesWithoutImages(), readShots())).toEqual([]);
	});

	const both = (image, alt) => `<p><picture><img src="images/${image}.light.webp" alt="${alt}"></picture></p>`;

	it("are placed at the end of their section in a hand-written page", () => {
		const page = { name: "P", written: true, text: "# P\n\nOpening.\n\n## One\n\nFirst.\n\n## Two\n\nSecond.\n" };
		expect(placeImage(page, { image: "a", after: "One", alt: "A" }).text)
			.toBe(`# P\n\nOpening.\n\n## One\n\nFirst.\n\n${both("a", "A")}\n\n## Two\n\nSecond.\n`);
		expect(placeImage(page, { image: "b", alt: "B" }).text)
			.toBe(`# P\n\nOpening.\n\n${both("b", "B")}\n\n## One\n\nFirst.\n\n## Two\n\nSecond.\n`);
		expect(placeImage(page, { image: "c", after: "Two", alt: "C" }).text.endsWith(`Second.\n\n${both("c", "C")}\n`)).toBe(true);
	});

	it("are placed inside a guide page's HTML block, with no blank line", () => {
		const page = { name: "G", written: false, text: "# G\n\n*From the guide.*\n\n<p>Opening.</p>\n<h2>One</h2>\n<p>First.</p>\n<h2>Two</h2>\n<p>Second.</p>" };
		expect(placeImage(page, { image: "a", after: "One", alt: "A \"quoted\"" }).text)
			.toBe(`# G\n\n*From the guide.*\n\n<p>Opening.</p>\n<h2>One</h2>\n<p>First.</p>\n${both("a", "A &quot;quoted&quot;")}\n<h2>Two</h2>\n<p>Second.</p>`);
	});

	it("show the dark one to a dark browser when both schemes were taken", () => {
		const page = { name: "P", written: true, text: "# P\n" };
		expect(placeImage(page, { image: "a", alt: "A" }, ["light", "dark"]).text)
			.toBe("# P\n\n<p><picture><source media=\"(prefers-color-scheme: dark)\" srcset=\"images/a.dark.webp\"><img src=\"images/a.light.webp\" alt=\"A\"></picture></p>\n");
	});

	it("show one scheme alone when only that one was taken, and nothing when neither was", () => {
		const page = { name: "P", written: true, text: "# P\n" };
		expect(placeImage(page, { image: "a", alt: "A" }, ["dark"]).text).toBe("# P\n\n<p><picture><img src=\"images/a.dark.webp\" alt=\"A\"></picture></p>\n");
		expect(placeImage(page, { image: "a", alt: "A" }, []).text).toBe("# P\n");
	});

	it("are reported when their page or heading is missing", () => {
		const pages = [{ name: "P", written: true, text: "# P\n\n## One\n" }];
		expect(checkShots(pages, [
			{ image: "ok", page: "P", after: "One", alt: "Fine" },
			{ image: "ok", page: "Nope", alt: "" },
			{ image: "Bad_Name", page: "P", after: "Three", alt: "x" }
		])).toEqual([
			"shots.json: ok is listed twice",
			"shots.json: ok has no alt text",
			"shots.json: ok is for a page that does not exist: Nope",
			"shots.json: Bad_Name isn't a lower-case hyphenated name",
			"shots.json: Bad_Name: P has no heading \"Three\""
		]);
	});

	it("are left out until they're taken, and placed once they are", () => {
		const [shot] = readShots();
		if (!shot) return;
		const find = (pages) => pages.find((page) => page.name === shot.page).text;
		const files = [`images/${shot.image}.light.webp`];
		expect(find(wikiPages([]))).not.toContain(`images/${shot.image}.`);
		const placed = wikiPages(files);
		for (const file of files) expect(find(placed)).toContain(file);
		expect(checkWiki(placed, files)).toEqual([]);
	});
});

describe("slug", () => {
	it("drops apostrophes and joins words with hyphens", () => {
		expect(slug("Player's Guide")).toBe("Players-Guide");
		expect(slug("Missions, the ledger and the Intel Phase")).toBe("Missions-the-ledger-and-the-Intel-Phase");
		expect(slug("Combat: the round")).toBe("Combat-the-round");
	});
});

describe("the HTML site", () => {
	const out = mkdtempSync(join(tmpdir(), "spycraft-wiki-"));
	afterAll(() => rmSync(out, { recursive: true, force: true }));

	it("points wiki links at .html files and leaves the rest alone", () => {
		const html = siteHtml('<a href="Installing">a</a><a href="Installing#x">b</a><a href="https://x.y/z">c</a><a href="images/p.webp">d</a>');
		expect(html).toBe('<a href="Installing.html">a</a><a href="Installing.html#x">b</a><a href="https://x.y/z">c</a><a href="images/p.webp">d</a>');
	});

	it("writes a page per wiki page, every link leading somewhere", () => {
		renderSite(pages, out);
		const files = new Set(readdirSync(out).filter((file) => file.endsWith(".html")));
		expect(files).toContain("index.html");
		for (const { name } of pages) if (!name.startsWith("_")) expect(files).toContain(`${name}.html`);
		for (const file of files) {
			const html = readFileSync(join(out, file), "utf8");
			expect(html, file).not.toMatch(/\]\(/);
			for (const [, target] of html.matchAll(/href="([^"#:]+\.html)(?:#[^"]*)?"/g)) {
				expect(existsSync(join(out, target)), `${file} links to ${target}`).toBe(true);
			}
		}
	});
});
